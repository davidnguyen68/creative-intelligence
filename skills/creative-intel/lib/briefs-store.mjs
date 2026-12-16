// The Ad briefs database on an app's hub and the briefs kept in projects/<app>/briefs/. Notion text and local text only.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { api, queryAll, plain } from './notion.mjs';
import { briefsSchema, briefBlocks, briefDigest, briefProperties, renderBrief } from './briefs.mjs';

const children = async id => {
  const out = []; let cursor;
  do { const r = await api(`blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`); out.push(...r.results); cursor = r.has_more ? r.next_cursor : null; } while (cursor);
  return out;
};

// Hubs made by an earlier release have no Ad briefs database; it is added once, under the hub, and reused afterwards.
export async function ensureBriefsDatabase({ hubId, adsDataSourceId }) {
  const found = (await children(hubId)).find(k => k.type === 'child_database' && k.child_database?.title === 'Ad briefs');
  if (found) { const db = await api(`databases/${found.id}`); return { id: db.id, dataSourceId: db.data_sources?.[0]?.id, url: db.url }; }
  const db = await api('databases', 'POST', { parent: { type: 'page_id', page_id: hubId }, title: [{ text: { content: 'Ad briefs' } }], initial_data_source: { properties: briefsSchema(adsDataSourceId) } });
  const dataSourceId = db.data_sources?.[0]?.id;
  if (!dataSourceId) throw Error('Notion returned no data source for Ad briefs');
  return { id: db.id, dataSourceId, url: db.url };
}

export async function briefRows(dataSourceId) {
  return (await queryAll(dataSourceId)).map(page => {
    const p = page.properties;
    return { id: page.id, title: plain(p.Name), status: p.Status?.select?.name ?? null, version: plain(p.Version), file: plain(p['Brief file']), url: page.url };
  });
}

export async function writeBriefRow({ dataSourceId, existingId, brief, refPageIds, patternsPage, file }) {
  const properties = briefProperties(brief, { refPageIds, patternsPage, file });
  const blocks = briefBlocks(brief, { patternsPage });
  if (!existingId) {
    const page = await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties, children: blocks });
    return { id: page.id, url: page.url, created: true };
  }
  await api(`pages/${existingId}`, 'PATCH', { properties });
  for (const b of await children(existingId)) await api(`blocks/${b.id}`, 'DELETE');
  await api(`blocks/${existingId}/children`, 'PATCH', { children: blocks });
  return { id: existingId, url: (await api(`pages/${existingId}`)).url, created: false };
}

export const setBriefStatus = (pageId, status) => api(`pages/${pageId}`, 'PATCH', { properties: { Status: { select: { name: status } } } });

export const briefsDir = projectDir => join(projectDir, 'briefs');
export async function readBriefs(projectDir) {
  const dir = briefsDir(projectDir);
  const out = [];
  for (const name of (await readdir(dir).catch(() => [])).filter(n => n.endsWith('.json') && n !== 'index.json').sort()) out.push(JSON.parse(await readFile(join(dir, name), 'utf8')));
  return out;
}

// brief.json holds the brief, its row and the version the team approved against; the markdown is the readable copy, and
// index.json maps every variant name to its brief so phase 5 can join results on the name.
export async function writeBriefFiles(projectDir, record, { patternsPage, status }) {
  const dir = briefsDir(projectDir); await mkdir(dir, { recursive: true });
  const brief = { ...record.brief, status };
  await writeFile(join(dir, `${record.slug}.json`), JSON.stringify({ ...record, brief, version: briefDigest(brief) }, null, 2) + '\n');
  await writeFile(join(dir, `${record.slug}.md`), renderBrief(brief, { patternsPage }));
  const all = await readBriefs(projectDir);
  const index = all.flatMap(r => r.brief.variants.map(v => ({ variant_name: v.name, brief: r.brief.title, brief_file: `${r.slug}.md`, change: v.change, value: v.value, length_seconds: v.length_seconds, lead_ratio: v.lead_ratio, status: r.brief.status })));
  await writeFile(join(dir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
}
