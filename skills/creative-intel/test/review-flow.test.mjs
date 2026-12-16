// Intent (CRI-7, part review-loop of CRI-2), through the real `ci` command against a Notion stand-in: variants of Live briefs
// are scored weekly into an Our variants board related to Ad briefs and a scorecard in projects/<app>/results/; what won is
// appended once to the Patterns page; the scale, switch-off or fresh-variant proposals are one Next step the Product Lead
// approves or edits; deciding records the decision and changes no campaign. Demo runs touch no Notion.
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
import { NAMES, week1, week2 } from './review-fixtures.mjs';

const run = promisify(execFile);
const ci = fileURLToPath(new URL('../bin/ci', import.meta.url));
const plainOf = (rt = []) => rt.map(t => t.text?.content ?? t.plain_text).join('');
const brief = status => ({ slug: 'cat-solves-the-grid', row_id: 'brief-row', row_url: 'https://notion.test/brief', version: 'x', brief: { title: 'Cat solves the grid', pattern: 'Logo reveal opens', status, variants: NAMES.map((name, i) => ({ name, change: ['control', 'hook', 'length', 'ratio'][i], value: [null, 'The grid is almost full and one cell blinks.', 20, '4:5'][i] })) } });

async function machine({ status = 'Live' } = {}) {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-review-'));
  const workspace = join(dir, 'work'); const project = join(workspace, 'projects', 'harudoku');
  await mkdir(join(project, 'briefs'), { recursive: true });
  await writeFile(join(project, 'notion.json'), JSON.stringify({ hub_page_id: 'hub1', ads: { id: 'adsdb', dataSourceId: 'ds1' }, briefs: { id: 'bdb', dataSourceId: 'bds' } }));
  // The Patterns page is rebuilt from the saved teardowns and patterns, with real reav numbers for a public 15 s promo (8 shots).
  const teardown = { pace: { shots: 8, average_shot_seconds: 1.881, duration_seconds: 15, aspect: '16:9' }, components: [{ name: 'hook', start: 0, end: 2.3 }, { name: 'gameplay', start: 2.3, end: 10.6 }, { name: 'win', start: 11, end: 13 }, { name: 'end_card', start: 13, end: 15 }] };
  const ids = ['1120217957592147', '1129435459794319', '1129435459794320'];
  await mkdir(join(project, 'teardowns'), { recursive: true });
  for (const id of ids) await writeFile(join(project, 'teardowns', `${id}.json`), JSON.stringify({ libraryId: id, studio: 'Easybrain', teardown }));
  await writeFile(join(project, 'patterns.json'), JSON.stringify({ app: 'harudoku', page: 'https://notion.test/patterns', pageId: 'pp', summary: 'Three Easybrain promos.', patterns: [{ title: 'Logo reveal opens', what: 'The logo fills the first second.', ads: ids.slice(0, 2), so_what: 'Spend the first second on the logo.' }] }));
  await writeFile(join(project, 'briefs', 'cat-solves-the-grid.json'), JSON.stringify(brief(status)));
  await writeFile(join(project, 'patterns.md'), '# Patterns: harudoku\n');
  const config = join(dir, 'settings.json');
  await writeFile(config, JSON.stringify({ role: 'product_lead', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u-ua', product_lead: 'u-pl', video_lead: 'u-vl' }, time_limit_minutes: 2880, workspace, databases: { harudoku: 'nsdb' } }));
  fake.state.hubs.push({ id: 'hub1', url: 'https://notion.test/hub1', parent: { page_id: 'root' }, title: 'HaruDoku creative research' });
  fake.state.hubs.push({ id: 'pp', url: 'https://notion.test/patterns', parent: { page_id: 'hub1' }, title: 'Patterns: harudoku' });
  const cli = async (...args) => { try { return { ok: true, out: (await run('node', [ci, ...args], { env: { ...process.env, CREATIVE_INTEL_CONFIG: config } })).stdout }; } catch (e) { return { ok: false, err: e.stderr }; } };
  const score = async (readings, ...flags) => { const file = join(dir, `readings-${readings.week_start}.json`); await writeFile(file, JSON.stringify(readings)); return cli('review-score', 'harudoku', file, ...flags); };
  return { fake, dir, project, cli, score };
}
const rows = fake => fake.state.pages.filter(p => p.parent.data_source_id && p.parent.data_source_id !== 'ds1' && p.parent.data_source_id !== 'bds');
const row = (fake, name) => rows(fake).find(p => plainOf(p.raw.Name.title) === name).raw;
const steps = fake => fake.state.pages.filter(p => p.parent.database_id === 'nsdb' && plainOf(p.raw.Action?.rich_text) === ACTIONS.review);
const approve = (fake, step) => { const r = fake.state.pages.find(p => p.id === step); const get = key => plainOf(r.properties[key].rich_text); r.raw.Status = r.properties.Status = { select: { name: 'Running' } }; r.properties.Result = { rich_text: [{ plain_text: `confirmed-notion ${snapshot({ action: get('Action'), settings: get('Settings') })}` }] }; };
const pageText = fake => { const toggle = (fake.state.blocks.get('pp') ?? []).find(b => b.type === 'toggle'); return (fake.state.blocks.get(toggle?.id) ?? []).map(b => plainOf(b[b.type]?.rich_text)); };
// The wins are the end of the rebuilt page: the won heading and the lines after it.
const wonText = fake => { const all = pageText(fake); return all.slice(all.findIndex(t => t.startsWith('What won in review'))); };

test('only variants of a Live brief are scored, and an unknown ad name is refused', async () => {
  const draft = await machine({ status: 'Approved' });
  try {
    const out = await draft.score(week1); assert.equal(out.ok, false); assert.match(out.err, /Not a variant of a Live brief: hda_vid_/);
    assert.equal(draft.fake.state.databases.length, 0);
  } finally { await draft.fake.close(); }
  const m = await machine();
  try {
    const out = await m.score({ ...week1, ads: [...week1.ads, { ...week1.ads[2], variant_name: 'Some other ad' }] }); assert.equal(out.ok, false); assert.match(out.err, /Not a variant of a Live brief: Some other ad/);
  } finally { await m.fake.close(); }
});

test('scoring writes an Our variants row per variant related to its brief, a scorecard file, and the wins on the Patterns page once', async () => {
  const m = await machine();
  try {
    const out = await m.score(week1); assert.ok(out.ok, out.err);
    const db = m.fake.state.databases.find(d => d.title[0].plain_text === 'Our variants');
    assert.equal(db.properties.Brief.relation.data_source_id, 'bds');
    assert.deepEqual(db.properties.Status.select.options.map(o => o.name), ['Learning', 'Winner', 'Loser', 'Scale']);
    assert.equal(rows(m.fake).length, 4); // the two proven ads are the benchmark, not rows
    const v2 = row(m.fake, NAMES[1]);
    assert.deepEqual(v2.Brief.relation, [{ id: 'brief-row' }]);
    assert.equal(v2.Status.select.name, 'Winner'); assert.equal(v2['Hook rate'].number, 0.3239); assert.equal(v2['Cost per install'].number, 0.481);
    assert.equal(v2['Ad revenue ROAS'].number, 0.34); assert.equal(v2['D1 retention'].number, 0.25); assert.equal(v2.Falling.checkbox, false);
    assert.equal(row(m.fake, NAMES[2]).Status.select.name, 'Learning'); assert.equal(row(m.fake, NAMES[3]).Status.select.name, 'Loser');
    const card = JSON.parse(await readFile(join(m.project, 'results', '2026-12-14.json'), 'utf8'));
    assert.deepEqual(card.proposals.map(p => [p.variant_name, p.action]), [[NAMES[3], 'switch-off']]);
    assert.match(await readFile(join(m.project, 'results', '2026-12-14.md'), 'utf8'), /\| Variant \| Verdict \| Installs \(week\) \| Installs \(test\) \| Hook rate \| CTR \| Cost per install \| Ad revenue ROAS \| D1 \(95% interval\) \|/);
    assert.equal(wonText(m.fake).length, 3);
    assert.deepEqual(wonText(m.fake).map(t => t.slice(0, 120)), ['What won in review: week of 2026-12-14', `${NAMES[0]} (Winner): brief "Cat solves the grid", pattern "Logo reveal opens", the control cut. Ad revenue ROAS 28% against 2`.slice(0, 120), `${NAMES[1]} (Winner): brief "Cat solves the grid", pattern "Logo reveal opens", changed hook to The grid is almost full and one cell blinks.`.slice(0, 120)]);
    assert.match(wonText(m.fake)[2], /changed hook to The grid is almost full and one cell blinks\./);
    assert.ok(pageText(m.fake).some(t => t.includes('Logo reveal opens'))); // the rebuilt page keeps its patterns above the wins
    assert.match(await readFile(join(m.project, 'patterns.md'), 'utf8'), /### What won in review: week of 2026-12-14/);
    assert.ok((await m.score(week1)).ok);
    assert.equal(rows(m.fake).length, 4); assert.equal(wonText(m.fake).length, 3);
    assert.equal(m.fake.state.databases.filter(d => d.title[0].plain_text === 'Our variants').length, 1);
    assert.deepEqual((await readdir(join(m.project, 'results'))).sort(), ['2026-12-14.json', '2026-12-14.md', 'won.json']);
  } finally { await m.fake.close(); }
});

test('week two reads last week: Scale for the steady winner, falling flag and a fresh-variant proposal for the one that fell', async () => {
  const m = await machine();
  try {
    assert.ok((await m.score(week1)).ok); assert.ok((await m.score(week2)).ok);
    assert.equal(rows(m.fake).length, 4);
    assert.equal(row(m.fake, NAMES[0]).Status.select.name, 'Scale');
    const fading = row(m.fake, NAMES[1]);
    assert.equal(fading.Status.select.name, 'Winner'); assert.equal(fading.Falling.checkbox, true); assert.equal(fading['Previous ROAS'].number, 0.34);
    const card = JSON.parse(await readFile(join(m.project, 'results', '2026-12-21.json'), 'utf8'));
    assert.deepEqual(card.proposals.map(p => [p.variant_name, p.action]), [[NAMES[0], 'scale'], [NAMES[1], 'fresh-variant']]);
  } finally { await m.fake.close(); }
});

test('the proposals are one Next step for the Product Lead; approving it records decisions, and edits are honoured but forged numbers are not', async () => {
  const m = await machine();
  try {
    assert.ok((await m.score(week1)).ok); assert.ok((await m.score(week2)).ok);
    const out = await m.cli('review-propose', 'harudoku'); assert.ok(out.ok, out.err);
    const [step] = steps(m.fake); assert.equal(steps(m.fake).length, 1);
    assert.equal(step.raw.Approver.people[0].id, 'u-pl');
    const settings = plainOf(step.raw.Settings.rich_text);
    assert.match(settings, /^Week: 2026-12-21\nVariant: hda_vid_gameplay_catsolve_cute_wincta_15s_v1 \| scale \| [0-9a-f]{16}\nWhy: /);
    const again = await m.cli('review-propose', 'harudoku'); assert.equal(again.ok, false); assert.match(again.err, /already has an open review step/);
    const early = await m.cli('review-decide', 'harudoku', step.id); assert.equal(early.ok, false); assert.match(early.err, /not Running/);
    // The Product Lead edits the first line to keep it running and then approves; the scale line becomes a keep.
    step.properties.Settings = { rich_text: [{ plain_text: settings.replace('_v1 | scale |', '_v1 | keep |') }] };
    approve(m.fake, step.id);
    const done = await m.cli('review-decide', 'harudoku', step.id); assert.ok(done.ok, done.err);
    assert.equal(row(m.fake, NAMES[0]).Decision.select.name, 'Keep running');
    assert.equal(row(m.fake, NAMES[1]).Decision.select.name, 'Fresh variant approved');
    assert.equal(step.raw.Status.select.name, 'Done'); assert.match(plainOf(step.raw.Result.rich_text), /the UA Manager makes the changes in Meta/);
    const card = JSON.parse(await readFile(join(m.project, 'results', '2026-12-21.json'), 'utf8'));
    assert.deepEqual(card.decisions.map(d => [d.variant_name, d.action]), [[NAMES[0], 'keep'], [NAMES[1], 'fresh-variant']]);
    assert.match(await readFile(join(m.project, 'results', '2026-12-21.md'), 'utf8'), /Fresh variant approved/);
    const twice = await m.cli('review-decide', 'harudoku', step.id); assert.equal(twice.ok, false); assert.match(twice.err, /not Running/);
    const rescore = await m.score(week2); assert.equal(rescore.ok, false); assert.match(rescore.err, /scorecard is final/);
    assert.ok(m.fake.state.requests.every(r => !/campaign|adset|graph\.facebook/i.test(r.path)));
  } finally { await m.fake.close(); }
});

test('a proposal line whose digest does not match its scorecard, or a step for another approver, decides nothing', async () => {
  const m = await machine();
  try {
    assert.ok((await m.score(week1)).ok);
    assert.ok((await m.cli('review-propose', 'harudoku')).ok);
    const [step] = steps(m.fake); const settings = plainOf(step.raw.Settings.rich_text);
    step.properties.Settings = { rich_text: [{ plain_text: settings.replace(/\| [0-9a-f]{16}\n/, '| 0000000000000000\n') }] };
    approve(m.fake, step.id);
    const forged = await m.cli('review-decide', 'harudoku', step.id); assert.equal(forged.ok, false); assert.match(forged.err, /no longer matches its scorecard/);
    assert.equal(rows(m.fake).filter(r => r.raw.Decision?.select).length, 0);
    // The same week read again with other numbers (a corrected export) must be proposed afresh, not decided on the old line.
    step.properties.Settings = { rich_text: [{ plain_text: settings }] };
    assert.ok((await m.score({ ...week1, ads: week1.ads.map(a => a.variant_name === NAMES[3] ? { ...a, ad_revenue_roas: 0.2 } : a) })).ok);
    approve(m.fake, step.id);
    const stale = await m.cli('review-decide', 'harudoku', step.id); assert.equal(stale.ok, false); assert.match(stale.err, /no longer matches its scorecard/);
    assert.ok((await m.score(week1)).ok); approve(m.fake, step.id);
    step.raw.Approver = step.properties.Approver = { people: [{ id: 'u-ua' }] };
    const wrong = await m.cli('review-decide', 'harudoku', step.id); assert.equal(wrong.ok, false); assert.match(wrong.err, /not assigned to the Product Lead/);
  } finally { await m.fake.close(); }
});

test('no scorecard, or nothing worth proposing, stops review-propose', async () => {
  const m = await machine();
  try {
    const none = await m.cli('review-propose', 'harudoku'); assert.equal(none.ok, false); assert.match(none.err, /no scorecard/);
    const quiet = { ...week1, ads: week1.ads.filter(a => a.proven || a.variant_name === NAMES[0]) };
    assert.ok((await m.score(quiet)).ok);
    const empty = await m.cli('review-propose', 'harudoku'); assert.equal(empty.ok, false); assert.match(empty.err, /Nothing to propose/);
  } finally { await m.fake.close(); }
});

test('a demo run on Haru\'s live ad names writes only a demo scorecard: no Notion rows, no Patterns page change', async () => {
  const m = await machine({ status: 'Draft' });
  try {
    const live = ['Gameplay jail 2', 'Losing B remake'];
    const demo = { ...week1, ads: week1.ads.map(a => a.variant_name === NAMES[0] ? { ...a, variant_name: live[0] } : a.variant_name === NAMES[1] ? { ...a, variant_name: live[1] } : a).slice(0, 4) };
    const out = await m.score(demo, '--demo'); assert.ok(out.ok, out.err);
    const files = await readdir(join(m.project, 'results'));
    assert.deepEqual(files.sort(), ['demo-2026-12-14.json', 'demo-2026-12-14.md']);
    assert.match(await readFile(join(m.project, 'results', 'demo-2026-12-14.md'), 'utf8'), /Demo run\..*nothing was written to Notion/);
    assert.equal(m.fake.state.databases.length, 0); assert.equal(m.fake.state.pages.length, 0); assert.equal((m.fake.state.blocks.get('pp') ?? []).length, 0);
    assert.ok((await m.score({ ...demo, week_start: '2026-12-21', week_end: '2026-12-27' }, '--demo')).ok);
    assert.equal((await m.cli('review-propose', 'harudoku')).ok, false); // a demo week is never proposed
  } finally { await m.fake.close(); }
});

test('rebuilding the Patterns page with ci patterns keeps the weeks of wins', async () => {
  const m = await machine();
  try {
    assert.ok((await m.score(week1)).ok);
    const ids = ['1120217957592147', '1129435459794319', '1129435459794320'];
    const file = join(m.dir, 'patterns-input.json');
    await writeFile(file, JSON.stringify({ summary: 'Three Easybrain promos.', patterns: [{ title: 'Logo reveal opens', what: 'The logo fills the first second.', ads: ids.slice(0, 2), so_what: 'Spend the first second on the logo.' }, { title: 'Grid fills on the beat', what: 'Cells fill with the music.', ads: ids.slice(1), so_what: 'Cut on the beat.' }] }));
    const out = await m.cli('patterns', 'harudoku', file); assert.ok(out.ok, out.err);
    assert.ok(pageText(m.fake).some(t => t.includes('Grid fills on the beat')));
    assert.deepEqual(wonText(m.fake).filter(t => t.startsWith('What won')), ['What won in review: week of 2026-12-14']);
    assert.match(await readFile(join(m.project, 'patterns.md'), 'utf8'), /### What won in review: week of 2026-12-14/);
  } finally { await m.fake.close(); }
});

// Intent (CRI-22 winner_rule b): one row per variant; scoring the next week clears the old Decision, and a decision for an
// older week is not written beside a newer verdict.
test('scoring the next week clears the Decision on the variant\'s row, and a decision for the older week is refused', async () => {
  const m = await machine();
  try {
    assert.ok((await m.score(week1)).ok); assert.ok((await m.score(week2)).ok);
    assert.ok((await m.cli('review-propose', 'harudoku')).ok);
    const [step] = steps(m.fake); approve(m.fake, step.id);
    assert.ok((await m.cli('review-decide', 'harudoku', step.id)).ok);
    assert.equal(row(m.fake, NAMES[0]).Decision.select.name, 'Scale approved');
    const week3 = { week_start: '2026-12-28', week_end: '2027-01-03', ads: week2.ads };
    assert.ok((await m.score(week3)).ok);
    assert.equal(rows(m.fake).length, 4);
    assert.equal(row(m.fake, NAMES[0]).Decision.select, null); assert.equal(row(m.fake, NAMES[0])['Week of'].date.start, '2026-12-28');
    // The week 2 step proposed again would write week 2's decision beside week 3's verdict.
    const old = await m.cli('review-decide', 'harudoku', step.id); assert.equal(old.ok, false);
  } finally { await m.fake.close(); }
});

// Intent (CRI-22 winner_rule d): the CLI reads the export CSV itself.
test('ci review-score reads a Meta and BI export CSV with --week-start and --proven, and needs the week', async () => {
  const m = await machine();
  try {
    const cell = a => [a.variant_name, a.spend, a.impressions, a.video_3s_views, a.link_clicks, a.installs, `${a.ad_revenue_roas * 100}%`, `${a.d1_retention * 100}%`, a.d3_ad_revenue_per_install].join(',');
    const csv = ['Ad name,Amount spent (USD),Impressions,3-second video plays,Link clicks,Installs,Ad revenue ROAS,D1 retention,D3 ad revenue per install', ...week1.ads.map(cell)].join('\n');
    const file = join(m.dir, 'export.csv'); await writeFile(file, csv);
    const noWeek = await m.cli('review-score', 'harudoku', file); assert.equal(noWeek.ok, false); assert.match(noWeek.err, /needs --week-start/);
    const out = await m.cli('review-score', 'harudoku', file, '--week-start', '2026-12-14', '--proven', 'Losing Freeze,Losing B Shield skill'); assert.ok(out.ok, out.err);
    assert.equal(row(m.fake, NAMES[1]).Status.select.name, 'Winner'); assert.equal(row(m.fake, NAMES[3]).Status.select.name, 'Loser');
    assert.equal(JSON.parse(out.out).weak_early.length, 0);
  } finally { await m.fake.close(); }
});

// Intent (CRI-22 winner_rule a, c): a week skipped between two wins is not Scale; scoring week 1 again rewrites its wins.
test('a gap week keeps a winner at Winner, and re-scoring a week with other numbers rewrites that week\'s wins in patterns.md', async () => {
  const m = await machine();
  try {
    assert.ok((await m.score(week1)).ok);
    assert.ok((await m.score({ ...week2, week_start: '2026-12-28', week_end: '2027-01-03' })).ok);
    assert.equal(row(m.fake, NAMES[0]).Status.select.name, 'Winner');
    const worse = { ...week1, ads: week1.ads.map(a => a.variant_name === NAMES[0] ? { ...a, ad_revenue_roas: 0.1 } : a) };
    assert.ok((await m.score(worse)).ok);
    const md = await readFile(join(m.project, 'patterns.md'), 'utf8');
    assert.equal((md.match(/week of 2026-12-14/g) ?? []).length, 1);
    assert.ok(!md.includes(`${NAMES[0]} (Winner): brief "Cat solves the grid", pattern "Logo reveal opens", the control cut. Ad revenue ROAS 28%`));
    assert.ok(md.includes(`${NAMES[1]} (Winner)`));
  } finally { await m.fake.close(); }
});
