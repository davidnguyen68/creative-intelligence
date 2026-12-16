// Loaded with `node --import` in front of bin/ci so the real command runs
// against a Notion workspace kept in a JSON file instead of api.notion.com.
// Responses follow the shapes of the Notion API version bin/ci sends
// (2022-06-28): page objects, the bot user and block-children appends.
// Every request is appended to the log file so a test can see what was sent.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const statePath = process.env.NOTION_STAND_IN_STATE;
const logPath = process.env.NOTION_STAND_IN_LOG;
const plain = items => items.map(item => ({ type: 'text', text: { content: item.text.content, link: null }, annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default' }, plain_text: item.text.content, href: null }));
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = async (url, options = {}) => {
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  const path = new URL(url).pathname.replace(/^\/v1\//, '');
  const method = options.method || 'GET';
  const body = options.body ? JSON.parse(options.body) : undefined;
  appendFileSync(logPath, JSON.stringify({ method, path, body }) + '\n');
  const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2));
  const touch = page => { page.last_edited_by = { object: 'user', id: state.bot.id }; page.last_edited_time = new Date().toISOString(); };
  if (method === 'GET' && path === 'users/me') return reply(200, state.bot);
  let match = path.match(/^pages\/([^/]+)$/);
  if (match) {
    const page = state.pages[decodeURIComponent(match[1])];
    if (!page) return reply(404, { object: 'error', status: 404, code: 'object_not_found', message: 'Could not find page.' });
    if (method === 'PATCH') {
      for (const [name, value] of Object.entries(body.properties)) {
        if ('select' in value) page.properties[name] = { id: page.properties[name].id, type: 'select', select: value.select && { id: `${name}-${value.select.name}`, name: value.select.name, color: 'default' } };
        else if ('rich_text' in value) page.properties[name] = { id: page.properties[name].id, type: 'rich_text', rich_text: plain(value.rich_text) };
      }
      touch(page); save();
    }
    return reply(200, page);
  }
  match = path.match(/^blocks\/([^/]+)\/children$/);
  if (match && method === 'GET') return reply(200, { object: 'list', results: state.blocks[decodeURIComponent(match[1])] || [], next_cursor: null, has_more: false });
  if (match && method === 'PATCH') {
    const id = decodeURIComponent(match[1]);
    const page = state.pages[id];
    if (!page) return reply(404, { object: 'error', status: 404, code: 'object_not_found', message: 'Could not find block.' });
    const results = body.children.map((child, index) => ({ object: 'block', id: `${id}-block-${index}`, type: child.type, [child.type]: { rich_text: plain(child[child.type].rich_text), color: 'default' } }));
    (state.blocks[id] ||= []).push(...results);
    touch(page); save();
    return reply(200, { object: 'list', results, next_cursor: null, has_more: false });
  }
  return reply(400, { object: 'error', status: 400, code: 'invalid_request_url', message: 'Invalid request URL.' });
};
