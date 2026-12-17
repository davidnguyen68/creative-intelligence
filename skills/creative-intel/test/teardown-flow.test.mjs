// Intent (CRI-2 part ad-teardown): through the real `ci` command against a Notion stand-in - teardowns are saved only for the
// exact ads on the UA Manager's approved step and only on a video home machine; each lands on its Notion row and in
// projects/<app>/teardowns/; patterns need three teardowns and go to a Video Lead card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { startFake } from './fake-notion.mjs';
import { ACTIONS, snapshot, shortlistDigest, batchSettings } from '../lib/steps.mjs';
import { settingsFromBlocks } from '../lib/shortlist.mjs';

const run = promisify(execFile);
const ci = fileURLToPath(new URL('../bin/ci', import.meta.url));
const IDS = ['1120217957592147', '1129435459794319', '1129435459794320', '1129435459794321'];
// Real reav numbers for a public 15 s promo (see teardown.test.mjs): 8 shots.
const CUTS = [0, 2.333333, 6.533333, 7.533333, 9.433333, 10.633333, 10.966667, 13.0];
const reading = () => ({
  hook: { shown: 'Crown logo reveal beside a phone.', on_screen_text: 'Sudoku King', why_it_stops_the_scroll: 'A glowing logo burst in the first seconds.' },
  visual_style: 'Flat 2D promo, phone mockup, blurred colour backdrops.',
  components: [{ name: 'hook', start: 0, end: 2.3, what: 'Logo reveal.' }, { name: 'gameplay', start: 2.3, end: 10.6, what: 'Grid fills.' }, { name: 'win', start: 11, end: 13, what: 'Congratulations screen.' }, { name: 'end_card', start: 13, end: 15, what: 'Logo.' }],
  absent: ['twist_or_fail', 'call_to_action'], text_and_voice: 'On-screen name only; speech not transcribed.', sound: 'Music near 160 BPM.', call_to_action: 'None shown.', why_it_likely_works: 'Cuts on the beat and a solved grid.', intro_code: 'mini', outro_code: 'gall'
});

async function machine({ videoHome = true, contrast = false } = {}) {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-flow-'));
  const workspace = join(dir, 'work'); const media = join(dir, 'media');
  await mkdir(join(workspace, 'projects', 'harudoku'), { recursive: true });
  await writeFile(join(workspace, 'projects', 'harudoku', 'notion.json'), JSON.stringify({ hub_page_id: 'hub1', ads: { id: 'adsdb', dataSourceId: 'ds1' } }));
  const config = join(dir, 'settings.json');
  await writeFile(config, JSON.stringify({ role: 'ua_manager', video_home: videoHome, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u-ua', video_lead: 'u-vl' }, time_limit_minutes: 2880, workspace, media_dir: media, databases: { harudoku: 'nsdb' } }));
  fake.state.hubs.push({ id: 'hub1', url: 'https://notion.test/hub1', parent: { page_id: 'root' }, title: 'HaruDoku creative research' });
  IDS.forEach((id, i) => fake.state.pages.push({
    id: `row${i}`, parent: { type: 'data_source_id', data_source_id: 'ds1' }, raw: {},
    properties: { 'Library ID': { title: [{ plain_text: id }] }, Studio: { rich_text: [{ plain_text: contrast && i === 3 ? 'Playrix' : 'Easybrain' }] }, Length: { rich_text: [{ plain_text: '0:15' }] }, 'Days running': { number: 100 - i }, Copies: { number: 2 }, 'Send to analysis': { checkbox: i < 3 }, 'Ad Library link': { url: `https://www.facebook.com/ads/library/?id=${id}` }, Video: { files: [{ type: 'file', name: `${id}.mp4`, file: { url: `https://file.notion.so/${id}.mp4` } }] } }
  }));
  fake.state.sources.set('ds1', {});
  for (const id of IDS) { const ev = join(media, 'harudoku', id); await mkdir(join(ev, 'measures'), { recursive: true }); await writeFile(join(ev, 'manifest.json'), JSON.stringify({ facts: { duration: 15.046531, aspect: '16:9' } })); await writeFile(join(ev, 'measures', 'shots.json'), JSON.stringify(CUTS.map((t, i) => ({ shot: i + 1, start_time: t })))); }
  const file = join(dir, 'td.json'); await writeFile(file, JSON.stringify(reading()));
  const cli = async (...args) => { if (['store', 'fetch', 'fetch-all', 'teardown-save'].includes(args[0])) args.splice(3, 0, 'batch-card'); try { return { ok: true, out: (await run('node', [ci, ...args], { env: { ...process.env, CREATIVE_INTEL_CONFIG: config } })).stdout }; } catch (e) { return { ok: false, err: e.stderr }; } };
  const list = { approved: true, stepId: 'shortlist-step', minInstalls: 100000, apps: [{ id: 'com.easybrain.sudoku.android', title: 'Sudoku.com', studio: 'Easybrain', installs: '100M+', why: 'Number puzzle' }] };
  if (contrast) list.apps.push({ id: 'com.playrix.gardenscapes', title: 'Gardenscapes', studio: 'Playrix', installs: '100M+', why: 'Puzzle game' });
  await writeFile(join(workspace, 'projects', 'harudoku', 'shortlist.json'), JSON.stringify(list));
  const proposed = await cli('propose-collect', 'harudoku'); if (!proposed.ok) throw Error(proposed.err);
  const card = cardOf(fake);
  const batch = IDS.slice(0, 3).map(libraryId => ({ libraryId, format: 'video', active: true, videoUrl: 'https://video.xx.fbcdn.net/video.mp4', studio: 'Easybrain', packageName: list.apps[0].id, competitorApp: list.apps[0].title, adLibraryLink: `https://www.facebook.com/ads/library/?id=${libraryId}`, storeLink: `https://play.google.com/store/apps/details?id=${list.apps[0].id}` }));
  if (contrast) batch.push({ ...batch[0], libraryId: IDS[3], studio: 'Playrix', packageName: list.apps[1].id, competitorApp: list.apps[1].title, adLibraryLink: `https://www.facebook.com/ads/library/?id=${IDS[3]}`, storeLink: `https://play.google.com/store/apps/details?id=${list.apps[1].id}` });
  const selected = { runDate: '2026-12-16', stepId: card.id, stepEditedTime: card.last_edited_time, shortlist: shortlistDigest(list), shortlistStep: list.stepId, appleIds: {}, studios: [{ ads: batch }] };
  await writeFile(join(workspace, 'projects', 'harudoku', 'ads.json'), JSON.stringify(selected));
  const batchPage = { id: 'batch-card', parent: { database_id: 'nsdb' }, last_edited_by: { id: 'bot' }, last_edited_time: 't1', raw: {}, properties: { App: { rich_text: [{ plain_text: 'harudoku' }] }, Name: { title: [{ plain_text: 'Approve selected ads' }] }, Status: { select: { name: 'Pending' } }, Action: { rich_text: [{ plain_text: ACTIONS.store }] }, Settings: { rich_text: [{ plain_text: batchSettings(selected, card.id) }] }, Approver: { people: [{ id: 'u-ua' }] } } };
  fake.state.pages.push(batchPage); approve(fake, 'batch-card');
  return { fake, dir, workspace, file, cli };
}
// What `ci status <id> Running --confirm <snapshot>` leaves on the card: Running, last edited by the integration, snapshot in Result.
const approve = (fake, step) => { const row = fake.state.pages.find(p => p.id === step); const get = key => row.properties[key].rich_text.map(t => t.plain_text).join(''); row.raw.Status = row.properties.Status = { select: { name: 'Running' } }; row.properties.Result = { rich_text: [{ plain_text: `confirmed-notion ${snapshot({ action: get('Action'), settings: settingsFromBlocks(fake.state.blocks.get(step) ?? []) ?? get('Settings') })}` }] }; };
const cardOf = fake => fake.state.pages.find(p => p.parent.database_id === 'nsdb');

test('CRI-22: collect approval includes the top-ad analysis rule', async () => {
  const m = await machine();
  try {
    const card = cardOf(m.fake); assert.equal(card.raw.Action.rich_text[0].text.content, ACTIONS.collect);
    assert.equal(card.raw.Approver.people[0].id, 'u-ua');
    assert.match(settingsFromBlocks(m.fake.state.blocks.get(card.id)), /Analysis top: 10/);
    const separate = await m.cli('teardown-propose', 'harudoku'); assert.equal(separate.ok, false);
  } finally { await m.fake.close(); }
});

test('CRI-22: the collect card limit permits only the highest-signal eligible ad', async () => {
  const m = await machine();
  try {
    const card = cardOf(m.fake); const blocks = m.fake.state.blocks.get(card.id);
    const heading = blocks.findIndex(b => b.type === 'heading_2' && b.heading_2.rich_text[0].text.content === 'Analysis top');
    blocks[heading + 1].paragraph.rich_text[0].text.content = '1';
    approve(m.fake, card.id);
    const rejected = await m.cli('teardown-save', 'harudoku', card.id, IDS[1], m.file);
    assert.equal(rejected.ok, false); assert.match(rejected.err, /not among the approved top 1/);
    const accepted = await m.cli('teardown-save', 'harudoku', card.id, IDS[0], m.file);
    assert.ok(accepted.ok, accepted.err);
  } finally { await m.fake.close(); }
});

test('a saved teardown lands on its row and in projects/<app>/teardowns, and only for an ad on the approved step', async () => {
  const m = await machine();
  try {
    const step = cardOf(m.fake).id;
    const pending = await m.cli('teardown-save', 'harudoku', step, IDS[0], m.file);
    assert.equal(pending.ok, false); assert.match(pending.err, /not Running/);
    approve(m.fake, step);
    const saved = await m.cli('teardown-save', 'harudoku', step, IDS[0], m.file);
    assert.ok(saved.ok, saved.err);
    const row = m.fake.state.pages.find(p => p.id === 'row0').raw;
    assert.equal(row['On video home'].checkbox, true);
    assert.equal(row.Pace.rich_text[0].text.content, '8 shots in 0:15.0, average shot 1.881 s (measured by reav)');
    const md = await readFile(join(m.workspace, 'projects', 'harudoku', 'teardowns', `${IDS[0]}.md`), 'utf8');
    assert.match(md, /^# Teardown: 1120217957592147/); assert.match(md, /Studio: Easybrain/); assert.match(md, /Why it likely works \(inferred\)/);
    assert.ok((await readdir(join(m.workspace, 'projects', 'harudoku', 'teardowns'))).every(n => /\.(md|json)$/.test(n)));
    const unsafe = await m.cli('teardown-save', 'harudoku', step, '../other', m.file);
    assert.equal(unsafe.ok, false); assert.match(unsafe.err, /Not an ad key/);
    const other = await m.cli('teardown-save', 'harudoku', step, IDS[3], m.file);
    assert.equal(other.ok, false); assert.match(other.err, /not among the approved top/);
    assert.equal(m.fake.state.pages.find(p => p.id === 'row3').raw['On video home'], undefined);
  } finally { await m.fake.close(); }
});

test('a computer that is not a video home refuses to fetch or save', async () => {
  const m = await machine({ videoHome: false });
  try {
    for (const args of [['fetch', 'harudoku', 'x', IDS[0]], ['teardown-save', 'harudoku', 'x', IDS[0], m.file]]) {
      const out = await m.cli(...args);
      assert.equal(out.ok, false); assert.match(out.err, /only on a video home computer/);
    }
  } finally { await m.fake.close(); }
});

test('patterns need three saved teardowns, replace the Patterns page, and go to the Video Lead as a card', async () => {
  const m = await machine();
  try {
    const step = cardOf(m.fake).id; approve(m.fake, step);
    const patterns = join(m.dir, 'patterns.json');
    await writeFile(patterns, JSON.stringify({ summary: 'Logo-first promos with steady beat cuts.', patterns: [{ title: 'Logo reveal opens', what: 'The game name is the first thing shown.', ads: [IDS[0], IDS[1]], so_what: 'Test a name-first opening.' }] }));
    assert.ok((await m.cli('teardown-save', 'harudoku', step, IDS[0], m.file)).ok);
    assert.ok((await m.cli('teardown-save', 'harudoku', step, IDS[1], m.file)).ok);
    const early = await m.cli('patterns', 'harudoku', patterns);
    assert.equal(early.ok, false); assert.match(early.err, /at least 3 saved teardowns; harudoku has 2/);
    assert.ok((await m.cli('teardown-save', 'harudoku', step, IDS[2], m.file)).ok);
    const made = await m.cli('patterns', 'harudoku', patterns);
    assert.ok(made.ok, made.err);
    assert.equal(m.fake.state.hubs.filter(h => h.title === 'Patterns: harudoku').length, 1);
    assert.ok((await m.cli('patterns', 'harudoku', patterns)).ok);
    assert.equal(m.fake.state.hubs.filter(h => h.title === 'Patterns: harudoku').length, 1);
    const md = await readFile(join(m.workspace, 'projects', 'harudoku', 'patterns.md'), 'utf8');
    assert.match(md, /Ads analysed: 3/); assert.match(md, /Seen in: 1120217957592147 \(Easybrain\), 1129435459794319 \(Easybrain\)/);
    assert.ok((await m.cli('patterns-propose', 'harudoku')).ok);
    const card = m.fake.state.pages.filter(p => p.parent.database_id === 'nsdb').at(-1);
    assert.equal(card.raw.Approver.people[0].id, 'u-vl');
    assert.equal(card.raw.Action.rich_text[0].text.content, ACTIONS.patterns);
    assert.match(card.raw.Settings.rich_text[0].text.content, /Teardowns: 3/);
    const bad = join(m.dir, 'bad.json'); await writeFile(bad, JSON.stringify({ summary: 's', patterns: [{ title: 't', what: 'w', ads: [IDS[0], '999999999999'], so_what: 'x' }] }));
    assert.match((await m.cli('patterns', 'harudoku', bad)).err, /no saved teardown/);
  } finally { await m.fake.close(); }
});

// Intent (CRI-22 part close-the-learning-loop, item 6): a pattern can carry a contrast set of ads that ran under 7 days; the
// days running are kept when each teardown is saved, and the contrast ads are measured apart from the long-runners.
test('patterns with a contrast set keep the early stops out of the counts and print them as their own section', async () => {
  const m = await machine({ contrast: true });
  try {
    const early = m.fake.state.pages.find(p => p.id === 'row3'); early.properties['Send to analysis'] = { checkbox: true }; early.properties['Days running'] = { number: 3 };
    const step = cardOf(m.fake).id; approve(m.fake, step);
    for (const id of IDS) { const result = await m.cli('teardown-save', 'harudoku', step, id, m.file); assert.ok(result.ok, result.err); }
    const saved = JSON.parse(await readFile(join(m.workspace, 'projects', 'harudoku', 'teardowns', `${IDS[3]}.json`), 'utf8'));
    assert.equal(saved.days_running, 3);
    const body = contrast => ({ summary: 'Logo-first promos with steady beat cuts.', contrast, patterns: [{ title: 'Logo reveal opens', what: 'The game name is first.', ads: [IDS[0], IDS[1]], so_what: 'Test a name-first opening.' }] });
    const file = join(m.dir, 'patterns.json');
    await writeFile(file, JSON.stringify(body({ ads: [IDS[0]], what: 'x' })));
    assert.match((await m.cli('patterns', 'harudoku', file)).err, /ran 100 days; a contrast ad ran under 7 days/);
    await writeFile(file, JSON.stringify(body({ ads: [IDS[3]], what: 'The early stops show the gameplay before the logo.' })));
    const made = await m.cli('patterns', 'harudoku', file); assert.ok(made.ok, made.err);
    const project = join(m.workspace, 'projects', 'harudoku');
    const md = await readFile(join(project, 'patterns.md'), 'utf8');
    assert.match(md, /Ads analysed: 3/);
    assert.match(md, /Ads that ran under 7 days \(1\): 1129435459794321 \(Playrix\)/);
    assert.match(md, /Reading \(inferred\): The early stops show the gameplay before the logo\./);
    assert.match(md, /Intro codes \(naming guide\), 3 of 3 ads coded: mini 3/);
    assert.deepEqual(JSON.parse(await readFile(join(project, 'patterns.json'), 'utf8')).contrast.ads, [IDS[3]]);
    await writeFile(file, JSON.stringify(body({ ads: [IDS[3], IDS[2]], what: 'x' })));
    assert.match((await m.cli('patterns', 'harudoku', file)).err, /ran 98 days/);
  } finally { await m.fake.close(); }
});
