// Intent (CRI-22 part fix-ad-selection-teardown): through the real `ci` command against a Notion stand-in - a ticked TikTok ad or a
// Google ad with a YouTube link reaches the teardown step (items 1, 2), `fetch-all` handles the whole approved step in one call and
// names duplicate creatives (items 3, 4), a duplicate reuses its twin's teardown only when reav's measurements agree (item 4),
// and a quick step tells the reader which ads get the standard depth (item 5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { startFake } from './fake-notion.mjs';
import { ACTIONS, snapshot, collectSettings, shortlistDigest, batchSettings } from '../lib/steps.mjs';

const run = promisify(execFile);
const ci = fileURLToPath(new URL('../bin/ci', import.meta.url));
// Real reav numbers for a public 15 s promo (teardown.test.mjs): 8 shots. DIFFERENT is another video's cut pattern.
const CUTS = [0, 2.333333, 6.533333, 7.533333, 9.433333, 10.633333, 10.966667, 13.0];
const DIFFERENT = [0, 1.5, 3, 4.5, 6, 9, 12, 14];
const TIKTOK = 'tiktok-7157957505971716098'; const COPY = '1120217957592147'; const GOOGLE = 'google-CR07574878651376730113';
const NO_LINK = 'google-CR07574878651376730999'; const OTHER = '1129435459794319';
const reading = () => ({
  hook: { shown: 'Crown logo reveal beside a phone.', on_screen_text: 'Sudoku King', why_it_stops_the_scroll: 'A glowing logo burst in the first seconds.' },
  visual_style: 'Flat 2D promo.', components: [{ name: 'hook', start: 0, end: 2.3, what: 'Logo reveal.' }, { name: 'gameplay', start: 2.3, end: 10.6, what: 'Grid fills.' }, { name: 'win', start: 11, end: 13, what: 'Congratulations screen.' }, { name: 'end_card', start: 13, end: 15, what: 'Logo.' }],
  absent: ['twist_or_fail', 'call_to_action'], text_and_voice: 'On-screen name only; speech not transcribed.', sound: 'Music.', call_to_action: 'None shown.', why_it_likely_works: 'Cuts on the beat.', intro_code: 'mini', outro_code: 'gall'
});
const mp4 = id => ({ files: [{ type: 'file', name: `${id}.mp4`, file: { url: `https://file.notion.so/${id}.mp4` } }] });

async function machine() {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-batch-'));
  const workspace = join(dir, 'work'); const media = join(dir, 'media');
  await mkdir(join(workspace, 'projects', 'harudoku'), { recursive: true });
  await writeFile(join(workspace, 'projects', 'harudoku', 'notion.json'), JSON.stringify({ hub_page_id: 'hub1', ads: { id: 'adsdb', dataSourceId: 'ds1' }, apps: { dataSourceId: 'appsds' } }));
  // reav's scripts are never run: every evidence folder below is already measured, so fetchAndMeasure reuses it.
  await mkdir(join(workspace, '.agents', 'skills', 'reav', 'scripts'), { recursive: true });
  await writeFile(join(workspace, '.agents', 'skills', 'reav', 'scripts', 'fetch.py'), '');
  const config = join(dir, 'settings.json');
  await writeFile(config, JSON.stringify({ role: 'ua_manager', video_home: true, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u-ua', video_lead: 'u-vl' }, time_limit_minutes: 2880, workspace, media_dir: media, databases: { harudoku: 'nsdb' } }));
  fake.state.hubs.push({ id: 'hub1', url: 'https://notion.test/hub1', parent: { page_id: 'root' }, title: 'HaruDoku creative research' });
  const rows = [
    [TIKTOK, 'TikTok brand', 100, mp4(TIKTOK), null], [COPY, 'Easybrain', 90, mp4(COPY), null], [OTHER, 'Easybrain', 80, mp4(OTHER), null],
    [GOOGLE, 'Playrix', 70, { files: [] }, 'https://www.youtube.com/watch?v=Ab3_dEfGh1J'], [NO_LINK, 'Playrix', 60, { files: [] }, null]
  ];
  rows.forEach(([id, studio, days, video, link], i) => fake.state.pages.push({
    id: `row${i}`, parent: { type: 'data_source_id', data_source_id: 'ds1' }, raw: {},
    properties: { 'Library ID': { title: [{ plain_text: id }] }, Studio: { rich_text: [{ plain_text: studio }] }, Length: { rich_text: [{ plain_text: '0:15' }] }, 'Days running': { number: days }, Copies: { number: 1 }, 'Send to analysis': { checkbox: true }, Video: video, 'Video link': { url: link } }
  }));
  fake.state.sources.set('ds1', {});
  fake.state.databases.push({ id: 'adsdb', description: [], parent: { page_id: 'hub1' }, title: [{ plain_text: 'Competitor ads' }] });
  for (const page of fake.state.pages.filter(p => p.parent.data_source_id === 'ds1')) page.properties.Poster = { files: [{ type: 'file', name: 'poster.jpg', file: { url: 'https://file.notion.so/poster.jpg' } }] };
  const evidence = async (id, cuts) => { const ev = join(media, 'harudoku', id); await mkdir(join(ev, 'measures'), { recursive: true }); await writeFile(join(ev, 'manifest.json'), JSON.stringify({ facts: { duration: 15.046531, aspect: '9:16' } })); await writeFile(join(ev, 'measures', 'shots.json'), JSON.stringify(cuts.map((t, i) => ({ shot: i + 1, start_time: t })))); };
  await evidence(TIKTOK, CUTS); await evidence(COPY, CUTS.map(t => t + 0.05)); await evidence(OTHER, DIFFERENT); await evidence(GOOGLE, DIFFERENT.map(t => t + 0.1));
  const file = join(dir, 'td.json'); await writeFile(file, JSON.stringify(reading()));
  const cli = async (...args) => { if (['store', 'fetch', 'fetch-all', 'teardown-save'].includes(args[0])) args.splice(3, 0, 'batch-card'); try { return { ok: true, out: (await run('node', [ci, ...args], { env: { ...process.env, CREATIVE_INTEL_CONFIG: config } })).stdout }; } catch (e) { return { ok: false, err: e.stderr, out: e.stdout }; } };
  return { fake, dir, workspace, file, cli };
}
const approve = (fake, step) => { const row = fake.state.pages.find(p => p.id === step); const get = key => row.properties[key].rich_text.map(t => t.plain_text).join(''); row.raw.Status = row.properties.Status = { select: { name: 'Running' } }; row.properties.Result = { rich_text: [{ plain_text: `confirmed-notion ${snapshot({ action: get('Action'), settings: get('Settings') })}` }] }; };
const cardOf = fake => fake.state.pages.find(p => p.parent.database_id === 'nsdb');
const approvedStep = async (m, analysis = {}) => {
  const list = { approved: true, stepId: 'shortlist-step', minInstalls: 100000, apps: [{ id: 'com.easybrain.sudoku.android', title: 'Sudoku.com', studio: 'Easybrain', installs: '100M+', why: 'Number puzzle' }, { id: 'com.playrix.gardenscapes', title: 'Gardenscapes', studio: 'Playrix', installs: '100M+', why: 'Puzzle game' }] };
  const options = { sources: ['meta', 'tiktok', 'google'], tiktok: { region: 'US', period: 30, max: 20, keep: 'all' } };
  const settings = collectSettings(list, ['Easybrain', 'Playrix'], 20, { ...options, ...analysis });
  const meta = id => ({ format: 'video', active: true, videoUrl: 'https://video.xx.fbcdn.net/video.mp4', libraryId: id, daysRunning: id === COPY ? 90 : 80, copies: 1, studio: 'Easybrain', packageName: list.apps[0].id, competitorApp: list.apps[0].title, adLibraryLink: `https://www.facebook.com/ads/library/?id=${id}`, storeLink: `https://play.google.com/store/apps/details?id=${list.apps[0].id}` });
  const google = id => ({ source: 'google', format: 'video', active: true, lastShown: '2026-12-16', libraryId: id, daysRunning: id === GOOGLE ? 70 : 60, studio: 'Playrix', pageName: 'Playrix', pageUrl: 'https://adstransparency.google.com/advertiser/AR07574878651376730113', adLibraryLink: `https://adstransparency.google.com/advertiser/AR07574878651376730113/creative/${id.slice(7)}?region=anywhere`, videoUrl: 'https://www.youtube.com/watch?v=Ab3_dEfGh1J' });
  const tiktok = { source: 'tiktok', libraryId: TIKTOK, daysRunning: 100, region: 'US', period: 30, packageName: '', adLibraryLink: `https://ads.tiktok.com/business/creativecenter/topads/${TIKTOK.slice(7)}/pc/en` };
  const id = 'collect-card'; const page = { id, parent: { database_id: 'nsdb' }, last_edited_by: { id: 'bot' }, last_edited_time: 't1', raw: {}, properties: { App: { rich_text: [{ plain_text: 'harudoku' }] }, Name: { title: [{ plain_text: 'Collect ads' }] }, Status: { select: { name: 'Pending' } }, Action: { rich_text: [{ plain_text: ACTIONS.collect }] }, Settings: { rich_text: [{ plain_text: settings }] }, Approver: { people: [{ id: 'u-ua' }] } } };
  m.fake.state.pages.push(page); approve(m.fake, id);
  const project = join(m.workspace, 'projects', 'harudoku');
  await writeFile(join(project, 'shortlist.json'), JSON.stringify(list));
  const batch = { runDate: '2026-12-16', stepId: id, stepEditedTime: 't1', shortlist: shortlistDigest(list), shortlistStep: list.stepId, appleIds: {}, studios: [{ ads: [meta(COPY), meta(OTHER)] }], google: [{ ads: [google(GOOGLE), google(NO_LINK)] }], tiktok: { ads: [tiktok] } };
  await writeFile(join(project, 'ads.json'), JSON.stringify(batch));
  const batchPage = { ...page, id: 'batch-card', properties: { ...page.properties, Action: { rich_text: [{ plain_text: ACTIONS.store }] }, Settings: { rich_text: [{ plain_text: batchSettings(batch, id) }] } } };
  m.fake.state.pages.push(batchPage); approve(m.fake, 'batch-card');
  return id;
};

test('CRI-34 captain choice: board ticks mirror the frozen approved analysis selection', async () => {
  const m = await machine();
  try {
    const step = await approvedStep(m, { analysisTop: 2 });
    m.fake.state.pages.find(p => p.id === 'row0').properties['Send to analysis'].checkbox = false;
    const out = await m.cli('store', 'harudoku', step); assert.ok(out.ok, out.err);
    const rows = m.fake.state.pages.filter(p => p.parent.data_source_id === 'ds1');
    assert.deepEqual(rows.filter(p => p.properties['Send to analysis']?.checkbox).map(p => p.properties['Library ID'].title[0].plain_text), [TIKTOK, COPY]);
    const fetched = await m.cli('fetch-all', 'harudoku', step); assert.ok(fetched.ok, fetched.err);
    assert.deepEqual(JSON.parse(fetched.out).ads.map(a => a.libraryId), [TIKTOK, COPY]);
  } finally { await m.fake.close(); }
});

test('the collect approval selects TikTok and Google videos and skips unreadable ads', async () => {
  const m = await machine();
  try {
    const step = await approvedStep(m); const out = await m.cli('fetch-all', 'harudoku', step); assert.ok(out.ok, out.err);
    assert.deepEqual(JSON.parse(out.out).ads.map(a => a.libraryId), [TIKTOK, COPY, OTHER, GOOGLE]);
  } finally { await m.fake.close(); }
});

test('the collect approval allows standard depth for all ads or quick depth for every ad', async () => {
  for (const [analysis, expected] of [[{ analysisDepth: 'standard' }, 'standard'], [{ standardTop: 0 }, 'quick']]) {
    const m = await machine();
    try {
      const step = await approvedStep(m, analysis); const out = await m.cli('fetch-all', 'harudoku', step); assert.ok(out.ok, out.err);
      assert.deepEqual(JSON.parse(out.out).ads.map(a => a.depth), [expected, expected, expected, expected]);
    } finally { await m.fake.close(); }
  }
});

test('fetch accepts a TikTok key and a Google YouTube ad, and names the depth to read each at', async () => {
  const m = await machine();
  try {
    const step = await approvedStep(m);
    const tiktok = await m.cli('fetch', 'harudoku', step, TIKTOK);
    assert.ok(tiktok.ok, tiktok.err);
    assert.deepEqual([JSON.parse(tiktok.out).depth, JSON.parse(tiktok.out).reused], ['standard', true]);
    const google = await m.cli('fetch', 'harudoku', step, GOOGLE);
    assert.ok(google.ok, google.err); assert.equal(JSON.parse(google.out).depth, 'quick');
    const none = await m.cli('fetch', 'harudoku', step, NO_LINK);
    assert.equal(none.ok, false); assert.match(none.err, /not among the approved top/);
  } finally { await m.fake.close(); }
});

test('fetch-all measures the whole approved step in one call, names the duplicate, and reports an ad it could not read', async () => {
  const m = await machine();
  try {
    const step = await approvedStep(m);
    const out = await m.cli('fetch-all', 'harudoku', step);
    assert.ok(out.ok, out.err);
    const result = JSON.parse(out.out);
    assert.deepEqual(result.ads.map(a => a.libraryId), [TIKTOK, COPY, OTHER, GOOGLE]);
    assert.deepEqual(result.duplicates, [{ libraryId: COPY, sameAs: TIKTOK }, { libraryId: GOOGLE, sameAs: OTHER }]);
    assert.deepEqual(result.read, [TIKTOK, OTHER]);
    assert.deepEqual(result.ads.map(a => a.depth), ['standard', 'standard', 'standard', 'quick']);
    assert.deepEqual(result.failed, []);
    await rm(join(m.dir, 'media', 'harudoku', OTHER, 'measures'), { recursive: true });
    const broken = await m.cli('fetch-all', 'harudoku', step);
    assert.equal(broken.ok, false, 'a failed ad makes the command exit non-zero');
    assert.deepEqual(JSON.parse(broken.out).failed, [OTHER]);
  } finally { await m.fake.close(); }
});

test('a duplicate reuses its twin\'s saved teardown with its own measured pace, and is refused for a video reav measured differently', async () => {
  const m = await machine();
  try {
    const step = await approvedStep(m);
    const early = await m.cli('teardown-save', 'harudoku', step, COPY, '--same-as', TIKTOK);
    assert.equal(early.ok, false); assert.match(early.err, /no saved teardown yet/);
    assert.ok((await m.cli('teardown-save', 'harudoku', step, TIKTOK, m.file)).ok);
    const tiktokRow = m.fake.state.pages.find(p => p.id === 'row0').raw;
    assert.equal(tiktokRow.Pace.rich_text[0].text.content, '8 shots in 0:15.0, average shot 1.881 s (measured by reav)');
    const dup = await m.cli('teardown-save', 'harudoku', step, COPY, '--same-as', TIKTOK);
    assert.ok(dup.ok, dup.err);
    assert.equal(m.fake.state.pages.find(p => p.id === 'row1').raw['On video home'].checkbox, true);
    const md = await readFile(join(m.workspace, 'projects', 'harudoku', 'teardowns', `${COPY}.md`), 'utf8');
    assert.match(md, new RegExp(`Same creative as ${TIKTOK}`));
    const different = await m.cli('teardown-save', 'harudoku', step, OTHER, '--same-as', TIKTOK);
    assert.equal(different.ok, false); assert.match(different.err, /different videos/);
    assert.equal(m.fake.state.pages.find(p => p.id === 'row2').raw['On video home'], undefined);
  } finally { await m.fake.close(); }
});

test('a TikTok teardown is saved under its key and counted by patterns once, with its duplicate left out', async () => {
  const m = await machine();
  try {
    const step = await approvedStep(m);
    for (const id of [TIKTOK, OTHER, GOOGLE]) assert.ok((await m.cli('teardown-save', 'harudoku', step, id, m.file)).ok);
    assert.ok((await m.cli('teardown-save', 'harudoku', step, COPY, '--same-as', TIKTOK)).ok);
    const patterns = join(m.dir, 'patterns.json');
    await writeFile(patterns, JSON.stringify({ summary: 'Logo-first.', patterns: [{ title: 'Logo opens', what: 'Name first.', ads: [TIKTOK, OTHER], so_what: 'Test it.' }] }));
    const made = await m.cli('patterns', 'harudoku', patterns);
    assert.ok(made.ok, made.err);
    assert.equal(JSON.parse(made.out).teardowns, 3);
    const md = await readFile(join(m.workspace, 'projects', 'harudoku', 'patterns.md'), 'utf8');
    assert.match(md, new RegExp(`Seen in: ${TIKTOK} \\(TikTok brand\\), ${OTHER} \\(Easybrain\\)`));
  } finally { await m.fake.close(); }
});
