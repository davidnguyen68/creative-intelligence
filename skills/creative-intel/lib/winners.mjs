// Our own past winners: which of the studio's videos did best in Google and Meta results, and how that reads on the
// Patterns page. Text and numbers only. Every number comes from the results file, never from the agent.
import { createHash } from 'node:crypto';
import { hookLine, timecode } from './teardown.mjs';

export const MAX_WINNERS = 20;
export const DEFAULTS = { rankBy: 'ipm', network: 'all', minSpend: 100, minInstalls: 40, top: 10 };
export const RANK_BY = ['ipm', 'd7_roas'];
export const NETWORKS = ['google', 'meta'];
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const clean = value => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const normTitle = value => clean(value).toLowerCase();
const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
export const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
export const isYoutubeId = id => YT_ID.test(String(id));
export const youtubeUrl = id => { if (!isYoutubeId(id)) throw Error(`Not a YouTube video ID: ${String(id).slice(0, 40)}`); return `https://www.youtube.com/watch?v=${id}`; };

// Every YouTube video ID named in a text by its link: watch, youtu.be, shorts, embed or live. A bare 11-character word is
// never taken for an ID here, because a creative name such as Quick_combo has the same shape.
export function youtubeIds(text) {
  const found = [];
  for (const token of String(text ?? '').split(/[\s()[\]<>"',]+/)) {
    let u; try { u = new URL(token); } catch { continue; }
    let id = null;
    const host = u.hostname.replace(/^(www|m)\./, '');
    if (host === 'youtu.be') id = u.pathname.split('/')[1];
    else if (host === 'youtube.com') id = u.pathname.startsWith('/watch') ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    if (id && YT_ID.test(id) && !found.includes(id)) found.push(id);
  }
  return found;
}

// RFC 4180 enough for an export: quoted fields, doubled quotes, commas and line breaks inside quotes.
export function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  const input = String(text).replace(/^﻿/, '');
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) { if (ch === '"') { if (input[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && input[i + 1] === '\n') i++; row.push(field); field = ''; if (row.some(c => c.trim())) rows.push(row); row = []; }
    else field += ch;
  }
  if (quoted) throw Error('The results file has an unclosed quote');
  row.push(field); if (row.some(c => c.trim())) rows.push(row);
  return rows;
}

const money = (value, line, column) => {
  const raw = String(value ?? '').trim();
  if (raw === '') return null;
  const n = Number(raw.replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0) throw Error(`Results line ${line}: ${column} is not a number of at least 0`);
  return n;
};

// Columns (any order, any case): video (a YouTube link or ID, or the video's title in the list), network (google or meta),
// spend, impressions, installs, and optionally the first 7 days' value in the same currency as spend: d7_value (what new
// players spent) or d7_ad_revenue (the ad revenue they brought, which is the value of a game that earns from ads).
export function parseResults(csv) {
  const [head, ...body] = parseCsv(csv);
  if (!head) throw Error('The results file is empty');
  const col = Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), i]));
  for (const name of ['video', 'network', 'spend', 'impressions', 'installs']) if (col[name] === undefined) throw Error(`The results file needs a ${name} column`);
  if (col.d7_value !== undefined && col.d7_ad_revenue !== undefined) throw Error('Give d7_value or d7_ad_revenue, not both: a game earns its 7-day value one way');
  const valueColumn = col.d7_ad_revenue !== undefined ? 'd7_ad_revenue' : 'd7_value';
  const d7Kind = valueColumn === 'd7_ad_revenue' ? 'ad revenue' : 'purchases';
  if (body.length > 100000) throw Error('The results file is over 100,000 rows');
  return body.map((cells, i) => {
    const line = i + 2; const get = name => cells[col[name]];
    const network = clean(get('network')).toLowerCase();
    if (!NETWORKS.includes(network)) throw Error(`Results line ${line}: network must be google or meta`);
    const key = clean(get('video'));
    if (!key) throw Error(`Results line ${line}: video is empty`);
    const [spend, impressions, installs] = ['spend', 'impressions', 'installs'].map(name => money(get(name), line, name));
    if (spend === null || impressions === null || installs === null) throw Error(`Results line ${line}: spend, impressions and installs are all required`);
    const ids = youtubeIds(key);
    return { id: ids[0] ?? null, raw: key, title: ids.length ? null : normTitle(key), network, spend, impressions, installs, d7Kind, d7Value: col[valueColumn] === undefined ? undefined : money(get(valueColumn), line, valueColumn) };
  });
}

// A video of ours as the Creative videos lists hold it: its title and every YouTube link on its row.
export function normalizeVideos(rows) {
  if (!Array.isArray(rows)) throw Error('The lists file must be a JSON array of rows');
  const out = []; const seen = new Set();
  for (const row of rows) {
    const title = clean(row?.title);
    if (!title) continue;
    for (const id of (row.links ?? []).flatMap(youtubeIds)) {
      if (seen.has(id)) continue; seen.add(id);
      out.push({ id, title, concept: clean(row.concept), rating: clean(row.rating), list: clean(row.list) });
    }
    if (!(row.links ?? []).flatMap(youtubeIds).length) out.push({ id: null, title, concept: clean(row.concept), rating: clean(row.rating), list: clean(row.list) });
  }
  return out;
}

// Ranks the videos that have both a link to read and enough results to judge. A video's numbers are the sum of its rows
// for the chosen network(s); IPM is installs per 1,000 impressions and D7 ROAS is the 7-day value divided by spend. Google
// and Meta serve different audiences, so their rates are never compared raw: each network's rate is divided by that
// network's own pooled rate (all its rows), and a video's index is the mean of those ratios across the networks it ran on,
// weighted by impressions (IPM) or spend (D7 ROAS). 1 is a typical video of that network.
export function rankWinners({ videos, results, rankBy = DEFAULTS.rankBy, network = DEFAULTS.network, minSpend = DEFAULTS.minSpend, minInstalls = DEFAULTS.minInstalls, top = DEFAULTS.top }) {
  if (!RANK_BY.includes(rankBy)) throw Error(`Rank by ${RANK_BY.join(' or ')}`);
  if (network !== 'all' && !NETWORKS.includes(network)) throw Error('Network must be all, google or meta');
  if (!Number.isInteger(top) || top < 1 || top > MAX_WINNERS) throw Error(`Top must be a whole number from 1 to ${MAX_WINNERS}`);
  if (!Number.isFinite(minSpend) || minSpend < 0 || !Number.isFinite(minInstalls) || minInstalls < 0) throw Error('Minimum spend and installs must be at least 0');
  if (rankBy === 'd7_roas' && results.some(r => r.d7Value === undefined)) throw Error('Rank by d7_roas needs a d7_value or d7_ad_revenue column');
  const byTitle = new Map();
  for (const v of videos) byTitle.set(normTitle(v.title), [...(byTitle.get(normTitle(v.title)) ?? []), v]);
  const totals = new Map(); const base = new Map(); const unmatched = { rows: 0, spend: 0 }; let ambiguous = 0;
  const blank = () => ({ spend: 0, impressions: 0, installs: 0, d7Value: 0, d7Known: true });
  const add = (t, r) => { t.spend += r.spend; t.impressions += r.impressions; t.installs += r.installs; if (r.d7Value == null) t.d7Known = false; else t.d7Value += r.d7Value; return t; };
  for (const r of results.filter(r => network === 'all' || r.network === network)) {
    base.set(r.network, add(base.get(r.network) ?? blank(), r));
    let video = r.id ? videos.find(v => v.id === r.id) : null;
    if (!video && !r.id) video = videos.find(v => v.id === r.raw) ?? null;
    if (!video && !r.id) { const same = byTitle.get(r.title) ?? []; if (same.length > 1) { ambiguous++; continue; } video = same[0]; }
    if (!video) { unmatched.rows++; unmatched.spend += r.spend; continue; }
    const key = video.id ?? `title:${video.title}`;
    const t = totals.get(key) ?? { ...blank(), video, nets: new Map() };
    add(t, r); t.nets.set(r.network, add(t.nets.get(r.network) ?? blank(), r));
    totals.set(key, t);
  }
  const ipmOf = t => t.impressions > 0 ? t.installs / t.impressions * 1000 : null;
  const roasOf = t => t.d7Known && t.spend > 0 ? t.d7Value / t.spend : null;
  const index = (t, rate, weight) => {
    let sum = 0; let weights = 0;
    for (const [net, n] of t.nets) { const own = rate(n); const typical = rate(base.get(net)); if (own === null || !typical) continue; sum += weight(n) * own / typical; weights += weight(n); }
    return weights > 0 ? sum / weights : null;
  };
  const skipped = { noLink: 0, belowFloor: 0, noValue: 0, unmatched: { rows: unmatched.rows, spend: round(unmatched.spend, 2) }, ambiguousTitles: ambiguous };
  const eligible = [];
  for (const t of totals.values()) {
    if (!t.video.id) { skipped.noLink++; continue; }
    if (t.spend < minSpend || t.installs < minInstalls || t.impressions <= 0) { skipped.belowFloor++; continue; }
    if (rankBy === 'd7_roas' && !t.d7Known) { skipped.noValue++; continue; }
    const idx = rankBy === 'ipm' ? index(t, ipmOf, n => n.impressions) : index(t, roasOf, n => n.spend);
    if (idx === null) { skipped.noValue++; continue; }
    eligible.push({ id: t.video.id, title: t.video.title, concept: t.video.concept, rating: t.video.rating, list: t.video.list, networks: [...t.nets.keys()].sort(), spend: round(t.spend, 2), impressions: t.impressions, installs: t.installs, ipm: round(ipmOf(t), 2), d7Roas: roasOf(t) === null ? null : round(roasOf(t), 3), d7Kind: results[0]?.d7Kind, index: round(idx, 2), indexRaw: idx });
  }
  eligible.sort((a, b) => b.indexRaw - a.indexRaw || b.installs - a.installs || a.id.localeCompare(b.id));
  return { picks: eligible.slice(0, top).map(({ indexRaw, ...w }, i) => ({ rank: i + 1, ...w })), skipped, eligible: eligible.length };
}

const paybackName = kind => `7-day ${kind === 'ad revenue' ? 'ad revenue ' : ''}payback`;
export const resultsLine = w => `${w.ipm} installs per 1,000 impressions (${w.index} times a typical video of ${w.networks.length > 1 ? 'each of those networks' : 'that network'}), ${w.installs} installs, $${w.spend} spend${w.d7Roas === null ? '' : `, ${paybackName(w.d7Kind)} ${w.d7Roas}`} (${w.networks.join(' and ')})`;

// The card the UA Manager approves. One line per video: "Winner: <YouTube ID> | note"; only the ID is read back.
export function winnersSettings({ picks, rankBy, network, minSpend, minInstalls, resultsDigest }) {
  return [`Rank by: ${rankBy}`, `Network: ${network}`, `Min spend: ${minSpend}`, `Min installs: ${minInstalls}`, `Results: ${resultsDigest}`,
    ...picks.map(w => `Winner: ${w.id} | #${w.rank} ${clean(w.title)}, ${resultsLine(w)}`)].join('\n');
}
export function parseWinnersSettings(settings) {
  const lines = String(settings).split('\n').map(s => s.trim()).filter(Boolean);
  const value = key => lines.find(l => l.startsWith(`${key}:`))?.slice(key.length + 1).trim();
  const rankBy = value('Rank by'); const resultsDigest = value('Results');
  if (!RANK_BY.includes(rankBy) || !/^[0-9a-f]{16}$/.test(resultsDigest ?? '')) throw Error('The step has no valid rank rule or results digest');
  const network = value('Network'); const minSpend = Number(value('Min spend')); const minInstalls = Number(value('Min installs'));
  if (!['all', ...NETWORKS].includes(network) || !Number.isFinite(minSpend) || minSpend < 0 || !Number.isFinite(minInstalls) || minInstalls < 0) throw Error('The step has no valid network or minimums');
  const ids = lines.filter(l => l.startsWith('Winner:')).map(l => l.slice(7).split('|')[0].trim());
  if (!ids.length || ids.length > MAX_WINNERS || new Set(ids).size !== ids.length || ids.some(id => !isYoutubeId(id))) throw Error(`The step must list 1 to ${MAX_WINNERS} different YouTube video IDs`);
  return { rankBy, network, minSpend, minInstalls, resultsDigest, ids };
}

// What the agent writes after reading the saved winner teardowns: hooks of ours that worked, each citing saved winners.
export function validateHooks(input, savedIds) {
  const ids = new Set(savedIds); const hooks = input?.hooks;
  if (!Array.isArray(hooks) || hooks.length < 1 || hooks.length > 6) throw Error('Give 1 to 6 hooks');
  const need = (o, key) => { const v = clean(o?.[key]); if (!v) throw Error(`Missing ${key}`); if (v.length > 1500) throw Error(`${key} is over 1500 characters`); return v; };
  return {
    summary: need(input, 'summary'),
    hooks: hooks.map((h, i) => {
      const cited = [...new Set(h?.videos ?? [])];
      if (!cited.length) throw Error(`Hook ${i + 1} must cite at least one saved winner`);
      const unknown = cited.filter(id => !ids.has(id));
      if (unknown.length) throw Error(`Hook ${i + 1} cites videos with no saved teardown: ${unknown.join(', ')}`);
      return { title: need(h, 'title'), what: need(h, 'what'), videos: cited, so_what: need(h, 'so_what') };
    })
  };
}

const rich = value => { const chars = Array.from(value); const out = []; for (let i = 0; i < chars.length; i += 1000) out.push({ text: { content: chars.slice(i, i + 1000).join('') } }); return out; };
const para = content => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: rich(content) } });
const heading = (level, content) => ({ object: 'block', type: `heading_${level}`, [`heading_${level}`]: { rich_text: rich(content) } });
const bullet = content => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(content) } });

const basis = ({ rankBy, network, minSpend, minInstalls, analysed, approved, d7Kind }) =>
  `Our own videos ranked, network by network against that network's own average, by ${rankBy === 'ipm' ? 'installs per 1,000 impressions' : paybackName(d7Kind)} in ${network === 'all' ? 'Google and Meta' : network} results, at least ${minInstalls} installs and ${minSpend} spend each; ${analysed} of ${approved} approved winners are broken down here. Results are what happened on past campaigns, not a prediction.`;

export const competitorHeading = () => heading(2, 'Competitor patterns');

export function winnersBlocks({ winners, hooks, rule }) {
  return [
    heading(2, 'Our winners'), para(hooks.summary), para(basis(rule)),
    ...winners.flatMap(w => [
      heading(3, `${w.rank}. ${w.title}`),
      bullet(`Results: ${resultsLine(w)}`), bullet(`Watch: ${w.url}`),
      bullet(`Hook: ${hookLine(w.teardown)}`), bullet(`Visual style: ${w.teardown.visual_style}`),
      bullet(`Why it likely works (inferred): ${w.teardown.why_it_likely_works}`)
    ]),
    heading(3, 'Hooks of ours to reuse (inferred; each cites the winners it comes from)'),
    ...hooks.hooks.flatMap((h, i) => [para(`${i + 1}. ${h.title}: ${h.what}`), para(`So what for our briefs: ${h.so_what}`), para(`Seen in: ${h.videos.map(id => winners.find(w => w.id === id)?.title ?? id).join(', ')}`)]),
    { object: 'block', type: 'divider', divider: {} }
  ];
}

export function renderWinners(app, { winners, hooks, rule }) {
  const lines = [`# Our winners: ${app}`, '', hooks.summary, '', basis(rule), ''];
  for (const w of winners) {
    lines.push(`## ${w.rank}. ${w.title}`, '', `- Results: ${resultsLine(w)}`, `- Watch: ${w.url}`, `- Hook: ${hookLine(w.teardown)}`, `- Visual style: ${w.teardown.visual_style}`,
      `- Components: ${w.teardown.components.map(c => `${timecode(c.start)} ${c.name}`).join(', ')}${w.teardown.absent.length ? `; not in this video: ${w.teardown.absent.join(', ')}` : ''}`,
      `- Why it likely works (inferred): ${w.teardown.why_it_likely_works}`, '');
  }
  lines.push('## Hooks of ours to reuse (inferred; each cites the winners it comes from)', '');
  hooks.hooks.forEach((h, i) => lines.push(`### ${i + 1}. ${h.title}`, '', h.what, '', `So what for our briefs: ${h.so_what}`, '', `Seen in: ${h.videos.map(id => winners.find(w => w.id === id)?.title ?? id).join(', ')}`, ''));
  return lines.join('\n');
}

