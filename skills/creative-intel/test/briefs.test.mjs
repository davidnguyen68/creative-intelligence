// Intent (CRI-2 part ad-briefs): a brief has a control and 3-5 variants that each change one thing (hook, length or ratio);
// every variant gets one name built by the studio's creative naming guide (game_vid_theme_recipe_intro_outro_dims_vN) that
// the brief, Meta and BI share; competitor footage is reference only; the recipe's numbers are read from reav's measurements.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBrief, briefDigest, gateSettings, parseGateSettings, gateKey, nameOk, recipeLines, nextGate, renderBrief } from '../lib/briefs.mjs';

const IDS = ['1120217957592147', '1129435459794319', '1129435459794320'];
// Real reav numbers for a public 15 s promo: 8 shots, average shot 1.881 s (teardown.test.mjs, teardown-flow.test.mjs).
const teardown = () => ({ pace: { shots: 8, average_shot_seconds: 1.881, duration_seconds: 15, aspect: '16:9' }, components: [{ name: 'hook', start: 0, end: 2.3 }, { name: 'gameplay', start: 2.3, end: 10.6 }, { name: 'win', start: 11, end: 13 }, { name: 'end_card', start: 13, end: 15 }] });
const ctx = (extra = {}) => ({ game: 'hda', patterns: [{ title: 'Logo reveal opens', ads: [IDS[0], IDS[1]] }, { title: 'Grid fills on the beat', ads: [IDS[1], IDS[2]] }], teardowns: new Map(IDS.map(id => [id, teardown()])), ...extra });
const input = (patch = {}) => ({
  title: 'Cat solves the grid', idea: 'A cat paws numbers into a sudoku grid until the board lights up.', theme: 'gameplay', recipe: 'catsolve', intro: 'cute', outro: 'wincta',
  pattern: 'Logo reveal opens', reference_ads: [IDS[0]], footage: 'Our HaruDoku level 12 capture and the Haru cat idle loop.',
  base: { hook: 'A cat paw lands on the grid.', length_seconds: 15 },
  variants: [{ change: 'hook', value: 'The grid is almost full and one cell blinks.', why: 'Tests a puzzle-first opening.' }, { change: 'length', value: 20, why: 'Tests a longer middle.' }, { change: 'ratio', value: '4:5', why: 'Tests feed framing.' }],
  ...patch
});

test('names follow the naming guide: game, type, theme, recipe, intro, outro, dims, then v1 for the control and v2 onward', () => {
  const brief = validateBrief(input(), ctx());
  assert.deepEqual(brief.variants.map(v => v.name), [
    'hda_vid_gameplay_catsolve_cute_wincta_15s_v1',
    'hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2',
    'hda_vid_gameplay_catsolve_cute_wincta_20s_v3',
    'hda_vid_gameplay_catsolve_cute_wincta_4x5_15s_v4'
  ]);
  assert.equal(brief.variants[1].file, 'hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2.mp4');
  assert.deepEqual(brief.cuts, ['9:16', '4:5', '1:1']);
  assert.equal(brief.owner, 'Video Team');
  assert.ok(brief.variants.every(v => nameOk(v.name)));
});

test('a variant that changes two things, a fourth kind of change, or the wrong number of variants is refused', () => {
  const v = input().variants;
  assert.throws(() => validateBrief(input({ variants: [{ ...v[0], length: 20 }, v[1], v[2]] }), ctx()), /changes one thing/);
  assert.throws(() => validateBrief(input({ variants: [{ change: 'music', value: 'x', why: 'y' }, v[1], v[2]] }), ctx()), /hook, length, ratio, intro, outro/);
  assert.throws(() => validateBrief(input({ variants: v.slice(0, 2) }), ctx()), /3 to 5/);
  const more = [{ change: 'hook', value: 'Another hook', why: 'x' }, { change: 'hook', value: 'A third hook', why: 'x' }, { change: 'ratio', value: '1:1', why: 'x' }];
  assert.throws(() => validateBrief(input({ variants: [...v, ...more] }), ctx()), /3 to 5/);
  assert.equal(validateBrief(input({ variants: [...v, ...more.slice(0, 2)] }), ctx()).variants.length, 6);
});

test('a variant that repeats the control, a value out of range or a bad ratio is refused', () => {
  const v = input().variants;
  assert.throws(() => validateBrief(input({ variants: [{ ...v[0], value: 'A cat paw lands on the grid.' }, v[1], v[2]] }), ctx()), /repeats the hook/);
  assert.throws(() => validateBrief(input({ variants: [v[0], { ...v[1], value: 15 }, v[2]] }), ctx()), /repeats the length/);
  assert.throws(() => validateBrief(input({ variants: [v[0], { ...v[1], value: 600 }, v[2]] }), ctx()), /whole number of seconds/);
  assert.throws(() => validateBrief(input({ variants: [v[0], v[1], { ...v[2], value: '9:16' }] }), ctx()), /4:5 or 1:1/);
});

test('the pattern must be on the approved page, and the reference ads must be ads that pattern cites, with saved teardowns', () => {
  assert.throws(() => validateBrief(input({ pattern: 'Made-up pattern' }), ctx()), /Logo reveal opens; Grid fills on the beat/);
  assert.throws(() => validateBrief(input({ reference_ads: [IDS[2]] }), ctx()), /ads the pattern cites/);
  assert.throws(() => validateBrief(input({ reference_ads: [] }), ctx()), /ads the pattern cites/);
  assert.throws(() => validateBrief(input(), ctx({ teardowns: new Map([[IDS[1], teardown()]]) })), /saved teardown/);
});

test('footage names our own material: a competitor Library ID, Ad Library link or file host is refused', () => {
  for (const footage of [`Reuse the opening of ad ${IDS[0]}`, 'Clip from https://www.facebook.com/ads/library/?id=1', 'https://scontent.xx.fbcdn.net/v/t42.mp4', 'The MP4 on https://file.notion.so/x.mp4', 'Ad 1999999999999999 intro']) {
    assert.throws(() => validateBrief(input({ footage }), ctx()), /competitor ads are reference only/, footage);
  }
});

test('the intro and outro must be codes from the guide, and the theme and recipe plain lowercase codes', () => {
  assert.throws(() => validateBrief(input({ intro: 'none' }), ctx()), /intro must be one of/);
  assert.throws(() => validateBrief(input({ outro: 'na' }), ctx()), /outro must be one of/);
  assert.throws(() => validateBrief(input({ recipe: 'Cat_Solve' }), ctx()), /recipe must be a lowercase code/);
  assert.equal(validateBrief(input({ intro: 'na' }), ctx()).variants[0].name, 'hda_vid_gameplay_catsolve_na_wincta_15s_v1');
});

// Intent (CRI-22 part close-the-learning-loop, item 3): hookN and vN numbers are unique per concept, across briefs, so a second
// brief on the same codes never reuses a name and the join by name in BI keeps working.
test('a second brief on the same concept codes continues the hookN and vN numbers instead of reusing names', () => {
  const first = validateBrief(input(), ctx());
  const second = validateBrief(input({ title: 'Cat solves the grid again' }), ctx({ records: [{ slug: 'x', brief: first }] }));
  assert.deepEqual(second.variants.map(v => v.name), [
    'hda_vid_gameplay_catsolve_cute_wincta_15s_v5', 'hda_vid_gameplay_catsolve_cute_wincta_hook3_15s_v6',
    'hda_vid_gameplay_catsolve_cute_wincta_20s_v7', 'hda_vid_gameplay_catsolve_cute_wincta_4x5_15s_v8']);
  const taken = new Set([...first.variants.map(v => v.name), ...second.variants.map(v => v.name)]);
  assert.equal(new Set(taken).size, 8);
});

test('the recipe reads the reference ads\' measured pace, scaled to the brief\'s length, and ends with the check to run on the cut', () => {
  const lines = recipeLines([teardown()], 15);
  assert.equal(lines[0], 'Measured on 1 reference ad with reav: median average shot 1.881 s, so about 8 shots in 15 s.');
  assert.equal(lines[1], 'Component order in the references, with each start placed at the same share of a 15 s cut: hook 0:00.0, gameplay 0:02.3, win 0:11.0, end card 0:13.0.');
  assert.match(lines.at(-1), /run ci final-check on it/);
  assert.equal(recipeLines([teardown()], 12)[1], 'Component order in the references, with each start placed at the same share of a 12 s cut: hook 0:00.0, gameplay 0:01.8, win 0:08.8, end card 0:10.4.');
  assert.equal(validateBrief(input(), ctx()).recipe[0], lines[0]);
});

test('a gate card reads back only its Brief lines, and an edited version or an empty list is refused', () => {
  const rows = [{ id: 'r1', title: 'Cat solves the grid', version: 'a1b2c3d4e5f60718', url: 'https://notion.test/1', names: ['n_v1', 'n_v2'] }];
  const settings = gateSettings(rows);
  assert.deepEqual(parseGateSettings(settings), [{ id: 'r1', version: 'a1b2c3d4e5f60718' }]);
  assert.deepEqual(parseGateSettings(settings.replace('Variants: n_v1, n_v2', 'Variants: anything')), [{ id: 'r1', version: 'a1b2c3d4e5f60718' }]);
  assert.throws(() => parseGateSettings(settings.replace('a1b2c3d4e5f60718', 'edited')), /Brief line must read/);
  assert.throws(() => parseGateSettings('Variants: x'), /1 to 10/);
  assert.equal(gateKey([{ id: 'b', version: '2' }, { id: 'a', version: '1' }]), gateKey([{ id: 'a', version: '1' }, { id: 'b', version: '2' }]));
});

test('the version changes with the concept or any variant but not with the status', () => {
  const a = validateBrief(input(), ctx());
  assert.equal(briefDigest(a), briefDigest({ ...a, status: 'Approved' }));
  assert.notEqual(briefDigest(a), briefDigest(validateBrief(input({ idea: 'A different story entirely.' }), ctx())));
  assert.notEqual(briefDigest(a), briefDigest(validateBrief(input({ base: { hook: 'A cat paw lands on the grid.', length_seconds: 16 } }), ctx())));
});

test('statuses lead to the next gate in order, and Live has none', () => {
  assert.deepEqual(['Draft', 'Approved', 'In production', 'Final cut approved', 'Live'].map(nextGate), ['approved', 'production', 'final', 'live', null]);
});

test('the readable brief states that competitor ads are reference only and lists each variant with its file', () => {
  const md = renderBrief(validateBrief(input(), ctx()));
  assert.match(md, /Competitor ads are reference only/);
  assert.match(md, /- hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2 \| changes hook: The grid is almost full and one cell blinks\./);
  assert.match(md, /Cuts: 9:16 \(1080x1920\), 4:5 \(1080x1350\), 1:1 \(1080x1080\)/);
});

// Intent (CRI-22 part close-the-learning-loop, items 1 and 2): a brief may build on a competitor pattern, an Our winners hook
// citing saved own-winner YouTube ids, or a weekly What won entry citing the winning variant; the reav recipe is measured
// from whichever references the brief cites.
const OWN = 'dQw4w9WgXcQ';
// Our own 20 s winner: 10 shots, so an average shot of 2 s (different from the competitor reference's 1.881 s).
const ownTeardown = () => ({ pace: { shots: 10, average_shot_seconds: 2, duration_seconds: 20, aspect: '9:16' }, components: [{ name: 'hook', start: 0, end: 3 }, { name: 'gameplay', start: 3, end: 15 }, { name: 'call_to_action', start: 16, end: 18 }, { name: 'end_card', start: 18, end: 20 }] });
const ownCtx = (extra = {}) => ctx({ ownWinners: new Map([[OWN, ownTeardown()]]), ownHooks: [{ title: 'Cat paw opens the grid', videos: [OWN] }], ...extra });
const ownInput = (patch = {}) => { const { pattern, reference_ads, ...rest } = input(); return { ...rest, basis: { kind: 'own_winners', hook: 'Cat paw opens the grid', videos: [OWN] }, ...patch }; };

test('a brief can build on an Our winners hook, and its recipe is measured from our own winner', () => {
  const brief = validateBrief(ownInput(), ownCtx());
  assert.equal(brief.pattern, 'Our winners: Cat paw opens the grid');
  assert.deepEqual(brief.references, [{ source: 'own', id: OWN }]);
  assert.deepEqual(brief.reference_ads, []);
  assert.equal(brief.recipe[0], 'Measured on 1 reference ad with reav: median average shot 2 s, so about 8 shots in 15 s.');
  assert.match(brief.recipe[1], /call to action 0:12\.0, end card 0:13\.5/);
  assert.equal(brief.recipe_numbers.shot_seconds, 2);
});

test('the recipe pools competitor and own references only when the basis cites them, never silently', () => {
  const competitor = validateBrief(input(), ownCtx());
  assert.equal(competitor.recipe_numbers.shot_seconds, 1.881);
  assert.equal(competitor.recipe_numbers.references, 1);
});

test('an Our winners basis must name a hook on the page and cite videos that hook cites, each with a saved teardown', () => {
  assert.throws(() => validateBrief(ownInput({ basis: { kind: 'own_winners', hook: 'Invented hook', videos: [OWN] } }), ownCtx()), /basis\.hook must be the title of a hook/);
  assert.throws(() => validateBrief(ownInput({ basis: { kind: 'own_winners', hook: 'Cat paw opens the grid', videos: ['aaaaaaaaaaa'] } }), ownCtx()), /at least one of the saved own-winner YouTube ids/);
  assert.throws(() => validateBrief(ownInput(), ctx()), /there is no Our winners section yet/);
  assert.throws(() => validateBrief(ownInput({ basis: { kind: 'own_winners', hook: 'Cat paw opens the grid', videos: [OWN] } }), ownCtx({ ownWinners: new Map() })), /needs a saved teardown/);
  assert.throws(() => validateBrief(ownInput({ basis: { kind: 'other' } }), ownCtx()), /competitor, own_winners or weekly_win/);
  assert.throws(() => validateBrief({ ...ownInput(), basis: undefined }, ownCtx()), /basis is required/);
});

const win = name => ({ variant_name: name, verdict: 'Winner', brief: 'Cat solves the grid', pattern: 'Logo reveal opens', change: 'hook', value: 'x', roas: 0.4, benchmark_roas: 0.3, hook_rate: 0.3, cpi: 2, d1: 0.4 });
const liveRecord = () => { const brief = { ...validateBrief(input(), ctx()), status: 'Live' }; return { slug: 'cat-solves-the-grid', brief }; };

test('a brief can build on a weekly What won entry and measures its recipe from the references of the winning variant\'s brief', () => {
  const record = liveRecord(); const name = record.brief.variants[1].name;
  const brief = validateBrief(input({ title: 'Cat sequel', pattern: undefined, reference_ads: undefined, basis: { kind: 'weekly_win', week: '2026-12-14', variant: name } }), ctx({ wins: { '2026-12-14': [win(name)] }, records: [record] }));
  assert.equal(brief.pattern, `What won, week of 2026-12-14: ${name}`);
  assert.deepEqual(brief.references, [{ source: 'competitor', id: IDS[0] }]);
  assert.deepEqual(brief.reference_ads, [IDS[0]]);
  assert.equal(brief.recipe_numbers.shot_seconds, 1.881);
});

test('a weekly win must be listed for that week, and its brief must leave a reference with a saved teardown', () => {
  const record = liveRecord(); const name = record.brief.variants[1].name;
  const sequel = basis => input({ pattern: undefined, reference_ads: undefined, basis });
  assert.throws(() => validateBrief(sequel({ kind: 'weekly_win', week: '2026-12-14', variant: name }), ctx({ wins: { '2026-12-07': [win(name)] }, records: [record] })), /listed under What won for that week; weeks with wins: 2026-12-07/);
  assert.throws(() => validateBrief(sequel({ kind: 'weekly_win', week: '2026-12-14', variant: name }), ctx({ wins: { '2026-12-14': [win(name)] }, records: [record], teardowns: new Map() })), /cites no reference with a saved teardown/);
});

// Intent (item 3): a fresh variant of a Live concept keeps its naming codes and takes the next hookN and vN, so the join by name keeps working.
test('a fresh variant of a Live concept keeps the concept\'s codes and continues the numbering, with no new control', () => {
  const record = liveRecord(); const from = record.brief.variants[1];
  assert.equal(from.name, 'hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2');
  const brief = validateBrief({ title: 'Cat grid, fresh hook', idea: 'Same cat, new opening.', footage: 'Our HaruDoku level 12 capture.', extends: { variant: from.name }, variants: [{ change: 'hook', value: 'The cat sneezes on the grid.', why: 'The first hook is falling.' }, { change: 'length', value: 12, why: 'Shorter keeps the hook.' }] }, ctx({ records: [record] }));
  assert.deepEqual(brief.variants.map(v => v.name), ['hda_vid_gameplay_catsolve_cute_wincta_hook3_15s_v5', 'hda_vid_gameplay_catsolve_cute_wincta_hook2_12s_v6']);
  assert.equal(brief.variants.some(v => v.change === 'control'), false);
  assert.equal(brief.base.length_seconds, 15);
  assert.equal(brief.extends.variant, from.name);
  assert.equal(brief.pattern, 'Logo reveal opens');
  assert.equal(brief.recipe_numbers.shot_seconds, 1.881);
});

test('a fresh variant extends only a Live concept, keeps its codes and base, and has 1 to 5 variants', () => {
  const record = liveRecord(); const name = record.brief.variants[1].name;
  const fresh = patch => ({ title: 'Fresh', idea: 'Same cat.', footage: 'Our capture.', extends: { variant: name }, variants: [{ change: 'length', value: 12, why: 'x' }], ...patch });
  assert.throws(() => validateBrief(fresh(), ctx({ records: [{ ...record, brief: { ...record.brief, status: 'Approved' } }] })), /extends a Live concept/);
  assert.throws(() => validateBrief(fresh({ extends: { variant: 'hda_vid_x_y_cute_wincta_15s_v1' } }), ctx({ records: [record] })), /existing brief/);
  assert.throws(() => validateBrief(fresh({ theme: 'other' }), ctx({ records: [record] })), /keeps the concept's theme \(gameplay\)/);
  assert.throws(() => validateBrief(fresh({ base: { hook: 'x', length_seconds: 15 } }), ctx({ records: [record] })), /leave base out/);
  assert.throws(() => validateBrief(fresh({ variants: [] }), ctx({ records: [record] })), /1 to 5/);
});

// Intent (item 4): a variant may change the ending or the first frame, one change each, named by the guide's codes.
test('a variant can change the ending or the first frame, named by the guide\'s outro and intro codes', () => {
  const brief = validateBrief(input({ variants: [{ change: 'outro', value: 'bencta', why: 'Tests a benefit end card.', detail: 'Store badge with three benefits.' }, { change: 'intro', value: 'drama', why: 'Tests a dramatic first frame.' }, { change: 'length', value: 20, why: 'x' }] }), ctx());
  assert.deepEqual(brief.variants.map(v => v.name), ['hda_vid_gameplay_catsolve_cute_wincta_15s_v1', 'hda_vid_gameplay_catsolve_cute_bencta_15s_v2', 'hda_vid_gameplay_catsolve_drama_wincta_15s_v3', 'hda_vid_gameplay_catsolve_cute_wincta_20s_v4']);
  assert.deepEqual(brief.variants.slice(1, 3).map(v => [v.change, v.value, v.outro, v.intro]), [['outro', 'bencta', 'bencta', 'cute'], ['intro', 'drama', 'wincta', 'drama']]);
  assert.match(renderBrief(brief), /changes outro: bencta/);
  assert.match(renderBrief(brief), /Store badge with three benefits\./);
});

test('an ending or first frame outside the guide, a repeat of the control\'s code, or a detail on another change is refused', () => {
  const with1 = variant => input({ variants: [variant, ...input().variants.slice(0, 2)] });
  assert.throws(() => validateBrief(with1({ change: 'outro', value: 'newcta', why: 'x' }), ctx()), /ask the Product Lead to add one first/);
  assert.throws(() => validateBrief(with1({ change: 'intro', value: 'splash', why: 'x' }), ctx()), /ask the Product Lead to add one first/);
  assert.throws(() => validateBrief(with1({ change: 'outro', value: 'wincta', why: 'x' }), ctx()), /repeats the outro of the control/);
  assert.throws(() => validateBrief(with1({ change: 'length', value: 20, why: 'x', detail: 'y' }), ctx()), /belongs on an intro or outro variant/);
});
