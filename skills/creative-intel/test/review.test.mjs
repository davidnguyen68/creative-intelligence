// Intent (CRI-7, part review-loop of CRI-2): each live variant gets a weekly Winner, Loser or Scale verdict by HYU-34's
// winner rule with at least 40 installs before judging; a winner whose results fall week on week is flagged and gets a
// fresh-variant proposal; a proposal line edited to claim other numbers no longer matches its scorecard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { benchmark, d1Margin, metrics, parseExport, parseReviewSettings, proposals, renderScorecard, replaceWonSection, reviewSettings, scoreWeek, validateReadings, variantProperties, wonMarkdown } from '../lib/review.mjs';
import { keptWins, previousScores, saveWins } from '../lib/review-store.mjs';
import { NAMES, week1, week2 } from './review-fixtures.mjs';

const by = (result, name) => result.scores.find(s => s.variant_name === name);
const previousOf = (result, week) => new Map(result.scores.map(s => [s.variant_name, { week, verdict: s.verdict, metrics: s.metrics, test_installs: s.test_installs, test_spend: s.test_spend }]));
// Three proven ads of one campaign for the edge tests below: a big steady one and a small one that spiked.
const proven = (rows = []) => rows.map(([variant_name, spend, installs, roas, d1, d3, impressions = 50000]) => ({ variant_name, proven: true, spend, installs, impressions, video_3s_views: Math.round(impressions * 0.28), link_clicks: Math.round(impressions * 0.015), ad_revenue_roas: roas, d1_retention: d1, d3_ad_revenue_per_install: d3 }));
const variant = (variant_name, o = {}) => ({ variant_name, spend: 40, installs: 80, impressions: 20000, video_3s_views: 5600, link_clicks: 300, ad_revenue_roas: 0.3, d1_retention: 0.26, d3_ad_revenue_per_install: 0.29, ...o });
const weekOf = (start, ads) => validateReadings({ week_start: start, week_end: new Date(Date.parse(start) + 6 * 86400000).toISOString().slice(0, 10), ads });

test('hook rate is 3-second views over impressions, CTR clicks over impressions, cost per install spend over installs', () => {
  const m = metrics(validateReadings(week1).ads[2]);
  assert.equal(m.hook_rate, 4600 / 16400); assert.equal(m.ctr, 240 / 16400); assert.equal(m.cpi, 41.8 / 88);
});

// Intent (CRI-22 winner_rule e): pooled ROAS is total ad revenue over total spend; D1 and D3 are weighted by installs.
test('the proven benchmark is spend-weighted ROAS and install-weighted D1 and D3, not a plain mean', () => {
  const b = benchmark(validateReadings(week1).ads);
  assert.ok(Math.abs(b.roas - (0.29 * 190.1 + 0.25 * 118.3) / (190.1 + 118.3)) < 1e-9); // 0.27466
  assert.ok(Math.abs(b.d1 - (0.27 * 396 + 0.25 * 240) / 636) < 1e-9); assert.ok(Math.abs(b.d3 - (0.31 * 396 + 0.27 * 240) / 636) < 1e-9);
  assert.ok(Math.abs(b.cpi - 308.4 / 636) < 1e-9);
});

test('a spiking small proven ad no longer sets the bar: 50 spend at 155% and 950 spend at 25% make a 31.5% bar, not a 90% one', () => {
  const ads = [...proven([['Big steady', 950, 1900, 0.25, 0.26, 0.29], ['Small spike', 50, 100, 1.55, 0.26, 0.29]]), variant('v', { ad_revenue_roas: 0.8 })];
  const r = scoreWeek(weekOf('2026-12-14', ads));
  assert.ok(Math.abs(r.benchmark.roas - 0.315) < 1e-9);
  assert.equal(r.scores[0].verdict, 'Winner');
});

test('week 1: under 40 installs is Learning, a variant meeting the whole rule is Winner, one below the proven ROAS is Loser', () => {
  const r = scoreWeek(validateReadings(week1));
  assert.deepEqual(r.scores.map(s => [s.variant_name, s.verdict]), [[NAMES[0], 'Winner'], [NAMES[1], 'Winner'], [NAMES[2], 'Learning'], [NAMES[3], 'Loser']]);
  assert.match(by(r, NAMES[2]).why[0], /33 installs over the test, under the 40/);
  assert.match(by(r, NAMES[3]).why[0], /^misses: ad revenue ROAS 19% vs proven 27\.5%/);
});

test('D1 more than 5 points under the proven ads, or D3 more than 20% worse, makes a high-ROAS variant a Loser', () => {
  const rows = [...week1.ads.slice(0, 2), { ...week1.ads[2], d1_retention: 0.19 }, { ...week1.ads[3], d3_ad_revenue_per_install: 0.2 }];
  const r = scoreWeek(validateReadings({ ...week1, ads: rows }));
  assert.deepEqual(r.scores.map(s => s.verdict), ['Loser', 'Loser']);
  assert.match(r.scores[0].why[1], /^misses: D1 19% vs proven 26\.2%/);
  assert.match(r.scores[1].why[2], /^misses: D3 ad revenue per install \$0\.20 vs proven \$0\.29/);
});

test('a D1 exactly 5 points under and an ROAS exactly at the benchmark still win', () => {
  const b = benchmark(validateReadings(week1).ads); // the line itself, to the last digit
  const rows = [...week1.ads.slice(0, 2), { ...week1.ads[2], ad_revenue_roas: b.roas, d1_retention: b.d1 - 0.05, d3_ad_revenue_per_install: b.d3 * 0.8 }];
  assert.equal(scoreWeek(validateReadings({ ...week1, ads: rows })).scores[0].verdict, 'Winner');
});

test('week 2: a second winning week that is not falling is Scale; a winner whose ROAS fell 15% is flagged and gets a fresh-variant proposal', () => {
  const one = scoreWeek(validateReadings(week1));
  const two = scoreWeek(validateReadings(week2), previousOf(one, '2026-12-14'));
  assert.equal(by(two, NAMES[0]).verdict, 'Scale');
  assert.equal(by(two, NAMES[1]).verdict, 'Winner'); assert.equal(by(two, NAMES[1]).fading, true);
  assert.match(by(two, NAMES[1]).why.at(-1), /^falling: ad revenue ROAS 34% to 29%/);
  assert.equal(by(two, NAMES[2]).verdict, 'Winner'); // judged for the first time
  assert.equal(by(two, NAMES[3]).verdict, 'Winner'); // a loser last week is not scaled on one good week
  assert.deepEqual(proposals('2026-12-21', two.scores).map(p => [p.variant_name, p.action]), [[NAMES[0], 'scale'], [NAMES[1], 'fresh-variant']]);
});

test('a loser gets a switch-off proposal and a first winning week gets none', () => {
  const one = scoreWeek(validateReadings(week1));
  assert.deepEqual(proposals('2026-12-14', one.scores).map(p => [p.variant_name, p.action]), [[NAMES[3], 'switch-off']]);
});

test('a winner whose hook rate alone falls a tenth is also flagged', () => {
  const one = scoreWeek(validateReadings(week1));
  const rows = week2.ads.map(a => a.variant_name === NAMES[0] ? { ...a, video_3s_views: 3900 } : a);
  assert.equal(by(scoreWeek(validateReadings({ ...week2, ads: rows }), previousOf(one, '2026-12-14')), NAMES[0]).fading, true);
});

test('readings that are not a 7-day week, have no proven ad, or count more views than impressions are refused', () => {
  assert.throws(() => validateReadings({ ...week1, week_end: '2026-12-21' }), /7 days/);
  assert.throws(() => validateReadings({ ...week1, ads: week1.ads.filter(a => !a.proven) }), /at least one proven ad/);
  assert.throws(() => validateReadings({ ...week1, ads: week1.ads.map(a => a.variant_name === NAMES[0] ? { ...a, video_3s_views: 99999 } : a) }), /above impressions/);
  assert.throws(() => validateReadings({ ...week1, ads: [...week1.ads, week1.ads[2]] }), /appears twice/);
  assert.throws(() => validateReadings({ ...week1, ads: week1.ads.map(a => a.variant_name === NAMES[0] ? { ...a, d1_retention: 26 } : a) }), /d1_retention must be/);
});

test('the step\'s lines read back, and a changed action word, an unknown word or a malformed line is caught', () => {
  const list = proposals('2026-12-14', scoreWeek(validateReadings(week1)).scores);
  const text = reviewSettings('2026-12-14', list);
  assert.deepEqual(parseReviewSettings(text), { week: '2026-12-14', items: [{ variant_name: NAMES[3], action: 'switch-off', digest: list[0].digest }] });
  assert.equal(parseReviewSettings(text.replace('| switch-off |', '| keep |')).items[0].action, 'keep');
  assert.throws(() => parseReviewSettings(text.replace('| switch-off |', '| pause-everything |')), /action must be one of/);
  assert.throws(() => parseReviewSettings(text.replace(/\| [0-9a-f]{16}\n/, '| nope\n')), /Variant line must read/);
  assert.throws(() => parseReviewSettings(text.split('\n').filter(l => !l.startsWith('Variant:')).join('\n')), /at least one variant/);
});

test('every week of wins kept in results/won.json comes back for a rebuilt Patterns page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ci-won-'));
  await mkdir(join(dir, 'results'));
  const win = { variant_name: NAMES[1], verdict: 'Winner', brief: 'Cat solves the grid', pattern: 'Logo reveal opens', change: 'hook', value: 'The grid is almost full', roas: 0.34, benchmark_roas: 0.27, hook_rate: 0.3239, cpi: 0.481, d1: 0.25 };
  await writeFile(join(dir, 'results', 'won.json'), JSON.stringify({ '2026-12-14': [win], '2026-12-21': [] }));
  const { blocks, markdown } = await keptWins(dir);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].heading_3.rich_text[0].text.content, 'What won in review: week of 2026-12-14');
  assert.match(blocks[1].bulleted_list_item.rich_text[0].text.content, /changed hook to The grid is almost full\. Ad revenue ROAS 34% against 27% for the proven ads, hook rate 32\.4%, cost per install \$0\.48, D1 25%/);
  assert.match(markdown, /### What won in review: week of 2026-12-14/);
});

// Intent (CRI-22 winner_rule a): Scale needs the previous scored week to be the adjacent week.
test('a Winner two weeks ago and again now is a Winner, not Scale, because the week between was not scored', () => {
  const ads = [...proven([['P', 400, 800, 0.27, 0.26, 0.29]]), variant('v')];
  const gap = new Map([['v', { week: '2026-12-07', verdict: 'Winner', metrics: metrics(ads[1]), test_installs: 80, test_spend: 40 }]]);
  assert.equal(scoreWeek(weekOf('2026-12-21', ads), gap).scores[0].verdict, 'Winner');
  const adjacent = new Map([['v', { ...gap.get('v'), week: '2026-12-14' }]]);
  assert.equal(scoreWeek(weekOf('2026-12-21', ads), adjacent).scores[0].verdict, 'Scale');
});

// Intent (CRI-22 winner_rule f): installs count over the variant's whole test; spend past 40 proven-cost installs without them is a Loser.
test('installs add up across weeks, so 25 + 20 installs are judged, and 39 installs after a high spend is a Loser on cost', () => {
  const bench = proven([['P', 400, 800, 0.27, 0.26, 0.29]]); // proven cost per install $0.50, so the cost limit is $20
  const second = scoreWeek(weekOf('2026-12-21', [...bench, variant('v', { installs: 20, spend: 9 })]), new Map([['v', { week: '2026-12-14', verdict: 'Learning', metrics: metrics(variant('v', { installs: 25, spend: 11 })), test_installs: 25, test_spend: 11 }]]));
  assert.deepEqual([second.scores[0].verdict, second.scores[0].test_installs], ['Winner', 45]);
  const slow = scoreWeek(weekOf('2026-12-14', [...bench, variant('v', { installs: 39, spend: 2000 })])).scores[0];
  assert.equal(slow.verdict, 'Loser'); assert.match(slow.why[0], /^cost: \$2000\.00 spent over the test for 39 installs, more than 40 proven-cost installs \(\$20\.00 at \$0\.50 each\)/);
  assert.deepEqual(proposals('2026-12-14', [slow]).map(p => p.action), ['switch-off']);
  const cheap = scoreWeek(weekOf('2026-12-14', [...bench, variant('v', { installs: 39, spend: 19.9 })])).scores[0];
  assert.equal(cheap.verdict, 'Learning');
  const exactly = scoreWeek(weekOf('2026-12-14', [...bench, variant('v', { installs: 39, spend: 20 })])).scores[0];
  assert.equal(exactly.verdict, 'Learning'); // more than the limit, not at it
});

// Intent (CRI-22 winner_rule g): hook rate and CTR from impressions give an early Weak flag before 40 installs.
test('under 40 installs a hook rate or CTR under 80% of the proven ads flags the variant weak early, only from 2,000 impressions', () => {
  const bench = proven([['P', 400, 800, 0.27, 0.26, 0.29, 100000]]); // hook rate 28%, CTR 1.5%
  const early = (o) => scoreWeek(weekOf('2026-12-14', [...bench, variant('v', { installs: 10, spend: 5, ...o })])).scores[0];
  const weakHook = early({ video_3s_views: 3000 }); // 15% of 20,000
  assert.deepEqual([weakHook.verdict, weakHook.weak], ['Learning', true]); assert.match(weakHook.why[1], /weak early: hook rate 15% vs proven 28%/);
  assert.match(early({ link_clicks: 100 }).why[1], /CTR 0\.5% vs proven 1\.5%/);
  assert.equal(early({}).weak, false);
  assert.equal(early({ video_3s_views: 300, impressions: 1900, link_clicks: 28 }).weak, false);
  assert.equal(proposals('2026-12-14', [weakHook]).length, 0);
});

// Intent (CRI-22 winner_rule: show the 40-install D1 uncertainty on the scorecard).
test('the scorecard shows D1 about plus or minus 15 points at 40 installs, and the interval narrows with installs', () => {
  assert.equal(Math.round(d1Margin(40) * 100), 15); assert.equal(Math.round(d1Margin(160) * 100), 8); assert.equal(d1Margin(0), null);
  const r = scoreWeek(validateReadings(week1));
  const md = renderScorecard({ app: 'harudoku', week_start: '2026-12-14', week_end: '2026-12-20', benchmark: r.benchmark, scores: r.scores, workflow_version: '1.8.0' });
  assert.match(md, /D1 uncertainty: with 40 installs, D1 retention is only known to about ±15 points/);
  assert.match(md, new RegExp(`\\| ${NAMES[0]} \\| Winner \\| 88 \\| 88 \\| 28% \\| 1\\.5% \\| \\$0\\.47 \\| 28% \\| 26% ±10 \\|`));
});

// Intent (CRI-22 winner_rule b): scoring a new week clears the last week's Decision on the variant's one row.
test('a scored row is written with an empty Decision, so last week\'s decision never sits beside the new verdict', () => {
  const score = scoreWeek(validateReadings(week1)).scores[0];
  const props = variantProperties({ score, week_start: '2026-12-21', change: 'control', value: null, file: 'f.md', previousRoas: 0.3 });
  assert.deepEqual(props.Decision, { select: null });
  assert.equal(props['Week of'].date.start, '2026-12-21');
});

// Intent (CRI-22 winner_rule c): re-scoring a week rewrites that week's wins in patterns.md.
test('wins for a week replace that week\'s section in patterns.md and leave other weeks and team text alone, and an empty list removes it', async () => {
  const win = (name, roas) => ({ variant_name: name, verdict: 'Winner', brief: 'B', pattern: 'P', change: 'control', value: null, roas, benchmark_roas: 0.27, hook_rate: 0.3, cpi: 0.5, d1: 0.25 });
  const dir = await mkdtemp(join(tmpdir(), 'ci-wins-'));
  await writeFile(join(dir, 'patterns.md'), '# Patterns: harudoku\n\nTeam note: keep the logo first.\n');
  await saveWins({ projectDir: dir, weekStart: '2026-12-14', wins: [win('a', 0.28)] });
  await saveWins({ projectDir: dir, weekStart: '2026-12-21', wins: [win('c', 0.31)] });
  await saveWins({ projectDir: dir, weekStart: '2026-12-14', wins: [win('b', 0.35)] });
  const text = await readFile(join(dir, 'patterns.md'), 'utf8');
  assert.ok(text.includes('Team note: keep the logo first.'));
  assert.equal((text.match(/### What won in review: week of 2026-12-14/g) ?? []).length, 1);
  assert.ok(text.includes('b (Winner)') && !text.includes('a (Winner)') && text.includes('c (Winner)'));
  assert.ok(text.indexOf('2026-12-14') < text.indexOf('2026-12-21'));
  await saveWins({ projectDir: dir, weekStart: '2026-12-14', wins: [] });
  const gone = await readFile(join(dir, 'patterns.md'), 'utf8');
  assert.ok(!gone.includes('2026-12-14') && gone.includes('c (Winner)') && gone.includes('Team note'));
  assert.equal(replaceWonSection('# T\n', '2026-12-14', ''), '# T\n');
  assert.equal(replaceWonSection('# T\n', '2026-12-14', wonMarkdown('2026-12-14', [win('a', 0.28)])).split('\n')[2], '### What won in review: week of 2026-12-14');
});

test('previous weeks give the next one the adjacent week and the whole test\'s installs and spend', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ci-prev-'));
  const { writeScorecard } = await import('../lib/review-store.mjs');
  const card = (week, installs, spend) => ({ app: 'x', week_start: week, benchmark: {}, scores: [{ variant_name: 'v', verdict: 'Learning', metrics: { installs, spend } }] });
  await writeScorecard(dir, card('2026-12-07', 12, 5), '', { demo: false }); await writeScorecard(dir, card('2026-12-14', 20, 8), '', { demo: false });
  const prev = (await previousScores(dir, '2026-12-21')).get('v');
  assert.deepEqual([prev.week, prev.test_installs, prev.test_spend], ['2026-12-14', 32, 13]);
});

// Intent (CRI-22 winner_rule d): review-score reads the Meta and BI export directly, so no number is retyped.
test('a Meta and BI export is read as it is: Meta\'s own headers, percentages, thousands separators and the proven list', () => {
  const csv = ['Ad name,Amount spent (USD),Impressions,3-second video plays,Link clicks,Installs,Ad revenue ROAS,D1 retention,D3 ad revenue per install',
    'Losing Freeze,"$1,190.10","71,200","19,900","1,030",396,29%,27%,0.31',
    `${NAMES[0]},41.8,16400,4600,240,88,28%,0.26,`].join('\n');
  const r = parseExport(csv, { weekStart: '2026-12-14', proven: ['Losing Freeze'] });
  assert.deepEqual([r.week_start, r.week_end], ['2026-12-14', '2026-12-20']);
  assert.deepEqual(r.ads[0], { variant_name: 'Losing Freeze', proven: true, spend: 1190.1, impressions: 71200, video_3s_views: 19900, link_clicks: 1030, installs: 396, ad_revenue_roas: 0.29, d1_retention: 0.27, d3_ad_revenue_per_install: 0.31 });
  assert.equal(r.ads[1].proven, false); assert.equal(r.ads[1].d3_ad_revenue_per_install, undefined);
  assert.equal(validateReadings(r).ads.length, 2);
  assert.equal(parseExport(csv.replace('D3 ad revenue per install', 'Proven').replace(',0.31', ',yes'), { weekStart: '2026-12-14' }).ads[0].proven, true);
});

test('an export missing a column, with a bad number, or naming an unknown proven ad is refused with the line', () => {
  assert.throws(() => parseExport('Ad name,Impressions\nx,1', { weekStart: '2026-12-14' }), /no column for: spend, 3-second|no column for: spend, video_3s_views/);
  const head = 'Ad name,Spend,Impressions,3-second video plays,Link clicks,Installs,ROAS,D1';
  assert.throws(() => parseExport(`${head}\nx,abc,1,1,1,1,1,1`, { weekStart: '2026-12-14' }), /Export line 2: spend is not a number/);
  assert.throws(() => parseExport(`${head}\nx,1,1,1,1,,1,1`, { weekStart: '2026-12-14' }), /Export line 2: installs is empty/);
  assert.throws(() => parseExport(`${head}\nx,1,1,1,1,1,1,1`, { weekStart: '2026-12-14', proven: ['y'] }), /Not in the export: y/);
  assert.throws(() => parseExport(`${head}\nx,1,1,1,1,1,1,1`, { weekStart: 'Monday' }), /must be a date/);
});
