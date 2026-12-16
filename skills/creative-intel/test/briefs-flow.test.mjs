// Intent (CRI-2 part ad-briefs): through the real `ci` command against a Notion stand-in - briefs are drafted only after the
// Video Lead approved the patterns; each is an Ad briefs row and a file in projects/<app>/briefs/ with the same variant names;
// every hand-off (Draft, Approved, In production, Final cut approved, Live) is a Next step for its named approvers and moves
// the brief only when all of them approved the exact version listed.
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
const IDS = ['1120217957592147', '1129435459794319', '1129435459794320'];
const NAMES = ['hda_vid_gameplay_catsolve_cute_wincta_15s_v1', 'hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2', 'hda_vid_gameplay_catsolve_cute_wincta_20s_v3', 'hda_vid_gameplay_catsolve_cute_wincta_4x5_15s_v4'];
// Real reav numbers for a public 15 s promo (8 shots), as in teardown-flow.test.mjs.
const teardown = { pace: { shots: 8, average_shot_seconds: 1.881, duration_seconds: 15, aspect: '16:9' }, components: [{ name: 'hook', start: 0, end: 2.3 }, { name: 'gameplay', start: 2.3, end: 10.6 }, { name: 'win', start: 11, end: 13 }, { name: 'end_card', start: 13, end: 15 }] };
const concept = (patch = {}) => ({
  game_code: 'hda', title: 'Cat solves the grid', idea: 'A cat paws numbers into a sudoku grid until the board lights up.', theme: 'gameplay', recipe: 'catsolve', intro: 'cute', outro: 'wincta',
  pattern: 'Logo reveal opens', reference_ads: [IDS[0]], footage: 'Our HaruDoku level 12 capture and the Haru cat idle loop.',
  base: { hook: 'A cat paw lands on the grid.', length_seconds: 15 },
  variants: [{ change: 'hook', value: 'The grid is almost full and one cell blinks.', why: 'Tests a puzzle-first opening.' }, { change: 'length', value: 20, why: 'Tests a longer middle.' }, { change: 'ratio', value: '4:5', why: 'Tests feed framing.' }],
  ...patch
});
const plainOf = (rt = []) => rt.map(t => t.text?.content ?? t.plain_text).join('');

async function machine({ patternsApproved = true } = {}) {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-briefs-'));
  const workspace = join(dir, 'work'); const project = join(workspace, 'projects', 'harudoku');
  await mkdir(join(project, 'teardowns'), { recursive: true });
  await writeFile(join(project, 'notion.json'), JSON.stringify({ hub_page_id: 'hub1', ads: { id: 'adsdb', dataSourceId: 'ds1' } }));
  await writeFile(join(project, 'patterns.json'), JSON.stringify({ app: 'harudoku', page: 'https://notion.test/patterns', teardowns: 3, patterns: [{ title: 'Logo reveal opens', what: 'w', ads: [IDS[0], IDS[1]], so_what: 's' }, { title: 'Grid fills on the beat', what: 'w', ads: [IDS[1], IDS[2]], so_what: 's' }] }));
  for (const id of IDS) await writeFile(join(project, 'teardowns', `${id}.json`), JSON.stringify({ libraryId: id, studio: 'Easybrain', teardown }));
  const config = join(dir, 'settings.json');
  await writeFile(config, JSON.stringify({ role: 'ua_manager', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u-ua', product_lead: 'u-pl', video_lead: 'u-vl' }, time_limit_minutes: 2880, workspace, databases: { harudoku: 'nsdb' } }));
  fake.state.hubs.push({ id: 'hub1', url: 'https://notion.test/hub1', parent: { page_id: 'root' }, title: 'HaruDoku creative research' });
  IDS.forEach((id, i) => fake.state.pages.push({ id: `row${i}`, parent: { type: 'data_source_id', data_source_id: 'ds1' }, raw: {}, properties: { 'Library ID': { title: [{ plain_text: id }] } } }));
  fake.state.pages.push({ id: 'pcard', parent: { database_id: 'nsdb' }, last_edited_by: { id: 'bot' }, raw: {}, properties: { App: { rich_text: [{ plain_text: 'harudoku' }] }, Name: { title: [{ plain_text: 'Approve the patterns' }] }, Status: { select: { name: patternsApproved ? 'Done' : 'Pending' } }, Action: { rich_text: [{ plain_text: ACTIONS.patterns }] }, Approver: { people: [{ id: 'u-vl' }] } } });
  const file = join(dir, 'brief.json');
  const save = async (patch, name = file) => { await writeFile(name, JSON.stringify(concept(patch))); return cli('briefs-save', 'harudoku', name); };
  const cli = async (...args) => { try { return { ok: true, out: (await run('node', [ci, ...args], { env: { ...process.env, CREATIVE_INTEL_CONFIG: config } })).stdout }; } catch (e) { return { ok: false, err: e.stderr }; } };
  return { fake, dir, project, file, cli, save };
}
// What `ci status <id> Running --confirm <snapshot>` leaves on a card.
const approve = (fake, step) => { const row = fake.state.pages.find(p => p.id === step); const get = key => plainOf(row.properties[key].rich_text); row.raw.Status = row.properties.Status = { select: { name: 'Running' } }; row.properties.Result = { rich_text: [{ plain_text: `confirmed ${snapshot({ action: get('Action'), settings: get('Settings') })}` }] }; };
const cards = (fake, action) => fake.state.pages.filter(p => p.parent.database_id === 'nsdb' && p.id !== 'pcard' && plainOf(p.raw.Action?.rich_text) === action);
const briefRow = fake => fake.state.pages.find(p => p.parent.data_source_id && p.parent.data_source_id !== 'ds1');
const status = fake => briefRow(fake).raw.Status.select.name;

test('briefs wait for the Video Lead to approve the patterns', async () => {
  const m = await machine({ patternsApproved: false });
  try {
    const out = await m.save();
    assert.equal(out.ok, false); assert.match(out.err, /Video Lead has not approved the patterns/);
    assert.equal(m.fake.state.databases.length, 0);
  } finally { await m.fake.close(); }
});

test('a saved brief is an Ad briefs row related to its reference ads and patterns page, and a file, with the same variant names', async () => {
  const m = await machine();
  try {
    const out = await m.save(); assert.ok(out.ok, out.err);
    const db = m.fake.state.databases.find(d => d.title[0].plain_text === 'Ad briefs');
    assert.equal(db.properties['Reference ads'].relation.data_source_id, 'ds1');
    assert.deepEqual(db.properties.Status.select.options.map(o => o.name), ['Draft', 'Approved', 'In production', 'Final cut approved', 'Live']);
    const row = briefRow(m.fake).raw;
    assert.deepEqual(row['Reference ads'].relation, [{ id: 'row0' }]);
    assert.equal(row['Patterns page'].url, 'https://notion.test/patterns');
    assert.equal(row.Status.select.name, 'Draft'); assert.equal(row.Owner.select.name, 'Video Team');
    assert.deepEqual(row.Cuts.multi_select.map(c => c.name), ['9:16', '4:5', '1:1']);
    assert.equal(plainOf(row.Length.rich_text), '15 s (variants: 20 s)');
    assert.equal(plainOf(row['Variant names'].rich_text), NAMES.join('\n'));
    assert.match(plainOf(row['reav recipe'].rich_text), /about 8 shots in 15 s/);
    const md = await readFile(join(m.project, 'briefs', 'cat-solves-the-grid.md'), 'utf8');
    for (const name of NAMES) assert.match(md, new RegExp(`- ${name} \\|`));
    const index = JSON.parse(await readFile(join(m.project, 'briefs', 'index.json'), 'utf8'));
    assert.deepEqual(index.map(v => v.variant_name), NAMES);
    assert.deepEqual(JSON.parse(await readFile(join(m.project, 'naming.json'), 'utf8')), { app: 'harudoku', game_code: 'hda' });
    assert.ok((await readdir(join(m.project, 'briefs'))).every(n => /\.(md|json)$/.test(n)));
  } finally { await m.fake.close(); }
});

test('saving a Draft again updates its row and keeps one; a different game code is refused', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    assert.ok((await m.save({ idea: 'A cat paws a sudoku grid and the board lights up.' })).ok);
    assert.equal(m.fake.state.pages.filter(p => p.parent.data_source_id && p.parent.data_source_id !== 'ds1').length, 1);
    assert.equal(m.fake.state.databases.filter(d => d.title[0].plain_text === 'Ad briefs').length, 1);
    const other = await m.save({ game_code: 'hdi' });
    assert.equal(other.ok, false); assert.match(other.err, /already uses the game code hda/);
  } finally { await m.fake.close(); }
});

test('two approvers each get a step for the same briefs, and the brief is Approved only when both approved', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    const out = await m.cli('briefs-propose', 'harudoku'); assert.ok(out.ok, out.err);
    const steps = cards(m.fake, ACTIONS.briefs_approved);
    assert.deepEqual(steps.map(c => c.raw.Approver.people[0].id), ['u-ua', 'u-pl']);
    assert.equal(plainOf(steps[0].raw.Settings.rich_text), plainOf(steps[1].raw.Settings.rich_text));
    assert.match(plainOf(steps[0].raw.Settings.rich_text), /^Brief: id-\d+ \| Cat solves the grid \| version [0-9a-f]{16}\nVariants: hda_vid_gameplay_catsolve_cute_wincta_15s_v1, /);
    const again = await m.cli('briefs-propose', 'harudoku'); assert.equal(again.ok, false); assert.match(again.err, /already has an open approved step/);
    const [ua, pl] = steps.map(c => c.id);
    const pending = await m.cli('briefs-advance', 'harudoku', 'approved', ua, pl); assert.equal(pending.ok, false); assert.match(pending.err, /not Running/);
    approve(m.fake, ua);
    const half = await m.cli('briefs-advance', 'harudoku', 'approved', ua, pl); assert.equal(half.ok, false); assert.match(half.err, /not Running/);
    assert.equal(status(m.fake), 'Draft');
    approve(m.fake, pl);
    const one = await m.cli('briefs-advance', 'harudoku', 'approved', ua); assert.equal(one.ok, false); assert.match(one.err, /2 Next step ids/);
    const done = await m.cli('briefs-advance', 'harudoku', 'approved', ua, pl); assert.ok(done.ok, done.err);
    assert.equal(status(m.fake), 'Approved');
    assert.deepEqual(steps.map(c => c.raw.Status.select.name), ['Done', 'Done']);
    assert.equal(JSON.parse(await readFile(join(m.project, 'briefs', 'cat-solves-the-grid.json'), 'utf8')).brief.status, 'Approved');
    const again2 = await m.cli('briefs-advance', 'harudoku', 'approved', ua, pl); assert.equal(again2.ok, false);
  } finally { await m.fake.close(); }
});

test('a brief edited after its step was proposed does not move, and an Approved brief is not overwritten', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    assert.ok((await m.cli('briefs-propose', 'harudoku')).ok);
    const [ua, pl] = cards(m.fake, ACTIONS.briefs_approved).map(c => c.id);
    assert.ok((await m.save({ idea: 'A cat paws a sudoku grid and the board lights up.' })).ok);
    approve(m.fake, ua); approve(m.fake, pl);
    const stale = await m.cli('briefs-advance', 'harudoku', 'approved', ua, pl); assert.equal(stale.ok, false); assert.match(stale.err, /changed after the step was proposed/);
    assert.equal(status(m.fake), 'Draft');
  } finally { await m.fake.close(); }
});

test('a brief walks Draft, Approved, In production, Final cut approved and Live, each by its own approvers', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    const gates = [['approved', ['u-ua', 'u-pl'], 'Approved'], ['production', ['u-vl'], 'In production'], ['final', ['u-pl'], 'Final cut approved'], ['live', ['u-ua'], 'Live']];
    for (const [gate, approvers, to] of gates) {
      const early = gate === 'approved' ? { ok: true } : await m.cli('briefs-propose', 'harudoku', '--gate', gate === 'live' ? 'production' : 'live');
      if (gate !== 'approved') { assert.equal(early.ok, false); assert.match(early.err, /No brief is/); }
      assert.ok((await m.cli('briefs-propose', 'harudoku', '--gate', gate)).ok);
      const steps = cards(m.fake, ACTIONS[`briefs_${gate}`]);
      assert.deepEqual(steps.map(c => c.raw.Approver.people[0].id), approvers);
      steps.forEach(c => approve(m.fake, c.id));
      const out = await m.cli('briefs-advance', 'harudoku', gate, ...steps.map(c => c.id)); assert.ok(out.ok, out.err);
      assert.equal(status(m.fake), to);
    }
    const index = JSON.parse(await readFile(join(m.project, 'briefs', 'index.json'), 'utf8'));
    assert.ok(index.every(v => v.status === 'Live'));
    const over = await m.save(); assert.equal(over.ok, false); assert.match(over.err, /already Live/);
  } finally { await m.fake.close(); }
});

test('a step for another action or approver cannot move a brief', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    assert.ok((await m.cli('briefs-propose', 'harudoku')).ok);
    const [ua, pl] = cards(m.fake, ACTIONS.briefs_approved).map(c => c.id);
    approve(m.fake, ua); approve(m.fake, pl);
    const swapped = await m.cli('briefs-advance', 'harudoku', 'approved', pl, ua); assert.equal(swapped.ok, false); assert.match(swapped.err, /not assigned to the UA Manager/);
    const wrongGate = await m.cli('briefs-advance', 'harudoku', 'live', ua); assert.equal(wrongGate.ok, false); assert.match(wrongGate.err, /exact step/);
    assert.equal(status(m.fake), 'Draft');
  } finally { await m.fake.close(); }
});

test('approvers who edited their steps to list different briefs cannot move either brief', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    assert.ok((await m.save({ title: 'Cat races the clock', recipe: 'catclock', pattern: 'Grid fills on the beat', reference_ads: [IDS[2]] }, join(m.dir, 'second.json'))).ok);
    assert.ok((await m.cli('briefs-propose', 'harudoku')).ok);
    const [ua, pl] = cards(m.fake, ACTIONS.briefs_approved);
    const lines = plainOf(pl.raw.Settings.rich_text).split('\n');
    pl.properties.Settings = { rich_text: [{ plain_text: lines.slice(0, 3).join('\n') }] };
    approve(m.fake, ua.id); approve(m.fake, pl.id);
    const out = await m.cli('briefs-advance', 'harudoku', 'approved', ua.id, pl.id);
    assert.equal(out.ok, false); assert.match(out.err, /different briefs or versions/);
    assert.deepEqual(m.fake.state.pages.filter(p => p.parent.data_source_id && p.parent.data_source_id !== 'ds1').map(p => p.raw.Status.select.name), ['Draft', 'Draft']);
  } finally { await m.fake.close(); }
});
