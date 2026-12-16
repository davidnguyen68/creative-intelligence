// Where media may come from and how it reaches disk. Ad media is served from Meta's CDN and trial files from
// Notion's own file hosting; anything else, over any redirect, is refused so no private address is fetched.
import { writeFile } from 'node:fs/promises';

export const AD_MEDIA_HOSTS = ['.fbcdn.net', '.cdninstagram.com'];
export const NOTION_FILE_HOSTS = ['.amazonaws.com', '.notion.so', '.notionusercontent.com'];
const MAX_BYTES = 1024 ** 3;

export function assertMediaUrl(url, hosts) {
  let u;
  try { u = new URL(url); } catch { throw Error('Media link is not a URL'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !hosts.some(h => u.hostname.endsWith(h))) throw Error(`Media link refused: ${u.hostname}`);
  return u.toString();
}

export const assertLibraryId = id => {
  if (!/^\d{8,25}$/.test(String(id))) throw Error(`Not a Library ID: ${String(id).slice(0, 40)}`);
  return String(id);
};

// Follows at most three redirects, checking every hop, and writes to the exact path given.
export async function download(url, path, hosts, fetchImpl = fetch) {
  let next = assertMediaUrl(url, hosts);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetchImpl(next, { redirect: 'manual' });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) { next = assertMediaUrl(new URL(response.headers.get('location'), next).toString(), hosts); continue; }
    if (!response.ok) throw Error(`media link answered ${response.status}`);
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) throw Error('media file is too large');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw Error('media file is too large');
    await writeFile(path, bytes);
    return bytes.length;
  }
  throw Error('too many redirects');
}
