// Intent: CRI-50 made local research the default; CRI-59 set its six criteria (formats; 20 per format, editable; longest
// running then most copies; distinct creatives with no per-app cap; running ads only; a 100,000-install floor, editable).
// Fixtures are real logged-out reads: Meta ad cards (a video, an image, a carousel and a text ad, their CDN query strings
// removed), a Google Play page and Google Ads Transparency Center answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync, symlinkSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateSettings, settingsDigest, picksFrom, summary, checkFloor, chooseAds, creativeKey, DEFAULT_LIMITS, DEFAULT_MIN_INSTALLS } from '../lib/local-research.mjs';
import { adFormat } from '../lib/adlibrary.mjs';
import { readDetail } from '../lib/gplay.mjs';
import { parseStarted } from '../lib/ads.mjs';
import { parseCreatives, toAd } from '../lib/googleads.mjs';
import fixture from './fixtures/google-playrix-creatives.json' with { type: 'json' };
import palmsee from './fixtures/palmsee-play.json' with { type: 'json' };
import cards from './fixtures/meta-cards.json' with { type: 'json' };

// TikTok's publish dates must be within the last year, so the fixtures count back from today.
const daysAgo = back => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
const settings = { approved: true, app: 'Palm reader', features: 'Palm reading', words: ['Palm reader'], limits: { video: 20, image: 20, text: 20 }, minInstalls: 100000, sources: ['meta', 'google', 'tiktok-library'], tiktokDates: { from: daysAgo(46), to: daysAgo(16) } };
const withoutTikTokKey = { ...process.env, TIKTOK_CLIENT_KEY: '', TIKTOK_CLIENT_SECRET: '' };
const bin = resolve(import.meta.dirname, '../bin/local-research');
const importGuard = `data:text/javascript,${encodeURIComponent(`import { registerHooks } from 'node:module'; registerHooks({ resolve(specifier, context, next) { const result = next(specifier, context); if (/\\/(notion|key)\\.mjs$/.test(result.url)) throw Error('Team credential module imported'); return result; } });`)}`;
const meowdoku = { id: 'com.oakever.meowdoku', title: 'Meowdoku: Brain Puzzle Games', studio: 'Oakever Games', url: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku&hl=en&gl=US', ...readDetail(readFileSync(new URL('./fixtures/meowdoku-play.txt', import.meta.url), 'utf8')) };
// A Meta card as local research pools it, with the days running and copies the ranking reads.
const pooled = (card, daysRunning, extra = {}) => ({ source: 'Meta', format: adFormat(card), libraryId: card.libraryId, adLibraryLink: `https://www.facebook.com/ads/library/?id=${card.libraryId}`, studio: card.pageName, pageName: card.pageName, started: parseStarted(card.startedText), daysRunning, copies: card.copies, headline: card.headline, adText: card.adText, ...extra });
const [video, image, carousel, text] = cards;

test('CRI-59 the defaults are 20 per format and a 100,000-install floor', () => {
  assert.deepEqual(DEFAULT_LIMITS, { video: 20, image: 20, text: 20 });
  assert.equal(DEFAULT_MIN_INSTALLS, 100000);
});

test('CRI-59 settings need an approved limit per format and install floor, each editable, and never fill one in', () => {
  assert.deepEqual(validateSettings(settings), settings);
  assert.deepEqual(validateSettings({ ...settings, limits: { text: 5, video: 30 }, minInstalls: 1000000 }).limits, { video: 30, text: 5 });
  assert.equal(validateSettings({ ...settings, limits: { video: 20, image: 0 } }).limits.image, 0);
  assert.throws(() => validateSettings({ ...settings, approved: false }), /approved/);
  assert.throws(() => validateSettings({ ...settings, limits: undefined, limit: 20 }), /limit for each format/);
  assert.throws(() => validateSettings({ ...settings, limits: { video: 0, image: 0 } }), /at least one above 0/);
  assert.throws(() => validateSettings({ ...settings, limits: { carousel: 20 } }), /limit for each format/);
  assert.throws(() => validateSettings({ ...settings, minInstalls: undefined }), /install floor/);
  assert.throws(() => validateSettings({ ...settings, words: [] }), /approved/);
});

test('CRI-67 TikTok needs approved publish dates and search words of at most 50 characters', () => {
  assert.throws(() => validateSettings({ ...settings, tiktokDates: undefined }), /tiktokDates/);
  assert.throws(() => validateSettings({ ...settings, tiktokDates: { from: '2026-02-30', to: '2026-12-17' } }), /tiktokDates/);
  assert.throws(() => validateSettings({ ...settings, tiktokDates: { from: daysAgo(1), to: daysAgo(2) } }), /tiktokDates/);
  const from = day => ({ ...settings, tiktokDates: { from: day, to: '2026-12-17' } });
  const now = new Date('2027-01-02T00:00:00Z');
  assert.equal(validateSettings(from('2026-01-02'), now).tiktokDates.from, '2026-01-02');
  assert.throws(() => validateSettings(from('2026-01-01'), now), /one year/);
  const to = day => ({ ...settings, tiktokDates: { from: '2026-11-17', to: day } });
  assert.equal(validateSettings(to('2027-01-01'), now).tiktokDates.to, '2027-01-01');
  assert.throws(() => validateSettings(to('2027-01-02'), now), /before today/);
  assert.throws(() => validateSettings({ ...settings, words: ['a'.repeat(51)] }), /at most 50/);
  assert.equal(validateSettings({ ...settings, sources: ['meta'] }).tiktokDates, undefined);
  assert.notEqual(settingsDigest(settings), settingsDigest({ ...settings, tiktokDates: { from: daysAgo(30), to: daysAgo(16) } }));
});

test('CRI-63 approval binds the optional app maximum and rejects over-limit picks', () => {
  const approved = { ...settings, maxApps: 1 };
  assert.equal(validateSettings(approved).maxApps, 1);
  assert.throws(() => validateSettings({ ...settings, maxApps: 0 }), /positive/);
  assert.notEqual(settingsDigest(approved), settingsDigest({ ...approved, maxApps: 2 }));
  assert.equal(picksFrom([{ id: meowdoku.id, why: 'Logic puzzles' }], [meowdoku], 1).length, 1);
  assert.throws(() => picksFrom([{ id: meowdoku.id, why: 'Logic puzzles' }, { id: palmsee.id, why: 'A match' }], [meowdoku, palmsee], 1), /exceed/);
});

test('CRI-59 a picked app passes only with read installs at or above the approved floor', () => {
  const picks = [{ ...meowdoku }, { ...palmsee, installs: '50K+' }, { ...palmsee, id: 'unread.app', installs: null }];
  const read = new Map([['unread.app', { installs: null, error: 'Google Play answered 404' }]]);
  assert.deepEqual(checkFloor(picks, read, 100000).map(a => [a.id, a.installs, a.floor]), [['com.oakever.meowdoku', '10M+', 'passed'], ['com.palmsee.app', '50K+', 'below'], ['unread.app', null, 'unread']]);
  assert.equal(checkFloor(picks, read, 100000)[2].installsError, 'Google Play answered 404');
  assert.equal(checkFloor([{ ...palmsee, installs: '100K+' }], new Map(), 100000)[0].floor, 'passed', 'the floor itself passes');
  assert.equal(checkFloor([{ ...meowdoku }], new Map(), 50000000)[0].floor, 'below', 'an edited floor applies');
  assert.equal(checkFloor([{ ...palmsee, installs: null }], new Map([['com.palmsee.app', { installs: '1M+' }]]), 100000)[0].floor, 'passed', 'the Play page read at collect time decides');
});

test('CRI-59 each Meta card is a video, image (one picture or a carousel) or text ad, as the Library shows it', () => {
  assert.deepEqual(cards.map(adFormat), ['video', 'image', 'image', 'text']);
  assert.deepEqual([image.imageUrls.length, carousel.imageUrls.length], [1, 4]);
  assert.match(text.adText, /^Gelmiş geçmiş en iyi Mahjong oyunu\.\nPLAY\.GOOGLE\.COM/);
});

test('CRI-59 each format keeps its own places: longest running first, then most copies, with no cap per app', async () => {
  const pool = [
    pooled(video, 10, { libraryId: '1000000001', copies: 1 }), pooled(video, 40, { libraryId: '1000000002', copies: 1 }),
    pooled(video, 40, { libraryId: '1000000003', copies: 6 }), pooled(video, 5, { libraryId: '1000000004', copies: 1 }),
    pooled(image, 3, { libraryId: '2000000001' }), pooled(text, 90, { libraryId: '3000000001' })
  ];
  let n = 0;
  const { ads, result } = await chooseAds(pool, { video: 3, image: 20, text: 20 }, async () => ({ status: 'saved', hash: `file-${n++}` }));
  assert.deepEqual(ads.filter(a => a.format === 'video').map(a => a.libraryId), ['1000000003', '1000000002', '1000000001'], 'all from one app, longest running, then copies, cut at the limit');
  assert.deepEqual(ads.map(a => a.format), ['video', 'video', 'video', 'image', 'text'], 'a full video list leaves image and text places alone');
  assert.deepEqual(result.video, { limit: 3, matched: 4, kept: 3, duplicates: 0, failed: 0 });
});

test('CRI-59 copies of one creative take one place; the longest-running copy is kept with every copy counted', async () => {
  const pool = [
    pooled(video, 30, { libraryId: '1000000001', copies: 3 }), pooled(video, 50, { libraryId: '1000000002', copies: 2 }), pooled(video, 20, { libraryId: '1000000003', copies: 1 }),
    pooled(text, 12, { libraryId: '3000000001' }), pooled(text, 8, { libraryId: '3000000002', adText: `  ${text.adText.replace(/\n/g, '\n\n')} ` })
  ];
  const files = { '1000000001': 'same', '1000000002': 'same', '1000000003': 'other' };
  const discarded = [];
  const { ads, result } = await chooseAds(pool, { video: 20, text: 20 }, async ad => ad.format === 'text' ? { status: 'saved' } : { status: 'saved', hash: files[ad.libraryId], discard: async () => discarded.push(ad.libraryId) });
  const kept = ads.find(a => a.libraryId === '1000000002');
  assert.deepEqual([kept.copies, kept.sameCreative], [5, ['1000000001']]);
  assert.deepEqual(discarded, ['1000000001'], 'the later copy\'s file is deleted');
  assert.deepEqual(ads.map(a => a.libraryId), ['1000000002', '1000000003', '3000000001']);
  assert.deepEqual(ads.find(a => a.libraryId === '3000000001').sameCreative, ['3000000002'], 'the same words with other spacing');
  assert.deepEqual([result.video.kept, result.video.duplicates, result.text.kept], [2, 1, 1]);
});

test('CRI-59 Google ads are the same creative when they share a YouTube video or archived picture', () => {
  const google = { source: 'Google', format: 'video', libraryId: 'google-CR1000000000', videoLink: 'https://www.youtube.com/watch?v=uM6M-RLK2bo' };
  assert.equal(creativeKey(google), creativeKey({ ...google, libraryId: 'google-CR2000000000' }));
  assert.equal(creativeKey({ ...google, format: 'video', videoLink: null }), null, 'an HTML5 video has nothing to compare before reading');
  const picture = { source: 'Google', format: 'image', libraryId: 'google-CR1000000001', videoLink: null, imageLink: 'https://tpc.googlesyndication.com/archive/simgad/15807957761031405055' };
  assert.equal(creativeKey(picture), creativeKey({ ...picture, libraryId: 'google-CR2000000001' }));
  assert.notEqual(creativeKey(picture), creativeKey({ ...picture, imageLink: 'https://tpc.googlesyndication.com/archive/simgad/11951241867290054024' }));
  assert.equal(creativeKey(pooled(video, 1)), null, 'a Meta video is compared by its file');
});

test('CRI-59 a failed save is recorded but takes no place, and the next ad fills it', async () => {
  const pool = [pooled(image, 9, { libraryId: '2000000001' }), pooled(image, 8, { libraryId: '2000000002' })];
  const { ads, result } = await chooseAds(pool, { image: 1 }, async ad => ad.libraryId === '2000000001' ? { status: 'failed', reason: 'Download failed: media link answered 403' } : { status: 'saved', hash: 'pic' });
  assert.deepEqual(ads.map(a => [a.libraryId, a.status]), [['2000000001', 'failed'], ['2000000002', 'saved']]);
  assert.deepEqual([result.image.kept, result.image.failed], [1, 1]);
});

test('CRI-59 a saved file that does not open in Chrome is deleted and recorded as failed', async () => {
  const deleted = [];
  const { ads } = await chooseAds([pooled(video, 9)], { video: 1 }, async () => ({ status: 'saved', hash: 'x', files: ['videos/1.mp4'], discard: async () => deleted.push('videos/1.mp4'), verify: async () => { throw Error('Video did not play'); } }));
  assert.deepEqual([ads[0].status, ads[0].files, deleted], ['failed', undefined, ['videos/1.mp4']]);
  assert.match(ads[0].reason, /did not open in Chrome: Video did not play/);
});

test('CRI-59 the summary lists each format against its limit, the floor, skipped apps and why ads were chosen', () => {
  const run = { app: 'Mahjong', created: '2026-12-17T00:00:00Z', words: ['mahjong'], limits: { video: 20, image: 20, text: 20 }, minInstalls: 100000, sourcesResult: {},
    picks: [{ ...meowdoku, floor: 'passed', why: 'Tile matching' }, { ...palmsee, installs: '50K+', floor: 'below', why: 'x' }],
    formatsResult: { video: { limit: 20, matched: 0, kept: 0, duplicates: 0, failed: 0 }, image: { limit: 20, matched: 4, kept: 1, duplicates: 3, failed: 0 }, text: { limit: 20, matched: 1, kept: 1, duplicates: 0, failed: 0 } } };
  const ads = [{ ...pooled(carousel, 15), sameCreative: [], status: 'saved', files: ['images/1602284891090402-1.jpg', 'images/1602284891090402-2.jpg'] }, { ...pooled(text, 46), sameCreative: [], status: 'saved' }];
  const result = summary(run, ads);
  assert.match(result, /Limit per format: Video 20, Image \+ text 20, Text only 20/);
  assert.match(result, /Install floor: 100,000 Google Play installs/);
  assert.doesNotMatch(result, /Video limit/);
  assert.match(result, /- Order: within each format, longest running first, then most copies: an ad a competitor keeps running/);
  assert.match(result, /It is not a measure of results\./);
  assert.match(result, /PalmSee: Palm Reader\]\(.*\) — below the install floor: 50K\+ installs/);
  assert.match(result, /## Image \+ text ads \(1 of 20\)\n\n4 running ads matched; 1 distinct kept; 3 copies of kept creatives folded in\./);
  assert.match(result, /running 15 days since 2026-11-08; 2 copies; carousel of 2 pictures; `images\/1602284891090402-1\.jpg`/);
  assert.match(result, /## Text only ads \(1 of 20\)[\s\S]*> Gelmiş geçmiş en iyi Mahjong oyunu\. PLAY\.GOOGLE\.COM/);
  assert.match(result, /## Video ads \(0 of 20\)\n\n0 running ads matched; 0 distinct kept\.\n\n- No ads recorded\./);
});

test('CRI-50 summary preserves a public Google ad link and its match uncertainty', () => {
  const creative = parseCreatives(fixture)[0];
  const ad = toAd(creative, { studio: 'Playrix', now: new Date('2026-12-16'), videoId: null, advertiserId: creative.advertiserId });
  const result = summary({ app: 'Gardenscapes', created: '2026-12-16T00:00:00Z', words: ['garden puzzle'], limits: { video: 20 }, minInstalls: 100000, picks: [], sourcesResult: { Google: 'Advertiser only; app match unverified' } }, [{ ...ad, source: 'Google', status: 'link only', reason: 'App match unverified' }]);
  assert.match(result, /https:\/\/adstransparency\.google\.com\/advertiser\/AR07574878651376730113\/creative\/CR14063957280760528897/);
  assert.match(result, /link only: App match unverified/);
});

test('CRI-67 ten failed saves in a row from one source do not stop another source', async () => {
  const ad = (source, n, daysRunning) => ({ source, format: 'video', libraryId: `${source}-${n}`, daysRunning, copies: 1 });
  const pool = [...Array.from({ length: 11 }, (_, n) => ad('TikTok', n, 100 - n)), ad('Meta', 1, 5)];
  const tried = [];
  const { ads } = await chooseAds(pool, { video: 20 }, async a => { tried.push(a.libraryId); return a.source === 'TikTok' ? { status: 'failed', reason: 'refused' } : { status: 'saved', hash: a.libraryId }; });
  assert.equal(tried.length, 11, 'the eleventh TikTok ad is not tried');
  assert.equal(ads.filter(a => a.status === 'saved').map(a => a.libraryId).join(), 'Meta-1');
});

test('CRI-67 a saved file keeps its place after higher-ranked failures, and unread texts displace no readable one', async () => {
  const ad = (format, n) => ({ source: 'TikTok', format, libraryId: `tiktok-${format}-${n}`, daysRunning: 100 - n, copies: 1, ...(format === 'text' ? { adText: n > 10 ? 'Place the cats' : null } : {}) });
  const videos = Array.from({ length: 12 }, (_, n) => ad('video', n));
  const ready = new Map(videos.map((a, n) => [a.libraryId, n === 11 ? { status: 'saved', hash: 'last' } : { status: 'failed', reason: 'refused' }]));
  ready.set(videos[10].libraryId, null);
  const texts = Array.from({ length: 12 }, (_, n) => ad('text', n));
  const { ads } = await chooseAds([...videos, ...texts], { video: 20, text: 20 }, async a => a.adText ? { status: 'saved' } : { status: 'failed', reason: 'TikTok did not return its text' }, undefined, ready);
  assert.deepEqual(ads.filter(a => a.status === 'saved').map(a => a.libraryId), ['tiktok-video-11', 'tiktok-text-11']);
  assert.equal(ads.filter(a => a.format === 'video').length, 11, 'the ad the cutoff left unsaved is not listed');
});

test('CRI-50 collection preserves run settings, checks the install floor and says TikTok needs a key', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'local-research-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    writeFileSync(join(dir, '.gitignore'), '/research-local/\n');
    const runDir = join(dir, 'research-local', 'palm-reader', 'run');
    mkdirSync(runDir, { recursive: true });
    const approved = { ...settings, sources: ['tiktok-library'] };
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...approved, approvalDigest: settingsDigest(approved), created: '2026-12-16T00:00:00Z', phase: 'selecting', sourcesResult: {}, picks: [] }));
    writeFileSync(join(runDir, 'candidates.json'), JSON.stringify([meowdoku, palmsee]));
    const picks = join(dir, 'picks.json');
    writeFileSync(picks, JSON.stringify({ picks: [{ id: meowdoku.id, why: 'Play describes cat placement logic puzzles.' }], skips: [{ id: palmsee.id, why: 'Not a logic puzzle.' }] }));
    const result = spawnSync(process.execPath, ['--import', importGuard, bin, 'collect', runDir, picks], { cwd: dir, encoding: 'utf8', env: withoutTikTokKey });
    assert.equal(result.status, 0, result.stderr);
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
    assert.equal(run.app, 'Palm reader');
    assert.equal(run.phase, 'done');
    assert.deepEqual([run.picks[0].id, run.picks[0].floor], ['com.oakever.meowdoku', 'passed']);
    assert.deepEqual(run.limits, settings.limits);
    const written = readFileSync(join(runDir, 'SUMMARY.md'), 'utf8');
    assert.match(written, /TikTok Ad Library: Needs a key: set TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET/);
    assert.match(written, /Install floor: 1 of 1 picked apps have at least 100,000 installs/);
    assert.deepEqual(JSON.parse(readFileSync(join(runDir, 'ads.json'), 'utf8')), []);
    const exported = JSON.parse(readFileSync(join(runDir, 'EXPORT.json'), 'utf8'));
    assert.deepEqual(exported.rows, []);
    assert.equal(readFileSync(join(runDir, 'REPORT.md'), 'utf8'), exported.summary);
    assert.match(exported.summary, /Not a logic puzzle/);
    assert.match(readFileSync(join(runDir, 'ADS.csv'), 'utf8'), /^"Library ID","Ad Library link"/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// TikTok's API stood in for: a text ad; a video whose link is on a host the collector refuses; and on a second page a
// video ad whose second file is gone. No video is kept, so no browser opens. STAND_IN_LOG records the request order.
const tiktokStandIn = `data:text/javascript,${encodeURIComponent(`import { appendFileSync } from 'node:fs';
const day = back => Number(new Date(Date.now() - back * 86400000).toISOString().slice(0, 10).replaceAll('-', ''));
const ad = (id, ...urls) => ({ ad: { id, first_shown_date: day(9), last_shown_date: day(1), status: 'active', videos: urls.map(url => ({ url })) }, advertiser: { business_name: 'Stand-in Co.' } });
const answer = body => new Response(JSON.stringify(body));
const pages = [[ad(1000000001), ad(1000000002, 'https://media.example.test/a.mp4'), ad(1000000004)], [ad(1000000003, 'https://v16.tiktokcdn.com/first.mp4', 'https://v16.tiktokcdn.com/second.mp4')]];
globalThis.fetch = async (url, options) => {
  if (url.endsWith('/oauth/token/')) return answer({ access_token: 'clt.made-up', expires_in: 7200 });
  if (url.includes('/ad/query/')) {
    const page = JSON.parse(options.body).search_id ? 1 : 0;
    appendFileSync(process.env.STAND_IN_LOG, 'page ' + (page + 1) + '\\n');
    return answer({ data: { ads: pages[page], has_more: page === 0, search_id: 'next' }, error: { code: 'ok' } });
  }
  if (url.includes('ad.title') && options.body.includes('1000000004')) return new Response('{}', { status: 400 });
  if (url.includes('/ad/detail/')) return answer({ data: { ad: url.includes('ad.title') ? { title: 'Place the cats' } : { download_url: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku' } }, error: { code: 'ok' } });
  if (url.startsWith('https://v16.tiktokcdn.com/')) {
    appendFileSync(process.env.STAND_IN_LOG, new URL(url).pathname + '\\n');
    return url.endsWith('/second.mp4') ? new Response('', { status: 404 }) : new Response('video bytes');
  }
  throw Error('Unexpected request');
};`)}`;

test('CRI-67 collection with a key puts TikTok ads in the run, with the key in no file', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'local-research-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    writeFileSync(join(dir, '.gitignore'), '/research-local/\n.env\n');
    writeFileSync(join(dir, '.env'), 'TIKTOK_CLIENT_KEY=made-up-key\nTIKTOK_CLIENT_SECRET=made-up-secret\n');
    const log = join(dir, 'requests.log');
    const runDir = join(dir, 'research-local', 'palm-reader', 'run');
    mkdirSync(runDir, { recursive: true });
    const approved = { ...settings, sources: ['tiktok-library'] };
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...approved, approvalDigest: settingsDigest(approved), created: '2026-12-16T00:00:00Z', phase: 'selecting', sourcesResult: {}, picks: [] }));
    writeFileSync(join(runDir, 'candidates.json'), JSON.stringify([meowdoku]));
    const picks = join(dir, 'picks.json');
    writeFileSync(picks, JSON.stringify({ picks: [{ id: meowdoku.id, why: 'Cat placement logic puzzles.' }], skips: [] }));
    const result = spawnSync(process.execPath, ['--import', importGuard, '--import', tiktokStandIn, bin, 'collect', runDir, picks], { cwd: dir, encoding: 'utf8', env: { ...withoutTikTokKey, STAND_IN_LOG: log } });
    assert.equal(result.status, 0, result.stderr);
    const ads = JSON.parse(readFileSync(join(runDir, 'ads.json'), 'utf8'));
    assert.deepEqual(ads.map(a => [a.libraryId, a.status, a.competitorApp]), [['tiktok-1000000002', 'failed', meowdoku.title], ['tiktok-1000000003', 'failed', meowdoku.title], ['tiktok-1000000001', 'saved', meowdoku.title], ['tiktok-1000000004', 'failed', meowdoku.title]]);
    assert.match(ads[3].reason, /TikTok did not return its text/);
    assert.match(ads[0].reason, /Media link refused: media\.example\.test/);
    assert.match(ads[1].reason, /media link answered 404/);
    assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), ['page 1', 'page 2', '/first.mp4', '/second.mp4']);
    assert.deepEqual(readdirSync(join(runDir, 'videos')), [], 'no part of a failed ad is left');
    const written = readFileSync(join(runDir, 'SUMMARY.md'), 'utf8');
    assert.match(written, /## Text only ads \(1 of 20\)[\s\S]*\[TikTok tiktok-1000000001\]\(https:\/\/library\.tiktok\.com\/ads\/detail\/\?ad_id=1000000001\)/);
    assert.match(written, new RegExp(`TikTok Ad Library: published ${settings.tiktokDates.from} to ${settings.tiktokDates.to}`));
    assert.match(readFileSync(join(runDir, 'ADS.csv'), 'utf8'), /"https:\/\/library\.tiktok\.com\/ads\/detail\/\?ad_id=1000000001"[\s\S]*Play package matched/);
    for (const name of ['run.json', 'ads.json', 'SUMMARY.md', 'REPORT.md', 'ADS.csv', 'EXPORT.json']) assert.doesNotMatch(readFileSync(join(runDir, name), 'utf8'), /made-up-(key|secret)|clt\./, name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Twelve video ads whose files are all gone, then one picture ad with eleven pictures, the last of them gone.
const goneStandIn = `data:text/javascript,${encodeURIComponent(`import { appendFileSync } from 'node:fs';
const day = back => Number(new Date(Date.now() - back * 86400000).toISOString().slice(0, 10).replaceAll('-', ''));
const ad = (id, extra) => ({ ad: { id, first_shown_date: day(9), last_shown_date: day(1), status: 'active', ...extra }, advertiser: { business_name: 'Stand-in Co.' } });
const answer = body => new Response(JSON.stringify(body));
const videos = Array.from({ length: 12 }, (_, n) => ad(1000000100 + n, { videos: [{ url: 'https://v16.tiktokcdn.com/gone-' + n + '.mp4' }] }));
const pictures = Array.from({ length: 11 }, (_, n) => 'https://p16.tiktokcdn.com/picture-' + (n + 1) + '.png');
globalThis.fetch = async url => {
  if (url.endsWith('/oauth/token/')) return answer({ access_token: 'clt.made-up', expires_in: 7200 });
  if (url.includes('/ad/query/')) return answer({ data: { ads: [...videos, ad(1000000200, { image_urls: pictures })], has_more: false }, error: { code: 'ok' } });
  if (url.includes('/ad/detail/')) return answer({ data: { ad: {} }, error: { code: 'ok' } });
  appendFileSync(process.env.STAND_IN_LOG, new URL(url).pathname + '\\n');
  return url.endsWith('.png') && !url.endsWith('-11.png') ? new Response('picture bytes') : new Response('', { status: 404 });
};`)}`;

test('CRI-67 ten TikTok videos gone in a row stop further video downloads, and no picture is left out', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'local-research-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    writeFileSync(join(dir, '.gitignore'), '/research-local/\n');
    const runDir = join(dir, 'research-local', 'palm-reader', 'run');
    mkdirSync(runDir, { recursive: true });
    const approved = { ...settings, sources: ['tiktok-library'] };
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...approved, approvalDigest: settingsDigest(approved), created: '2026-12-16T00:00:00Z', phase: 'selecting', sourcesResult: {}, picks: [] }));
    writeFileSync(join(runDir, 'candidates.json'), JSON.stringify([meowdoku]));
    const picks = join(dir, 'picks.json');
    writeFileSync(picks, JSON.stringify({ picks: [{ id: meowdoku.id, why: 'Cat placement logic puzzles.' }], skips: [] }));
    const log = join(dir, 'requests.log');
    const env = { ...process.env, TIKTOK_CLIENT_KEY: 'made-up-key', TIKTOK_CLIENT_SECRET: 'made-up-secret', STAND_IN_LOG: log };
    const result = spawnSync(process.execPath, ['--import', goneStandIn, bin, 'collect', runDir, picks], { cwd: dir, encoding: 'utf8', env });
    assert.equal(result.status, 0, result.stderr);
    const asked = readFileSync(log, 'utf8').trim().split('\n');
    assert.equal(asked.filter(path => path.endsWith('.mp4')).length, 10);
    assert.equal(asked.filter(path => path.endsWith('.png')).length, 11);
    const ads = JSON.parse(readFileSync(join(runDir, 'ads.json'), 'utf8'));
    assert.match(ads.find(a => a.format === 'image').reason, /media link answered 404/);
    assert.deepEqual(readdirSync(join(runDir, 'images')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Local research does not load the team Notion or Keychain modules', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'local-research-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    const input = join(dir, 'settings.json');
    writeFileSync(input, JSON.stringify({ ...settings, approved: false }));
    const result = spawnSync(process.execPath, ['--import', importGuard, bin, 'find', input], { cwd: dir, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Provide the app and search words approved/);
    assert.doesNotMatch(result.stderr, /Team credential module imported/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CRI-50 refuses an unignored or symlinked research destination before searching', () => {
  const dir = mkdtempSync(join(tmpdir(), 'local-research-'));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    const input = join(dir, 'settings.json');
    writeFileSync(input, JSON.stringify(settings));
    const invoke = () => spawnSync(process.execPath, [bin, 'find', input], { cwd: dir, encoding: 'utf8' });
    let result = invoke();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not ignored by Git/);
    writeFileSync(join(dir, '.gitignore'), '/research-local/\n');
    mkdirSync(join(dir, 'elsewhere'));
    symlinkSync(join(dir, 'elsewhere'), join(dir, 'research-local'));
    result = invoke();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Symlink refused/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
