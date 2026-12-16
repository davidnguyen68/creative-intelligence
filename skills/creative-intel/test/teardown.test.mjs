// Intent (CRI-2 part ad-teardown): every teardown fills the same eight fields; Pace comes from reav's measurements, never from the
// agent; the six components are each on the timeline or declared absent; and the skill also works alone on any video.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { aggregate, notionProperties, sameCreative, paceLine, parseTeardownSettings, patternsBlocks, readMeasured, renderMarkdown, renderPatterns, teardownSettings, validatePatterns, validateTeardown } from '../lib/teardown.mjs';

const ci = fileURLToPath(new URL('../bin/ci', import.meta.url));

// reav's own measurement of a public 15-second landscape Sudoku King promo (manifest.json facts and measures/shots.json,
// taken from measure.py's output): 8 shots, 15.046531 s. The cut times below are the real ones.
const CUTS = [0, 2.333333, 6.533333, 7.533333, 9.433333, 10.633333, 10.966667, 13.0];
async function evidence(cuts = CUTS, duration = 15.046531) {
  const dir = await mkdtemp(join(tmpdir(), 'ci-evidence-'));
  await mkdir(join(dir, 'measures'));
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({ schema: 'reav/1', facts: { duration, aspect: '16:9', fps: 30 } }));
  await writeFile(join(dir, 'measures', 'shots.json'), JSON.stringify(cuts.map((start, i) => ({ shot: i + 1, start_time: start, end_time: cuts[i + 1] ?? duration, transition_in: i ? 'cut' : null }))));
  return dir;
}
const good = () => ({
  hook: { shown: 'Crown logo and the name Sudoku King reveal beside a phone on teal.', on_screen_text: 'Sudoku King', why_it_stops_the_scroll: 'A glowing crown logo with a sparkle burst in the first seconds; it names the game rather than posing a challenge.' },
  visual_style: 'Flat 2D promo: a phone mockup over soft blurred backdrops that change colour per section, a glowing crown logo on the left; 16:9.',
  components: [
    { name: 'hook', start: 0, end: 2.3, what: 'Logo reveal on teal with the phone.' },
    { name: 'gameplay', start: 2.3, end: 10.6, what: 'Phone shows the grid filling, the theme picker and the hint button.' },
    { name: 'win', start: 11, end: 13, what: 'Congratulations screen with the finish time.' },
    { name: 'end_card', start: 13, end: 15, what: 'Purple end card with the logo on the phone.' }
  ],
  absent: ['twist_or_fail', 'call_to_action'],
  text_and_voice: 'On-screen name and in-app text only, no voice-over heard in the sheets. Speech was not transcribed: no recogniser on this computer.',
  sound: 'Music at about 160 BPM; 4 of 5 hard cuts land within 125 ms of a beat (reav).',
  call_to_action: 'None: no install prompt or store badge is shown; the end card is the logo alone.',
  why_it_likely_works: 'Steady cuts on the beat and a clear before-and-after of a solved grid make the game easy to read; no public result is known.',
  intro_code: 'mini', outro_code: 'gall'
});

// The same ad read as if it also had a twist and a call to action, for the tests that need all six components on the timeline.
const six = () => ({ ...good(), absent: [], components: [
  { name: 'hook', start: 0, end: 2.3, what: 'Logo reveal.' }, { name: 'gameplay', start: 2.3, end: 10.6, what: 'Grid fills.' }, { name: 'twist_or_fail', start: 10.6, end: 11, what: 'Dissolve to a blank screen.' },
  { name: 'win', start: 11, end: 13, what: 'Congratulations screen.' }, { name: 'call_to_action', start: 13, end: 14, what: 'Install prompt.' }, { name: 'end_card', start: 14, end: 15, what: 'Logo.' }] });

test('Pace is read from reav\'s measurements: shot count and average shot length come from the files, not the agent', async () => {
  const measured = await readMeasured(await evidence());
  assert.deepEqual(measured, { duration: 15, shots: 8, averageShotSeconds: 1.881, aspect: '16:9', cuts: CUTS });
  const td = validateTeardown({ ...good(), pace: { shots: 99 } }, measured);
  assert.equal(td.pace.shots, 8);
  assert.equal(td.pace.average_shot_seconds, 1.881);
  assert.match(paceLine(td), /^8 shots in 0:15\.0, average shot 1\.881 s/);
});

test('a pace note sits beside the measured numbers and never replaces them', async () => {
  const td = validateTeardown({ ...good(), pace_note: 'The sheet shows a title card the detector missed.' }, await readMeasured(await evidence()));
  assert.equal(td.pace.shots, 8);
  assert.match(paceLine(td), /average shot 1\.881 s \(measured by reav\)\. Reading note: The sheet shows a title card/);
  assert.doesNotMatch(paceLine(validateTeardown(good(), await readMeasured(await evidence()))), /Reading note/);
});

test('a missing or empty reav measurement is refused instead of guessed', async () => {
  await assert.rejects(readMeasured(await mkdtemp(join(tmpdir(), 'ci-empty-'))), /no reav measurements/);
  await assert.rejects(readMeasured(await evidence([], 30)), /empty or unreadable/);
});

test('a complete teardown fills every field and keeps the components in time order', async () => {
  const td = validateTeardown({ ...six(), components: six().components.reverse() }, await readMeasured(await evidence()));
  assert.deepEqual(td.components.map(c => c.name), ['hook', 'gameplay', 'twist_or_fail', 'win', 'call_to_action', 'end_card']);
  const md = renderMarkdown(td, { title: '1120217957592147', facts: ['Studio: Oakever Games'] });
  for (const heading of ['## Hook (0–3 s)', '## Visual style', '## Components', '## Pace', '## Text and voice', '## Sound', '## Call to action', '## Why it likely works (inferred)']) assert.ok(md.includes(heading), heading);
  assert.match(md, /0:02\.3–0:10\.6 Gameplay: Grid fills\./);
});

test('a missing field, an undeclared component, an overlap or a hook that runs past 3 seconds is refused', async () => {
  const measured = await readMeasured(await evidence());
  const bad = patch => () => validateTeardown({ ...good(), ...patch }, measured);
  assert.throws(bad({ sound: '' }), /Missing sound/);
  assert.throws(bad({ hook: { shown: 'x', on_screen_text: 'y' } }), /Missing why_it_stops_the_scroll/);
  assert.throws(bad({ components: six().components.slice(0, 4), absent: [] }), /call_to_action is neither on the timeline nor listed in absent/);
  assert.throws(bad({ components: six().components.filter(c => c.name !== 'twist_or_fail'), absent: ['twist_or_fail', 'win'] }), /win is both on the timeline and listed in absent/);
  assert.throws(bad({ components: good().components.map(c => c.name === 'gameplay' ? { ...c, start: 1 } : c) }), /overlap/);
  assert.throws(bad({ components: good().components.map(c => c.name === 'hook' ? { ...c, end: 6.5 } : c) }), /first 3 s/);
  assert.throws(bad({ components: good().components.map(c => c.name === 'end_card' ? { ...c, end: 45 } : c) }), /past the 15 s video/);
  assert.throws(bad({ components: [{ name: 'intro', start: 0, end: 1, what: 'x' }, ...good().components] }), /Unknown component/);
});

test('a component the ad lacks is declared absent and shown as not in this ad', async () => {
  const td = validateTeardown(good(), await readMeasured(await evidence()));
  assert.match(renderMarkdown(td, { title: 'x' }), /Twist or fail: not in this ad/);
});

test('the Notion row gets the eight fields, marks the ad On video home, and labels the reading as inferred', async () => {
  const props = notionProperties(validateTeardown(good(), await readMeasured(await evidence())));
  assert.deepEqual(Object.keys(props).sort(), ['Call to action', 'Components', 'Hook', 'Intro code', 'On video home', 'Outro code', 'Pace', 'Sound', 'Text and voice', 'Visual style', 'Why it likely works']);
  assert.equal(props['On video home'].checkbox, true);
  assert.match(props.Hook.rich_text[0].text.content, /^Shown: Crown logo.*On-screen text: Sudoku King Why it stops the scroll: A glowing crown/);
  assert.match(props['Why it likely works'].rich_text[0].text.content, /^Inferred: /);
});

test('the approved step lists 1 to 20 different Library IDs and a quick or standard depth, and only the ID is read back', () => {
  const rows = [{ libraryId: '1120217957592147', studio: 'Oakever Games', daysRunning: 85, copies: 1, length: '2:12' }, { libraryId: '1129435459794319', studio: 'Easybrain', daysRunning: 110, copies: 4, length: '0:30' }];
  const settings = teardownSettings(rows, 'standard');
  assert.deepEqual({ ...parseTeardownSettings(settings), depthOf: undefined }, { depth: 'standard', ids: ['1120217957592147', '1129435459794319'], standard: ['1120217957592147', '1129435459794319'], depthOf: undefined });
  assert.deepEqual(parseTeardownSettings(settings.replace('Depth: standard', 'Depth: quick').replace(' | Easybrain, 110 days running, 4 copies, 0:30', '')).ids, ['1120217957592147', '1129435459794319']);
  assert.match(teardownSettings([{ libraryId: '1120217957592147', studio: 'Oakever Games', daysRunning: null, copies: null, length: '' }]), /Ad: 1120217957592147 \| Oakever Games, days running unknown, copies unknown, length unknown/);
  assert.match(settings, /85 days running, 1 copy, 2:12/);
  assert.throws(() => parseTeardownSettings(settings.replace('standard', 'deep')), /Depth must be quick or standard/);
  assert.throws(() => parseTeardownSettings('Depth: standard'), /1 to 20/);
  assert.throws(() => parseTeardownSettings(`${settings}\nAd: 1120217957592147`), /1 to 20 different/);
  assert.throws(() => parseTeardownSettings(`${settings}\nAd: ../../etc/passwd`), /ad keys/);
});

test('patterns are counted from the saved teardowns and each pattern must cite at least two of them', async () => {
  const measured = await readMeasured(await evidence());
  const a = validateTeardown(six(), measured);
  const b = validateTeardown(good(), measured);
  const stats = aggregate([a, b, a]);
  assert.equal(stats.ads, 3);
  assert.equal(stats.componentCounts.twist_or_fail, 2);
  assert.equal(stats.componentCounts.hook, 3);
  assert.equal(stats.componentCounts.call_to_action, 2);
  assert.equal(stats.medianShotSeconds, 1.881);
  assert.equal(stats.medianCtaStartSeconds, 13);
  const ids = ['1120217957592147', '1129435459794319', '1129435459794320'];
  const pattern = ads => ({ summary: 'Fast puzzle ads open on a challenge.', patterns: [{ title: 'Challenge in the first second', what: 'A character acts on the grid.', ads, so_what: 'Open on the grid being disturbed.' }] });
  assert.equal(validatePatterns(pattern(ids.slice(0, 2)), ids).patterns[0].ads.length, 2);
  assert.throws(() => validatePatterns(pattern(ids.slice(0, 1)), ids), /at least 2 ads/);
  assert.throws(() => validatePatterns(pattern([ids[0], '999999999999']), ids), /no saved teardown: 999999999999/);
  assert.throws(() => validatePatterns({ summary: 'x', patterns: [] }, ids), /1 to 8/);
});

test('ci teardown-render works alone on any video: no settings, no Notion, just the evidence folder and the reading', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ci-render-'));
  await writeFile(join(dir, 'td.json'), JSON.stringify({ ...good(), pace: { shots: 1 } }));
  const env = { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 'missing.json'), NOTION_TOKEN: '' };
  const out = spawnSync('node', [ci, 'teardown-render', join(dir, 'td.json'), '--evidence', await evidence(), '--title', 'our own cut', '--out', join(dir, 'td.md')], { encoding: 'utf8', env });
  assert.equal(out.status, 0, out.stderr);
  const md = await readFile(join(dir, 'td.md'), 'utf8');
  assert.match(md, /^# Teardown: our own cut/);
  assert.match(md, /8 shots in 0:15\.0/);
  const refused = spawnSync('node', [ci, 'teardown-render', join(dir, 'td.json'), '--evidence', await mkdtemp(join(tmpdir(), 'ci-none-'))], { encoding: 'utf8', env });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /no reav measurements/);
});

// Intent (CRI-22 part close-the-learning-loop, item 5): each teardown records the naming guide's intro and outro codes, and
// the Patterns page counts them, so BI can group results by hook type and ending.
test('a teardown records an intro and an outro code from the naming guide, and one outside the guide is refused', async () => {
  const measured = await readMeasured(await evidence());
  const td = validateTeardown(good(), measured);
  assert.deepEqual([td.intro_code, td.outro_code], ['mini', 'gall']);
  assert.match(renderMarkdown(td, { title: 'x' }), /## Naming guide codes\n\n- Intro: mini\n- Outro: gall/);
  const props = notionProperties(td);
  assert.equal(props['Intro code'].select.name, 'mini'); assert.equal(props['Outro code'].select.name, 'gall');
  const { intro_code, ...noIntro } = good();
  assert.throws(() => validateTeardown(noIntro, measured), /intro_code must be .*ask the Product Lead to add one first/);
  assert.throws(() => validateTeardown({ ...good(), outro_code: 'wincta ' + 'x' }, measured), /outro_code must be/);
});

test('the Patterns page counts the codes of the ads that have them and leaves older teardowns out of the count', async () => {
  const measured = await readMeasured(await evidence());
  const coded = validateTeardown(good(), measured);
  const other = validateTeardown({ ...good(), intro_code: 'ugc', outro_code: 'wincta' }, measured);
  const { intro_code, outro_code, ...legacy } = coded;
  const stats = aggregate([coded, coded, other, legacy]);
  assert.deepEqual(stats.introCounts, { ugc: 1, mini: 2 });
  assert.deepEqual(stats.outroCounts, { wincta: 1, gall: 2 });
  assert.equal(stats.codedAds, 3);
  const patterns = { summary: 's', patterns: [{ title: 't', what: 'w', ads: ['1', '2'], so_what: 'x' }] };
  assert.match(renderPatterns('app', stats, patterns, new Map()), /Intro codes \(naming guide\), 3 of 4 ads coded: ugc 1, mini 2/);
  assert.ok(patternsBlocks(stats, patterns, new Map()).some(b => /Outro codes \(naming guide\), 3 of 4 ads coded: wincta 1, gall 2/.test(b.bulleted_list_item?.rich_text[0].text.content ?? '')));
});

// Intent (item 6): a pattern gains an optional contrast set of a few ads that ran under 7 days, so it says what long-runners do
// that early stops do not.
test('a contrast set is 1 to 5 saved ads that ran under 7 days, kept out of the patterns and measured on their own', async () => {
  const ids = ['1120217957592147', '1129435459794319', '1129435459794320', '1129435459794321'];
  const days = new Map([[ids[0], 85], [ids[1], 110], [ids[2], 94], [ids[3], 3]]);
  const body = (contrast, ads = ids.slice(0, 2)) => ({ summary: 'Fast puzzle ads open on a challenge.', contrast, patterns: [{ title: 'Challenge in the first second', what: 'A character acts on the grid.', ads, so_what: 'Open on the grid being disturbed.' }] });
  const ok = validatePatterns(body({ ads: [ids[3]], what: 'The early stops open on the logo and reach gameplay later.' }), ids, days);
  assert.deepEqual(ok.contrast, { what: 'The early stops open on the logo and reach gameplay later.', ads: [ids[3]] });
  assert.equal(validatePatterns({ ...body(undefined), contrast: undefined }, ids, days).contrast, undefined);
  assert.throws(() => validatePatterns(body({ ads: [ids[0]], what: 'x' }), ids, days), /ran 85 days; a contrast ad ran under 7 days/);
  assert.throws(() => validatePatterns(body({ ads: ['999999999999'], what: 'x' }), ids, days), /no saved teardown/);
  assert.throws(() => validatePatterns(body({ ads: [ids[3]], what: 'x' }), ids, new Map()), /no recorded days running/);
  assert.throws(() => validatePatterns(body({ ads: [], what: 'x' }), ids, days), /1 to 5 ads/);
  assert.throws(() => validatePatterns(body({ ads: [ids[3]] }), ids, days), /Missing what/);
  assert.throws(() => validatePatterns(body({ ads: [ids[3]], what: 'x' }, [ids[0], ids[3]]), ids, days), /is in the contrast set/);
});

test('the Patterns page names the contrast set, its measured numbers and the reading, apart from the long-runners', async () => {
  const measured = await readMeasured(await evidence());
  const early = aggregate([validateTeardown(six(), measured)]);
  const patterns = { summary: 's', contrast: { what: 'Early stops reach gameplay later.', ads: ['1129435459794321'] }, patterns: [{ title: 't', what: 'w', ads: ['1', '2'], so_what: 'x' }] };
  const md = renderPatterns('app', aggregate([validateTeardown(good(), measured)]), patterns, new Map(), early);
  assert.match(md, /## What the early stops did not do \(contrast set\)/);
  assert.match(md, /Ads that ran under 7 days \(1\): 1129435459794321/);
  assert.match(md, /Measured on them: median length 0:15\.0; median 8 shots; median average shot 1\.881 s; call to action at a median 0:13\.0/);
  assert.match(md, /Reading \(inferred\): Early stops reach gameplay later\./);
  assert.ok(patternsBlocks(aggregate([validateTeardown(good(), measured)]), patterns, new Map(), early).some(b => /Reading \(inferred\)/.test(b.paragraph?.rich_text[0].text.content ?? '')));
});

// Intent (CRI-22 part fix-ad-selection-teardown, items 1, 4 and 5): a step may list TikTok and Google keys, a creative run twice is
// recognised from reav's measurements, and a quick step names its few standard-depth ads.
test('the approved step accepts tiktok- and google- keys beside Library IDs and still refuses anything else', () => {
  const settings = ['Depth: quick', 'Ad: 1120217957592147 | a', 'Ad: tiktok-7157957505971716098 | b', 'Ad: google-CR07574878651376730113 | c'].join('\n');
  assert.deepEqual(parseTeardownSettings(settings).ids, ['1120217957592147', 'tiktok-7157957505971716098', 'google-CR07574878651376730113']);
  for (const bad of ['tiktok-12', 'tiktok-', 'google-7157957505971716098', 'meta-1120217957592147', 'tiktok-7157957505971716098/../x']) {
    assert.throws(() => parseTeardownSettings(`${settings}\nAd: ${bad}`), /ad keys/, bad);
  }
});

test('a quick step names its standard-depth ads, which must be on the step; a standard step reads every ad in depth', () => {
  const rows = ['1120217957592147', '1129435459794319', '1129435459794320', '1129435459794321'].map(libraryId => ({ libraryId, studio: 'S', daysRunning: 1, copies: 1, length: '0:15' }));
  const quick = parseTeardownSettings(teardownSettings(rows));
  assert.equal(quick.depth, 'quick');
  assert.deepEqual(rows.map(r => quick.depthOf(r.libraryId)), ['standard', 'standard', 'standard', 'quick']);
  assert.throws(() => parseTeardownSettings(teardownSettings(rows).replace(/^Standard:.*$/m, 'Standard: 1120217957592199')), /only ads on the step/);
  const full = parseTeardownSettings(teardownSettings(rows, 'standard'));
  assert.deepEqual(rows.map(r => full.depthOf(r.libraryId)), ['standard', 'standard', 'standard', 'standard']);
});

test('two ads with reav\'s same length and cuts are one creative; a different cut pattern, count or length is not', async () => {
  const a = await readMeasured(await evidence());
  assert.ok(sameCreative(a, await readMeasured(await evidence(CUTS.map(t => t + 0.1), 15.2))), 'a re-encode that shifts cuts by 0.1 s');
  assert.equal(sameCreative(a, await readMeasured(await evidence(CUTS.map((t, i) => i === 4 ? t + 0.6 : t)))), false, 'one cut 0.6 s away');
  assert.equal(sameCreative(a, await readMeasured(await evidence(CUTS.slice(0, 7)))), false, 'one shot fewer');
  assert.equal(sameCreative(a, await readMeasured(await evidence(CUTS, 18))), false, 'a longer video');
  assert.equal(sameCreative({ ...a, cuts: null }, a), false, 'no readable cut times');
});
