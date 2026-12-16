// Intent (CRI-2 part own-winners): through the real `ci` command against a Notion stand-in - our own videos are read from the
// Creative videos lists, ranked by the results file, taken one by one only for the winners on the UA Manager's approved step,
// and end as an "Our winners" section above the competitor patterns on the app's Patterns page for the Video Lead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { startFake } from './fake-notion.mjs';
import { ACTIONS, snapshot } from '../lib/steps.mjs';

const run = promisify(execFile);
const ci = fileURLToPath(new URL('../bin/ci', import.meta.url));
const A = 'AAAAAAAAAA1'; const B = 'BBBBBBBBBB2'; const C = 'CCCCCCCCCC3';
// reav's own measurement of a public 15 s promo (see teardown.test.mjs): 8 shots.
const CUTS = [0, 2.333333, 6.533333, 7.533333, 9.433333, 10.633333, 10.966667, 13.0];
const reading = () => ({
  hook: { shown: 'Crown logo reveal beside a phone.', on_screen_text: 'Sudoku King', why_it_stops_the_scroll: 'A glowing logo burst in the first seconds.' },
  visual_style: 'Flat 2D promo, phone mockup, blurred colour backdrops.',
  components: [{ name: 'hook', start: 0, end: 2.3, what: 'Logo reveal.' }, { name: 'gameplay', start: 2.3, end: 10.6, what: 'Grid fills.' }, { name: 'win', start: 11, end: 13, what: 'Congratulations screen.' }, { name: 'end_card', start: 13, end: 15, what: 'Logo.' }],
  absent: ['twist_or_fail', 'call_to_action'], text_and_voice: 'On-screen name only; speech not transcribed.', sound: 'Music near 160 BPM.', call_to_action: 'None shown.', why_it_likely_works: 'Cuts on the beat and a solved grid.', intro_code: 'mini', outro_code: 'gall'
});
const listRow = (ds, title, href) => ({ id: `row-${title}`, parent: { type: 'data_source_id', data_source_id: ds }, raw: {}, properties: { Variation: { title: [{ plain_text: title }] }, Youtube: { rich_text: href ? [{ plain_text: 'Link', href }] : [] }, Concept: { multi_select: [{ name: 'Losing' }] } } });
const CSV = ['Video,Network,Spend,Impressions,Installs', `https://youtu.be/${A},google,518,410000,820`, `https://youtu.be/${B},google,4300,3000000,4500`, `https://youtu.be/${C},google,7200,4800000,6000`, 'Haru Meme Losing 16:9,meta,500,100000,400'].join('\n');

async function machine({ videoHome = true } = {}) {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-winners-'));
  const workspace = join(dir, 'work'); const media = join(dir, 'media'); const home = join(dir, 'home');
  await mkdir(join(workspace, 'projects', 'harudoku'), { recursive: true }); await mkdir(home);
  await writeFile(join(workspace, 'projects', 'harudoku', 'notion.json'), JSON.stringify({ hub_page_id: 'hub1', ads: { id: 'adsdb', dataSourceId: 'ds1' } }));
  const config = join(dir, 'settings.json');
  await writeFile(config, JSON.stringify({ role: 'ua_manager', video_home: videoHome, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u-ua', video_lead: 'u-vl' }, time_limit_minutes: 2880, workspace, media_dir: media, databases: { harudoku: 'nsdb' }, creative_lists: { harudoku: ['listsPage'] } }));
  fake.state.hubs.push({ id: 'hub1', url: 'https://notion.test/hub1', parent: { page_id: 'root' }, title: 'HaruDoku creative research' });
  fake.state.databases.push({ id: 'db2025', parent: { page_id: 'listsPage' }, title: [{ plain_text: '2025' }], data_sources: [{ id: 'ds2025' }] });
  fake.state.pages.push(listRow('ds2025', 'Haru Losing Freeze', `https://youtube.com/shorts/${A}?feature=share`), listRow('ds2025', 'Haru Wining B Christmas', `https://youtu.be/${B}`), listRow('ds2025', 'Haru Gameplay jail 2', `https://www.youtube.com/watch?v=${C}`), listRow('ds2025', 'Haru Meme Losing 16:9', null));
  for (const id of [A, B, C]) { const ev = join(media, 'harudoku', `own-${id}`); await mkdir(join(ev, 'measures'), { recursive: true }); await writeFile(join(ev, 'manifest.json'), JSON.stringify({ facts: { duration: 15.046531, aspect: '9:16' } })); await writeFile(join(ev, 'measures', 'shots.json'), JSON.stringify(CUTS.map((t, i) => ({ shot: i + 1, start_time: t })))); }
  const results = join(dir, 'results.csv'); await writeFile(results, CSV);
  const file = join(dir, 'td.json'); await writeFile(file, JSON.stringify(reading()));
  const hooks = join(dir, 'hooks.json'); await writeFile(hooks, JSON.stringify({ summary: 'Our best videos open on a lost round.', hooks: [{ title: 'Lost round first', what: 'The first seconds show the loss.', videos: [A, B], so_what: 'Open briefs on the loss.' }] }));
  // HOME is empty so the tests never reach a reav installed on the developer's computer.
  const cli = async (...args) => { try { return { ok: true, out: (await run('node', [ci, ...args], { env: { ...process.env, HOME: home, CREATIVE_INTEL_CONFIG: config } })).stdout }; } catch (e) { return { ok: false, err: e.stderr }; } };
  return { fake, dir, workspace, results, file, hooks, cli };
}
const approve = (fake, step) => { const row = fake.state.pages.find(p => p.id === step); const get = key => row.properties[key].rich_text.map(t => t.plain_text).join(''); row.raw.Status = row.properties.Status = { select: { name: 'Running' } }; row.properties.Result = { rich_text: [{ plain_text: `confirmed-notion ${snapshot({ action: get('Action'), settings: get('Settings') })}` }] }; };
const cards = fake => fake.state.pages.filter(p => p.parent.database_id === 'nsdb');
const settingsOf = card => card.raw.Settings.rich_text.map(t => t.text.content).join('');

test('the proposal ranks the videos read from the Notion lists and goes to the UA Manager as one card', async () => {
  const m = await machine();
  try {
    const out = await m.cli('winners-propose', 'harudoku', '--results', m.results);
    assert.ok(out.ok, out.err);
    const [card] = cards(m.fake);
    assert.equal(card.raw.Action.rich_text[0].text.content, ACTIONS.winners);
    assert.equal(card.raw.Approver.people[0].id, 'u-ua');
    assert.deepEqual(settingsOf(card).split('\n').filter(l => l.startsWith('Winner:')).map(l => l.split(' | ')[0]), [`Winner: ${A}`, `Winner: ${B}`, `Winner: ${C}`]);
    assert.match(settingsOf(card), /Winner: AAAAAAAAAA1 \| #1 Haru Losing Freeze, 2 installs per 1,000 impressions \(1.\d\d times a typical video of that network\), 820 installs, \$518 spend/);
    const saved = JSON.parse(await readFile(join(m.workspace, 'projects', 'harudoku', 'winners.json'), 'utf8'));
    assert.equal(saved.stepId, card.id); assert.equal(saved.skipped.noLink, 1);
    assert.ok(m.fake.state.requests.every(r => r.method === 'GET' || r.method === 'POST' && (r.path === 'pages' || r.path.endsWith('/query'))), 'the lists were only read');
  } finally { await m.fake.close(); }
});

test('a computer that is not a video home refuses every winners command', async () => {
  const m = await machine({ videoHome: false });
  try {
    for (const args of [['winners-propose', 'harudoku', '--results', m.results], ['winners-fetch', 'harudoku', 'x', A], ['winners-save', 'harudoku', 'x', A, m.file], ['winners-section', 'harudoku', 'x', m.hooks]]) {
      const out = await m.cli(...args);
      assert.equal(out.ok, false); assert.match(out.err, /only on a video home computer/);
    }
  } finally { await m.fake.close(); }
});

test('a winner is fetched or saved only on the approved step, and only if the step still lists it', async () => {
  const m = await machine();
  try {
    assert.ok((await m.cli('winners-propose', 'harudoku', '--results', m.results)).ok);
    const step = cards(m.fake)[0].id;
    const pending = await m.cli('winners-save', 'harudoku', step, A, m.file);
    assert.equal(pending.ok, false); assert.match(pending.err, /not Running/);
    approve(m.fake, step);
    const reach = await m.cli('winners-fetch', 'harudoku', step, A);
    assert.equal(reach.ok, false); assert.match(reach.err, /reav is not installed/, 'an approved winner gets as far as reav');
    const off = await m.cli('winners-fetch', 'harudoku', step, 'ZZZZZZZZZZ9');
    assert.equal(off.ok, false); assert.match(off.err, /not one of the winners on the approved step/);
    // A person deletes the third winner before approving: it can no longer be saved.
    const row = m.fake.state.pages.find(p => p.id === step);
    const kept = settingsOf(row).split('\n').filter(l => !l.includes(C)).join('\n');
    row.raw.Settings = { rich_text: [{ text: { content: kept } }] }; row.properties.Settings = { rich_text: [{ plain_text: kept }] };
    row.properties.Result = { rich_text: [{ plain_text: `confirmed-notion ${snapshot({ action: ACTIONS.winners, settings: kept })}` }] };
    const dropped = await m.cli('winners-save', 'harudoku', step, C, m.file);
    assert.equal(dropped.ok, false); assert.match(dropped.err, /not one of the winners on the approved step/);
    assert.ok((await m.cli('winners-save', 'harudoku', step, A, m.file)).ok);
    const kept2 = JSON.parse(await readFile(join(m.workspace, 'projects', 'harudoku', 'own-winners', `${A}.json`), 'utf8'));
    assert.equal(kept2.rank, 1); assert.equal(kept2.teardown.pace.shots, 8);
  } finally { await m.fake.close(); }
});

test('a second proposal makes the first approved step stale', async () => {
  const m = await machine();
  try {
    assert.ok((await m.cli('winners-propose', 'harudoku', '--results', m.results)).ok);
    const first = cards(m.fake)[0].id; approve(m.fake, first);
    assert.ok((await m.cli('winners-propose', 'harudoku', '--results', m.results)).ok);
    const stale = await m.cli('winners-save', 'harudoku', first, A, m.file);
    assert.equal(stale.ok, false); assert.match(stale.err, /does not match the last winners proposal/);
  } finally { await m.fake.close(); }
});

test('the Our winners section goes first on the Patterns page, survives a competitor patterns run, and goes to the Video Lead', async () => {
  const m = await machine();
  try {
    assert.ok((await m.cli('winners-propose', 'harudoku', '--results', m.results)).ok);
    const step = cards(m.fake)[0].id; approve(m.fake, step);
    const early = await m.cli('winners-section', 'harudoku', step, m.hooks);
    assert.equal(early.ok, false); assert.match(early.err, /No approved winner has a saved teardown/);
    for (const id of [A, B]) assert.ok((await m.cli('winners-save', 'harudoku', step, id, m.file)).ok);
    const made = await m.cli('winners-section', 'harudoku', step, m.hooks);
    assert.ok(made.ok, made.err);
    const page = m.fake.state.hubs.find(h => h.title === 'Patterns: harudoku');
    const text = block => (block[block.type].rich_text ?? []).map(t => t.text.content).join('');
    const blocks = () => m.fake.state.blocks.get(m.fake.state.blocks.get(page.id).find(b => b.type === 'toggle').id).slice(1);
    assert.equal(text(blocks()[0]), 'Our winners');
    assert.ok(blocks().some(b => b.type === 'bulleted_list_item' && /^Results: 2 installs per 1,000 impressions \(1\.\d\d times a typical video of that network\), 820 installs, \$518 spend \(google\)$/.test(text(b))));
    assert.ok(text(blocks().find(b => b.type === 'paragraph' && /^Our own videos ranked/.test(text(b)))).includes('2 of 3 approved winners'));
    assert.equal(cards(m.fake).length, 1, 'winners section does not create another approval');
    assert.match(await readFile(join(m.workspace, 'projects', 'harudoku', 'own-winners.md'), 'utf8'), /^# Our winners: harudoku/);
    // Competitor teardowns and patterns arrive later; the patterns run keeps our winners on top.
    const td = { hook: { shown: 'a', on_screen_text: 'b', why_it_stops_the_scroll: 'c' }, visual_style: 'v', components: [{ name: 'hook', start: 0, end: 2, what: 'w' }], absent: ['gameplay'], pace: { shots: 4, average_shot_seconds: 2, duration_seconds: 8 }, text_and_voice: 't', sound: 's', call_to_action: 'cta', why_it_likely_works: 'y' };
    await mkdir(join(m.workspace, 'projects', 'harudoku', 'teardowns'), { recursive: true });
    for (const id of ['1120217957592147', '1129435459794319', '1129435459794320']) await writeFile(join(m.workspace, 'projects', 'harudoku', 'teardowns', `${id}.json`), JSON.stringify({ libraryId: id, studio: 'Easybrain', teardown: td }));
    const patterns = join(m.dir, 'patterns.json'); await writeFile(patterns, JSON.stringify({ summary: 'Logo-first promos.', patterns: [{ title: 'Logo opens', what: 'Name first.', ads: ['1120217957592147', '1129435459794319'], so_what: 'Test it.' }] }));
    assert.ok((await m.cli('patterns', 'harudoku', patterns)).ok);
    assert.equal(m.fake.state.hubs.filter(h => h.title === 'Patterns: harudoku').length, 1);
    assert.ok((await m.cli('patterns-propose', 'harudoku')).ok);
    const card = cards(m.fake).at(-1);
    assert.equal(card.raw.Approver.people[0].id, 'u-vl'); assert.equal(card.raw.Action.rich_text[0].text.content, ACTIONS.patterns);
    assert.match(settingsOf(card), /Content digest: [a-f0-9]{16}/);
    const kinds = blocks().filter(b => b.type.startsWith('heading')).map(text);
    assert.equal(kinds[0], 'Our winners'); assert.ok(kinds.indexOf('Competitor patterns') > kinds.indexOf('1. Haru Losing Freeze'));
    assert.ok(kinds.includes('Measured across the teardowns'));
    // Running the winners section again keeps the competitor part.
    assert.ok((await m.cli('winners-section', 'harudoku', step, m.hooks)).ok);
    assert.ok(blocks().filter(b => b.type.startsWith('heading')).map(text).includes('1. Logo opens'), 'the competitor patterns are still there');
    assert.equal(text(blocks()[0]), 'Our winners');
  } finally { await m.fake.close(); }
});

test('the project folder holds text only', async () => {
  const m = await machine();
  try {
    assert.ok((await m.cli('winners-propose', 'harudoku', '--results', m.results)).ok);
    const step = cards(m.fake)[0].id; approve(m.fake, step);
    assert.ok((await m.cli('winners-save', 'harudoku', step, A, m.file)).ok);
    for (const name of await readdir(join(m.workspace, 'projects', 'harudoku', 'own-winners'))) assert.match(name, /\.(md|json)$/);
  } finally { await m.fake.close(); }
});

test('a Patterns page made before this release is not rebuilt without its competitor part', async () => {
  const m = await machine();
  try {
    assert.ok((await m.cli('winners-propose', 'harudoku', '--results', m.results)).ok);
    const step = cards(m.fake)[0].id; approve(m.fake, step);
    assert.ok((await m.cli('winners-save', 'harudoku', step, A, m.file)).ok);
    await writeFile(join(m.workspace, 'projects', 'harudoku', 'patterns.json'), JSON.stringify({ app: 'harudoku', page: 'https://notion.test/p', teardowns: 3 }));
    const out = await m.cli('winners-section', 'harudoku', step, m.hooks);
    assert.equal(out.ok, false); assert.match(out.err, /made by an earlier release; run ci patterns harudoku again/);
    assert.equal(m.fake.state.hubs.filter(h => h.title === 'Patterns: harudoku').length, 0);
  } finally { await m.fake.close(); }
});
