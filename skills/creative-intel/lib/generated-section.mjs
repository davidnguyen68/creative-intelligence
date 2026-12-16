import { api } from './notion.mjs';

const MARKER = 'Creative intel: generated content';
const NOTE = 'This section is replaced on each run; keep team notes outside it.';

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

export async function readGeneratedSection(pageId) {
  const sections = (await children(pageId)).filter(block => block.type === 'toggle' && (block.toggle?.rich_text ?? []).map(t => t.plain_text ?? t.text?.content ?? '').join('') === MARKER);
  if (sections.length !== 1) return null;
  const blocks = await children(sections[0].id);
  const note = blocks[0];
  if (note?.type !== 'paragraph' || (note.paragraph?.rich_text ?? []).map(t => t.plain_text ?? t.text?.content ?? '').join('') !== NOTE) return null;
  return blocks.slice(1);
}

export async function replaceGeneratedSection(pageId, blocks) {
  const before = await children(pageId);
  const existing = before.filter(block => block.type === 'toggle' && (block.toggle?.rich_text ?? []).map(t => t.plain_text ?? t.text?.content ?? '').join('') === MARKER);
  const created = await api(`blocks/${pageId}/children`, 'PATCH', { ...(existing.length ? { after: existing.at(-1).id } : {}), children: [{ object: 'block', type: 'toggle', toggle: { rich_text: [{ text: { content: MARKER } }] } }] });
  const id = created.results?.[0]?.id;
  if (!id) throw Error('Notion did not return the generated section');
  blocks = [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ text: { content: NOTE } }] } }, ...blocks];
  for (let i = 0; i < blocks.length; i += 100) await api(`blocks/${id}/children`, 'PATCH', { children: blocks.slice(i, i + 100) });
  for (const block of (existing.length ? existing : before)) await api(`blocks/${block.id}`, 'DELETE');
}
