// Where media may come from and how it reaches disk. Ad media is served from Meta's CDN and trial files from
// Notion's own file storage; anything else, over any redirect, is refused so no private address is fetched.
// A host starting with "." matches its subdomains; any other entry must match exactly.
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const AD_MEDIA_HOSTS = ['.fbcdn.net', '.cdninstagram.com'];
export const NOTION_FILE_HOSTS = ['prod-files-secure.s3.us-west-2.amazonaws.com', 'file.notion.so'];
// Our own videos are read from their public YouTube page, never from a link a list row spells out in full.
export const YOUTUBE_HOSTS = ['www.youtube.com'];
export const MAX_BYTES = 1024 ** 3;

export function assertMediaUrl(url, hosts) {
  let u;
  try { u = new URL(url); } catch { throw Error('Media link is not a URL'); }
  const allowed = hosts.some(h => h.startsWith('.') ? u.hostname.endsWith(h) : u.hostname === h);
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !allowed) throw Error(`Media link refused: ${u.hostname}`);
  return u.toString();
}

export const assertLibraryId = id => {
  if (!/^\d{8,25}$/.test(String(id))) throw Error(`Not a Library ID: ${String(id).slice(0, 40)}`);
  return String(id);
};

// Follows at most three redirects, checking every hop, and streams to the exact path given, stopping as soon as
// the body passes the byte limit rather than after buffering it.
export async function download(url, path, hosts, fetchImpl = fetch, maxBytes = MAX_BYTES) {
  let next = assertMediaUrl(url, hosts);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetchImpl(next, { redirect: 'manual' });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) { next = assertMediaUrl(new URL(response.headers.get('location'), next).toString(), hosts); continue; }
    if (!response.ok || !response.body) throw Error(`media link answered ${response.status}`);
    if (Number(response.headers.get('content-length') ?? 0) > maxBytes) throw Error('media file is too large');
    let bytes = 0;
    const counter = async function* (source) { for await (const chunk of source) { bytes += chunk.length; if (bytes > maxBytes) throw Error('media file is too large'); yield chunk; } };
    await pipeline(Readable.fromWeb(response.body), counter, createWriteStream(path));
    return bytes;
  }
  throw Error('too many redirects');
}
