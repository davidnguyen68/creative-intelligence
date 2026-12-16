// Intent (CRI-22 part close-the-learning-loop), through the real `ci` command against a Notion stand-in: a brief built on our
// winners or on a weekly win; a fresh variant of a Live concept with continued numbering; and the final-cut check that runs
// reav's compare and verify on the delivered cut and records the result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ACTIONS } from '../lib/steps.mjs';
import { IDS, NAMES, approve, briefRow, cards, machine, plainOf } from './briefs-machine.mjs';

const run = promisify(execFile);
const OWN = 'dQw4w9WgXcQ';
const ownTeardown = { hook: { shown: 'A cat paw lands on the grid.', on_screen_text: 'Sudoku', why_it_stops_the_scroll: 'A moving paw.' }, visual_style: 'Flat 2D promo.', why_it_likely_works: 'A familiar puzzle.', pace: { shots: 10, average_shot_seconds: 2, duration_seconds: 20, aspect: '9:16' }, components: [{ name: 'hook', start: 0, end: 3 }, { name: 'gameplay', start: 3, end: 15 }, { name: 'end_card', start: 18, end: 20 }] };
const ownSection = { app: 'harudoku', winners: [{ id: OWN, title: 'Cat paw grid', rank: 1, ipm: 2, index: 1, installs: 820, spend: 518, d7Roas: null, networks: ['google'], url: `https://www.youtube.com/watch?v=${OWN}`, teardown: ownTeardown }], hooks: { summary: 's', hooks: [{ title: 'Cat paw opens the grid', what: 'w', videos: [OWN], so_what: 's' }] }, rule: {} };
const ownBrief = { game_code: 'hda', title: 'Cat paw sequel', idea: 'The cat paw opens the grid again, faster.', theme: 'gameplay', recipe: 'catpaw', intro: 'cute', outro: 'wincta', basis: { kind: 'own_winners', hook: 'Cat paw opens the grid', videos: [OWN] }, footage: 'Our HaruDoku level 14 capture.', base: { hook: 'A cat paw lands on the grid.', length_seconds: 15 }, variants: [{ change: 'hook', value: 'The grid blinks.', why: 'x' }, { change: 'outro', value: 'bencta', why: 'Tests a benefit end card.', detail: 'Store badge and three benefits.' }, { change: 'ratio', value: '4:5', why: 'x' }] };

async function walk(m, gates) {
  const all = [['approved', ['u-ua', 'u-pl']], ['final', ['u-pl']], ['live', ['u-ua']]];
  for (const [gate] of all.slice(0, gates)) {
    if (gate === 'final') {
      const record = JSON.parse(await readFile(join(m.project, 'briefs', 'cat-solves-the-grid.json'), 'utf8'));
      await writeFile(join(m.project, 'final-checks.json'), JSON.stringify(Object.fromEntries(NAMES.map(n => [n, { brief_version: record.version, overall: 'passed', rows: [], verify: { status: 'not run' }, cut_sha256: 'a'.repeat(64) }]))));
    }
    assert.ok((await m.cli('briefs-propose', 'harudoku', '--gate', gate)).ok);
    const steps = cards(m.fake, ACTIONS[`briefs_${gate}`]); steps.forEach(c => approve(m.fake, c.id));
    const out = await m.cli('briefs-advance', 'harudoku', gate, ...steps.map(c => c.id)); assert.ok(out.ok, out.err);
  }
}

async function approvePatterns(m) {
  const out = await m.cli('patterns-propose', 'harudoku'); assert.ok(out.ok, out.err);
  const card = m.fake.state.pages.filter(p => p.raw?.Action && plainOf(p.raw.Action.rich_text) === ACTIONS.patterns).at(-1);
  card.properties.Status = { select: { name: 'Approved' } }; card.last_edited_by = { id: 'u-vl' };
}

test('a brief built on an Our winners hook is saved with its recipe measured from our own winner and no competitor reference row', async () => {
  const m = await machine();
  try {
    await writeFile(join(m.project, 'own-winners.json'), JSON.stringify(ownSection));
    await approvePatterns(m);
    await writeFile(m.file, JSON.stringify(ownBrief));
    const out = await m.cli('briefs-save', 'harudoku', m.file); assert.ok(out.ok, out.err);
    const row = briefRow(m.fake).raw;
    assert.deepEqual(row['Reference ads'].relation, []);
    assert.equal(plainOf(row.Pattern.rich_text), 'Our winners: Cat paw opens the grid');
    assert.match(plainOf(row['reav recipe'].rich_text), /median average shot 2 s, so about 8 shots in 15 s/);
    assert.deepEqual(JSON.parse(out.out).variants, ['hda_vid_gameplay_catpaw_cute_wincta_15s_v1', 'hda_vid_gameplay_catpaw_cute_wincta_hook2_15s_v2', 'hda_vid_gameplay_catpaw_cute_bencta_15s_v3', 'hda_vid_gameplay_catpaw_cute_wincta_4x5_15s_v4']);
    const md = await readFile(join(m.project, 'briefs', 'cat-paw-sequel.md'), 'utf8');
    assert.match(md, /Built on \(Our winners hook\): Our winners: Cat paw opens the grid/); assert.match(md, /References \(studied, never reused\): our winner dQw4w9WgXcQ/);
    await writeFile(m.file, JSON.stringify({ ...ownBrief, basis: { ...ownBrief.basis, hook: 'Invented' } }));
    assert.match((await m.cli('briefs-save', 'harudoku', m.file)).err, /basis\.hook must be the title of a hook/);
  } finally { await m.fake.close(); }
});

test('a fresh variant of a Live concept is saved under the same codes with the next hookN and vN, after a weekly win is kept', async () => {
  const m = await machine();
  try {
    assert.ok((await m.save()).ok);
    await walk(m, 4);
    assert.equal(briefRow(m.fake).raw.Status.select.name, 'Live');
    const falling = NAMES[1];
    await mkdir(join(m.project, 'results'), { recursive: true });
    await writeFile(join(m.project, 'results', 'won.json'), JSON.stringify({ '2026-12-14': [{ variant_name: falling, verdict: 'Winner', brief: 'Cat solves the grid', pattern: 'Logo reveal opens', change: 'hook', value: 'x', roas: 0.4, benchmark_roas: 0.3, hook_rate: 0.3, cpi: 2, d1: 0.4 }] }));
    await approvePatterns(m);
    await writeFile(m.file, JSON.stringify({ title: 'Cat grid fresh hook', idea: 'Same cat, a new opening.', footage: 'Our HaruDoku level 12 capture.', extends: { variant: falling }, basis: { kind: 'weekly_win', week: '2026-12-14', variant: falling }, variants: [{ change: 'hook', value: 'The cat sneezes on the grid.', why: 'The hook is falling.' }, { change: 'intro', value: 'drama', why: 'Tests a dramatic first frame.' }] }));
    const out = await m.cli('briefs-save', 'harudoku', m.file); assert.ok(out.ok, out.err);
    assert.deepEqual(JSON.parse(out.out).variants, ['hda_vid_gameplay_catsolve_cute_wincta_hook3_15s_v5', 'hda_vid_gameplay_catsolve_drama_wincta_hook2_15s_v6']);
    const index = JSON.parse(await readFile(join(m.project, 'briefs', 'index.json'), 'utf8'));
    const names = index.map(v => v.variant_name);
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(index.filter(v => v.brief === 'Cat grid fresh hook').map(v => v.status), ['Draft', 'Draft']);
    assert.equal(index.filter(v => v.brief === 'Cat solves the grid').every(v => v.status === 'Live'), true);
    assert.match(await readFile(join(m.project, 'briefs', 'cat-grid-fresh-hook.md'), 'utf8'), /Fresh variant of hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2/);
    await writeFile(m.file, JSON.stringify({ title: 'Cat grid fresh hook', idea: 'x', footage: 'Our capture.', extends: { variant: falling }, variants: [{ change: 'length', value: 12, why: 'x' }], basis: { kind: 'weekly_win', week: '2026-12-21', variant: falling } }));
    assert.match((await m.cli('briefs-save', 'harudoku', m.file)).err, /listed under What won for that week; weeks with wins: 2026-12-14/);
  } finally { await m.fake.close(); }
});

// A stand-in for uv that writes what reav's fetch and measure write (the real 15 s promo's duration and 8 shots) and exits as
// compare and verify would. FAKE_DURATION lets one test deliver a cut of the wrong length.
const fakeUv = `#!/bin/sh
[ "$1" = "--version" ] && exit 0
script=$(basename "$2"); shift 2
case "$script" in
  fetch.py) mkdir -p "$1"; printf '{"facts":{"duration":%s,"aspect":"9:16"}}' "\${FAKE_DURATION:-15}" > "$1/manifest.json" ;;
  measure.py) mkdir -p "$1/measures"; printf '[{"shot":1},{"shot":2},{"shot":3},{"shot":4},{"shot":5},{"shot":6},{"shot":7},{"shot":8}]' > "$1/measures/shots.json" ;;
  compare.py) printf '# compare' > "$2/compare.md" ;;
  verify.py) exit "\${FAKE_VERIFY:-0}" ;;
esac
`;

test('final-check measures the delivered cut with reav, tests it against the recipe, records it, and the Final cut gate shows it', async () => {
  const m = await machine(); const bin = join(m.dir, 'bin'); const media = join(m.dir, 'media');
  const keep = { PATH: process.env.PATH, FAKE_DURATION: process.env.FAKE_DURATION, FAKE_VERIFY: process.env.FAKE_VERIFY };
  try {
    await mkdir(bin); await writeFile(join(bin, 'uv'), fakeUv); await chmod(join(bin, 'uv'), 0o755);
    process.env.PATH = `${bin}:${process.env.PATH}`;
    const scripts = join(m.dir, 'work', '.agents', 'skills', 'reav', 'scripts'); await mkdir(scripts, { recursive: true }); await writeFile(join(scripts, 'fetch.py'), '');
    const settings = JSON.parse(await readFile(join(m.dir, 'settings.json'), 'utf8'));
    await writeFile(join(m.dir, 'settings.json'), JSON.stringify({ ...settings, video_home: true, media_dir: media }));
    assert.ok((await m.save()).ok);
    await walk(m, 1);
    await writeFile(join(m.dir, 'cut.mp4'), 'cut bytes');
    const noRef = await m.cli('final-check', 'harudoku', 'cat-solves-the-grid', NAMES[0], join(m.dir, 'cut.mp4'));
    assert.match(noRef.err, /None of the brief's reference ads has been measured/);
    const ref = join(media, 'harudoku', IDS[0]); await mkdir(join(ref, 'measures'), { recursive: true });
    await writeFile(join(ref, 'manifest.json'), '{}'); await writeFile(join(ref, 'measures', 'shots.json'), '[]');
    const good = await m.cli('final-check', 'harudoku', 'cat-solves-the-grid', NAMES[0], join(m.dir, 'cut.mp4')); assert.ok(good.ok, good.err);
    const result = JSON.parse(good.out);
    assert.equal(result.overall, 'passed'); assert.equal(result.verify, 'not run');
    assert.deepEqual(result.rows.map(r => [r.rule, r.pass]), [['length', true], ['average shot', true]]);
    process.env.FAKE_DURATION = '30';
    const bad = await m.cli('final-check', 'harudoku', 'cat-solves-the-grid', NAMES[1], join(m.dir, 'cut.mp4')); assert.ok(bad.ok, bad.err);
    assert.equal(JSON.parse(bad.out).overall, 'failed');
    const kept = JSON.parse(await readFile(join(m.project, 'final-checks.json'), 'utf8'));
    assert.deepEqual(Object.keys(kept), [NAMES[0], NAMES[1]]);
    assert.equal(kept[NAMES[1]].rows[0].pass, false); assert.match(kept[NAMES[0]].covers, /never likeness/);
    assert.equal(kept[NAMES[0]].brief_version, JSON.parse(await readFile(join(m.project, 'briefs', 'cat-solves-the-grid.json'), 'utf8')).version);
    const other = await m.cli('final-check', 'harudoku', 'cat-solves-the-grid', 'hda_vid_x_y_cute_wincta_15s_v9', join(m.dir, 'cut.mp4'));
    assert.match(other.err, /is not a variant of "Cat solves the grid"/);
    const early = await m.cli('briefs-propose', 'harudoku', '--gate', 'final');
    assert.equal(early.ok, false); assert.match(early.err, new RegExp(`not checked: ${NAMES[2]}, ${NAMES[3]}\\s*$`));
  } finally { Object.entries(keep).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }); await m.fake.close(); }
});
