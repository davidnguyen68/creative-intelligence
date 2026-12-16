// Moves the personal-workspace trial database into the team Competitor ads database, then archives the trial.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, text, plain, queryAll, uploadFile, fileProperty, hostedMedia } from './notion.mjs';
import { SOURCE_NAMES } from './ads.mjs';
import { NOTION_FILE_HOSTS, assertLibraryId, download } from './media.mjs';

const num = p => p?.number ?? null;
// Only a file Notion itself hosts, with a link on its file storage, can be copied from the trial.
// It must also be the right kind of file: a poster listed before the video is never copied as the MP4.
const trialFile = (p, ext) => (p?.files ?? []).find(f => f.type === 'file' && f.file?.url && f.name?.toLowerCase().endsWith(`.${ext}`));
export const TRIAL_TITLE = 'Competitor creatives (trial)';
export const TRIAL_ADS = 22;

// The trial's files are hosted by Notion behind short-lived links: fetched into a private temp folder, uploaded
// and deleted at once.
async function copyFile(name, property, libraryId, fetchFile) {
  const ext = name === 'Video' ? 'mp4' : 'jpg';
  const url = trialFile(property, ext).file.url;
  const dir = await mkdtemp(join(tmpdir(), 'ci-trial-'));
  try {
    const path = join(dir, 'file.bin');
    await fetchFile(url, path, NOTION_FILE_HOSTS);
    return { id: await uploadFile(path, `${libraryId}.${ext}`, ext === 'mp4' ? 'video/mp4' : 'image/jpeg'), ext };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export async function migrateTrial({ trialDatabaseId, dataSourceId, expect = TRIAL_ADS, log = () => {}, fetchFile = download, beforeArchive = async () => {} }) {
  const trial = await api(`databases/${trialDatabaseId}`);
  const trialSourceId = trial.data_sources?.[0]?.id;
  const title = (trial.title ?? []).map(t => t.plain_text).join('');
  if (trial.data_sources?.length !== 1 || trialSourceId === dataSourceId || title !== TRIAL_TITLE) throw Error(`${trialDatabaseId} is not the single-source "${TRIAL_TITLE}" database ("${title}")`);
  const rows = await queryAll(trialSourceId);
  const versions = list => new Map(list.map(r => [`${r.id}:${plain(r.properties['Library ID'])}`, r.last_edited_time ?? null]));
  const startVersions = versions(rows);
  const ids = rows.map(r => assertLibraryId(plain(r.properties['Library ID'])));
  if (new Set(ids).size !== ids.length || ids.length !== expect) throw Error(`Expected ${expect} unique ads in the trial, found ${ids.length} rows and ${new Set(ids).size} unique IDs`);

  const destination = async () => new Map((await queryAll(dataSourceId)).map(p => [plain(p.properties['Library ID']), { id: p.id, video: hostedMedia(p.properties.Video, 'mp4'), poster: hostedMedia(p.properties.Poster, 'jpg') }]));
  const have = await destination();
  const today = new Date().toISOString().slice(0, 10);
  const result = { moved: 0, repaired: 0, skipped: 0, failed: [] };
  for (const row of rows) {
    const p = row.properties;
    const libraryId = plain(p['Library ID']);
    const found = have.get(libraryId);
    const files = {};
    for (const [property, needed] of [['Video', !found?.video], ['Poster', !found?.poster]]) {
      if (!needed) continue;
      if (!trialFile(p[property], property === 'Video' ? 'mp4' : 'jpg')) {
        if (property === 'Video') result.failed.push(`${libraryId} Video: the trial row has no Notion-hosted MP4`);
        else if ((p.Poster?.files ?? []).some(f => f.type === 'file')) result.failed.push(`${libraryId} Poster: the trial poster is not a .jpg, so it was not copied`);
        continue;
      }
      try { const copied = await copyFile(property, p[property], libraryId, fetchFile); files[property] = fileProperty(copied.id, `${libraryId}.${copied.ext}`); }
      catch (error) { result.failed.push(`${libraryId} ${property}: ${error.message}`); }
    }
    if (found) {
      if (Object.keys(files).length) { await api(`pages/${found.id}`, 'PATCH', { properties: { ...files, ...(files.Video ? { 'MP4 not attached': { checkbox: false } } : {}) } }); result.repaired++; } else result.skipped++;
      continue;
    }
    const trialNotes = plain(p.Notes);
    const properties = {
      'Library ID': { title: text(libraryId) }, Studio: { rich_text: text(plain(p.Studio)) }, Package: { rich_text: text(plain(p.Package)) },
      'Ad Library link': { url: p['Ad Library link']?.url ?? null }, 'Video link': { url: p['Video URL']?.url ?? null },
      'Start date': { date: p.Started?.date ? { start: p.Started.date.start } : null }, 'Last seen': { date: p['Last seen']?.date ? { start: p['Last seen'].date.start } : { start: today } },
      'Days running': { number: num(p['Days running']) }, Copies: { number: num(p.Copies) }, Headline: { rich_text: text(plain(p.Headline)) },
      Length: { rich_text: text(plain(p.Length)) }, Source: { select: { name: SOURCE_NAMES.meta } }, Status: { select: { name: 'Active' } }, 'On video home': { checkbox: false },
      Notes: { rich_text: text(`${trialNotes ? `${trialNotes}\n` : ''}Moved from the trial database. Competitor app: ${plain(p['Competitor app'])}`) },
      'MP4 not attached': { checkbox: !files.Video }, ...files
    };
    await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    result.moved++;
    log(`${libraryId}: moved${files.Video ? '' : ' WITHOUT MP4'}`);
  }
  // The trial is archived only after the destination is read back and holds every trial ad with its MP4.
  const after = await destination();
  for (const id of ids) if (!after.get(id)?.video) result.failed.push(`${id}: not in the team database with an MP4`);
  // The trial must still be the same set of ads, so nothing added or changed while copying is trashed unseen.
  const nowVersions = versions(await queryAll(trialSourceId));
  if (nowVersions.size !== startVersions.size || [...startVersions].some(([key, edited]) => nowVersions.get(key) !== edited)) result.failed.push('the trial changed while it was being copied');
  result.archived = result.failed.length === 0;
  // The shared "trial ads moved in" fact is written first: a trashed trial cannot be migrated again to set it later.
  if (result.archived) await beforeArchive();
  if (result.archived) await api(`databases/${trialDatabaseId}`, 'PATCH', { in_trash: true });
  return result;
}
