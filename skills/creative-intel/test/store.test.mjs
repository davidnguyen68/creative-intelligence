// Intent: one row per Library ID; Notion keeps each MP4 and poster (link first, then temp upload, then a flag); reruns add rows,
// refresh links and last seen, and never delete; the ten longest-running ads start ticked (CRI-2 brief and the part's rules).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { startFake } from './fake-notion.mjs';
import { parseMaterial } from '../lib/tiktok.mjs';
import { parseCreatives, toAd } from '../lib/googleads.mjs';
import { shortName } from '../lib/adlibrary.mjs';
import { AD_MEDIA_HOSTS, TIKTOK_MEDIA_HOSTS, POSTER_ONLY_HOSTS } from '../lib/media.mjs';

const { storeAds, initSelection, initSelectionOnce, markBoard } = await import('../lib/store.mjs');

const ad = (libraryId, started, copies, extra = {}) => ({
  libraryId, adLibraryLink: `https://www.facebook.com/ads/library/?id=${libraryId}`, competitorApp: 'Meowdoku', packageName: 'com.oakever.meowdoku',
  studio: 'Oakever Games', pageName: 'Meowdoku', pageUrl: 'https://www.facebook.com/meowdoku', headline: 'Meowdoku: Brain Puzzle', duration: '1:17',
  started, daysRunning: Math.floor((new Date('2026-12-16') - new Date(started)) / 864e5), copies, platforms: ['Facebook', 'Instagram'],
  videoUrl: `https://video.xx.fbcdn.net/${libraryId}.mp4`, posterUrl: `https://scontent.xx.fbcdn.net/${libraryId}.jpg`, euReach: null, ...extra
});
const localCopies = async () => (await readdir(tmpdir())).filter(n => n.startsWith('ci-media-'));
const bytes = n => async (_url, path) => writeFile(path, Buffer.alloc(n));
const title = page => page.raw['Library ID'].title[0].text.content;

test('a new ad becomes one row with every column, and the MP4 and poster', async () => {
  const fake = await startFake();
  try {
    const ads = [ad('1120217957592147', '2026-11-15', 1), ad('1129435459794319', '2026-11-16', 3)];
    const result = await storeAds({ ads, dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(result.added, 2); assert.equal(result.attached, 2); assert.equal(result.flagged, 0);
    const row = fake.state.pages[0].raw;
    assert.equal(row['Video link'].url, ads[0].videoUrl);
    assert.equal(row['Start date'].date.start, '2026-11-15');
    assert.equal(row['Last seen'].date.start, '2026-12-16');
    assert.equal(row['Days running'].number, 31);
    assert.deepEqual(row.Platforms.multi_select.map(p => p.name), ['Facebook', 'Instagram']);
    assert.equal(row['MP4 not attached'].checkbox, false);
    assert.equal(row['Send to analysis'].checkbox, false);
    assert.equal(row['On video home'].checkbox, false);
    assert.equal(row.Video.files[0].type, 'file_upload');
    assert.equal(row.Poster.files[0].type, 'file_upload');
  } finally { await fake.close(); }
});

test('only the 10 longest-running ads are ticked for analysis (one studio each here)', async () => {
  const fake = await startFake();
  try {
    const unique = Array.from({ length: 11 }, (_, i) => ad(`${1000000000000000 + i}`, new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), 1, { studio: `Studio ${i}` }));
    const ads = [...unique, unique[0], unique[0], unique[1]];
    const result = await storeAds({ ads, dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(result.added, 11); assert.equal(fake.state.pages.length, 11);
    assert.equal(fake.state.pages.filter(p => p.raw['Send to analysis'].checkbox).length, 0);
    assert.equal(await initSelection('ds1'), 10);
    assert.equal(fake.state.pages.filter(p => p.raw['Send to analysis'].checkbox).length, 10);
    assert.equal(fake.state.pages.find(p => title(p) === '1000000000000010').raw['Send to analysis'].checkbox, false);
    assert.equal(fake.state.pages.find(p => title(p) === '1000000000000000').raw['Send to analysis'].checkbox, true);
  } finally { await fake.close(); }
});

test('a refused link falls back to a temp upload, multi-part when large, and the local copy is deleted', async () => {
  const fake = await startFake({ refuseLinks: true });
  try {
    const before = await localCopies();
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-16', fetchFile: bytes(21 * 1024 * 1024) });
    assert.equal(result.attached, 1);
    const upload = [...fake.state.uploads.values()].find(u => u.mode === 'multi_part');
    assert.deepEqual(upload.parts, [10485760, 10485760, 1048576]);
    assert.equal(upload.status, 'uploaded');
    assert.deepEqual(await localCopies(), before);
  } finally { await fake.close(); }
});

test('when link and upload both fail the row is flagged, the error stays out of Notes and the temp copy is gone', async () => {
  const fake = await startFake({ refuseLinks: true, refuseUploads: true });
  try {
    const before = await localCopies();
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-16', fetchFile: bytes(1024) });
    assert.equal(result.flagged, 1);
    const row = fake.state.pages[0].raw;
    assert.equal(row['MP4 not attached'].checkbox, true);
    assert.match(row['MP4 error'].rich_text[0].text.content, /upload failed/);
    assert.equal(row.Notes, undefined);
    assert.equal(row.Video, undefined);
    assert.deepEqual(await localCopies(), before);
  } finally { await fake.close(); }
});

test('a video link outside Meta\'s media hosts is never fetched or handed to Notion', async () => {
  const fake = await startFake();
  try {
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1, { videoUrl: 'https://169.254.169.254/latest/meta-data/x.mp4', posterUrl: null })], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(result.flagged, 1);
    assert.equal(fake.state.requests.filter(r => r.path.startsWith('file_uploads')).length, 0);
  } finally { await fake.close(); }
});

test('a Library ID that is not a number is refused before any write', async () => {
  const fake = await startFake();
  try {
    await assert.rejects(storeAds({ ads: [ad('../../etc/passwd', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-16' }), /Not an ad key/);
    assert.equal(fake.state.pages.length, 0);
  } finally { await fake.close(); }
});

test('the same Library ID twice in a batch makes one row and takes one ranking slot', async () => {
  const fake = await startFake();
  try {
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1), ad('1120217957592147', '2026-11-15', 1), ad('1129435459794319', '2026-11-16', 3)], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(result.added, 2);
    assert.equal(fake.state.pages.length, 2);
  } finally { await fake.close(); }
});

test('a rerun adds new ads, refreshes links and last seen, keeps ads that left the Library, and keeps people\'s tick', async () => {
  const fake = await startFake();
  try {
    await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1), ad('2200733270819687', '2026-10-29', 2)], dataSourceId: 'ds1', observed: '2026-12-10' });
    fake.state.pages[0].raw['Send to analysis'] = { checkbox: false };
    fake.state.pages[0].properties['Send to analysis'] = { checkbox: false };
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1, { videoUrl: 'https://video.xx.fbcdn.net/fresh.mp4', daysRunning: 36 }), ad('1129435459794319', '2026-11-16', 3)], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(result.added, 1); assert.equal(result.refreshed, 1);
    assert.equal(fake.state.pages.length, 3);
    assert.equal(fake.state.requests.filter(r => r.method === 'DELETE').length, 0);
    const refreshed = fake.state.pages[0].raw;
    assert.equal(refreshed['Video link'].url, 'https://video.xx.fbcdn.net/fresh.mp4');
    assert.equal(refreshed['Last seen'].date.start, '2026-12-16');
    assert.equal(refreshed['Send to analysis'].checkbox, false);
    assert.equal(fake.state.pages[1].raw['Last seen'].date.start, '2026-12-10');
  } finally { await fake.close(); }
});

test('data observed earlier than what a row holds never moves its last seen date back', async () => {
  const fake = await startFake();
  try {
    await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-16' });
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1, { videoUrl: 'https://video.xx.fbcdn.net/stale.mp4' })], dataSourceId: 'ds1', observed: '2026-12-10' });
    assert.equal(result.stale, 1);
    assert.equal(fake.state.pages[0].raw['Last seen'].date.start, '2026-12-16');
    assert.notEqual(fake.state.pages[0].raw['Video link'].url, 'https://video.xx.fbcdn.net/stale.mp4');
  } finally { await fake.close(); }
});

test('a refresh retries a missing poster and a missing MP4 without touching the team\'s Notes', async () => {
  const fake = await startFake({ refuseLinks: true, refuseUploads: true });
  try {
    await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-10', fetchFile: bytes(10) });
    fake.state.pages[0].raw.Notes = { rich_text: [{ text: { content: 'Team: check the hook' } }] };
    fake.state.pages[0].properties.Notes = { rich_text: [{ plain_text: 'Team: check the hook' }] };
    await fake.close();
    const second = await startFake({ refuseLinks: true });
    second.state.pages.push(...fake.state.pages);
    try {
      const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-16', fetchFile: bytes(10) });
      assert.equal(result.attached, 1);
      const row = second.state.pages[0].raw;
      assert.equal(row.Video.files[0].type, 'file_upload');
      assert.equal(row.Poster.files[0].type, 'file_upload');
      assert.equal(row['MP4 not attached'].checkbox, false);
      assert.equal(row.Notes.rich_text[0].text.content, 'Team: check the hook');
    } finally { await second.close(); }
  } finally { await fake.close().catch(() => {}); }
});

test('rows written by another route get the top-10 default when the caller runs it', async () => {
  const fake = await startFake();
  try {
    const seed = (i, days) => fake.state.pages.push({ id: `p${i}`, parent: { data_source_id: 'ds1' }, properties: { Studio: { rich_text: [{ plain_text: `Studio ${i}` }] }, Video: { files: [{ type: 'file', name: `${1000000000000000 + i}.mp4`, file: { url: 'https://file.notion.so/x.mp4' } }] }, 'Library ID': { title: [{ plain_text: `${1000000000000000 + i}` }] }, 'Days running': { number: days }, Copies: { number: 1 }, 'Send to analysis': { checkbox: false } }, raw: {} });
    for (let i = 0; i < 12; i++) seed(i, 40 - i);
    assert.equal(await initSelection('ds1'), 10);
    assert.equal(fake.state.pages.filter(p => p.raw['Send to analysis']?.checkbox).length, 10);
  } finally { await fake.close(); }
});

test('the same Library ID twice in one batch is one row', async () => {
  const fake = await startFake();
  try {
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1), ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(result.added, 1); assert.equal(result.refreshed, 0);
    assert.equal(fake.state.pages.length, 1);
  } finally { await fake.close(); }
});

const seedBoard = async fake => {
  fake.state.databases.push({ id: 'ads-db', parent: {}, data_sources: [{ id: 'ds1' }], title: [{ plain_text: 'Competitor ads' }] });
  const ads = Array.from({ length: 12 }, (_, i) => ad(`${1000000000000000 + i}`, new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), 1, { studio: `Studio ${i}` }));
  return ads;
};
const ticked = fake => fake.state.pages.filter(p => p.raw['Send to analysis']?.checkbox).length;
const once = () => initSelectionOnce({ databaseId: 'ads-db', dataSourceId: 'ds1' });

test('a board with no trial gets the top-10 default once collected ads are stored, and a later choice is never undone', async () => {
  const fake = await startFake();
  try {
    const ads = await seedBoard(fake);
    assert.equal(await once(), null, 'nothing stored yet');
    await storeAds({ ads, dataSourceId: 'ds1', observed: '2026-12-16' });
    await markBoard('ads-db', 'stored');
    assert.equal(await once(), 10);
    fake.state.pages.forEach(p => { p.raw['Send to analysis'] = { checkbox: false }; p.properties['Send to analysis'] = { checkbox: false }; });
    assert.equal(await once(), null);
    assert.equal(ticked(fake), 0);
  } finally { await fake.close(); }
});

test('a board waiting for trial ads is ranked once, after both the stored ads and the trial ads are in, in either order', async () => {
  for (const order of [['stored', 'trial'], ['trial', 'stored']]) {
    const fake = await startFake();
    try {
      const ads = await seedBoard(fake);
      await markBoard('ads-db', 'awaitingTrial');
      await storeAds({ ads, dataSourceId: 'ds1', observed: '2026-12-16' });
      assert.equal(await once(), null);
      await markBoard('ads-db', order[0]);
      assert.equal(await once(), null, `${order[0]} alone is not the complete board`);
      await markBoard('ads-db', order[1]);
      assert.equal(await once(), 10);
      assert.equal(await once(), null);
    } finally { await fake.close(); }
  }
});

// Intent: rows from TikTok and Google carry a Source and each source's own signals, MP4s are kept in Notion where the library
// serves a file, and a Google ad that is only a YouTube video is marked as having no file, not as a failure (goal: extra sources).
const tiktokAds = JSON.parse(await readFile(new URL('./fixtures/tiktok-games-us-180.json', import.meta.url), 'utf8')).data.materials
  .map(m => parseMaterial(m, { region: 'US', period: 180, apps: [], shortName }));
const googleCreatives = parseCreatives(JSON.parse(await readFile(new URL('./fixtures/google-playrix-creatives.json', import.meta.url), 'utf8')));
const NOW = new Date('2026-12-16T09:00:00Z');
const googleAd = (creative, videoId) => toAd(creative, { studio: 'Playrix', now: NOW, videoId, advertiserId: 'AR07574878651376730113' });

test('a TikTok ad becomes a row with its Source, likes, CTR rank, budget band and MP4, and none of Meta\'s columns', async () => {
  const fake = await startFake();
  try {
    const result = await storeAds({ ads: [tiktokAds[0]], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.deepEqual([result.added, result.attached, result.flagged], [1, 1, 0]);
    const row = fake.state.pages[0].raw;
    assert.equal(title(fake.state.pages[0]), 'tiktok-7157957505971716098');
    assert.equal(row.Source.select.name, 'TikTok Creative Center');
    assert.deepEqual([row.Likes.number, row['CTR top %'].number, row.Budget.select.name], [239518, 13, 'High']);
    assert.deepEqual([row['Start date'].date, row['Days running'].number, row.Copies, row['Competitor app']], [null, null, undefined, undefined]);
    assert.deepEqual(row.Platforms.multi_select, [{ name: 'TikTok' }]);
    assert.equal(row.Video.files[0].name, 'tiktok-7157957505971716098.mp4');
    assert.equal(row['MP4 not attached'].checkbox, false);
    assert.equal(row['Video link'].url, tiktokAds[0].videoUrl);
  } finally { await fake.close(); }
});

test('a refused TikTok link is downloaded only from TikTok\'s hosts, and a Meta ad from Meta\'s', async () => {
  const fake = await startFake({ refuseLinks: true });
  try {
    const seen = [];
    const spy = async (url, path, hosts) => { seen.push([url, hosts]); await writeFile(path, Buffer.alloc(8)); };
    await storeAds({ ads: [{ ...tiktokAds[0], posterUrl: null }], dataSourceId: 'ds1', observed: '2026-12-16', fetchFile: spy });
    assert.deepEqual(seen.map(([url, hosts]) => [url, hosts]), [[tiktokAds[0].videoUrl, TIKTOK_MEDIA_HOSTS]]);
    seen.length = 0;
    await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1, { posterUrl: null })], dataSourceId: 'ds1', observed: '2026-12-16', fetchFile: spy });
    assert.deepEqual(seen.map(([, hosts]) => hosts), [AD_MEDIA_HOSTS]);
  } finally { await fake.close(); }
});

test('a Google ad becomes a row with first and last shown, the YouTube link and thumbnail, and is marked as having no file', async () => {
  const fake = await startFake();
  try {
    const youtube = googleAd(googleCreatives[2], 'uM6M-RLK2bo');
    const html5 = googleAd(googleCreatives[0], null);
    const result = await storeAds({ ads: [youtube, html5], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.deepEqual([result.added, result.attached, result.flagged, result.noFile], [2, 0, 0, 2]);
    const row = fake.state.pages[0].raw;
    assert.equal(row.Source.select.name, 'Google Ads Transparency Center');
    assert.deepEqual([row['Start date'].date.start, row['Last seen'].date.start, row['Days running'].number], ['2026-11-20', '2026-12-16', 26]);
    assert.equal(row['Video link'].url, 'https://www.youtube.com/watch?v=uM6M-RLK2bo');
    assert.equal(row.Poster.files[0].name, 'google-CR00209655057572954113.jpg');
    assert.equal(row['MP4 not attached'].checkbox, true);
    assert.match(row['MP4 error'].rich_text[0].text.content, /not a file/);
    assert.equal(row.Video, undefined);
    assert.equal(fake.state.pages[1].raw['Video link'].url, null);
    assert.equal(fake.state.requests.filter(r => r.path === 'file_uploads' && r.body.filename.endsWith('.mp4')).length, 0, 'no MP4 is requested for a Google ad');
    assert.deepEqual(POSTER_ONLY_HOSTS, ['i.ytimg.com']);
  } finally { await fake.close(); }
});

test('Meta, TikTok and Google rows of one run sit side by side with their own Source and a rerun keeps one row each', async () => {
  const fake = await startFake();
  try {
    const batch = [ad('1120217957592147', '2026-11-15', 1), tiktokAds[0], googleAd(googleCreatives[2], 'uM6M-RLK2bo')];
    await storeAds({ ads: batch, dataSourceId: 'ds1', observed: '2026-12-16' });
    const again = await storeAds({ ads: batch, dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.deepEqual([again.added, again.refreshed], [0, 3]);
    assert.deepEqual(fake.state.pages.map(p => p.raw.Source.select.name), ['Meta Ad Library', 'TikTok Creative Center', 'Google Ads Transparency Center']);
  } finally { await fake.close(); }
});

test('a Google rerun never moves Last seen back to an earlier last-shown day', async () => {
  const fake = await startFake();
  try {
    const creative = googleAd(googleCreatives[2], 'uM6M-RLK2bo');
    await storeAds({ ads: [creative], dataSourceId: 'ds1', observed: '2026-12-16' });
    await storeAds({ ads: [{ ...creative, lastShown: '2026-12-14' }], dataSourceId: 'ds1', observed: '2026-12-16' });
    assert.equal(fake.state.pages[0].raw['Last seen'].date.start, '2026-12-16');
  } finally { await fake.close(); }
});

// Intent (CRI-22 part fix-ad-selection-teardown, item 2): on a mixed board the default ticks the ads reav can read - an MP4 in Notion,
// or a Google ad's YouTube link - and skips a Google ad with no link and an ad whose MP4 failed, rather than wasting a tick on them.
test('the top-10 default skips ads with no readable video and ticks Google ads that have a YouTube link', async () => {
  const fake = await startFake();
  try {
    const seed = (id, studio, days, { mp4 = false, link = null }) => fake.state.pages.push({ id: `p${id}`, parent: { data_source_id: 'ds1' }, raw: {}, properties: { 'Library ID': { title: [{ plain_text: id }] }, Studio: { rich_text: [{ plain_text: studio }] }, 'Days running': { number: days }, Copies: { number: 1 }, 'Send to analysis': { checkbox: false }, Video: { files: mp4 ? [{ type: 'file', name: `${id}.mp4`, file: { url: 'https://file.notion.so/x.mp4' } }] : [] }, 'Video link': { url: link } } });
    seed('google-CR07574878651376730113', 'Playrix', 300, { link: 'https://www.youtube.com/watch?v=Ab3_dEfGh1J' });
    seed('google-CR07574878651376730999', 'Playrix', 290, {});
    seed('1120217957592147', 'Easybrain', 280, {});
    seed('tiktok-7157957505971716098', 'TikTok brand', 100, { mp4: true });
    assert.equal(await initSelection('ds1'), 2);
    const on = id => fake.state.pages.find(p => p.properties['Library ID'].title[0].plain_text === id).raw['Send to analysis']?.checkbox ?? false;
    assert.deepEqual(['google-CR07574878651376730113', 'google-CR07574878651376730999', '1120217957592147', 'tiktok-7157957505971716098'].map(on), [true, false, false, true]);
  } finally { await fake.close(); }
});
