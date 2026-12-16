// Ad teardowns: the fixed fields every teardown fills, the check that a teardown agrees with reav's measurements,
// and the three places it is written (markdown, JSON and the Notion row). Text only; no media passes through here.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isAdKey } from './media.mjs';

export const COMPONENTS = ['hook', 'gameplay', 'twist_or_fail', 'win', 'call_to_action', 'end_card'];
const LABELS = { hook: 'Hook', gameplay: 'Gameplay', twist_or_fail: 'Twist or fail', win: 'Win', call_to_action: 'Call to action', end_card: 'End card' };
export const HOOK_WINDOW_SECONDS = 3;
// The studio's creative naming guide (intro and outro module lookup tables). Briefs name variants with these codes and
// teardowns record them, so BI can group results by hook type and ending. A code the guide lacks is added by the Product
// Lead first, never invented here.
export const INTROS = ['drama', 'ugc', 'asmr', 'mini', 'slide', 'meme', 'cont', 'cute', 'na'];
export const OUTROS = ['wincta', 'losecta', 'urgcta', 'dramcta', 'bencta', 'gall'];
const MAX_TEXT = 1500;

// The Notion columns a teardown fills, added to boards created before this release.
const options = names => ({ select: { options: names.map(name => ({ name })) } });
export const TEARDOWN_PROPERTIES = { ...Object.fromEntries(['Hook', 'Visual style', 'Components', 'Pace', 'Text and voice', 'Sound', 'Call to action', 'Why it likely works'].map(name => [name, { rich_text: {} }])), 'Intro code': options(INTROS), 'Outro code': options(OUTROS) };

const clean = value => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
export const timecode = seconds => { const s = Math.round(seconds * 10) / 10; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
const round1 = n => Math.round(n * 10) / 10;

// Pace is never typed by the agent: it is read from the files reav's measure.py wrote, so the numbers on the row are measured.
export async function readMeasured(evidenceDir) {
  let manifest; let shots;
  try {
    manifest = JSON.parse(await readFile(join(evidenceDir, 'manifest.json'), 'utf8'));
    shots = JSON.parse(await readFile(join(evidenceDir, 'measures', 'shots.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('The evidence folder has no reav measurements; run reav fetch and measure first');
    throw error;
  }
  const duration = Number(manifest.facts?.duration);
  if (!Number.isFinite(duration) || duration <= 0 || !Array.isArray(shots) || !shots.length) throw Error('The reav measurements are empty or unreadable');
  const cuts = shots.map(shot => Number(shot?.start_time));
  return { duration: round1(duration), shots: shots.length, averageShotSeconds: Math.round((duration / shots.length) * 1000) / 1000, aspect: manifest.facts?.aspect ?? null, cuts: cuts.every(Number.isFinite) ? cuts : null };
}

// The same creative run twice (another copy, another placement): equal shot count, length within 0.3 s and every cut within
// 0.25 s of its twin, all from reav's measurements. Without readable cut times two ads are never called the same.
export const SAME_LENGTH_SECONDS = 0.3;
export const SAME_CUT_SECONDS = 0.25;
export function sameCreative(a, b) {
  if (!a.cuts || !b.cuts || a.shots !== b.shots || Math.abs(a.duration - b.duration) > SAME_LENGTH_SECONDS) return false;
  return a.cuts.every((t, i) => Math.abs(t - b.cuts[i]) <= SAME_CUT_SECONDS);
}

const need = (input, key) => {
  const value = clean(input?.[key]);
  if (!value) throw Error(`Missing ${key}`);
  if (value.length > MAX_TEXT) throw Error(`${key} is over ${MAX_TEXT} characters`);
  return value;
};

const code = (input, key, allowed, what) => {
  const value = clean(input?.[key]);
  if (!allowed.includes(value)) throw Error(`${key} must be ${what}: one of ${allowed.join(', ')}. If the guide has no code for it, ask the Product Lead to add one first`);
  return value;
};

// Every one of the six components is either on the timeline or declared absent, so a missing twist is a decision, not an omission.
export function validateTeardown(input, measured) {
  if (!input || typeof input !== 'object') throw Error('The teardown must be a JSON object');
  const hook = input.hook ?? {};
  const td = {
    hook: { shown: need(hook, 'shown'), on_screen_text: need(hook, 'on_screen_text'), why_it_stops_the_scroll: need(hook, 'why_it_stops_the_scroll') },
    visual_style: need(input, 'visual_style'),
    text_and_voice: need(input, 'text_and_voice'),
    sound: need(input, 'sound'),
    call_to_action: need(input, 'call_to_action'),
    why_it_likely_works: need(input, 'why_it_likely_works'),
    intro_code: code(input, 'intro_code', INTROS, 'the guide\'s intro code for how the ad opens (na when it has no intro)'),
    outro_code: code(input, 'outro_code', OUTROS, 'the guide\'s outro code for how the ad ends'),
    ...(clean(input.pace_note) ? { pace_note: need(input, 'pace_note') } : {})
  };
  const absent = [...new Set(input.absent ?? [])];
  if (absent.some(name => !COMPONENTS.includes(name))) throw Error(`absent may only list ${COMPONENTS.join(', ')}`);
  const components = (input.components ?? []).map(c => {
    if (!COMPONENTS.includes(c?.name)) throw Error(`Unknown component ${String(c?.name).slice(0, 40)}; use ${COMPONENTS.join(', ')}`);
    const start = Number(c.start); const end = Number(c.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw Error(`${c.name} needs a start and a later end in seconds`);
    if (end > measured.duration + 0.5) throw Error(`${c.name} ends at ${end} s, past the ${measured.duration} s video`);
    return { name: c.name, start: round1(start), end: round1(end), what: need(c, 'what') };
  }).sort((a, b) => a.start - b.start);
  for (const name of COMPONENTS) {
    const n = components.filter(c => c.name === name).length;
    if (n > 1) throw Error(`${name} appears more than once`);
    if (n === 0 && !absent.includes(name)) throw Error(`${name} is neither on the timeline nor listed in absent`);
    if (n === 1 && absent.includes(name)) throw Error(`${name} is both on the timeline and listed in absent`);
  }
  const first = components.find(c => c.name === 'hook');
  if (!first || first.start > 0.2) throw Error('The hook component must start at 0:00');
  if (first.end > HOOK_WINDOW_SECONDS + 0.5) throw Error(`The hook component runs to ${first.end} s; the hook is the first ${HOOK_WINDOW_SECONDS} s, so put the rest in gameplay`);
  components.slice(1).forEach((c, i) => { if (c.start < components[i].end - 0.2) throw Error(`${components[i].name} and ${c.name} overlap`); });
  return { ...td, components, absent, pace: { shots: measured.shots, average_shot_seconds: measured.averageShotSeconds, duration_seconds: measured.duration, aspect: measured.aspect } };
}

export function componentLines(td) {
  return td.components.map(c => `${timecode(c.start)}–${timecode(c.end)} ${LABELS[c.name]}: ${c.what}`)
    .concat(td.absent.map(name => `${LABELS[name]}: not in this ad`));
}
// A note is for where the sheets contradict the detector (reav says to look before resting on a shot count); the measured numbers stay as they are.
export const paceLine = td => `${td.pace.shots} shots in ${timecode(td.pace.duration_seconds)}, average shot ${td.pace.average_shot_seconds} s (measured by reav)${td.pace_note ? `. Reading note: ${td.pace_note}` : ''}`;
export const hookLine = td => `Shown: ${td.hook.shown} On-screen text: ${td.hook.on_screen_text} Why it stops the scroll: ${td.hook.why_it_stops_the_scroll}`;

export function renderMarkdown(td, { title, facts = [] }) {
  return [
    `# Teardown: ${clean(title)}`, '',
    ...facts.map(f => `- ${clean(f)}`), ...(facts.length ? [''] : []),
    '## Hook (0–3 s)', '', `- Shown: ${td.hook.shown}`, `- On-screen text: ${td.hook.on_screen_text}`, `- Why it stops the scroll: ${td.hook.why_it_stops_the_scroll}`, '',
    '## Visual style', '', td.visual_style, '',
    '## Components', '', ...componentLines(td).map(l => `- ${l}`), '',
    '## Pace', '', paceLine(td), '',
    '## Text and voice', '', td.text_and_voice, '',
    '## Sound', '', td.sound, '',
    '## Call to action', '', td.call_to_action, '',
    ...(td.intro_code ? ['## Naming guide codes', '', `- Intro: ${td.intro_code}`, `- Outro: ${td.outro_code}`, ''] : []),
    '## Why it likely works (inferred)', '', td.why_it_likely_works, ''
  ].join('\n');
}

const rich = value => { const chars = Array.from(value); const out = []; for (let i = 0; i < chars.length; i += 1000) out.push({ text: { content: chars.slice(i, i + 1000).join('') } }); return out; };
export const notionProperties = td => ({
  Hook: { rich_text: rich(hookLine(td)) },
  'Visual style': { rich_text: rich(td.visual_style) },
  Components: { rich_text: rich(componentLines(td).join('\n')) },
  Pace: { rich_text: rich(paceLine(td)) },
  'Text and voice': { rich_text: rich(td.text_and_voice) },
  Sound: { rich_text: rich(td.sound) },
  'Call to action': { rich_text: rich(td.call_to_action) },
  'Why it likely works': { rich_text: rich(`Inferred: ${td.why_it_likely_works}`) },
  ...(td.intro_code ? { 'Intro code': { select: { name: td.intro_code } }, 'Outro code': { select: { name: td.outro_code } } } : {}),
  'On video home': { checkbox: true }
});

const median = values => { const v = [...values].sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };

// Teardowns saved before the codes existed have none; they are left out of the counts, never guessed.
const countCodes = (teardowns, key, allowed) => Object.fromEntries(allowed.map(c => [c, teardowns.filter(t => t[key] === c).length]).filter(([, n]) => n > 0));
const codeLine = (label, counts, stats) => `${label} codes (naming guide), ${stats.codedAds} of ${stats.ads} ads coded: ${Object.entries(counts).map(([c, n]) => `${c} ${n}`).join(', ') || 'none yet'}`;

// Counts the patterns page states as facts; the agent's own wording only ever sits beside them.
export function aggregate(teardowns) {
  const withComponent = name => teardowns.filter(t => t.components.some(c => c.name === name)).length;
  const timeOf = (name, key) => teardowns.map(t => t.components.find(c => c.name === name)?.[key]).filter(v => v !== undefined);
  const cta = timeOf('call_to_action', 'start');
  return {
    ads: teardowns.length,
    medianDurationSeconds: round1(median(teardowns.map(t => t.pace.duration_seconds))),
    medianShotSeconds: Math.round(median(teardowns.map(t => t.pace.average_shot_seconds)) * 1000) / 1000,
    medianShots: median(teardowns.map(t => t.pace.shots)),
    componentCounts: Object.fromEntries(COMPONENTS.map(name => [name, withComponent(name)])),
    medianCtaStartSeconds: cta.length ? round1(median(cta)) : null,
    codedAds: teardowns.filter(t => t.intro_code).length,
    introCounts: countCodes(teardowns, 'intro_code', INTROS),
    outroCounts: countCodes(teardowns, 'outro_code', OUTROS)
  };
}

export const CONTRAST_DAYS = 7;

// `daysById` maps a saved teardown's Library ID to the days its ad ran when it was saved (null when unknown).
export function validatePatterns(input, teardownIds, daysById = new Map()) {
  const ids = new Set(teardownIds);
  const patterns = input?.patterns;
  if (!Array.isArray(patterns) || patterns.length < 1 || patterns.length > 8) throw Error('Give 1 to 8 patterns');
  let contrast = null;
  if (input.contrast !== undefined) {
    const ads = [...new Set(input.contrast?.ads ?? [])];
    if (ads.length < 1 || ads.length > 5) throw Error('A contrast set is 1 to 5 ads that ran under 7 days');
    for (const id of ads) {
      if (!ids.has(id)) throw Error(`The contrast ad ${id} has no saved teardown`);
      const days = daysById.get(id);
      if (days === null || days === undefined) throw Error(`The contrast ad ${id} has no recorded days running; save its teardown again so the days running are kept`);
      if (days >= CONTRAST_DAYS) throw Error(`The contrast ad ${id} ran ${days} days; a contrast ad ran under ${CONTRAST_DAYS} days`);
    }
    contrast = { what: need(input.contrast, 'what'), ads };
  }
  return {
    summary: need(input, 'summary'),
    ...(contrast ? { contrast } : {}),
    patterns: patterns.map((p, i) => {
      const cited = [...new Set(p?.ads ?? [])];
      if (cited.length < 2) throw Error(`Pattern ${i + 1} must cite at least 2 ads; one ad is an example, not a pattern`);
      const unknown = cited.filter(id => !ids.has(id));
      if (unknown.length) throw Error(`Pattern ${i + 1} cites ads with no saved teardown: ${unknown.join(', ')}`);
      const early = cited.filter(id => contrast?.ads.includes(id));
      if (early.length) throw Error(`Pattern ${i + 1} cites ${early.join(', ')}, which is in the contrast set; a pattern comes from the long-runners`);
      return { title: need(p, 'title'), what: need(p, 'what'), ads: cited, so_what: need(p, 'so_what') };
    })
  };
}

export function renderPatterns(app, stats, patterns, ads, contrastStats = null) {
  const lines = [
    `# Patterns: ${app}`, '',
    patterns.summary, '',
    '## Measured across the teardowns', '',
    `- Ads analysed: ${stats.ads}`,
    `- Median length ${timecode(stats.medianDurationSeconds)}; median ${stats.medianShots} shots; median average shot ${stats.medianShotSeconds} s`,
    ...COMPONENTS.map(name => `- ${LABELS[name]} present in ${stats.componentCounts[name]} of ${stats.ads} ads`),
    ...(stats.medianCtaStartSeconds === null ? [] : [`- Call to action starts at a median ${timecode(stats.medianCtaStartSeconds)}`]),
    ...(stats.codedAds ? [`- ${codeLine('Intro', stats.introCounts, stats)}`, `- ${codeLine('Outro', stats.outroCounts, stats)}`] : []), '',
    '## Patterns (inferred; each cites the ads it comes from)', ''
  ];
  patterns.patterns.forEach((p, i) => lines.push(`### ${i + 1}. ${p.title}`, '', p.what, '', `So what for our ads: ${p.so_what}`, '', `Seen in: ${p.ads.map(id => ads.get(id) ?? id).join(', ')}`, ''));
  if (patterns.contrast) lines.push(...contrastLines(patterns.contrast, contrastStats, ads));
  return lines.join('\n');
}

// The contrast set: ads that ran under a week. The measured line is a fact; the agent's reading sits beside it.
const contrastFacts = (c, stats, ads) => [
  `Ads that ran under ${CONTRAST_DAYS} days (${c.ads.length}): ${c.ads.map(id => ads.get(id) ?? id).join(', ')}`,
  ...(stats ? [`Measured on them: median length ${timecode(stats.medianDurationSeconds)}; median ${stats.medianShots} shots; median average shot ${stats.medianShotSeconds} s${stats.medianCtaStartSeconds === null ? '' : `; call to action at a median ${timecode(stats.medianCtaStartSeconds)}`}`] : [])
];
const contrastLines = (c, stats, ads) => ['## What the early stops did not do (contrast set)', '', ...contrastFacts(c, stats, ads).flatMap(l => [l, '']), `Reading (inferred): ${c.what}`, ''];

const para = content => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: rich(content) } });
const heading = (level, content) => ({ object: 'block', type: `heading_${level}`, [`heading_${level}`]: { rich_text: rich(content) } });
const bullet = content => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(content) } });
export function patternsBlocks(stats, patterns, ads, contrastStats = null) {
  return [
    para(patterns.summary), heading(2, 'Measured across the teardowns'),
    bullet(`Ads analysed: ${stats.ads}`),
    bullet(`Median length ${timecode(stats.medianDurationSeconds)}; median ${stats.medianShots} shots; median average shot ${stats.medianShotSeconds} s`),
    ...COMPONENTS.map(name => bullet(`${LABELS[name]} present in ${stats.componentCounts[name]} of ${stats.ads} ads`)),
    ...(stats.medianCtaStartSeconds === null ? [] : [bullet(`Call to action starts at a median ${timecode(stats.medianCtaStartSeconds)}`)]),
    ...(stats.codedAds ? [bullet(codeLine('Intro', stats.introCounts, stats)), bullet(codeLine('Outro', stats.outroCounts, stats))] : []),
    heading(2, 'Patterns (inferred; each cites the ads it comes from)'),
    ...patterns.patterns.flatMap((p, i) => [heading(3, `${i + 1}. ${p.title}`), para(p.what), para(`So what for our ads: ${p.so_what}`), para(`Seen in: ${p.ads.map(id => ads.get(id) ?? id).join(', ')}`)]),
    ...(patterns.contrast ? [heading(2, 'What the early stops did not do (contrast set)'), ...contrastFacts(patterns.contrast, contrastStats, ads).map(para), para(`Reading (inferred): ${patterns.contrast.what}`)] : [])
  ];
}

export const ranFor = (days, copies) => `${days === null || days === undefined ? 'days running unknown' : `${days} days running`}, ${copies === null || copies === undefined ? 'copies unknown' : `${copies} ${copies === 1 ? 'copy' : 'copies'}`}`;

// One line per ad: "Ad: <key> | <note>". The note helps the approver choose; only the key is read back. Depth is quick or
// standard for every ad; a `Standard:` line names the ads that get the standard reading on a quick step (the top few by signal).
export const STANDARD_TOP = 3;
export const teardownSettings = (rows, depth = 'quick', standard = depth === 'quick' ? rows.slice(0, STANDARD_TOP).map(r => r.libraryId) : []) => [
  `Depth: ${depth}`, ...(standard.length ? [`Standard: ${standard.join(', ')}`] : []),
  ...rows.map(r => `Ad: ${r.libraryId} | ${clean(r.studio)}, ${ranFor(r.daysRunning, r.copies)}, ${clean(r.length) || 'length unknown'}`)].join('\n');
export function parseTeardownSettings(settings) {
  const lines = settings.split('\n').map(s => s.trim()).filter(Boolean);
  const depth = lines.find(l => l.startsWith('Depth:'))?.slice(6).trim();
  if (!['quick', 'standard'].includes(depth)) throw Error('Depth must be quick or standard; a deep reading needs its own approval');
  const ids = lines.filter(l => l.startsWith('Ad:')).map(l => l.slice(3).split('|')[0].trim());
  if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length || ids.some(id => !isAdKey(id))) throw Error('The step must list 1 to 20 different ad keys (a Library ID, tiktok-<id> or google-<creative id>)');
  const standard = (lines.find(l => l.startsWith('Standard:'))?.slice(9) ?? '').split(',').map(x => x.trim()).filter(Boolean);
  if (standard.some(id => !ids.includes(id))) throw Error('The Standard line may name only ads on the step');
  return { depth, ids, standard: depth === 'standard' ? ids : standard, depthOf: id => depth === 'standard' || standard.includes(id) ? 'standard' : 'quick' };
}
