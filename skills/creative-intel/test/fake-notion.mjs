// A local stand-in for the Notion API: it keeps pages, databases, views and file uploads in memory and records
// every request, so tests assert what the collector wrote, never what the stand-in was told to return.
import { createServer } from 'node:http';

export async function startFake({ refuseLinks = false, refuseUploads = false, shortBy = 0, dropVideo = false } = {}) {
  const state = { pages: [], hubs: [], uploads: new Map(), requests: [], views: [], databases: [], sources: new Map(), blocks: new Map(), nextId: 1 };
  const id = () => `id-${state.nextId++}`;
  const richRead = v => v.title ? { title: v.title.map(t => ({ plain_text: t.text.content })) } : v.rich_text ? { rich_text: v.rich_text.map(t => ({ plain_text: t.text.content })) } : v;
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const type = req.headers['content-type'] ?? '';
    const body = type.includes('json') && raw.length ? JSON.parse(raw) : null;
    const path = req.url.replace(/^\/v1\//, '');
    state.requests.push({ method: req.method, path, body, size: raw.length, type });
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    let m;
    if (req.method === 'POST' && path === 'file_uploads') {
      if (body.mode === 'external_url' && refuseLinks) return send(400, { code: 'validation_error', message: 'link refused' });
      const upload = { id: id(), status: body.mode === 'external_url' ? 'uploaded' : 'pending', mode: body.mode ?? 'single_part', parts: [], filename: body.filename, number_of_parts: body.number_of_parts, content_length: 0 };
      state.uploads.set(upload.id, upload); return send(200, upload);
    }
    if (req.method === 'POST' && (m = path.match(/^file_uploads\/([^/]+)\/send$/))) {
      if (refuseUploads) return send(500, { message: 'upload refused' });
      // The multipart body is the file bytes plus a few hundred bytes of form framing; the framing is measured off.
      const text = raw.toString('latin1'); const start = text.indexOf('\r\n\r\n', text.indexOf('name="file"')) + 4;
      const end = text.indexOf('\r\n--', start);
      const u = state.uploads.get(m[1]); u.parts.push(end - start); u.content_length += end - start;
      if (u.mode === 'single_part') u.status = 'uploaded'; return send(200, u);
    }
    if (req.method === 'POST' && (m = path.match(/^file_uploads\/([^/]+)\/complete$/))) { const u = state.uploads.get(m[1]); u.status = 'uploaded'; return send(200, u); }
    if (req.method === 'GET' && (m = path.match(/^file_uploads\/([^/]+)$/))) { const u = state.uploads.get(m[1]); return send(200, { ...u, content_length: u.content_length - shortBy }); }
    if (req.method === 'POST' && (m = path.match(/^data_sources\/([^/]+)\/query$/))) return send(200, { results: state.pages.filter(p => p.parent.data_source_id === m[1]), has_more: false });
    if (req.method === 'POST' && (m = path.match(/^databases\/([^/]+)\/query$/))) return send(200, { results: state.pages.filter(p => p.parent.database_id === m[1]), has_more: false });
    // Search answers only with pages the integration reaches, by title, as Notion's does.
    if (req.method === 'POST' && path === 'search') return send(200, { results: state.hubs.filter(h => h.title.includes(body.query)).map(h => ({ object: 'page', id: h.id, url: h.url, in_trash: false, parent: h.parent, properties: { title: { id: 'title', type: 'title', title: [{ plain_text: h.title }] } } })), has_more: false });
    if (req.method === 'POST' && path === 'pages') {
      if (body.parent.type === 'page_id' || body.parent.page_id) { const hub = { id: id(), url: 'https://notion.test/hub', parent: body.parent, title: body.properties.title.title[0].text.content }; state.hubs.push(hub); state.blocks.set(hub.id, (body.children ?? []).map(b => ({ ...b, id: id() }))); return send(200, hub); }
      const page = { id: id(), url: `https://notion.test/${state.nextId}`, last_edited_by: { id: 'bot' }, last_edited_time: `t${state.nextId}`, parent: body.parent, properties: Object.fromEntries(Object.entries(body.properties).map(([k, v]) => [k, richRead(v)])), raw: body.properties };
      if (dropVideo) { delete page.properties.Video; delete page.raw.Video; }
      state.pages.push(page); if (body.children) state.blocks.set(page.id, body.children.map(b => ({ ...b, id: id() }))); return send(200, page);
    }
    if (req.method === 'PATCH' && (m = path.match(/^pages\/([^/]+)$/))) {
      const page = state.pages.find(p => p.id === m[1]);
      for (const [k, v] of Object.entries(body.properties)) { page.raw[k] = v; page.properties[k] = richRead(v); }
      return send(200, page);
    }
    if (req.method === 'GET' && (m = path.match(/^pages\/([^/]+)$/))) return send(200, state.hubs.find(h => h.id === m[1]) ?? state.pages.find(p => p.id === m[1]) ?? {});
    if (req.method === 'GET' && path === 'users/me') return send(200, { id: 'bot', type: 'bot' });
    if (req.method === 'GET' && (m = path.match(/^blocks\/([^/?]+)\/children/))) {
      const pages = state.hubs.filter(h => h.parent.page_id === m[1]).map(h => ({ id: h.id, type: 'child_page', child_page: { title: h.title } }));
      const dbs = state.databases.filter(d => d.parent.page_id === m[1]).map(d => ({ id: d.id, type: 'child_database', child_database: { title: d.title[0].plain_text } }));
      return send(200, { results: [...pages, ...dbs, ...(state.blocks.get(m[1]) ?? [])], has_more: false });
    }
    if (req.method === 'PATCH' && (m = path.match(/^blocks\/([^/]+)\/children$/))) { const list = state.blocks.get(m[1]) ?? []; const added = body.children.map(b => ({ ...b, id: id() })); if (body.after) list.splice(list.findIndex(b => b.id === body.after) + 1, 0, ...added); else list.push(...added); state.blocks.set(m[1], list); return send(200, { results: added }); }
    if (req.method === 'DELETE' && (m = path.match(/^blocks\/([^/]+)$/))) { for (const [k, list] of state.blocks) state.blocks.set(k, list.filter(b => b.id !== m[1])); return send(200, {}); }
    if (req.method === 'GET' && (m = path.match(/^data_sources\/([^/]+)$/))) return send(200, { id: m[1], properties: state.sources.get(m[1]) ?? {} });
    if (req.method === 'PATCH' && (m = path.match(/^data_sources\/([^/]+)$/))) { state.sources.set(m[1], { ...(state.sources.get(m[1]) ?? {}), ...body.properties }); return send(200, {}); }
    if (req.method === 'POST' && path === 'databases') {
      const db = { id: id(), parent: body.parent, url: 'https://notion.test/db', data_sources: [{ id: id() }], properties: body.initial_data_source.properties, title: body.title.map(t => ({ plain_text: t.text.content })) };
      state.databases.push(db); state.views.push({ id: id(), database_id: db.id, name: 'Default view' }); return send(200, db);
    }
    if (req.method === 'GET' && (m = path.match(/^databases\/([^/]+)$/))) { const d = state.databases.find(x => x.id === m[1]); return d ? send(200, d) : send(404, { message: 'no database' }); }
    if (req.method === 'PATCH' && (m = path.match(/^databases\/([^/]+)$/))) { const d = state.databases.find(x => x.id === m[1]); if (body.in_trash !== undefined) d.in_trash = body.in_trash; if (body.description) d.description = body.description.map(t => ({ plain_text: t.text.content })); return send(200, {}); }
    if (req.method === 'GET' && (m = path.match(/^views\?database_id=(.+)$/))) return send(200, { results: state.views.filter(v => v.database_id === m[1]).map(v => ({ id: v.id })) });
    if (req.method === 'GET' && (m = path.match(/^views\/([^/]+)$/))) return send(200, state.views.find(v => v.id === m[1]));
    if (req.method === 'PATCH' && (m = path.match(/^views\/([^/]+)$/))) { Object.assign(state.views.find(v => v.id === m[1]), body); return send(200, {}); }
    if (req.method === 'POST' && path === 'views') { state.views.push({ id: id(), ...body }); return send(200, { id: id() }); }
    send(404, { message: `unhandled ${req.method} ${path}` });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.NOTION_API_BASE = `http://127.0.0.1:${server.address().port}/v1`;
  process.env.NOTION_TOKEN = 'test-token';
  return { state, close: () => new Promise(resolve => server.close(resolve)) };
}
