// Intent (CRI-7, part review-loop of CRI-2): each live variant gets a weekly Winner, Loser or Scale verdict by HYU-34's
// winner rule with at least 40 installs before judging; a winner whose results fall week on week is flagged and gets a
// fresh-variant proposal; a proposal line edited to claim other numbers no longer matches its scorecard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { benchmark, metrics, parseReviewSettings, proposals, reviewSettings, scoreWeek, validateReadings } from '../lib/review.mjs';
import { keptWins } from '../lib/review-store.mjs';
import { NAMES, week1, week2 } from './review-fixtures.mjs';

const by = (result, name) => result.scores.find(s => s.variant_name === name);
const previousOf = result => new Map(result.scores.map(s => [s.variant_name, { verdict: s.verdict, metrics: s.metrics }]));

test('hook rate is 3-second views over impressions, CTR clicks over impressions, cost per install spend over installs', () => {
  const m = metrics(validateReadings(week1).ads[2]);
  assert.equal(m.hook_rate, 4600 / 16400); assert.equal(m.ctr, 240 / 16400); assert.equal(m.cpi, 41.8 / 88);
});

test('the proven ads\' average is the benchmark', () => {
  const b = benchmark(validateReadings(week1).ads);
  assert.ok(Math.abs(b.roas - 0.27) < 1e-9); assert.ok(Math.abs(b.d1 - 0.26) < 1e-9); assert.ok(Math.abs(b.d3 - 0.29) < 1e-9);
});

test('week 1: under 40 installs is Learning, a variant meeting the whole rule is Winner, one below the proven ROAS is Loser', () => {
  const r = scoreWeek(validateReadings(week1));
  assert.deepEqual(r.scores.map(s => [s.variant_name, s.verdict]), [[NAMES[0], 'Winner'], [NAMES[1], 'Winner'], [NAMES[2], 'Learning'], [NAMES[3], 'Loser']]);
  assert.match(by(r, NAMES[2]).why[0], /33 installs, under the 40/);
  assert.match(by(r, NAMES[3]).why[0], /^misses: ad revenue ROAS 19% vs proven 27%/);
});

test('D1 more than 5 points under the proven ads, or D3 more than 20% worse, makes a high-ROAS variant a Loser', () => {
  const rows = [...week1.ads.slice(0, 2), { ...week1.ads[2], d1_retention: 0.19 }, { ...week1.ads[3], d3_ad_revenue_per_install: 0.2 }];
  const r = scoreWeek(validateReadings({ ...week1, ads: rows }));
  assert.deepEqual(r.scores.map(s => s.verdict), ['Loser', 'Loser']);
  assert.match(r.scores[0].why[1], /^misses: D1 19% vs proven 26%/);
  assert.match(r.scores[1].why[2], /^misses: D3 ad revenue per install \$0\.20 vs proven \$0\.29/);
});

test('a D1 exactly 5 points under and an ROAS exactly at the benchmark still win', () => {
  const rows = [...week1.ads.slice(0, 2), { ...week1.ads[2], ad_revenue_roas: 0.27, d1_retention: 0.21, d3_ad_revenue_per_install: 0.232 }];
  assert.equal(scoreWeek(validateReadings({ ...week1, ads: rows })).scores[0].verdict, 'Winner');
});

test('week 2: a second winning week that is not falling is Scale; a winner whose ROAS fell 15% is flagged and gets a fresh-variant proposal', () => {
  const one = scoreWeek(validateReadings(week1));
  const two = scoreWeek(validateReadings(week2), previousOf(one));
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
  assert.equal(by(scoreWeek(validateReadings({ ...week2, ads: rows }), previousOf(one)), NAMES[0]).fading, true);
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
