// Intent: CRI-67 reads TikTok Ad Library through TikTok's official Commercial Content API only. The answers below follow
// the shapes on the API's Query Ads, Get Ad Details and Client Access Token pages; no real key or ad is in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { collectTikTok, tiktokApi, searchAds, readTikTokKey, playPackage, parseAnswer } from '../lib/tiktok-library.mjs';

const dates = { from: '2026-11-17', to: '2026-12-17' };
const now = new Date('2026-12-20T00:00:00Z');
// The 27 EU countries, Norway, Iceland, Liechtenstein, the United Kingdom and Switzerland. TikTok refuses BR and TR.
const ACCEPTED = 'AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' ');
const answer = (body, status = 200, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const ok = data => answer({ data, error: { code: 'ok' } });
const isToken = url => url.endsWith('/oauth/token/');
const token = () => answer({ access_token: 'clt.made-up', expires_in: 7200, token_type: 'Bearer' });
const keys = { key: 'made-up-key', secret: 'made-up-secret' };
const row = (id, extra = {}) => ({ ad: { id, first_shown_date: 20261120, last_shown_date: 20261219, status: 'active', ...extra }, advertiser: { business_name: `Advertiser ${id}`, paid_by: 'Payer' } });

test('CRI-67 every page is read with search_id, in the approved dates and every country the API accepts', async () => {
  const sent = [];
  const api = tiktokApi(keys, { fetchImpl: async (url, options) => {
    if (isToken(url)) { sent.push([url, options.body]); return token(); }
    const body = JSON.parse(options.body); sent.push([url, body, options.headers.Authorization]);
    return ok(body.search_id ? { ads: [row(1000000002)], has_more: false } : { ads: [row(1000000001)], has_more: true, search_id: 'next' });
  } });
  const { found, pages, incomplete } = await searchAds(api, 'meowdoku', dates);
  assert.deepEqual([[...found.keys()], pages, incomplete], [['1000000001', '1000000002'], 2, null]);
  assert.equal(sent.length, 3, 'one token for both pages');
  assert.equal(sent[0][1], 'client_key=made-up-key&client_secret=made-up-secret&grant_type=client_credentials');
  assert.match(sent[1][0], /^https:\/\/open\.tiktokapis\.com\/v2\/research\/adlib\/ad\/query\/\?fields=ad\.id,/);
  const { country_code_list: countries, ...filters } = sent[1][1].filters;
  assert.deepEqual([...countries].sort(), ACCEPTED);
  assert.deepEqual({ ...sent[1][1], filters }, { filters: { ad_published_date_range: { min: '20261117', max: '20261217' } }, search_term: 'meowdoku', max_count: 10 });
  assert.equal(sent[2][1].search_id, 'next');
  assert.equal(sent[2][2], 'Bearer clt.made-up');
});

test('CRI-67 a 429 or a server error is waited out, and a search that stops early says it is incomplete', async () => {
  const waits = []; let asked = 0;
  const api = tiktokApi(keys, { sleep: async ms => waits.push(ms), fetchImpl: async url => {
    if (isToken(url)) return token();
    asked++;
    if (asked === 1) return answer({}, 429, { 'retry-after': '3' });
    if (asked === 2) return answer({}, 500);
    if (asked === 3) return ok({ ads: [row(1000000001)], has_more: true, search_id: 'next' });
    return answer({ error: { code: 'internal_error', message: 'try later' } }, 500);
  } });
  const result = await searchAds(api, 'meowdoku', dates);
  assert.deepEqual(waits, [3000, 4000, 2000, 4000, 8000, 16000, ...Array(6).fill(30000)], 'ten retries of a failing page, none over 30 seconds apart');
  assert.equal(result.found.size, 1);
  assert.match(result.incomplete, /HTTP 500 internal_error/);
});

test('CRI-67 paging ends only at has_more false: a moving search_id is followed, anything else is incomplete', async () => {
  const search = pages => {
    let next = 0;
    return searchAds(tiktokApi(keys, { fetchImpl: async url => isToken(url) ? token() : ok(pages[next++]) }), 'meowdoku', dates);
  };
  const same = (search_id, has_more = true) => ({ ads: [row(1000000001)], has_more, search_id });
  const followed = await search([same('a'), same('b'), same('c'), same('d'), { ads: [row(1000000002)], has_more: false }]);
  assert.deepEqual([followed.found.size, followed.pages, followed.incomplete], [2, 5, null]);
  assert.match((await search([same('a'), same('a')])).incomplete, /no further page/);
  assert.match((await search([same('a'), same('b'), same('a')])).incomplete, /no further page/, 'search_ids that only go round');
  const long = await search(Array.from({ length: 1002 }, (_, n) => ({ ads: [], has_more: n < 1001, search_id: `page-${n}` })));
  assert.deepEqual([long.pages, long.incomplete], [1002, null], 'a search that keeps advancing is read to its end');
  assert.match((await search([{ ads: [row(1000000001)] }])).incomplete, /without its ads or has_more/);
  assert.match((await search([{ has_more: true, search_id: 'a' }])).incomplete, /without its ads or has_more/);
  assert.equal((await search([{ has_more: false }])).incomplete, null, 'a word with no ads');
});

test('CRI-67 a failed word keeps the others, and a refusal of every request stops the source', async () => {
  const run = async status => {
    const asked = [];
    const result = await collectTikTok({ ...keys, words: ['first', 'second', 'third'], dates, now, apps: [], sleep: async () => {}, fetchImpl: async (url, options) => {
      if (isToken(url)) return token();
      if (!url.includes('/ad/query/')) return ok({ ad: { title: 'Cats' } });
      const word = JSON.parse(options.body).search_term; asked.push(word);
      if (word === 'second') return answer({ error: { code: 'refused' } }, status);
      return ok({ ads: [row(word === 'first' ? 1000000001 : 1000000003)], has_more: false });
    } });
    return { ...result, asked: [...new Set(asked)] };
  };
  const one = await run(500);
  assert.deepEqual(one.ads.map(a => a.libraryId), ['tiktok-1000000001', 'tiktok-1000000003']);
  assert.match(one.note, /'first' 1 ads in 1 page, all pages read; 'second' failed \(TikTok query failed: HTTP 500 refused\); 'third' 1 ads/);
  const all = await run(403);
  assert.deepEqual(all.asked, ['first', 'second']);
  assert.match(all.note, /'second' failed \(TikTok query failed: HTTP 403 refused\); 'third' not searched/);
});

test('CRI-67 a refused detail request asks for no further page, and the ads read stay', async () => {
  for (const field of ['ad.download_url', 'ad.title']) {
    let queries = 0;
    const { ads, note } = await collectTikTok({ ...keys, words: ['first', 'second'], dates, now, apps: [], sleep: async () => {}, fetchImpl: async url => {
      if (isToken(url)) return token();
      if (url.includes('/ad/query/')) { queries++; return ok({ ads: [row(1000000000 + queries)], has_more: true, search_id: `page-${queries}` }); }
      return url.includes(field) ? answer({ error: { code: 'access_denied' } }, 403) : ok({ ad: { title: 'Cats' } });
    } });
    assert.deepEqual([queries, ads.length], [1, 1], field);
    assert.match(note, /'first' 1 ads in 1 page, INCOMPLETE \(TikTok detail failed: HTTP 403 access_denied\); 'second' not searched/);
  }
});

test('CRI-67 a caption TikTok fails on does not cost the package match or drop a text ad', async () => {
  const detailed = []; let titles = 0;
  const { ads, note } = await collectTikTok({ ...keys, words: ['meowdoku'], dates, now, apps: [{ id: 'com.a.b', title: 'Game', studio: 'Studio' }], sleep: async () => {}, fetchImpl: async (url, options) => {
    if (isToken(url)) return token();
    if (url.includes('/ad/query/')) return ok({ ads: [1, 2, 3, 4, 5, 6, 7].map(n => row(1000000000 + n)), has_more: false });
    if (url.includes('ad.title')) { titles++; return answer({ error: { code: 'internal_error' } }, 500); }
    detailed.push(options.body);
    return ok({ ad: { download_url: 'https://play.google.com/store/apps/details?id=com.a.b' } });
  } });
  assert.deepEqual([detailed.length, titles], [7, 30], 'six tries each for the first five captions, then none');
  assert.deepEqual(ads.map(a => [a.format, a.competitorApp, a.adText, a.textUnread]), Array(7).fill(['text', 'Game', null, true]));
  assert.match(note, /download link filled on 7 of 7; 7 matched a picked app, 0 unverified\. 7 ad texts not read \(TikTok detail failed: HTTP 500 internal_error\)$/);
});

test('CRI-67 an ad lookup that fails a few times is read on a later try', async () => {
  const tries = {};
  const { ads, note } = await collectTikTok({ ...keys, words: ['meowdoku'], dates, now, apps: [{ id: 'com.a.b', title: 'Game', studio: 'Studio' }], sleep: async () => {}, fetchImpl: async url => {
    if (isToken(url)) return token();
    if (url.includes('/ad/query/')) return ok({ ads: [{ ...row(1000000001), advertiser: { business_name: '' } }], has_more: false });
    const field = url.includes('ad.title') ? 'title' : 'detail';
    tries[field] = (tries[field] ?? 0) + 1;
    if (tries[field] <= 3) return answer({ error: { code: 'internal_error' } }, 500);
    return ok({ ad: field === 'title' ? { title: 'Cats' } : { download_url: 'https://play.google.com/store/apps/details?id=com.a.b' } });
  } });
  assert.deepEqual(ads.map(a => [a.competitorApp, a.adText, a.pageName]), [['Game', 'Cats', 'Advertiser not named by TikTok']]);
  assert.doesNotMatch(note, /not read/);
});

test('CRI-67 each ad\'s media links are handed on before the next page is asked for', async () => {
  const order = [];
  await collectTikTok({ ...keys, words: ['meowdoku'], dates, now, apps: [], onAd: async (ad, urls) => order.push(`${ad.libraryId} ${urls.length}`), fetchImpl: async (url, options) => {
    if (isToken(url)) return token();
    if (!url.includes('/ad/query/')) return ok({ ad: {} });
    const second = Boolean(JSON.parse(options.body).search_id);
    order.push(`page ${second ? 2 : 1}`);
    return ok({ ads: [row(second ? 1000000002 : 1000000001, { image_urls: ['https://p16.tiktokcdn.com/1.jpeg'] })], has_more: !second, search_id: 'next' });
  } });
  assert.deepEqual(order, ['page 1', 'tiktok-1000000001 1', 'page 2', 'tiktok-1000000002 1']);
});

test('CRI-67 an error that quotes the key, secret or token back hides it', async () => {
  const echo = 'made-up-key made-up-secret clt.made-up';
  const refused = tiktokApi({ key: 'made-up-key', secret: 'made-up-secret' }, { fetchImpl: async () => answer({ error: 'invalid_client', error_description: echo }, 401) });
  const failing = tiktokApi({ key: 'made-up-key', secret: 'made-up-secret' }, { fetchImpl: async url => isToken(url) ? token() : answer({ error: { code: 'made-up-secret', message: echo } }, 400) });
  await assert.rejects(refused.query({}), error => /TikTok refused the key: invalid_client/.test(error.message) && !/made-up-(key|secret)/.test(error.message));
  await assert.rejects(failing.query({}), error => /TikTok query failed: HTTP 400/.test(error.message) && !/made-up|clt\./.test(error.message));
  const thrown = tiktokApi({ key: 'k3y', secret: 'k3y-s3c' }, { sleep: async () => {}, fetchImpl: async url => {
    if (isToken(url)) return token();
    throw Error('cannot send Bearer clt.made-up for k3y-s3c');
  } });
  for (const call of [() => thrown.query({}), () => thrown.detail('1000000001'), () => thrown.title('1000000001')]) {
    await assert.rejects(call, error => error.message === 'cannot send Bearer [hidden] for [hidden]');
  }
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
  const detailed = []; const media = new Map();
  const { ads, note } = await collectTikTok({ onAd: async (ad, urls) => media.set(ad.libraryId, urls), ...keys, words: ['meowdoku'], dates, now, apps: [{ id: 'com.oakever.meowdoku', title: 'Meowdoku', studio: 'Oakever Games' }], fetchImpl: async (url, options) => {
    if (isToken(url)) return token();
    if (url.includes('/ad/query/')) return ok({ ads: rows, has_more: false });
    const ad = details[JSON.parse(options.body).ad_id];
    if (url.includes('ad.title')) return ok({ ad: { title: ad.title } });
    detailed.push(options.body);
    return ok({ ad: { download_url: ad.download_url } });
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
