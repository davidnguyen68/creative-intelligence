// Intent: one row per Library ID; Notion keeps each MP4 (link first, then temp upload, then a flag); reruns add rows,
// refresh links and last seen, and never delete (CRI-2 brief, captain messages 562 and the part's rules).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { startFake } from './fake-notion.mjs';

const { storeAds } = await import('../lib/store.mjs');
const { setupHub, ADS_VIEWS } = await import('../lib/setup.mjs');

const ad = (libraryId, started, copies, extra = {}) => ({
  libraryId, adLibraryLink: `https://www.facebook.com/ads/library/?id=${libraryId}`, competitorApp: 'Meowdoku', packageName: 'com.oakever.meowdoku',
  studio: 'Oakever Games', pageName: 'Meowdoku', pageUrl: 'https://www.facebook.com/meowdoku', headline: 'Meowdoku: Brain Puzzle', duration: '1:17',
  started, daysRunning: Math.floor((new Date('2026-12-16') - new Date(started)) / 864e5), copies, platforms: ['Facebook', 'Instagram'],
  videoUrl: `https://video.fbcdn.net/${libraryId}.mp4`, posterUrl: `https://scontent.fbcdn.net/${libraryId}.jpg`, euReach: null, ...extra
});
const localCopies = async () => (await readdir(tmpdir())).filter(n => n.startsWith('ci-video-'));
const flat = page => Object.fromEntries(Object.entries(page.raw).map(([k, v]) => [k, v]));

test('a new ad becomes one row with every column, the MP4 and the top-10 tick', async () => {
  const fake = await startFake();
  try {
    const ads = [ad('1120217957592147', '2026-11-15', 1), ad('1129435459794319', '2026-11-16', 3)];
    const result = await storeAds({ ads, dataSourceId: 'ds1', today: '2026-12-16' });
    assert.deepEqual(result, { added: 2, refreshed: 0, attached: 2, flagged: 0 });
    const row = flat(fake.state.pages[0]);
    assert.equal(row['Video link'].url, ads[0].videoUrl);
    assert.equal(row['Start date'].date.start, '2026-11-15');
    assert.equal(row['Last seen'].date.start, '2026-12-16');
    assert.equal(row['Days running'].number, 31);
    assert.deepEqual(row.Platforms.multi_select.map(p => p.name), ['Facebook', 'Instagram']);
    assert.equal(row['MP4 not attached'].checkbox, false);
    assert.equal(row['Send to analysis'].checkbox, true);
    assert.equal(row['On video home'].checkbox, false);
    assert.equal(row.Video.files[0].type, 'file_upload');
  } finally { await fake.close(); }
});

test('only the 10 longest-running ads are ticked for analysis', async () => {
  const fake = await startFake();
  try {
    const ads = Array.from({ length: 12 }, (_, i) => ad(`${1000000000000000 + i}`, new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), 1));
    await storeAds({ ads, dataSourceId: 'ds1', today: '2026-12-16' });
    const ticked = fake.state.pages.filter(p => p.raw['Send to analysis'].checkbox);
    assert.equal(ticked.length, 10);
    assert.equal(fake.state.pages.find(p => p.raw['Library ID'].title[0].text.content === '1000000000000011').raw['Send to analysis'].checkbox, false);
  } finally { await fake.close(); }
});

test('a refused link falls back to a temp upload, multi-part when large, and the local copy is deleted', async () => {
  const fake = await startFake({ refuseLinks: true });
  try {
    const big = Buffer.alloc(21 * 1024 * 1024);
    const before = await localCopies();
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', today: '2026-12-16', fetchVideo: async () => big });
    assert.equal(result.attached, 1);
    const upload = [...fake.state.uploads.values()].find(u => u.mode === 'multi_part');
    assert.equal(upload.number_of_parts, 3);
    assert.equal(upload.parts.length, 3);
    assert.equal(upload.status, 'uploaded');
    assert.deepEqual(await localCopies(), before);
  } finally { await fake.close(); }
});

test('when link and upload both fail the row is flagged MP4 not attached and the temp copy is gone', async () => {
  const fake = await startFake({ refuseLinks: true, refuseUploads: true });
  try {
    const before = await localCopies();
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1)], dataSourceId: 'ds1', today: '2026-12-16', fetchVideo: async () => Buffer.alloc(1024) });
    assert.equal(result.flagged, 1);
    const row = flat(fake.state.pages[0]);
    assert.equal(row['MP4 not attached'].checkbox, true);
    assert.match(row.Notes.rich_text[0].text.content, /upload failed/);
    assert.equal(row.Video, undefined);
    assert.deepEqual(await localCopies(), before);
  } finally { await fake.close(); }
});

test('a rerun adds new ads, refreshes links and last seen, keeps ads that left the Library, and keeps people\'s tick', async () => {
  const fake = await startFake();
  try {
    await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1), ad('2200733270819687', '2026-10-29', 2)], dataSourceId: 'ds1', today: '2026-12-10' });
    fake.state.pages[0].properties['Send to analysis'] = { checkbox: false };
    fake.state.pages[0].raw['Send to analysis'] = { checkbox: false };
    const result = await storeAds({ ads: [ad('1120217957592147', '2026-11-15', 1, { videoUrl: 'https://video.fbcdn.net/fresh.mp4', daysRunning: 36 }), ad('1129435459794319', '2026-11-16', 3)], dataSourceId: 'ds1', today: '2026-12-16' });
    assert.equal(result.added, 1); assert.equal(result.refreshed, 1);
    assert.equal(fake.state.pages.length, 3);
    assert.equal(fake.state.requests.filter(r => r.method === 'DELETE').length, 0);
    const refreshed = flat(fake.state.pages[0]);
    assert.equal(refreshed['Video link'].url, 'https://video.fbcdn.net/fresh.mp4');
    assert.equal(refreshed['Last seen'].date.start, '2026-12-16');
    assert.equal(refreshed['Send to analysis'].checkbox, false);
    assert.equal(flat(fake.state.pages[1])['Last seen'].date.start, '2026-12-10');
  } finally { await fake.close(); }
});

test('setup makes the hub databases and four sorted views on Competitor ads', async () => {
  const fake = await startFake();
  try {
    const hub = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    assert.deepEqual(fake.state.databases.map(d => d.title[0].text.content), ['Next steps', 'Competitor apps', 'Competitor ads']);
    const adsDb = fake.state.databases[2];
    assert.equal(adsDb.properties['Competitor app'].relation.data_source_id, hub.apps.dataSourceId);
    for (const name of ['Send to analysis', 'On video home', 'EU reach', 'Start date', 'Days running', 'Copies', 'Platforms', 'Ad Library link', 'Video link', 'Poster']) assert.ok(adsDb.properties[name], name);
    assert.deepEqual(fake.state.views.map(v => [v.name, v.sorts[0].property, v.sorts[0].direction]), ADS_VIEWS.map(v => [v.name, v.property, 'descending']));
  } finally { await fake.close(); }
});
