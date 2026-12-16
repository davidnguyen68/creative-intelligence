// A local stand-in for the Notion API: it keeps pages and file uploads in memory and records every request,
// so tests assert what the collector wrote, never what the stand-in was told to return.
import { createServer } from 'node:http';

export async function startFake({ refuseLinks = false, refuseUploads = false } = {}) {
  const state = { pages: [], uploads: new Map(), requests: [], views: [], databases: [], nextId: 1 };
  const id = () => `id-${state.nextId++}`;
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
      const upload = { id: id(), status: body.mode === 'external_url' ? 'uploaded' : 'pending', mode: body.mode ?? 'single_part', parts: [], filename: body.filename, number_of_parts: body.number_of_parts };
      state.uploads.set(upload.id, upload); return send(200, upload);
    }
    if (req.method === 'POST' && (m = path.match(/^file_uploads\/([^/]+)\/send$/))) {
      if (refuseUploads) return send(500, { message: 'upload refused' });
      const u = state.uploads.get(m[1]); u.parts.push(raw.length); if (u.mode === 'single_part') u.status = 'uploaded'; return send(200, u);
    }
    if (req.method === 'POST' && (m = path.match(/^file_uploads\/([^/]+)\/complete$/))) { const u = state.uploads.get(m[1]); u.status = 'uploaded'; return send(200, u); }
    if (req.method === 'GET' && (m = path.match(/^file_uploads\/([^/]+)$/))) return send(200, state.uploads.get(m[1]));
    if (req.method === 'POST' && (m = path.match(/^data_sources\/([^/]+)\/query$/))) return send(200, { results: state.pages.filter(p => p.parent.data_source_id === m[1]), has_more: false });
    if (req.method === 'POST' && path === 'pages') {
      const page = { id: id(), parent: body.parent, properties: Object.fromEntries(Object.entries(body.properties).map(([k, v]) => [k, v.title ? { title: v.title.map(t => ({ plain_text: t.text.content })) } : v.rich_text ? { rich_text: v.rich_text.map(t => ({ plain_text: t.text.content })) } : v])), raw: body.properties };
      state.pages.push(page); return send(200, page);
    }
    if (req.method === 'PATCH' && (m = path.match(/^pages\/([^/]+)$/))) {
      const page = state.pages.find(p => p.id === m[1]); Object.assign(page.raw, body.properties);
      for (const [k, v] of Object.entries(body.properties)) page.properties[k] = v.rich_text ? { rich_text: v.rich_text.map(t => ({ plain_text: t.text.content })) } : v;
      return send(200, page);
    }
    if (req.method === 'POST' && path === 'databases') {
      const db = { id: id(), url: 'https://notion.test/db', data_sources: [{ id: id() }], properties: body.initial_data_source.properties, title: body.title };
      state.databases.push(db); return send(200, db);
    }
    if (req.method === 'GET' && path.startsWith('views?database_id=')) return send(200, { results: [{ id: 'default-view' }] });
    if (req.method === 'PATCH' && path.startsWith('views/')) { state.views.push({ patch: path, ...body }); return send(200, {}); }
    if (req.method === 'POST' && path === 'views') { state.views.push(body); return send(200, { id: id() }); }
    send(404, { message: `unhandled ${req.method} ${path}` });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.NOTION_API_BASE = `http://127.0.0.1:${server.address().port}/v1`;
  process.env.NOTION_TOKEN = 'test-token';
  return { state, close: () => new Promise(resolve => server.close(resolve)) };
}
