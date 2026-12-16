import { api } from './notion.mjs';

const MARKER = 'Creative intel: generated content';

async function children(id) {
  const blocks = []; let cursor;
  do {
    const result = await api(`blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    blocks.push(...result.results);
    cursor = result.has_more ? result.next_cursor : null;
    if (result.has_more && !cursor) throw Error('Notion omitted the next page cursor');
  } while (cursor);
  return blocks;
}

export async function replaceGeneratedSection(pageId, blocks) {
  const existing = (await children(pageId)).filter(block => block.type === 'toggle' && (block.toggle?.rich_text ?? []).map(t => t.plain_text ?? t.text?.content ?? '').join('') === MARKER);
  const created = await api(`blocks/${pageId}/children`, 'PATCH', { children: [{ object: 'block', type: 'toggle', toggle: { rich_text: [{ text: { content: MARKER } }] } }] });
  const id = created.results?.[0]?.id;
  if (!id) throw Error('Notion did not return the generated section');
  for (let i = 0; i < blocks.length; i += 100) await api(`blocks/${id}/children`, 'PATCH', { children: blocks.slice(i, i + 100) });
  for (const block of existing) await api(`blocks/${block.id}`, 'DELETE');
}
