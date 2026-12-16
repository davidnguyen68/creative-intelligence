// Run and review (phase 5): the weekly read of each live variant. The numbers are the Meta and BI readings Hyper-UA already
// takes per ad (HYU-34); this module only scores them with that task's winner rule and proposes what the Product Lead
// may approve. It never touches a campaign.
import { sha } from './briefs.mjs';
import { parseCsv } from './winners.mjs';

// HYU-34's winner rule: at or above the proven ads' average on Meta ad revenue ROAS, D1 retention within 5 points, D3 ad
// revenue per install no more than 20% worse. HYU-26 adds that a variant is judged only from 40 installs.
export const MIN_INSTALLS = 40;
export const D1_POINTS = 0.05;
export const D3_WORSE = 0.2;
// A variant that spent more than this many proven-ad installs' worth of cost without reaching MIN_INSTALLS is a Loser on cost.
export const COST_LOSER_INSTALLS = MIN_INSTALLS;
// Before MIN_INSTALLS, a hook rate or CTR under this share of the proven ads' pooled rate, from at least WEAK_MIN_IMPRESSIONS
// impressions in the week, raises an early Weak flag. Impressions are plentiful long before installs are.
export const WEAK_SHARE = 0.8;
export const WEAK_MIN_IMPRESSIONS = 2000;
// D1 retention is a share of a small cohort: its 95% interval is 1.96 * sqrt(0.25 / installs) at worst (a true 50%), about
// 15 points at 40 installs, so the 5-point D1 test below is a rough check that gets sharper only as installs grow.
export const d1Margin = installs => installs > 0 ? 1.96 * Math.sqrt(0.25 / installs) : null;
// A winner has faded when its ad revenue ROAS or hook rate drops by a tenth of last week's value; hook rate is the first
// number to move when an audience tires of a creative.
export const FADE_DROP = 0.1;
export const VERDICTS = ['Learning', 'Winner', 'Loser', 'Scale'];
export const ACTION_WORDS = ['scale', 'switch-off', 'fresh-variant', 'keep'];
export const DECISIONS = { scale: 'Scale approved', 'switch-off': 'Switch off approved', 'fresh-variant': 'Fresh variant approved', keep: 'Keep running' };

const DAY = 86400000;
const date = (value, what) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') || Number.isNaN(Date.parse(value))) throw Error(`${what} must be a date such as 2026-12-14`);
  return value;
};
const num = (row, key, { max = Infinity, integer = false, optional = false } = {}) => {
  const value = row[key];
  if (value === undefined || value === null) { if (optional) return null; throw Error(`${row.variant_name}: ${key} is missing`); }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max || (integer && !Number.isInteger(value))) throw Error(`${row.variant_name}: ${key} must be ${integer ? 'a whole number' : 'a number'} from 0 to ${max === Infinity ? 'any size' : max}`);
  return value;
};

// `readings` is the agent's file: the week, and one row per Meta ad with that ad's BI reading joined on the ad name.
// Rows marked proven are the benchmark; every other row is a variant that gets a verdict.
export function validateReadings(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.ads)) throw Error('The readings must be a JSON object with an ads list');
  const week_start = date(input.week_start, 'week_start'); const week_end = date(input.week_end, 'week_end');
  if (Date.parse(week_end) - Date.parse(week_start) !== 6 * DAY) throw Error('A review week is 7 days: week_end must be 6 days after week_start');
  const names = new Set();
  const ads = input.ads.map(row => {
    if (typeof row?.variant_name !== 'string' || !row.variant_name.trim()) throw Error('Every ad needs a variant_name, the Meta ad name');
    if (names.has(row.variant_name)) throw Error(`${row.variant_name} appears twice`);
    names.add(row.variant_name);
    const out = {
      variant_name: row.variant_name, proven: row.proven === true,
      spend: num(row, 'spend'), impressions: num(row, 'impressions', { integer: true }), video_3s_views: num(row, 'video_3s_views', { integer: true }),
      link_clicks: num(row, 'link_clicks', { integer: true }), installs: num(row, 'installs', { integer: true }),
      ad_revenue_roas: num(row, 'ad_revenue_roas'), d1_retention: num(row, 'd1_retention', { max: 1 }),
      d3_ad_revenue_per_install: num(row, 'd3_ad_revenue_per_install', { optional: true })
    };
    if (out.impressions === 0) throw Error(`${row.variant_name}: impressions is 0; leave an ad that did not deliver out of the file`);
    if (out.video_3s_views > out.impressions || out.link_clicks > out.impressions) throw Error(`${row.variant_name}: 3-second views or clicks are above impressions`);
    return out;
  });
  if (!ads.some(a => !a.proven)) throw Error('The readings have no variant to judge');
  if (!ads.some(a => a.proven)) throw Error('Mark at least one proven ad: the winner rule compares a variant with the proven ads\' average');
  return { week_start, week_end, ads };
}

const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const round = (n, places) => n === null ? null : Math.round(n * 10 ** places) / 10 ** places;

// The proven ads pooled as one: ROAS is total ad revenue over total spend (revenue per ad is ROAS times its spend), D1 and
// D3 are weighted by installs, hook rate and CTR by impressions and cost per install is total spend over total installs. A
// plain mean would let a small ad that happened to spike set the bar for the big ones.
export function benchmark(ads) {
  const proven = ads.filter(a => a.proven);
  const sum = (list, f) => list.reduce((t, a) => t + f(a), 0);
  const weighted = (list, value, weight) => { const w = sum(list, weight); return w > 0 ? sum(list, a => value(a) * weight(a)) / w : mean(list.map(value)); };
  const spend = sum(proven, a => a.spend); const installs = sum(proven, a => a.installs); const impressions = sum(proven, a => a.impressions);
  const d3 = proven.filter(a => a.d3_ad_revenue_per_install !== null);
  return {
    ads: proven.map(a => a.variant_name),
    roas: weighted(proven, a => a.ad_revenue_roas, a => a.spend), d1: weighted(proven, a => a.d1_retention, a => a.installs),
    d3: d3.length ? weighted(d3, a => a.d3_ad_revenue_per_install, a => a.installs) : null,
    hook_rate: sum(proven, a => a.video_3s_views) / impressions, ctr: sum(proven, a => a.link_clicks) / impressions, cpi: installs > 0 ? spend / installs : null
  };
}

export const metrics = a => ({
  hook_rate: a.video_3s_views / a.impressions, ctr: a.link_clicks / a.impressions, cpi: a.installs ? a.spend / a.installs : null, impressions: a.impressions,
  roas: a.ad_revenue_roas, d1: a.d1_retention, d3: a.d3_ad_revenue_per_install, installs: a.installs, spend: a.spend
});

// Why a judged variant won or lost, one clause per part of the rule, so the card shows the evidence and not only the word.
// Readings are decimals and the benchmark is a mean, so a variant exactly at the line must not lose to float noise.
const EPS = 1e-9;
function judge(m, bench) {
  const checks = [
    { ok: m.roas >= bench.roas - EPS, text: `ad revenue ROAS ${pct(m.roas)} vs proven ${pct(bench.roas)} (pooled by spend)` },
    { ok: m.d1 >= bench.d1 - D1_POINTS - EPS, text: `D1 ${pct(m.d1)} vs proven ${pct(bench.d1)} (5 points allowed; the reading is about ±${Math.round(d1Margin(m.installs) * 100)} points at ${m.installs} installs)` }
  ];
  if (m.d3 !== null && bench.d3 !== null) checks.push({ ok: m.d3 >= bench.d3 * (1 - D3_WORSE) - EPS, text: `D3 ad revenue per install $${m.d3.toFixed(2)} vs proven $${bench.d3.toFixed(2)} (20% allowed)` });
  return { win: checks.every(c => c.ok), why: checks.map(c => `${c.ok ? 'meets' : 'misses'}: ${c.text}`) };
}
const pct = n => `${round(n * 100, 1)}%`;

const fell = (now, before) => before > 0 && now <= before * (1 - FADE_DROP) + EPS;

const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

// `previous` maps a variant name to what earlier weeks left: the latest earlier scored `week` with its verdict and metrics,
// and `test_installs` and `test_spend`, the totals of every earlier week of that variant's test. Scale needs two winning
// weeks in a row that are not falling, so only the adjacent week counts: a win, a gap and a win is a first winning week.
// Installs and spend are judged over the whole test, because a week alone rarely holds 40 installs; the rates (ROAS, D1,
// D3, hook rate) are this week's readings.
export function scoreWeek(readings, previous = new Map()) {
  const bench = benchmark(readings.ads);
  const lastWeek = addDays(readings.week_start, -7);
  const scores = readings.ads.filter(a => !a.proven).map(a => {
    const m = metrics(a); const before = previous.get(a.variant_name);
    const test_installs = (before?.test_installs ?? 0) + a.installs; const test_spend = (before?.test_spend ?? 0) + a.spend;
    const base = { variant_name: a.variant_name, fading: false, metrics: m, test_installs, test_spend };
    if (test_installs < MIN_INSTALLS) {
      const limit = bench.cpi === null ? null : bench.cpi * COST_LOSER_INSTALLS;
      if (limit !== null && test_spend > limit) return { ...base, verdict: 'Loser', why: [`cost: $${test_spend.toFixed(2)} spent over the test for ${test_installs} installs, more than ${COST_LOSER_INSTALLS} proven-cost installs ($${limit.toFixed(2)} at $${bench.cpi.toFixed(2)} each) without reaching ${MIN_INSTALLS}`] };
      const weak = [];
      if (a.impressions >= WEAK_MIN_IMPRESSIONS) {
        if (m.hook_rate < bench.hook_rate * WEAK_SHARE) weak.push(`hook rate ${pct(m.hook_rate)} vs proven ${pct(bench.hook_rate)}`);
        if (m.ctr < bench.ctr * WEAK_SHARE) weak.push(`CTR ${pct(m.ctr)} vs proven ${pct(bench.ctr)}`);
      }
      const why = [`${test_installs} installs over the test, under the ${MIN_INSTALLS} needed before judging`];
      if (weak.length) why.push(`weak early: ${weak.join('; ')} (under ${WEAK_SHARE * 100}% of the proven ads on ${a.impressions} impressions)`);
      return { ...base, verdict: 'Learning', weak: weak.length > 0, why };
    }
    const { win, why } = judge(m, bench);
    if (!win) return { ...base, verdict: 'Loser', why };
    const wasWinner = before && before.week === lastWeek && ['Winner', 'Scale'].includes(before.verdict);
    const fading = Boolean(wasWinner && (fell(m.roas, before.metrics.roas) || fell(m.hook_rate, before.metrics.hook_rate)));
    if (fading) why.push(`falling: ad revenue ROAS ${pct(before.metrics.roas)} to ${pct(m.roas)}, hook rate ${pct(before.metrics.hook_rate)} to ${pct(m.hook_rate)} week on week`);
    return { ...base, verdict: wasWinner && !fading ? 'Scale' : 'Winner', fading, why };
  });
  return { benchmark: bench, scores };
}

export const proposalFor = score => score.verdict === 'Scale' ? 'scale' : score.verdict === 'Loser' ? 'switch-off' : score.verdict === 'Winner' && score.fading ? 'fresh-variant' : null;

const ACTION_TEXT = {
  scale: 'scale: keep it in Meta\'s creative test inside the main campaign and copy it to the other countries\' main campaigns',
  'switch-off': 'switch off: turn the ad off',
  'fresh-variant': 'fresh variant: it won but is falling, so draft a new variant of this concept with ci briefs-save, giving extends.variant as this ad\'s name (basis: its What won entry). The variant keeps the concept\'s naming codes, takes the next hookN and vN, changes one thing (hook, length, ratio, first frame or ending) and runs inside Meta\'s creative test',
  keep: 'keep running'
};
export const actionText = action => ACTION_TEXT[action];

// What a proposal line approves: the variant's verdict and numbers for that week, so a line edited to claim better numbers
// no longer matches its scorecard.
export const proposalDigest = (week, score) => sha(JSON.stringify([week, score.variant_name, score.verdict, score.fading, score.metrics]));

export function proposals(week, scores) {
  return scores.flatMap(s => { const action = proposalFor(s); return action ? [{ variant_name: s.variant_name, action, digest: proposalDigest(week, s), why: s.why }] : []; });
}

// The Next step's settings. Only the Variant lines are read back; the Why lines are for the person reading the card.
export const reviewSettings = (week, list) => [`Week: ${week}`, ...list.flatMap(p => [`Variant: ${p.variant_name} | ${p.action} | ${p.digest}`, `Why: ${p.variant_name}: ${p.why.join('; ')}`])].join('\n');
export function parseReviewSettings(settings) {
  const lines = settings.split('\n').map(l => l.trim()).filter(Boolean);
  const week = /^Week: (\d{4}-\d{2}-\d{2})$/.exec(lines[0] ?? '')?.[1];
  if (!week) throw Error('The step\'s first line must read Week: <date the review week started>');
  const items = lines.filter(l => l.startsWith('Variant:')).map(l => {
    const m = /^Variant:\s*(\S+)\s*\|\s*(\S+)\s*\|\s*([0-9a-f]{16})$/.exec(l);
    if (!m) throw Error('A Variant line must read: Variant: <name> | <scale, switch-off, fresh-variant or keep> | <16 hex digits>');
    if (!ACTION_WORDS.includes(m[2])) throw Error(`${m[1]}: the action must be one of ${ACTION_WORDS.join(', ')}`);
    return { variant_name: m[1], action: m[2], digest: m[3] };
  });
  if (!items.length || new Set(items.map(i => i.variant_name)).size !== items.length) throw Error('The step must list at least one variant, each once');
  return { week, items };
}

const money = n => n === null ? 'n/a' : `$${n.toFixed(2)}`;
export function renderScorecard({ app, week_start, week_end, benchmark: b, scores, demo, workflow_version, decisions = [] }) {
  const rows = scores.map(s => `| ${s.variant_name} | ${s.verdict}${s.fading ? ' (falling)' : ''}${s.weak ? ' (weak early)' : ''} | ${s.metrics.installs} | ${s.test_installs ?? s.metrics.installs} | ${pct(s.metrics.hook_rate)} | ${pct(s.metrics.ctr)} | ${money(s.metrics.cpi)} | ${pct(s.metrics.roas)} | ${pct(s.metrics.d1)}${s.metrics.installs > 0 ? ` ±${Math.round(d1Margin(s.metrics.installs) * 100)}` : ''} |`);
  return [
    `# Review scorecard: ${app}, week of ${week_start}`, '',
    ...(demo ? ['**Demo run.** The numbers are example readings on Haru\'s live ad names, not results; nothing was written to Notion.', ''] : []),
    `- Week: ${week_start} to ${week_end}`, `- Workflow version: ${workflow_version}`,
    `- Proven ads (the benchmark, pooled: ROAS by spend, D1 and D3 by installs): ${b.ads.join(', ')}; ad revenue ROAS ${pct(b.roas)}, D1 ${pct(b.d1)}${b.d3 === null ? '' : `, D3 ad revenue per install ${money(b.d3)}`}`,
    `- Rule: judged from ${MIN_INSTALLS} installs over the variant's whole test; a variant that spent more than ${COST_LOSER_INSTALLS} proven-cost installs without reaching ${MIN_INSTALLS} is a Loser on cost; Winner at or above the proven ROAS, D1 within 5 points, D3 no more than 20% worse; Scale after two winning weeks in a row, the week before being a Winner, that are not falling`,
    `- Early flag: under ${MIN_INSTALLS} installs, a hook rate or CTR under ${WEAK_SHARE * 100}% of the proven ads' marks the variant weak early; it stays Learning`,
    `- D1 uncertainty: with ${MIN_INSTALLS} installs, D1 retention is only known to about ±${Math.round(d1Margin(MIN_INSTALLS) * 100)} points, so the 5-point D1 test is a rough check until installs grow`, '',
    '| Variant | Verdict | Installs (week) | Installs (test) | Hook rate | CTR | Cost per install | Ad revenue ROAS | D1 (95% interval) |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |', ...rows, '',
    '## Why', '', ...scores.map(s => `- ${s.variant_name}: ${s.verdict}${s.fading ? ', falling' : ''}; ${s.why.join('; ')}`), '',
    '## Decisions', '', ...(decisions.length ? decisions.map(d => `- ${d.variant_name}: ${DECISIONS[d.action]} (${d.decided_at.slice(0, 10)})`) : ['None recorded yet. The Product Lead decides on the weekly Next step; the UA Manager makes any change in Meta.']), ''
  ].join('\n');
}

// Appended to the Patterns page: what won, which pattern and which single change it carried, so the next brief can reuse it.
export const wonHeading = week => `What won in review: week of ${week}`;
export const wonLine = w => `${w.variant_name} (${w.verdict}): brief "${w.brief}", pattern "${w.pattern}", ${w.change === 'control' ? 'the control cut' : `changed ${w.change}${w.value === null ? '' : ` to ${w.value}`}`}. Ad revenue ROAS ${pct(w.roas)} against ${pct(w.benchmark_roas)} for the proven ads, hook rate ${pct(w.hook_rate)}, cost per install ${money(w.cpi)}, D1 ${pct(w.d1)}.`;
const rich = value => [{ text: { content: value.slice(0, 1900) } }];
export const wonBlocks = (week, wins) => [
  { object: 'block', type: 'heading_3', heading_3: { rich_text: rich(wonHeading(week)) } },
  ...wins.map(w => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(wonLine(w)) } }))
];
export const wonMarkdown = (week, wins) => ['', `### ${wonHeading(week)}`, '', ...wins.map(w => `- ${wonLine(w)}`), ''].join('\n');

// Properties of an Our variants row.
const r = value => [{ text: { content: String(value ?? '').slice(0, 1900) } }];
export const variantProperties = ({ score, week_start, briefRowId, change, value, file, previousRoas }) => ({
  Name: { title: r(score.variant_name) }, ...(briefRowId ? { Brief: { relation: [{ id: briefRowId }] } } : {}),
  Status: { select: { name: score.verdict } }, Falling: { checkbox: score.fading }, Change: { rich_text: r(value === null || value === undefined ? change : `${change}: ${value}`) },
  'Week of': { date: { start: week_start } }, Installs: { number: score.metrics.installs },
  'Hook rate': { number: round(score.metrics.hook_rate, 4) }, CTR: { number: round(score.metrics.ctr, 4) }, 'Cost per install': { number: round(score.metrics.cpi, 4) },
  'Ad revenue ROAS': { number: round(score.metrics.roas, 4) }, 'D1 retention': { number: round(score.metrics.d1, 4) },
  'Previous ROAS': { number: previousRoas === undefined ? null : round(previousRoas, 4) }, Why: { rich_text: r(score.why.join('; ')) }, Scorecard: { rich_text: r(file) },
  // A row is one variant; scoring a new week clears the last week's decision so it never sits beside a new verdict.
  Decision: { select: null }
});

const select = names => ({ select: { options: names.map(name => ({ name })) } });
export const variantsSchema = briefsDataSourceId => ({
  Name: { title: {} }, Brief: { relation: { data_source_id: briefsDataSourceId, type: 'single_property', single_property: {} } },
  Status: select(VERDICTS), Falling: { checkbox: {} }, Change: { rich_text: {} }, 'Week of': { date: {} }, Installs: { number: { format: 'number' } },
  'Hook rate': { number: { format: 'percent' } }, CTR: { number: { format: 'percent' } }, 'Cost per install': { number: { format: 'dollar' } },
  'Ad revenue ROAS': { number: { format: 'percent' } }, 'D1 retention': { number: { format: 'percent' } }, 'Previous ROAS': { number: { format: 'percent' } },
  Why: { rich_text: {} }, Decision: select(Object.values(DECISIONS)), Scorecard: { rich_text: {} }
});

// patterns.md with one week's wins replaced (or removed when there are none). The section runs from its heading to the next
// heading of any level, so a team's own edits elsewhere in the file stay.
export function replaceWonSection(text, week, markdown) {
  const heading = `### ${wonHeading(week)}`;
  const lines = text.split('\n'); const start = lines.indexOf(heading);
  if (start === -1) return markdown ? `${text.replace(/\n*$/, '')}\n${markdown}` : text;
  let end = start + 1; while (end < lines.length && !/^#{1,6} /.test(lines[end])) end++;
  const rest = lines.slice(end).join('\n').replace(/^\n+/, '');
  return `${lines.slice(0, start).join('\n').replace(/\n*$/, '')}${markdown ? `\n${markdown.replace(/\n*$/, '')}` : ''}\n${rest ? `\n${rest}` : ''}`;
}

const EXPORT_COLUMNS = {
  variant_name: ['adname', 'variantname', 'creativename', 'ad'],
  spend: ['spend', 'amountspent', 'amountspentusd', 'cost'],
  impressions: ['impressions'],
  video_3s_views: ['3secondvideoplays', 'video3sviews', '3secondplays', '3sviews'],
  link_clicks: ['linkclicks', 'clicks'],
  installs: ['installs', 'mobileappinstalls', 'appinstalls'],
  ad_revenue_roas: ['adrevenueroas', 'roas'],
  d1_retention: ['d1retention', 'd1'],
  d3_ad_revenue_per_install: ['d3adrevenueperinstall', 'd3arpi'],
  proven: ['proven']
};
const squash = h => h.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^amountspent.*/, 'amountspent');

// The Meta and BI export for one week as one CSV, one row per ad, read as it is so no number is retyped. Column names are
// matched without case or punctuation (Meta's "Ad name", "Amount spent (USD)", "3-second video plays"; BI's "D1 retention");
// a value ending in % is a percentage, so "28%" and 0.28 are the same ROAS or retention. A proven ad is a row with proven
// set to yes/true/1, or a name in `proven`.
export function parseExport(csv, { weekStart, proven = [] }) {
  const [head, ...body] = parseCsv(csv);
  if (!head) throw Error('The export is empty');
  const heads = head.map(squash); const col = {};
  for (const [field, names] of Object.entries(EXPORT_COLUMNS)) { const at = heads.findIndex(h => names.includes(h)); if (at >= 0) col[field] = at; }
  const missing = ['variant_name', 'spend', 'impressions', 'video_3s_views', 'link_clicks', 'installs', 'ad_revenue_roas', 'd1_retention'].filter(f => col[f] === undefined);
  if (missing.length) throw Error(`The export has no column for: ${missing.join(', ')}. Expected headers such as Ad name, Amount spent, Impressions, 3-second video plays, Link clicks, Installs, Ad revenue ROAS, D1 retention`);
  const ads = body.map((cells, i) => {
    const line = i + 2; const cell = f => (cells[col[f]] ?? '').trim();
    const number = (f, { optional = false } = {}) => {
      const raw = cell(f);
      if (raw === '') { if (optional) return undefined; throw Error(`Export line ${line}: ${f} is empty`); }
      const n = Number(raw.replace(/[$,\s%]/g, ''));
      if (!Number.isFinite(n)) throw Error(`Export line ${line}: ${f} is not a number: ${raw.slice(0, 30)}`);
      return raw.endsWith('%') ? n / 100 : n;
    };
    const name = cell('variant_name');
    return {
      variant_name: name, proven: proven.includes(name) || (col.proven !== undefined && /^(yes|true|1)$/i.test(cell('proven'))),
      spend: number('spend'), impressions: number('impressions'), video_3s_views: number('video_3s_views'), link_clicks: number('link_clicks'),
      installs: number('installs'), ad_revenue_roas: number('ad_revenue_roas'), d1_retention: number('d1_retention'),
      ...(col.d3_ad_revenue_per_install === undefined ? {} : { d3_ad_revenue_per_install: number('d3_ad_revenue_per_install', { optional: true }) })
    };
  });
  const unknown = proven.filter(n => !ads.some(a => a.variant_name === n));
  if (unknown.length) throw Error(`Not in the export: ${unknown.join(', ')}`);
  return { week_start: weekStart, week_end: addDays(date(weekStart, 'The week start'), 6), ads };
}
