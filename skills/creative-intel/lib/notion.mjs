// Notion client for the collector: the official API with the team integration token from the environment.
import { open, stat } from 'node:fs/promises';

const VERSION = '2025-09-03'; // the first version with data sources and the views API
const SINGLE_PART_MAX = 20 * 1024 * 1024;
const PART_SIZE = 10 * 1024 * 1024; // Notion requires multi-part parts of 5-20 MiB, except the last

const base = () => process.env.NOTION_API_BASE || 'https://api.notion.com/v1';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function api(path, method = 'GET', body, { form } = {}) {
  if (!process.env.NOTION_TOKEN) throw Error('NOTION_TOKEN is not set');
  for (let attempt = 0; ; attempt++) {
    const headers = { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': VERSION };
    if (!form) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base()}/${path}`, { method, headers, body: form ?? (body && JSON.stringify(body)) });
    const data = await response.json().catch(() => ({}));
    if (response.status === 429 && attempt < 5) { await sleep(Number(response.headers.get('retry-after') ?? 2) * 1000); continue; }
    if (!response.ok) throw Object.assign(Error(`Notion API ${response.status}: ${data.message || 'request failed'}`), { status: response.status, code: data.code });
    return data;
  }
}

export const text = s => { const chars = Array.from(String(s ?? '')); const out = []; for (let i = 0; i < chars.length; i += 1000) out.push({ text: { content: chars.slice(i, i + 1000).join('') } }); return out; };
export const plain = prop => (prop?.rich_text ?? prop?.title ?? []).map(x => x.plain_text).join('');

async function waitUploaded(id) {
  for (let i = 0; i < 30; i++) {
    const upload = await api(`file_uploads/${id}`);
    if (upload.status === 'uploaded') return id;
    if (upload.status === 'failed' || upload.status === 'expired') throw Error(`File upload ${upload.status}: ${JSON.stringify(upload.file_import_result ?? {}).slice(0, 200)}`);
    await sleep(2000);
  }
  throw Error('File upload did not finish in time');
}

// Notion fetches the file itself from the link. Fails when the link is refused, expired or too large for the plan.
export async function attachFromUrl(url, filename, contentType) {
  const upload = await api('file_uploads', 'POST', { mode: 'external_url', external_url: url, filename, content_type: contentType });
  return waitUploaded(upload.id);
}

async function readExact(handle, length, position) {
  const buffer = Buffer.alloc(length);
  for (let done = 0; done < length;) {
    const { bytesRead } = await handle.read(buffer, done, length - done, position + done);
    if (bytesRead === 0) throw Error('The file ended before all its bytes were read');
    done += bytesRead;
  }
  return buffer;
}

// Uploads a local file: one part up to 20 MiB, multi-part beyond. The caller deletes the file.
// Notion's own byte count is compared with the file's, so a truncated upload is never reported as attached.
export async function uploadFile(path, filename, contentType) {
  const { size } = await stat(path);
  const multi = size > SINGLE_PART_MAX;
  const parts = multi ? Math.ceil(size / PART_SIZE) : 1;
  const upload = await api('file_uploads', 'POST', multi ? { mode: 'multi_part', number_of_parts: parts, filename, content_type: contentType } : { filename, content_type: contentType });
  const handle = await open(path);
  try {
    for (let part = 1; part <= parts; part++) {
      const offset = multi ? (part - 1) * PART_SIZE : 0;
      const buffer = await readExact(handle, multi ? Math.min(PART_SIZE, size - offset) : size, offset);
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: contentType }), filename);
      if (multi) form.append('part_number', String(part));
      await api(`file_uploads/${upload.id}/send`, 'POST', undefined, { form });
    }
  } finally { await handle.close(); }
  if (multi) await api(`file_uploads/${upload.id}/complete`, 'POST', {});
  const done = await api(`file_uploads/${upload.id}`);
  if (done.status !== 'uploaded') throw Error(`File upload ended as ${done.status}`);
  if (done.content_length !== undefined && done.content_length !== size) throw Error(`Notion holds ${done.content_length} of ${size} bytes`);
  return upload.id;
}

export async function queryAll(dataSourceId, filter) {
  const rows = []; let cursor;
  do {
    const result = await api(`data_sources/${dataSourceId}/query`, 'POST', { page_size: 100, ...(filter ? { filter } : {}), ...(cursor ? { start_cursor: cursor } : {}) });
    rows.push(...result.results);
    cursor = result.has_more ? result.next_cursor : null;
    if (result.has_more && !cursor) throw Error('Notion omitted the next page cursor');
  } while (cursor);
  return rows;
}

export const fileProperty = (id, name) => ({ files: [{ type: 'file_upload', file_upload: { id }, name }] });

// A file that Notion itself holds, with the expected extension: an external link or an unrelated attachment
// in the same property does not count as the stored copy.
export const hostedMedia = (property, ext) => (property?.files ?? []).some(f => (f.type === 'file' || f.type === 'file_upload') && f.name?.toLowerCase().endsWith(`.${ext}`));
