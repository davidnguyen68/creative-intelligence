// Reads the studio's Creative videos lists (one database per year, held on a page per app). Read-only: nothing here writes.
import { api, queryAll, plain } from './notion.mjs';

const blocksOf = async id => {
  const out = []; let cursor;
  do { const r = await api(`blocks/${encodeURIComponent(id)}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`); out.push(...r.results); cursor = r.has_more ? r.next_cursor : null; } while (cursor);
  return out;
};

// An id may name one list (a database) or the page that holds a list per year; both resolve to data sources.
async function dataSourcesOf(id) {
  let db = null;
  try { db = await api(`databases/${encodeURIComponent(id)}`); }
  catch (error) { if (error.status !== 404 && error.status !== 400) throw error; }
  const databases = db ? [db] : await Promise.all((await blocksOf(id)).filter(b => b.type === 'child_database').map(b => api(`databases/${encodeURIComponent(b.id)}`)));
  return databases.flatMap(d => (d.data_sources ?? []).map(ds => ({ id: ds.id, list: (d.title ?? []).map(t => t.plain_text).join('') || ds.name || '' })));
}

// A link in a rich-text cell lives in the item's href, while its plain text is just the word "Link".
const linksOf = property => {
  if (property?.url) return [property.url];
  return (property?.rich_text ?? []).flatMap(t => [t.href, t.text?.link?.url, t.plain_text]).filter(Boolean);
};
const namesOf = property => property?.multi_select ? property.multi_select.map(o => o.name).join(', ') : property?.select?.name ?? '';
const byName = (properties, name) => Object.entries(properties).find(([key]) => key.toLowerCase() === name)?.[1];

export async function readCreativeLists(ids) {
  if (!Array.isArray(ids) || !ids.length) throw Error('Set creative_lists for this app in the settings: the Creative videos page or list ids');
  const rows = [];
  for (const id of ids) for (const source of await dataSourcesOf(id)) {
    for (const page of await queryAll(source.id)) {
      const p = page.properties ?? {};
      const title = Object.values(p).find(v => v.title)?.title;
      rows.push({ title: (title ?? []).map(t => t.plain_text).join(''), links: linksOf(byName(p, 'youtube')), concept: namesOf(byName(p, 'concept')), rating: namesOf(byName(p, 'rating')), list: source.list });
    }
  }
  return rows;
}

export { plain };
