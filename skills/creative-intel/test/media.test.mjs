// Intent: only ad media from Meta's CDN and trial files from Notion's file hosting are fetched, over any redirect, and IDs
// are digits before they name anything (review of the collector, media input boundaries).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AD_MEDIA_HOSTS, assertMediaUrl, assertLibraryId, download } from '../lib/media.mjs';

test('Meta CDN links pass and other hosts, schemes and ports are refused', () => {
  assert.ok(assertMediaUrl('https://video.xx.fbcdn.net/v/t42.1790-2/clip.mp4?x=1', AD_MEDIA_HOSTS));
  for (const bad of ['http://video.xx.fbcdn.net/a.mp4', 'https://169.254.169.254/latest', 'https://evil.example/fbcdn.net/a.mp4', 'https://fbcdn.net.evil.example/a.mp4', 'https://video.xx.fbcdn.net:8443/a.mp4', 'https://u:p@video.xx.fbcdn.net/a.mp4', 'file:///etc/passwd', 'not a url'])
    assert.throws(() => assertMediaUrl(bad, AD_MEDIA_HOSTS), /Media link/, bad);
});

test('a redirect to a private address is refused and a redirect inside the CDN is followed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ci-test-'));
  try {
    const hop = (status, location, body = '') => ({ status, ok: status < 300, headers: new Headers(location ? { location } : {}), body: new Response(body).body });
    await assert.rejects(download('https://video.xx.fbcdn.net/a.mp4', join(dir, 'f'), AD_MEDIA_HOSTS, async () => hop(302, 'http://127.0.0.1:9/secret')), /Media link refused/);
    const urls = [];
    const size = await download('https://video.xx.fbcdn.net/a.mp4', join(dir, 'f'), AD_MEDIA_HOSTS, async url => { urls.push(url); return urls.length === 1 ? hop(302, 'https://video-lhr8.xx.fbcdn.net/b.mp4') : hop(200, null, 'abc'); });
    assert.equal(size, 3);
    assert.equal(await readFile(join(dir, 'f'), 'utf8'), 'abc');
    await assert.rejects(download('https://video.xx.fbcdn.net/a.mp4', join(dir, 'g'), AD_MEDIA_HOSTS, async () => hop(200, null, 'abcdef'), 5), /too large/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a Library ID is digits only', () => {
  assert.equal(assertLibraryId('1120217957592147'), '1120217957592147');
  for (const bad of ['../../x', '12', '1120217957592147/../a', '']) assert.throws(() => assertLibraryId(bad), /Not a Library ID/);
});
