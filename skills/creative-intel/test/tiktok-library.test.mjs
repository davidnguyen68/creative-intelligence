// Intent: CRI-67 reads TikTok Ad Library through TikTok's official Commercial Content API only. The answers below follow
// the shapes on the API's Query Ads, Get Ad Details and Client Access Token pages; no real key or ad is in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { collectTikTok, tiktokApi, searchAds, readTikTokKey, playPackage, parseAnswer, COUNTRIES } from '../lib/tiktok-library.mjs';

const dates = { from: '2026-11-17', to: '2026-12-17' };
const now = new Date('2026-12-20T00:00:00Z');
const answer = (body, status = 200, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const ok = data => answer({ data, error: { code: 'ok' } });
const isToken = url => url.endsWith('/oauth/token/');
const token = () => answer({ access_token: 'clt.made-up', expires_in: 7200, token_type: 'Bearer' });
const row = (id, extra = {}) => ({ ad: { id, first_shown_date: 20261120, last_shown_date: 20261219, status: 'active', ...extra }, advertiser: { business_name: `Advertiser ${id}`, paid_by: 'Payer' } });

test('CRI-67 every page is read with search_id, in the approved dates and every country the API covers', async () => {
  const sent = [];
  const api = tiktokApi({ key: 'k', secret: 's' }, { fetchImpl: async (url, options) => {
    if (isToken(url)) { sent.push([url, options.body]); return token(); }
    const body = JSON.parse(options.body); sent.push([url, body, options.headers.Authorization]);
    return ok(body.search_id ? { ads: [row(1000000002)], has_more: false } : { ads: [row(1000000001)], has_more: true, search_id: 'next' });
  } });
  const { found, pages, incomplete } = await searchAds(api, 'meowdoku', dates);
  assert.deepEqual([[...found.keys()], pages, incomplete], [['1000000001', '1000000002'], 2, null]);
  assert.equal(sent.length, 3, 'one token for both pages');
  assert.equal(sent[0][1], 'client_key=k&client_secret=s&grant_type=client_credentials');
  assert.match(sent[1][0], /^https:\/\/open\.tiktokapis\.com\/v2\/research\/adlib\/ad\/query\/\?fields=ad\.id,/);
  assert.deepEqual(sent[1][1], { filters: { ad_published_date_range: { min: '20261117', max: '20261217' }, country_code_list: COUNTRIES }, search_term: 'meowdoku', max_count: 10 });
  assert.equal(sent[2][1].search_id, 'next');
  assert.equal(sent[2][2], 'Bearer clt.made-up');
  assert.equal(COUNTRIES.length, 33);
});

test('CRI-67 a 429 is waited out, and a search that stops early says it is incomplete', async () => {
  const waits = []; let asked = 0;
  const api = tiktokApi({ key: 'k', secret: 's' }, { sleep: async ms => waits.push(ms), fetchImpl: async url => {
    if (isToken(url)) return token();
    asked++;
    if (asked === 1) return answer({}, 429, { 'retry-after': '3' });
    if (asked === 2) return answer({}, 429);
    if (asked === 3) return ok({ ads: [row(1000000001)], has_more: true, search_id: 'next' });
    return answer({ error: { code: 'internal_error', message: 'try later' } }, 500);
  } });
  const result = await searchAds(api, 'meowdoku', dates);
  assert.deepEqual(waits, [3000, 4000]);
  assert.equal(result.found.size, 1);
  assert.match(result.incomplete, /HTTP 500 internal_error/);
});

test('CRI-67 a refused key is reported without the secret', async () => {
  const api = tiktokApi({ key: 'k', secret: 'made-up-secret' }, { fetchImpl: async () => answer({ error: 'invalid_client', error_description: 'Client key or secret is incorrect.' }, 401) });
  await assert.rejects(api.query({}), error => /TikTok refused the key: invalid_client/.test(error.message) && !error.message.includes('made-up-secret'));
});

test('CRI-67 long ad IDs keep every digit', () => {
  assert.equal(parseAnswer('{"ad":{"id": 1873831353981330123,"title":"\\"id\\": 1873831353981330123"}}').ad.id, '1873831353981330123');
});

test('CRI-67 running ads are sorted into three formats and matched to picked apps by their Play link', async () => {
  const rows = [
    row(1000000001, { videos: [{ url: 'https://v16.tiktokcdn.com/a/?mime_type=video_mp4' }], image_urls: ['https://p16.tiktokcdn.com/cover.jpeg'] }),
    row(1000000002, { image_urls: ['https://p16.tiktokcdn.com/1.jpeg', 'https://p16.tiktokcdn.com/2.jpeg'] }),
    row(1000000003),
    row(1000000004, { last_shown_date: 20261201 }),
    row(1000000005, { status: 'inactive' }),
    row(1000000006)
  ];
  const details = {
    1000000001: { download_url: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku', title: 'Place the cats' },
    1000000002: { download_url: 'https://play.google.com/store/apps/details?id=com.other.game' },
    1000000003: { title: 'Only words' },
    1000000006: {}
  };
  const detailed = [];
  const { ads, media, note } = await collectTikTok({ key: 'k', secret: 's', words: ['meowdoku'], dates, now, apps: [{ id: 'com.oakever.meowdoku', title: 'Meowdoku', studio: 'Oakever Games' }], fetchImpl: async (url, options) => {
    if (isToken(url)) return token();
    if (url.includes('/ad/query/')) return ok({ ads: rows, has_more: false });
    detailed.push(options.body);
    return ok({ ad: details[JSON.parse(options.body).ad_id] });
  } });
  assert.deepEqual(detailed, [1000000001, 1000000002, 1000000003, 1000000006].map(id => `{"ad_id":${id}}`), 'no detail for ads that stopped');
  assert.deepEqual(ads.map(a => [a.libraryId, a.format, a.competitorApp, a.verification]), [
    ['tiktok-1000000001', 'video', 'Meowdoku', 'Play package matched'],
    ['tiktok-1000000002', 'image', null, 'Advertiser link; app match unverified'],
    ['tiktok-1000000003', 'text', null, 'Advertiser link; app match unverified']
  ]);
  assert.deepEqual([ads[0].studio, ads[0].packageName, ads[0].started, ads[0].lastShown, ads[0].daysRunning, ads[0].adText], ['Oakever Games', 'com.oakever.meowdoku', '2026-11-20', '2026-12-19', 30, 'Place the cats']);
  assert.match(ads[1].unverified, /names com\.other\.game, not a picked app/);
  assert.equal(media.get('tiktok-1000000002').length, 2);
  assert.match(note, /'meowdoku' 6 ads in 1 page, all pages read\. 6 distinct ads, 4 shown in the last 7 days\. download link filled on 2 of 3; 1 matched a picked app, 2 unverified\. 1 had no video, picture or text$/);
});

test('CRI-67 only an https Google Play app link names a package', () => {
  assert.equal(playPackage('https://play.google.com/store/apps/details?id=com.a.b&hl=en'), 'com.a.b');
  for (const url of ['https://apps.apple.com/app/id1', 'https://play.google.com.evil.test/store/apps/details?id=com.a.b', 'not a url', undefined]) assert.equal(playPackage(url), null, String(url));
});

test('CRI-67 the key comes from the environment or a Git-ignored .env, never a file Git would commit', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tiktok-key-'));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    assert.equal(await readTikTokKey(dir, {}), null);
    writeFileSync(join(dir, '.env'), 'TIKTOK_CLIENT_KEY=from-file\nTIKTOK_CLIENT_SECRET="file-secret"\n');
    assert.equal(await readTikTokKey(dir, {}), null, 'Git does not ignore it yet');
    writeFileSync(join(dir, '.gitignore'), '.env\n');
    assert.deepEqual(await readTikTokKey(dir, {}), { key: 'from-file', secret: 'file-secret' });
    assert.deepEqual(await readTikTokKey(dir, { TIKTOK_CLIENT_KEY: 'from-env', TIKTOK_CLIENT_SECRET: 'env-secret' }), { key: 'from-env', secret: 'env-secret' });
    assert.equal(spawnSync('git', ['add', '-f', '.env'], { cwd: dir }).status, 0);
    assert.equal(await readTikTokKey(dir, {}), null, 'a tracked file is not read');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
