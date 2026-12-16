// Ad briefs (phase 4): one brief per concept, a control cut and 3-5 variants that each change one thing, named by the
// studio's creative naming guide so the brief, Meta and BI share one key. Text only; no media passes through here.
import { createHash } from 'node:crypto';
import { COMPONENTS, timecode } from './teardown.mjs';

export const STATUSES = ['Draft', 'Approved', 'In production', 'Final cut approved', 'Live'];
export const CUTS = ['9:16', '4:5', '1:1'];
const CUT_SIZES = { '9:16': '1080x1920', '4:5': '1080x1350', '1:1': '1080x1080' };
export const OWNER = 'Video Team';
export const ROLE_LABELS = { ua_manager: 'UA Manager', product_lead: 'Product Lead', video_lead: 'Video Lead' };

// Each hand-off is one Next step per approver; the brief moves only when every approver of the gate has approved.
export const GATES = {
  approved: { from: 'Draft', to: 'Approved', roles: ['ua_manager', 'product_lead'] },
  production: { from: 'Approved', to: 'In production', roles: ['video_lead'] },
  final: { from: 'In production', to: 'Final cut approved', roles: ['product_lead'] },
  live: { from: 'Final cut approved', to: 'Live', roles: ['ua_manager'] }
};
export const nextGate = status => Object.entries(GATES).find(([, g]) => g.from === status)?.[0] ?? null;

// Codes from the studio's naming guide (intro and outro module lookup tables). Theme and recipe codes are per game and
// open: a new game adds its own.
export const INTROS = ['drama', 'ugc', 'asmr', 'mini', 'slide', 'meme', 'cont', 'cute', 'na'];
export const OUTROS = ['wincta', 'losecta', 'urgcta', 'dramcta', 'bencta', 'gall'];
const CODE = /^[a-z0-9]{2,12}$/;
export const GAME_CODE = /^[a-z]{2}[ai]$/;
const NAME = /^[a-z]{2}[ai]_vid_[a-z0-9]+_[a-z0-9]+_[a-z]+_[a-z]+(?:_[a-z0-9]+)*_\d+s_v\d+$/;
export const nameOk = name => NAME.test(name);

const clean = value => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const need = (input, key, max = 600) => {
  const value = clean(input?.[key]);
  if (!value) throw Error(`Missing ${key}`);
  if (value.length > max) throw Error(`${key} is over ${max} characters`);
  return value;
};
export const sha = value => createHash('sha256').update(value).digest('hex').slice(0, 16);
export const slugOf = title => clean(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// Competitor footage is reference only. The footage field must name our own material, so a Library ID, an Ad Library
// link or a Meta or Notion file host in it is refused.
const competitorTrace = (text, adIds) => /facebook\.com\/ads|fbcdn|fbsbx|notion\.so|notionusercontent|file\.notion/i.test(text) || [...adIds].some(id => text.includes(id)) || /\b\d{15,25}\b/.test(text);

const ratioToken = ratio => ratio.replace(':', 'x');

// The name is built from the concept's codes and what the variant changes, never typed, so two people cannot spell it
// two ways. The control is v1; variants follow in the order given.
export function variantName({ game, concept, change, value, hookNumber, base }) {
  const length = change === 'length' ? value : base.length_seconds;
  const dims = [...(change === 'hook' ? [`hook${hookNumber}`] : []), ...(change === 'ratio' ? [ratioToken(value)] : []), `${length}s`];
  return { dims, stem: [game, 'vid', concept.theme, concept.recipe, concept.intro, concept.outro, ...dims].join('_') };
}

const median = values => { const v = [...values].sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const round1 = n => Math.round(n * 10) / 10;

// The recipe is read from the reference ads' saved teardowns (which hold reav's measurements), so its numbers are
// measured, and ends with the check to run on the finished cut.
export function recipeLines(teardowns, lengthSeconds) {
  const shot = median(teardowns.map(t => t.pace.average_shot_seconds));
  // Starts are scaled by the brief's length over the references' median length, so a 12 s brief is not told to start an end card at 13 s.
  const scale = lengthSeconds / median(teardowns.map(t => t.pace.duration_seconds));
  const start = name => { const v = teardowns.map(t => t.components.find(c => c.name === name)?.start).filter(x => x !== undefined); return v.length ? round1(median(v) * scale) : null; };
  const order = COMPONENTS.filter(name => start(name) !== null);
  return [
    `Measured on ${teardowns.length} reference ad${teardowns.length === 1 ? '' : 's'} with reav: median average shot ${Math.round(shot * 1000) / 1000} s, so about ${Math.max(1, Math.round(lengthSeconds / shot))} shots in ${lengthSeconds} s.`,
    `Component order in the references, with each start placed at the same share of a ${lengthSeconds} s cut: ${order.map(name => `${name.replace(/_/g, ' ')} ${timecode(start(name))}`).join(', ')}.`,
    'The hook is the first 3 seconds and works without sound.',
    'Check the finished cut: run the ad-teardown skill on it and compare hook, pace and call to action with the numbers above.'
  ];
}

const pickInt = (value, what, lo, hi) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < lo || n > hi) throw Error(`${what} must be a whole number of seconds from ${lo} to ${hi}`);
  return n;
};

// Checks the agent's file. `patterns` is the approved patterns page's list ({title, ads}); `teardowns` maps a Library ID
// to its saved teardown; `taken` holds the variant names of the app's other briefs.
export function validateBrief(input, { game, patterns, teardowns, taken = new Set() }) {
  if (!input || typeof input !== 'object') throw Error('A brief must be a JSON object');
  const concept = { title: need(input, 'title', 80), idea: need(input, 'idea'), theme: clean(input.theme), recipe: clean(input.recipe), intro: clean(input.intro), outro: clean(input.outro) };
  for (const k of ['theme', 'recipe']) if (!CODE.test(concept[k])) throw Error(`${k} must be a lowercase code of 2 to 12 letters or digits, without underscores`);
  if (!INTROS.includes(concept.intro)) throw Error(`intro must be one of ${INTROS.join(', ')} (na when there is no intro)`);
  if (!OUTROS.includes(concept.outro)) throw Error(`outro must be one of ${OUTROS.join(', ')}`);
  const pattern = patterns.find(p => p.title === clean(input.pattern));
  if (!pattern) throw Error(`pattern must be the title of a pattern on the approved Patterns page: ${patterns.map(p => p.title).join('; ')}`);
  const refs = [...new Set(input.reference_ads ?? [])];
  if (!refs.length || refs.some(id => !pattern.ads.includes(id))) throw Error(`reference_ads must list at least one of the ads the pattern cites: ${pattern.ads.join(', ')}`);
  if (refs.some(id => !teardowns.has(id))) throw Error('Every reference ad needs a saved teardown');
  const footage = need(input, 'footage', 400);
  if (competitorTrace(footage, new Set([...teardowns.keys()]))) throw Error('footage must name our own footage; competitor ads are reference only and are never reused, so no Library ID, Ad Library link or competitor file belongs there');
  const base = { hook: need(input.base, 'hook', 300), length_seconds: pickInt(input.base?.length_seconds, 'base length', 6, 60) };
  const variants = input.variants;
  if (!Array.isArray(variants) || variants.length < 3 || variants.length > 5) throw Error('Give 3 to 5 variants');
  const seen = { hook: new Set([base.hook.toLowerCase()]), length: new Set([base.length_seconds]), ratio: new Set(['9:16']) };
  let hookNumber = 1;
  const named = variants.map((v, i) => {
    const extra = Object.keys(v ?? {}).filter(k => !['change', 'value', 'why'].includes(k));
    if (extra.length) throw Error(`Variant ${i + 1} has ${extra.join(', ')}; a variant changes one thing: change (hook, length or ratio), value and why`);
    if (!['hook', 'length', 'ratio'].includes(v.change)) throw Error(`Variant ${i + 1} must change hook, length or ratio`);
    let value;
    if (v.change === 'hook') { value = need(v, 'value', 300); hookNumber += 1; }
    else if (v.change === 'length') value = pickInt(v.value, `Variant ${i + 1} length`, 6, 60);
    else { value = clean(v.value); if (!['4:5', '1:1'].includes(value)) throw Error(`Variant ${i + 1} ratio must be 4:5 or 1:1 (9:16 is the control's)`); }
    const key = v.change === 'hook' ? value.toLowerCase() : value;
    if (seen[v.change].has(key)) throw Error(`Variant ${i + 1} repeats the ${v.change} of the control or of another variant`);
    seen[v.change].add(key);
    const { dims, stem } = variantName({ game, concept, change: v.change, value, hookNumber, base });
    return { name: `${stem}_v${i + 2}`, file: `${stem}_v${i + 2}.mp4`, change: v.change, value, why: need(v, 'why', 300), dims, length_seconds: v.change === 'length' ? value : base.length_seconds, lead_ratio: v.change === 'ratio' ? value : '9:16', hook: v.change === 'hook' ? value : base.hook };
  });
  const control = variantName({ game, concept, change: 'control', base });
  const all = [{ name: `${control.stem}_v1`, file: `${control.stem}_v1.mp4`, change: 'control', value: null, why: 'The control: the other variants each change one thing from it.', dims: control.dims, length_seconds: base.length_seconds, lead_ratio: '9:16', hook: base.hook }, ...named];
  for (const v of all) {
    if (!nameOk(v.name)) throw Error(`The variant name ${v.name} does not follow the creative naming guide`);
    if (taken.has(v.name)) throw Error(`The variant name ${v.name} is already used by another brief; change the theme, recipe, intro or outro code`);
  }
  if (new Set(all.map(v => v.name)).size !== all.length) throw Error('Two variants got the same name');
  const used = refs.map(id => teardowns.get(id));
  return { ...concept, game, pattern: pattern.title, reference_ads: refs, footage, base, cuts: CUTS, owner: OWNER, variants: all, recipe: recipeLines(used, base.length_seconds), status: 'Draft' };
}

// What a gate card approves: the brief itself, not its status. Any edit to the concept or its variants changes it.
export const briefDigest = brief => sha(JSON.stringify({ ...brief, status: undefined }));

const lengthLabel = brief => {
  const others = [...new Set(brief.variants.map(v => v.length_seconds).filter(n => n !== brief.base.length_seconds))];
  return `${brief.base.length_seconds} s${others.length ? ` (variants: ${others.sort((a, b) => a - b).join(', ')} s)` : ''}`;
};
export const variantLine = v => `${v.name} | ${v.change === 'control' ? 'control' : `changes ${v.change}: ${v.change === 'length' ? `${v.value} s` : v.value}`}`;

export function renderBrief(brief, { patternsPage, refs = [] } = {}) {
  return [
    `# Ad brief: ${brief.title}`, '',
    `- Status: ${brief.status}`, `- Owner: ${brief.owner}`, `- Pattern: ${brief.pattern}${patternsPage ? ` (${patternsPage})` : ''}`,
    `- Length: ${lengthLabel(brief)}`, `- Cuts: ${brief.cuts.map(c => `${c} (${CUT_SIZES[c]})`).join(', ')}`, '',
    '## Concept', '', brief.idea, '',
    '## Why this pattern', '', `Reference ads (studied, never reused): ${refs.length ? refs.join(', ') : brief.reference_ads.join(', ')}`, '',
    '## Our own footage', '', brief.footage, '', 'Competitor ads are reference only. No frame, clip, sound or text of theirs goes into our cut.', '',
    '## Variants', '', 'One name is used in this brief, in the Meta ad name and in BI. Name the Meta ad exactly the variant name; the file is the name plus .mp4.', '',
    ...brief.variants.flatMap(v => [`- ${variantLine(v)}`, `  - File: ${v.file}`, `  - Length ${v.length_seconds} s; lead ratio ${v.lead_ratio}; hook: ${v.hook}`, `  - Why: ${v.why}`]), '',
    '## reav recipe', '', ...brief.recipe.map(l => `- ${l}`), ''
  ].join('\n');
}

const rich = value => { const chars = Array.from(String(value)); const out = []; for (let i = 0; i < chars.length; i += 1000) out.push({ text: { content: chars.slice(i, i + 1000).join('') } }); return out; };
const para = content => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: rich(content) } });
const heading = content => ({ object: 'block', type: 'heading_2', heading_2: { rich_text: rich(content) } });
const bullet = content => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(content) } });

export function briefBlocks(brief, { patternsPage, refs = [] } = {}) {
  return [
    heading('Concept'), para(brief.idea),
    heading('Pattern it uses'), para(`${brief.pattern}${patternsPage ? ` (${patternsPage})` : ''}`), para(`Reference ads, studied and never reused: ${(refs.length ? refs : brief.reference_ads).join(', ')}`),
    heading('Our own footage'), para(brief.footage), para('Competitor ads are reference only. No frame, clip, sound or text of theirs goes into our cut.'),
    heading('Variants'), para('One name is used in this brief, in the Meta ad name and in BI. The file is the name plus .mp4.'),
    ...brief.variants.flatMap(v => [bullet(variantLine(v)), bullet(`File ${v.file}; length ${v.length_seconds} s; lead ratio ${v.lead_ratio}`), bullet(`Why: ${v.why}`)]),
    heading('Cuts'), para(brief.cuts.map(c => `${c} (${CUT_SIZES[c]})`).join(', ')),
    heading('reav recipe'), ...brief.recipe.map(bullet)
  ];
}

// Properties of an Ad briefs row. `refPageIds` are the Competitor ads rows of the reference ads.
export const briefProperties = (brief, { refPageIds, patternsPage, file }) => ({
  Name: { title: rich(brief.title) }, Status: { select: { name: brief.status } }, Concept: { rich_text: rich(brief.idea) },
  Pattern: { rich_text: rich(brief.pattern) }, ...(patternsPage ? { 'Patterns page': { url: patternsPage } } : {}),
  'Reference ads': { relation: refPageIds.map(id => ({ id })) },
  Variants: { rich_text: rich(brief.variants.map(variantLine).join('\n')) }, 'Variant names': { rich_text: rich(brief.variants.map(v => v.name).join('\n')) },
  Length: { rich_text: rich(lengthLabel(brief)) }, Cuts: { multi_select: brief.cuts.map(name => ({ name })) },
  'Our footage': { rich_text: rich(brief.footage) }, 'reav recipe': { rich_text: rich(brief.recipe.join('\n')) },
  Owner: { select: { name: brief.owner } }, 'Brief file': { rich_text: rich(file) }, Version: { rich_text: rich(briefDigest(brief)) }
});

const select = names => ({ select: { options: names.map(name => ({ name })) } });
export const briefsSchema = adsDataSourceId => ({
  Name: { title: {} }, Status: select(STATUSES), Concept: { rich_text: {} }, Pattern: { rich_text: {} }, 'Patterns page': { url: {} },
  'Reference ads': { relation: { data_source_id: adsDataSourceId, type: 'single_property', single_property: {} } },
  Variants: { rich_text: {} }, 'Variant names': { rich_text: {} }, Length: { rich_text: {} },
  Cuts: { multi_select: { options: CUTS.map(name => ({ name })) } },
  'Our footage': { rich_text: {} }, 'reav recipe': { rich_text: {} }, Owner: select([OWNER]), 'Brief file': { rich_text: {} }, Version: { rich_text: {} }
});

// A gate card lists each brief as "Brief: <row id> | <title> | version <digest>" with its variant names and page beneath. Only
// the Brief lines are read back, so a card edited to drop one approves fewer briefs and an edited version is refused.
export const gateSettings = rows => rows.flatMap(r => [`Brief: ${r.id} | ${clean(r.title)} | version ${r.version}`, `Variants: ${r.names.join(', ')}`, `Page: ${r.url}`]).join('\n');
export function parseGateSettings(settings) {
  const lines = settings.split('\n').map(l => l.trim()).filter(Boolean);
  const briefs = lines.filter(l => l.startsWith('Brief:')).map(l => { const m = /^Brief:\s*(\S+)\s*\|.*\|\s*version ([0-9a-f]{16})$/.exec(l); if (!m) throw Error('A Brief line must read: Brief: <id> | <title> | version <16 hex digits>'); return { id: m[1], version: m[2] }; });
  if (!briefs.length || briefs.length > 10 || new Set(briefs.map(b => b.id)).size !== briefs.length) throw Error('The step must list 1 to 10 different briefs');
  return briefs;
}
export const gateKey = briefs => briefs.map(b => `${b.id}:${b.version}`).sort().join(',');
