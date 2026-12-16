// Ad briefs (phase 4): one brief per concept, a control cut and 3-5 variants that each change one thing, named by the
// studio's creative naming guide so the brief, Meta and BI share one key. Text only; no media passes through here.
import { createHash } from 'node:crypto';
import { COMPONENTS, INTROS, OUTROS, timecode } from './teardown.mjs';

export { INTROS, OUTROS };

export const STATUSES = ['Draft', 'Approved', 'In production', 'Final cut approved', 'Live'];
export const CUTS = ['9:16', '4:5', '1:1'];
const CUT_SIZES = { '9:16': '1080x1920', '4:5': '1080x1350', '1:1': '1080x1080' };
export const OWNER = 'Video Team';
export const ROLE_LABELS = { ua_manager: 'UA Manager', product_lead: 'Product Lead', video_lead: 'Video Lead' };

// Each hand-off is one Next step per approver; the brief moves only when every approver of the gate has approved.
export const GATES = {
  approved: { from: 'Draft', to: 'In production', roles: ['ua_manager', 'product_lead'] },
  production: { from: 'Approved', to: 'In production', roles: ['video_lead'] },
  final: { from: 'In production', to: 'Final cut approved', roles: ['product_lead'] },
  live: { from: 'Final cut approved', to: 'Live', roles: ['ua_manager'] }
};
export const nextGate = status => Object.entries(GATES).find(([, g]) => g.from === status)?.[0] ?? null;

// Theme and recipe codes are per game and open: a new game adds its own. The intro and outro codes come from the studio's
// naming guide (see teardown.mjs), which teardowns also record.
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

export const CHANGES = ['hook', 'length', 'ratio', 'intro', 'outro'];

// The name is built from the concept's codes and what the variant changes, never typed, so two people cannot spell it
// two ways. `base` is the cut the variant departs from: its length, its intro and outro codes and, for a fresh variant of
// a live cut, the hookN it already carries. An intro change is the first frame (the guide's intro code); an outro change
// is the ending (the guide's outro code, which names the end card).
export function variantName({ game, concept, change, value, hookNumber, base }) {
  const intro = change === 'intro' ? value : base.intro ?? concept.intro;
  const outro = change === 'outro' ? value : base.outro ?? concept.outro;
  const length = change === 'length' ? value : base.length_seconds;
  const hook = change === 'hook' ? `hook${hookNumber}` : base.hook_token;
  const dims = [...(hook ? [hook] : []), ...(change === 'ratio' ? [ratioToken(value)] : []), `${length}s`];
  return { dims, intro, outro, stem: [game, 'vid', concept.theme, concept.recipe, intro, outro, ...dims].join('_') };
}

const median = values => { const v = [...values].sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const round1 = n => Math.round(n * 10) / 10;

// The numbers of the recipe, measured on whichever references the brief cites (competitor ads, our winners or the
// references of a winning variant). Starts are scaled by the brief's length over the references' median length, so a
// 12 s brief is not told to start an end card at 13 s. `ci final-check` compares the delivered cut with these.
export function recipeNumbers(teardowns, lengthSeconds) {
  const shot = median(teardowns.map(t => t.pace.average_shot_seconds));
  const scale = lengthSeconds / median(teardowns.map(t => t.pace.duration_seconds));
  const start = name => { const v = teardowns.map(t => t.components.find(c => c.name === name)?.start).filter(x => x !== undefined); return v.length ? round1(median(v) * scale) : null; };
  const starts = Object.fromEntries(COMPONENTS.map(name => [name, start(name)]).filter(([, v]) => v !== null));
  return { references: teardowns.length, shot_seconds: Math.round(shot * 1000) / 1000, length_seconds: lengthSeconds, shots: Math.max(1, Math.round(lengthSeconds / shot)), starts };
}

export function recipeLines(teardowns, lengthSeconds) {
  const n = recipeNumbers(teardowns, lengthSeconds);
  return [
    `Measured on ${n.references} reference ad${n.references === 1 ? '' : 's'} with reav: median average shot ${n.shot_seconds} s, so about ${n.shots} shots in ${lengthSeconds} s.`,
    `Component order in the references, with each start placed at the same share of a ${lengthSeconds} s cut: ${Object.entries(n.starts).map(([name, v]) => `${name.replace(/_/g, ' ')} ${timecode(v)}`).join(', ')}.`,
    'The hook is the first 3 seconds and works without sound.',
    'Check the finished cut before the Final cut gate: run ci final-check on it, which runs reav compare and verify against these numbers and records the result.'
  ];
}

const pickInt = (value, what, lo, hi) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < lo || n > hi) throw Error(`${what} must be a whole number of seconds from ${lo} to ${hi}`);
  return n;
};

// What a brief builds on. A competitor pattern (the Patterns page), one of our winners' hooks (citing saved own-winner
// YouTube ids) or a weekly What won entry (citing the winning variant's name) each give the references whose teardowns
// the recipe is measured from. `references` is [{source: 'competitor' | 'own', id}].
function resolveBasis(input, ctx, inherited) {
  const { patterns = [], teardowns = new Map(), ownWinners = new Map(), ownHooks = [], wins = {}, records = [] } = ctx;
  const b = input.basis ?? (input.pattern !== undefined || input.reference_ads !== undefined ? { kind: 'competitor', pattern: input.pattern, reference_ads: input.reference_ads } : inherited);
  if (!b || typeof b !== 'object') throw Error('basis is required: a competitor pattern, an Our winners hook or a weekly What won entry');
  if (b.kind === 'competitor') {
    const pattern = patterns.find(p => p.title === clean(b.pattern));
    if (!pattern) throw Error(`pattern must be the title of a pattern on the approved Patterns page: ${patterns.map(p => p.title).join('; ')}`);
    const refs = [...new Set(b.reference_ads ?? [])];
    if (!refs.length || refs.some(id => !pattern.ads.includes(id))) throw Error(`reference_ads must list at least one of the ads the pattern cites: ${pattern.ads.join(', ')}`);
    if (refs.some(id => !teardowns.has(id))) throw Error('Every reference ad needs a saved teardown');
    return { basis: { kind: 'competitor', pattern: pattern.title, reference_ads: refs }, label: pattern.title, references: refs.map(id => ({ source: 'competitor', id })) };
  }
  if (b.kind === 'own_winners') {
    const hook = ownHooks.find(h => h.title === clean(b.hook));
    if (!hook) throw Error(`basis.hook must be the title of a hook in the Our winners section of the Patterns page: ${ownHooks.map(h => h.title).join('; ') || 'there is no Our winners section yet; run the winners step first'}`);
    const videos = [...new Set(b.videos ?? [])];
    if (!videos.length || videos.some(id => !hook.videos.includes(id))) throw Error(`basis.videos must list at least one of the saved own-winner YouTube ids the hook cites: ${hook.videos.join(', ')}`);
    if (videos.some(id => !ownWinners.has(id))) throw Error('Every cited own winner needs a saved teardown');
    return { basis: { kind: 'own_winners', hook: hook.title, videos }, label: `Our winners: ${hook.title}`, references: videos.map(id => ({ source: 'own', id })) };
  }
  if (b.kind === 'weekly_win') {
    const week = clean(b.week); const name = clean(b.variant);
    const win = (wins[week] ?? []).find(w => w.variant_name === name);
    if (!win) throw Error(`basis must name a variant listed under What won for that week; weeks with wins: ${Object.keys(wins).filter(w => wins[w].length).join(', ') || 'none yet'}`);
    const source = records.find(r => r.brief.variants.some(v => v.name === name));
    const references = source?.brief.references ?? (source?.brief.reference_ads ?? []).map(id => ({ source: 'competitor', id }));
    const usable = references.filter(r => (r.source === 'own' ? ownWinners : teardowns).has(r.id));
    if (!usable.length) throw Error(`The brief behind ${name} cites no reference with a saved teardown, so a recipe cannot be measured; cite an Our winners hook or a competitor pattern as the basis instead`);
    return { basis: { kind: 'weekly_win', week, variant: name }, label: `What won, week of ${week}: ${name}`, references: usable };
  }
  throw Error('basis.kind must be competitor, own_winners or weekly_win');
}

const teardownOf = (ref, ctx) => (ref.source === 'own' ? ctx.ownWinners : ctx.teardowns ?? new Map()).get(ref.id);
const maxOf = (names, re) => names.reduce((m, n) => Math.max(m, Number(re.exec(n)?.[1] ?? 0)), 0);

// Checks the agent's file. `patterns` is the approved patterns page's list ({title, ads}); `teardowns` maps a Library ID
// to its saved teardown; `ownWinners` maps a saved own-winner YouTube id to its teardown and `ownHooks` lists the hooks
// of the Our winners section; `wins` is what each review week kept; `records` holds the app's other briefs. `taken` is
// a safety net: hookN and vN numbers continue past every name already used for the same game, theme and recipe, so a
// new brief on a live concept never collides and the join by name in BI keeps working.
export function validateBrief(input, ctx) {
  const { game, records = [], taken = new Set() } = ctx;
  if (!input || typeof input !== 'object') throw Error('A brief must be a JSON object');
  const fresh = input.extends === undefined ? null : (() => {
    const name = clean(input.extends?.variant);
    const source = records.find(r => r.brief.variants.some(v => v.name === name));
    if (!source) throw Error(`extends.variant must be a variant name of an existing brief: ${name || 'missing'}`);
    if (source.brief.status !== 'Live') throw Error(`${name} belongs to "${source.brief.title}", which is ${source.brief.status}; a fresh variant extends a Live concept`);
    const variant = source.brief.variants.find(v => v.name === name);
    return { source, variant, name };
  })();
  // A saved brief's recipe field holds the recipe lines, so the codes come from the extended variant's own name.
  const inheritedCodes = fresh ? Object.fromEntries(['theme', 'recipe', 'intro', 'outro'].map((k, i) => [k, fresh.name.split('_')[i + 2]])) : {};
  for (const k of ['theme', 'recipe', 'intro', 'outro']) if (fresh && clean(input[k]) && clean(input[k]) !== inheritedCodes[k]) throw Error(`A fresh variant keeps the concept's ${k} (${inheritedCodes[k]}); leave ${k} out. Change the ending or first frame with an outro or intro variant`);
  if (fresh && input.base !== undefined) throw Error('A fresh variant departs from the cut it extends; leave base out');
  const concept = { title: need(input, 'title', 80), idea: need(input, 'idea'), theme: clean(input.theme) || inheritedCodes.theme || '', recipe: clean(input.recipe) || inheritedCodes.recipe || '', intro: clean(input.intro) || inheritedCodes.intro || '', outro: clean(input.outro) || inheritedCodes.outro || '' };
  for (const k of ['theme', 'recipe']) if (!CODE.test(concept[k])) throw Error(`${k} must be a lowercase code of 2 to 12 letters or digits, without underscores`);
  if (!INTROS.includes(concept.intro)) throw Error(`intro must be one of ${INTROS.join(', ')} (na when there is no intro)`);
  if (!OUTROS.includes(concept.outro)) throw Error(`outro must be one of ${OUTROS.join(', ')}`);
  const { basis, label, references } = resolveBasis(input, ctx, fresh?.source.brief.basis ?? (fresh ? { kind: 'competitor', pattern: fresh.source.brief.pattern, reference_ads: fresh.source.brief.reference_ads } : undefined));
  const footage = need(input, 'footage', 400);
  const competitorIds = new Set([...(ctx.teardowns ?? new Map()).keys()]);
  if (competitorTrace(footage, competitorIds)) throw Error('footage must name our own footage; competitor ads are reference only and are never reused, so no Library ID, Ad Library link or competitor file belongs there');
  const base = fresh
    ? { hook: fresh.variant.hook, length_seconds: fresh.variant.length_seconds, intro: concept.intro, outro: concept.outro, hook_token: /_(hook\d+)_/.exec(fresh.name)?.[1] }
    : { hook: need(input.base, 'hook', 300), length_seconds: pickInt(input.base?.length_seconds, 'base length', 6, 60), intro: concept.intro, outro: concept.outro };
  const variants = input.variants;
  const [lo, hi] = fresh ? [1, 5] : [3, 5];
  if (!Array.isArray(variants) || variants.length < lo || variants.length > hi) throw Error(`Give ${lo} to 5 variants`);
  const seen = { hook: new Set([base.hook.toLowerCase()]), length: new Set([base.length_seconds]), ratio: new Set(['9:16']), intro: new Set([concept.intro]), outro: new Set([concept.outro]) };
  const others = [...records.flatMap(r => r.brief.variants.map(v => v.name)), ...taken];
  const key = `${game}_vid_${concept.theme}_${concept.recipe}_`;
  const used = others.filter(n => n.startsWith(key));
  let hookNumber = Math.max(1, maxOf(used, /_hook(\d+)_/), fresh ? maxOf([fresh.name], /_hook(\d+)_/) : 0); let versionNumber = maxOf(used, /_v(\d+)$/);
  const build = (v, i, change, value) => {
    const { dims, intro, outro, stem } = variantName({ game, concept, change, value, hookNumber, base });
    const n = ++versionNumber;
    return { name: `${stem}_v${n}`, file: `${stem}_v${n}.mp4`, change, value, why: need(v, 'why', 300), ...(v.detail ? { detail: need(v, 'detail', 300) } : {}), dims, intro, outro, length_seconds: change === 'length' ? value : base.length_seconds, lead_ratio: change === 'ratio' ? value : '9:16', hook: change === 'hook' ? value : base.hook };
  };
  const control = fresh ? null : (() => { const c = variantName({ game, concept, change: 'control', base }); const n = ++versionNumber; return { name: `${c.stem}_v${n}`, file: `${c.stem}_v${n}.mp4`, change: 'control', value: null, why: 'The control: the other variants each change one thing from it.', dims: c.dims, intro: c.intro, outro: c.outro, length_seconds: base.length_seconds, lead_ratio: '9:16', hook: base.hook }; })();
  const named = variants.map((v, i) => {
    const extra = Object.keys(v ?? {}).filter(k => !['change', 'value', 'why', 'detail'].includes(k));
    if (extra.length) throw Error(`Variant ${i + 1} has ${extra.join(', ')}; a variant changes one thing: change (${CHANGES.join(', ')}), value, why and an optional detail`);
    if (!CHANGES.includes(v.change)) throw Error(`Variant ${i + 1} must change ${CHANGES.join(', ')}`);
    if (v.detail !== undefined && !['intro', 'outro'].includes(v.change)) throw Error(`Variant ${i + 1}: detail describes a new first frame or ending, so it belongs on an intro or outro variant`);
    let value;
    if (v.change === 'hook') { value = need(v, 'value', 300); hookNumber += 1; }
    else if (v.change === 'length') value = pickInt(v.value, `Variant ${i + 1} length`, 6, 60);
    else if (v.change === 'intro') { value = clean(v.value); if (!INTROS.includes(value)) throw Error(`Variant ${i + 1} intro must be a code from the creative naming guide (${INTROS.join(', ')}); the first frame is named by its intro code. If the guide has no code for it, ask the Product Lead to add one first`); }
    else if (v.change === 'outro') { value = clean(v.value); if (!OUTROS.includes(value)) throw Error(`Variant ${i + 1} outro must be a code from the creative naming guide (${OUTROS.join(', ')}); the ending is named by its outro code. If the guide has no code for the end card, ask the Product Lead to add one first`); }
    else { value = clean(v.value); if (!['4:5', '1:1'].includes(value)) throw Error(`Variant ${i + 1} ratio must be 4:5 or 1:1 (9:16 is the control's)`); }
    const keyed = v.change === 'hook' ? value.toLowerCase() : value;
    if (seen[v.change].has(keyed)) throw Error(`Variant ${i + 1} repeats the ${v.change} of the control or of another variant`);
    seen[v.change].add(keyed);
    return build(v, i, v.change, value);
  });
  const all = [...(control ? [control] : []), ...named];
  for (const v of all) {
    if (!nameOk(v.name)) throw Error(`The variant name ${v.name} does not follow the creative naming guide`);
    if (taken.has(v.name)) throw Error(`The variant name ${v.name} is already used by another brief; change the theme, recipe, intro or outro code`);
  }
  if (new Set(all.map(v => v.name)).size !== all.length) throw Error('Two variants got the same name');
  const used2 = references.map(r => teardownOf(r, ctx));
  const { title, idea } = concept;
  return { ...concept, title, idea, game, pattern: label, basis, references, reference_ads: references.filter(r => r.source === 'competitor').map(r => r.id), footage, base: { hook: base.hook, length_seconds: base.length_seconds }, cuts: CUTS, owner: OWNER, variants: all, ...(fresh ? { extends: { variant: fresh.name, brief: fresh.source.brief.title } } : {}), recipe: recipeLines(used2, base.length_seconds), recipe_numbers: recipeNumbers(used2, base.length_seconds), status: 'Draft' };
}

// What a gate card approves: the brief itself, not its status. Any edit to the concept or its variants changes it.
export const briefDigest = brief => sha(JSON.stringify({ ...brief, status: undefined }));

const lengthLabel = brief => {
  const others = [...new Set(brief.variants.map(v => v.length_seconds).filter(n => n !== brief.base.length_seconds))];
  return `${brief.base.length_seconds} s${others.length ? ` (variants: ${others.sort((a, b) => a - b).join(', ')} s)` : ''}`;
};
export const variantLine = v => `${v.name} | ${v.change === 'control' ? 'control' : `changes ${v.change}: ${v.change === 'length' ? `${v.value} s` : v.value}`}`;

const refText = brief => (brief.references ?? brief.reference_ads.map(id => ({ source: 'competitor', id }))).map(r => r.source === 'own' ? `our winner ${r.id}` : r.id).join(', ');
const basisText = brief => ({ own_winners: 'Our winners hook', weekly_win: 'weekly What won entry', competitor: 'competitor pattern' })[brief.basis?.kind ?? 'competitor'];
const detailText = v => (v.detail ? ` (${v.detail})` : '');

export function renderBrief(brief, { patternsPage } = {}) {
  return [
    `# Ad brief: ${brief.title}`, '',
    `- Status: ${brief.status}`, `- Owner: ${brief.owner}`, `- Built on (${basisText(brief)}): ${brief.pattern}${patternsPage ? ` (${patternsPage})` : ''}`, ...(brief.extends ? [`- Fresh variant of ${brief.extends.variant} (brief "${brief.extends.brief}"); the concept's naming codes and numbering continue`] : []),
    `- Length: ${lengthLabel(brief)}`, `- Cuts: ${brief.cuts.map(c => `${c} (${CUT_SIZES[c]})`).join(', ')}`, '',
    '## Concept', '', brief.idea, '',
    '## Why this basis', '', `References (studied, never reused): ${refText(brief)}`, '',
    '## Our own footage', '', brief.footage, '', 'Competitor ads are reference only. No frame, clip, sound or text of theirs goes into our cut.', '',
    '## Variants', '', 'One name is used in this brief, in the Meta ad name and in BI. Name the Meta ad exactly the variant name; the file is the name plus .mp4.', '',
    ...brief.variants.flatMap(v => [`- ${variantLine(v)}`, `  - File: ${v.file}`, `  - Length ${v.length_seconds} s; lead ratio ${v.lead_ratio}; hook: ${v.hook}${detailText(v)}`, `  - Why: ${v.why}`]), '',
    '## reav recipe', '', ...brief.recipe.map(l => `- ${l}`), ''
  ].join('\n');
}

const rich = value => { const chars = Array.from(String(value)); const out = []; for (let i = 0; i < chars.length; i += 1000) out.push({ text: { content: chars.slice(i, i + 1000).join('') } }); return out; };
const para = content => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: rich(content) } });
const heading = content => ({ object: 'block', type: 'heading_2', heading_2: { rich_text: rich(content) } });
const bullet = content => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rich(content) } });

export function briefBlocks(brief, { patternsPage } = {}) {
  return [
    heading('Concept'), para(brief.idea),
    heading('Built on'), para(`${basisText(brief)}: ${brief.pattern}${patternsPage ? ` (${patternsPage})` : ''}`), para(`References, studied and never reused: ${refText(brief)}`),
    heading('Our own footage'), para(brief.footage), para('Competitor ads are reference only. No frame, clip, sound or text of theirs goes into our cut.'),
    heading('Variants'), para('One name is used in this brief, in the Meta ad name and in BI. The file is the name plus .mp4.'),
    ...brief.variants.flatMap(v => [bullet(variantLine(v)), bullet(`File ${v.file}; length ${v.length_seconds} s; lead ratio ${v.lead_ratio}${detailText(v)}`), bullet(`Why: ${v.why}`)]),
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
export const gateSettings = rows => rows.flatMap(r => [`Brief: ${r.id} | ${clean(r.title)} | version ${r.version}`, `Variants: ${r.names.join(', ')}`, ...(r.checks ?? []).map(c => `Final check: ${c}`), `Page: ${r.url}`]).join('\n');
export function parseGateSettings(settings) {
  const lines = settings.split('\n').map(l => l.trim()).filter(Boolean);
  const briefs = lines.filter(l => l.startsWith('Brief:')).map(l => { const m = /^Brief:\s*(\S+)\s*\|.*\|\s*version ([0-9a-f]{16})$/.exec(l); if (!m) throw Error('A Brief line must read: Brief: <id> | <title> | version <16 hex digits>'); return { id: m[1], version: m[2] }; });
  if (!briefs.length || briefs.length > 10 || new Set(briefs.map(b => b.id)).size !== briefs.length) throw Error('The step must list 1 to 10 different briefs');
  return briefs;
}
export const gateKey = briefs => briefs.map(b => `${b.id}:${b.version}`).sort().join(',');
