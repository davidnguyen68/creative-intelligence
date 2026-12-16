// The Our variants database on an app's hub, the scorecards in projects/<app>/results/ and the wins appended to the
// Patterns page. Notion text and local text only.
import { readFile, writeFile, mkdir, readdir, appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { api, queryAll, plain } from './notion.mjs';
import { variantsSchema, wonBlocks, wonHeading, wonMarkdown } from './review.mjs';

const children = async id => {
  const out = []; let cursor;
  do { const r = await api(`blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`); out.push(...r.results); cursor = r.has_more ? r.next_cursor : null; } while (cursor);
  return out;
};

// An app's first review adds the database under its hub; later reviews reuse it.
export async function ensureVariantsDatabase({ hubId, briefsDataSourceId }) {
  const found = (await children(hubId)).find(k => k.type === 'child_database' && k.child_database?.title === 'Our variants');
  if (found) { const db = await api(`databases/${found.id}`); return { id: db.id, dataSourceId: db.data_sources?.[0]?.id, url: db.url }; }
  const db = await api('databases', 'POST', { parent: { type: 'page_id', page_id: hubId }, title: [{ text: { content: 'Our variants' } }], initial_data_source: { properties: variantsSchema(briefsDataSourceId) } });
  const dataSourceId = db.data_sources?.[0]?.id;
  if (!dataSourceId) throw Error('Notion returned no data source for Our variants');
  return { id: db.id, dataSourceId, url: db.url };
}

export async function variantRows(dataSourceId) {
  return (await queryAll(dataSourceId)).map(page => ({ id: page.id, name: plain(page.properties.Name), url: page.url, status: page.properties.Status?.select?.name ?? null, roas: page.properties['Ad revenue ROAS']?.number ?? null }));
}

export async function writeVariantRow({ dataSourceId, existingId, properties }) {
  if (existingId) { await api(`pages/${existingId}`, 'PATCH', { properties }); return { id: existingId, created: false }; }
  const page = await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
  return { id: page.id, created: true };
}

export const setDecision = (pageId, name) => api(`pages/${pageId}`, 'PATCH', { properties: { Decision: { select: { name } } } });

export const resultsDir = projectDir => join(projectDir, 'results');
// Demo scorecards are kept apart (demo-<week>) so they never become a real week's "previous" or reach Notion.
const stemOf = (week, demo) => demo ? `demo-${week}` : week;
const weekOf = (name, demo) => new RegExp(`^${demo ? 'demo-' : ''}(\\d{4}-\\d{2}-\\d{2})\\.json$`).exec(name)?.[1];

export async function readScorecard(projectDir, weekStart, demo = false) {
  try { return JSON.parse(await readFile(join(resultsDir(projectDir), `${stemOf(weekStart, demo)}.json`), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

// Each variant's latest scored week before `weekStart`, so the week on week comparison needs no extra file.
export async function previousScores(projectDir, weekStart, demo = false) {
  const names = (await readdir(resultsDir(projectDir)).catch(() => [])).map(n => weekOf(n, demo)).filter(w => w && w < weekStart).sort();
  const out = new Map();
  for (const w of names) for (const s of (await readScorecard(projectDir, w, demo)).scores) out.set(s.variant_name, { week: w, verdict: s.verdict, metrics: s.metrics });
  return out;
}

export async function writeScorecard(projectDir, card, markdown, { demo }) {
  const dir = resultsDir(projectDir); await mkdir(dir, { recursive: true });
  const stem = stemOf(card.week_start, demo);
  await writeFile(join(dir, `${stem}.json`), JSON.stringify(card, null, 2) + '\n');
  await writeFile(join(dir, `${stem}.md`), markdown);
  return `projects/${card.app}/results/${stem}.md`;
}

// The wins go under the Patterns page's own text, once per week: a rerun of the same week adds nothing, and a rerun of
// `ci patterns` (which rebuilds the page) restores every week from won.json.
export async function appendWins({ projectDir, pageId, weekStart, wins }) {
  const file = join(resultsDir(projectDir), 'won.json'); await mkdir(resultsDir(projectDir), { recursive: true });
  const kept = await readFile(file, 'utf8').then(JSON.parse, error => { if (error.code === 'ENOENT') return {}; throw error; });
  kept[weekStart] = wins;
  await writeFile(file, JSON.stringify(kept, null, 2) + '\n');
  const heading = wonHeading(weekStart);
  const there = (await children(pageId)).some(b => b.type === 'heading_3' && (b.heading_3?.rich_text ?? []).map(t => t.plain_text ?? t.text?.content).join('') === heading);
  if (!there && wins.length) await api(`blocks/${pageId}/children`, 'PATCH', { children: wonBlocks(weekStart, wins) });
  const md = join(projectDir, 'patterns.md');
  const text = await readFile(md, 'utf8').catch(() => '');
  if (wins.length && !text.includes(`### ${heading}`)) await appendFile(md, wonMarkdown(weekStart, wins));
  return !there && wins.length > 0;
}

// Blocks and markdown for every week already kept, for `ci patterns` to put back after it rebuilds the page.
export async function keptWins(projectDir) {
  const kept = await readFile(join(resultsDir(projectDir), 'won.json'), 'utf8').then(JSON.parse, error => { if (error.code === 'ENOENT') return {}; throw error; });
  const weeks = Object.keys(kept).filter(w => kept[w].length).sort();
  return { blocks: weeks.flatMap(w => wonBlocks(w, kept[w])), markdown: weeks.map(w => wonMarkdown(w, kept[w])).join('') };
}
