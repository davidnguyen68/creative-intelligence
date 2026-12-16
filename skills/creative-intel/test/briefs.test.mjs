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
  assert.throws(() => validateBrief(input({ variants: [{ change: 'music', value: 'x', why: 'y' }, v[1], v[2]] }), ctx()), /hook, length or ratio/);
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

test('a name another brief already uses is refused instead of making two ads share a key', () => {
  assert.throws(() => validateBrief(input(), ctx({ taken: new Set(['hda_vid_gameplay_catsolve_cute_wincta_20s_v3']) })), /already used by another brief/);
});

test('the recipe reads the reference ads\' measured pace, scaled to the brief\'s length, and ends with the check to run on the cut', () => {
  const lines = recipeLines([teardown()], 15);
  assert.equal(lines[0], 'Measured on 1 reference ad with reav: median average shot 1.881 s, so about 8 shots in 15 s.');
  assert.equal(lines[1], 'Component order in the references, with each start placed at the same share of a 15 s cut: hook 0:00.0, gameplay 0:02.3, win 0:11.0, end card 0:13.0.');
  assert.match(lines.at(-1), /run the ad-teardown skill on it/);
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
