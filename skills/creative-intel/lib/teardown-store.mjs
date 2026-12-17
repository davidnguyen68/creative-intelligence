// Reads the ads waiting for analysis from the Competitor ads board and writes teardown text back; Notion only, no media.
import { api, queryAll, plain } from './notion.mjs';
import { readGeneratedSection, replaceGeneratedSection } from './generated-section.mjs';
import { TEARDOWN_PROPERTIES, notionProperties } from './teardown.mjs';
import { videoSource } from './ads.mjs';

// Boards made by an earlier release lack the eight teardown columns; they are added once and never removed.
export async function ensureTeardownFields(dataSourceId) {
  const source = await api(`data_sources/${dataSourceId}`);
  const missing = Object.fromEntries(Object.entries(TEARDOWN_PROPERTIES).filter(([name]) => !source.properties?.[name]));
  if (Object.keys(missing).length) await api(`data_sources/${dataSourceId}`, 'PATCH', { properties: missing });
  return Object.keys(missing);
}

export async function adRows(dataSourceId) {
  return (await queryAll(dataSourceId)).map(page => {
    const p = page.properties;
    const video = (p.Video?.files ?? []).find(f => f.type === 'file' && f.name?.toLowerCase().endsWith('.mp4'));
    const libraryId = plain(p['Library ID']);
    return {
      pageId: page.id, libraryId, video: p.Format?.select?.name && p.Format.select.name !== 'Video' ? null : videoSource({ libraryId, mp4: video?.file?.url, videoLink: p['Video link']?.url }), studio: plain(p.Studio), length: plain(p.Length), daysRunning: p['Days running']?.number ?? null,
      copies: p.Copies?.number ?? null, send: Boolean(p['Send to analysis']?.checkbox), videoUrl: video?.file?.url ?? null, torn: Boolean(plain(p.Hook)), adLink: p['Ad Library link']?.url ?? null
    };
  });
}

export const writeTeardown = (pageId, td) => api(`pages/${pageId}`, 'PATCH', { properties: notionProperties(td) });

const children = async id => {
  const out = []; let cursor;
  do { const r = await api(`blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`); out.push(...r.results); cursor = r.has_more ? r.next_cursor : null; } while (cursor);
  return out;
};

// The first regeneration replaces legacy content; later runs replace only the marked section.
export async function upsertPatternsPage(hubId, app, blocks) {
  const title = `Patterns: ${app}`;
  const existing = (await children(hubId)).find(b => b.type === 'child_page' && b.child_page?.title === title);
  const page = existing ? null : await api('pages', 'POST', { parent: { type: 'page_id', page_id: hubId }, properties: { title: { title: [{ text: { content: title } }] } } });
  const id = existing?.id ?? page.id;
  await replaceGeneratedSection(id, blocks);
  return { id, url: existing ? (await api(`pages/${id}`)).url : page.url, created: !existing };
}

export async function readPatternsPage(hubId, app) {
  const page = (await children(hubId)).find(b => b.type === 'child_page' && b.child_page?.title === `Patterns: ${app}`);
  return page ? readGeneratedSection(page.id) : null;
}
