// Moves the personal-workspace trial database into the team Competitor ads database, then archives the trial.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, text, plain, queryAll, uploadFile, fileProperty } from './notion.mjs';

const num = p => p?.number ?? null;

export async function migrateTrial({ trialDatabaseId, dataSourceId, log = () => {} }) {
  const trial = await api(`databases/${trialDatabaseId}`);
  const trialSourceId = trial.data_sources?.[0]?.id;
  if (!trialSourceId) throw Error('The trial database has no data source');
  const have = new Set((await queryAll(dataSourceId)).map(p => plain(p.properties['Library ID'])));
  const rows = await queryAll(trialSourceId);
  const today = new Date().toISOString().slice(0, 10);
  const result = { moved: 0, skipped: 0, failed: [] };
  for (const row of rows) {
    const p = row.properties;
    const libraryId = plain(p['Library ID']);
    if (have.has(libraryId)) { result.skipped++; continue; }
    const properties = {
      'Library ID': { title: text(libraryId) }, Studio: { rich_text: text(plain(p.Studio)) }, Package: { rich_text: text(plain(p.Package)) },
      'Ad Library link': { url: p['Ad Library link']?.url ?? null }, 'Video link': { url: p['Video URL']?.url ?? null },
      'Start date': { date: p.Started?.date ? { start: p.Started.date.start } : null }, 'Last seen': { date: p['Last seen']?.date ? { start: p['Last seen'].date.start } : { start: today } },
      'Days running': { number: num(p['Days running']) }, Copies: { number: num(p.Copies) }, Headline: { rich_text: text(plain(p.Headline)) },
      Length: { rich_text: text(plain(p.Length)) }, Status: { select: { name: 'Active' } }, 'On video home': { checkbox: false },
      Notes: { rich_text: text(`Moved from the trial database. Competitor app: ${plain(p['Competitor app'])}`) }
    };
    let missing = true;
    for (const [property, ext] of [['Video', 'mp4'], ['Poster', 'jpg']]) {
      const file = (p[property]?.files ?? [])[0];
      const url = file?.file?.url ?? file?.external?.url;
      if (!url) continue;
      // The trial's files are hosted by Notion with short-lived links: fetched here, uploaded, and deleted at once.
      const dir = await mkdtemp(join(tmpdir(), 'ci-trial-'));
      try {
        const response = await fetch(url);
        if (!response.ok) throw Error(`download answered ${response.status}`);
        const path = join(dir, `${libraryId}.${ext}`);
        await writeFile(path, Buffer.from(await response.arrayBuffer()));
        const id = await uploadFile(path, `${libraryId}.${ext}`, ext === 'mp4' ? 'video/mp4' : 'image/jpeg');
        properties[property] = fileProperty(id, `${libraryId}.${ext}`);
        if (property === 'Video') missing = false;
      } catch (error) { result.failed.push(`${libraryId} ${property}: ${error.message}`); }
      finally { await rm(dir, { recursive: true, force: true }); }
    }
    properties['MP4 not attached'] = { checkbox: missing };
    await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    result.moved++;
    log(`${libraryId}: moved${missing ? ' WITHOUT MP4' : ''}`);
  }
  // Archiving is reversible in Notion's trash; it happens only when every row and file arrived.
  if (!result.failed.length) { await api(`databases/${trialDatabaseId}`, 'PATCH', { in_trash: true }); result.archived = true; }
  else result.archived = false;
  return result;
}
