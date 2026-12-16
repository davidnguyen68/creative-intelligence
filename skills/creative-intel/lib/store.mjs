// Writes collected ads to the Competitor ads database, one row per Library ID, and attaches each MP4 and poster.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, text, plain, queryAll, attachFromUrl, uploadFile, fileProperty } from './notion.mjs';
import { topForAnalysis } from './ads.mjs';
import { AD_MEDIA_HOSTS, assertMediaUrl, assertLibraryId, download } from './media.mjs';

const link = (content, url) => url ? [{ text: { content: content.slice(0, 1900), link: { url } } }] : text(content);
const date = value => ({ date: value ? { start: value } : null });

// Notion fetches the file from its link first. If it refuses, the file goes through a private temp folder under a
// fixed name and is uploaded; the folder is deleted whatever the outcome.
export async function attachMedia({ url, filename, contentType, fetchFile = download }) {
  let linkError;
  try { return { id: await attachFromUrl(assertMediaUrl(url, AD_MEDIA_HOSTS), filename, contentType) }; } catch (error) { linkError = error; }
  const dir = await mkdtemp(join(tmpdir(), 'ci-media-'));
  try {
    const path = join(dir, 'file.bin');
    await fetchFile(url, path, AD_MEDIA_HOSTS);
    return { id: await uploadFile(path, filename, contentType) };
  } catch (uploadError) {
    return { error: `Notion refused the link (${linkError.message}); upload failed (${uploadError.message})`.slice(0, 1800) };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const attachVideo = (ad, fetchFile) => attachMedia({ url: ad.videoUrl, filename: `${ad.libraryId}.mp4`, contentType: 'video/mp4', fetchFile });
const attachPoster = (ad, fetchFile) => ad.posterUrl ? attachMedia({ url: ad.posterUrl, filename: `${ad.libraryId}.jpg`, contentType: 'image/jpeg', fetchFile }) : { error: 'no poster link' };

function refreshed(ad, observed) {
  return {
    'Ad Library link': { url: ad.adLibraryLink }, 'Video link': { url: ad.videoUrl },
    'Last seen': date(observed), 'Days running': { number: ad.daysRunning }, Copies: { number: ad.copies },
    Platforms: { multi_select: (ad.platforms ?? []).map(name => ({ name })) },
    Status: { select: { name: 'Active' } },
    ...(ad.euReach != null ? { 'EU reach': { number: ad.euReach } } : {})
  };
}

// Before anyone has chosen, the ten longest-running ads are ticked for analysis, whatever wrote the rows.
// Once any row is ticked the selection belongs to the team and is left alone.
export async function applyDefaultSelection(dataSourceId) {
  const rows = (await queryAll(dataSourceId)).map(p => ({
    pageId: p.id, libraryId: plain(p.properties['Library ID']), daysRunning: p.properties['Days running']?.number ?? null,
    copies: p.properties.Copies?.number ?? 1, send: p.properties['Send to analysis']?.checkbox === true
  }));
  if (rows.some(r => r.send)) return 0;
  const top = topForAnalysis(rows, 10);
  for (const r of rows.filter(r => top.has(r.libraryId))) await api(`pages/${r.pageId}`, 'PATCH', { properties: { 'Send to analysis': { checkbox: true } } });
  return top.size;
}

// Reruns never delete: a row whose ad has left the Library keeps its row and its old Last seen date.
// `observed` is the day the ads were read, not the day they are stored, and never moves Last seen backwards.
export async function storeAds({ ads, dataSourceId, appRows = new Map(), observed = new Date().toISOString().slice(0, 10), log = () => {}, fetchFile }) {
  const unique = new Map();
  for (const ad of ads) { assertLibraryId(ad.libraryId); if (!unique.has(ad.libraryId)) unique.set(ad.libraryId, ad); }
  const existing = new Map((await queryAll(dataSourceId)).map(page => [plain(page.properties['Library ID']), {
    id: page.id, hasVideo: (page.properties.Video?.files ?? []).length > 0, hasPoster: (page.properties.Poster?.files ?? []).length > 0,
    lastSeen: page.properties['Last seen']?.date?.start ?? null, daysRunning: page.properties['Days running']?.number ?? null, copies: page.properties.Copies?.number ?? 1
  }]));
  // Ranking covers old and new ads together; only new rows are ticked here, so people's edits stand.
  const pool = [...existing].map(([libraryId, r]) => ({ libraryId, daysRunning: r.daysRunning, copies: r.copies }));
  for (const ad of unique.values()) if (!existing.has(ad.libraryId)) pool.push(ad);
  const top = topForAnalysis(pool, 10);
  const result = { added: 0, refreshed: 0, stale: 0, attached: 0, flagged: 0, postersMissing: 0 };
  for (const ad of unique.values()) {
    const row = existing.get(ad.libraryId);
    if (row) {
      if (row.lastSeen && row.lastSeen > observed) { result.stale++; log(`${ad.libraryId}: newer data already stored, skipped`); continue; }
      const properties = refreshed(ad, observed);
      if (!row.hasVideo) {
        const video = await attachVideo(ad, fetchFile);
        if (video.id) { properties.Video = fileProperty(video.id, `${ad.libraryId}.mp4`); properties['MP4 not attached'] = { checkbox: false }; properties['MP4 error'] = { rich_text: [] }; result.attached++; }
        else { properties['MP4 not attached'] = { checkbox: true }; properties['MP4 error'] = { rich_text: text(video.error) }; result.flagged++; }
      }
      if (!row.hasPoster) {
        const poster = await attachPoster(ad, fetchFile);
        if (poster.id) properties.Poster = fileProperty(poster.id, `${ad.libraryId}.jpg`); else result.postersMissing++;
      }
      await api(`pages/${row.id}`, 'PATCH', { properties });
      result.refreshed++;
      log(`${ad.libraryId}: refreshed`);
      continue;
    }
    const video = await attachVideo(ad, fetchFile);
    const poster = await attachPoster(ad, fetchFile);
    if (!poster.id) result.postersMissing++;
    const appRow = appRows.get(ad.packageName);
    const properties = {
      ...refreshed(ad, observed),
      'Library ID': { title: text(ad.libraryId) }, Studio: { rich_text: text(ad.studio) }, Package: { rich_text: text(ad.packageName) },
      'Start date': date(ad.started), Page: { rich_text: link(ad.pageName ?? '', ad.pageUrl) }, Headline: { rich_text: text(ad.headline) },
      Length: { rich_text: text(ad.duration) }, 'On video home': { checkbox: false }, 'Send to analysis': { checkbox: top.has(ad.libraryId) },
      'MP4 not attached': { checkbox: !video.id }, 'MP4 error': { rich_text: text(video.error ?? '') },
      ...(appRow ? { 'Competitor app': { relation: [{ id: appRow }] } } : {}),
      ...(video.id ? { Video: fileProperty(video.id, `${ad.libraryId}.mp4`) } : {}),
      ...(poster.id ? { Poster: fileProperty(poster.id, `${ad.libraryId}.jpg`) } : {})
    };
    const page = await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    existing.set(ad.libraryId, { id: page.id });
    result.added++; video.id ? result.attached++ : result.flagged++;
    log(`${ad.libraryId}: row added${video.id ? ' with MP4' : ' WITHOUT MP4'}`);
  }
  await applyDefaultSelection(dataSourceId);
  return result;
}
