// Intent (CRI-22 part close-the-learning-loop, item 7): the final gate runs reav's compare, and verify when the reference has a
// recipe, on the delivered cut against the brief's recipe, and records the result for the Product Lead's gate card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkLine, judgeCut, overallOf, readChecks, recordCheck } from '../lib/finalcheck.mjs';
import { compareAndVerify, measureCut } from '../lib/reav.mjs';

// The recipe numbers and cut are the 15 s promo reav measured (8 shots, 1.881 s average shot) used across the suite.
const numbers = { references: 1, shot_seconds: 1.881, length_seconds: 15, shots: 8, starts: { hook: 0 } };
const variant = { name: 'hda_vid_gameplay_catsolve_cute_wincta_15s_v1', length_seconds: 15 };
const measured = (duration, averageShotSeconds) => ({ duration, shots: Math.round(duration / averageShotSeconds), averageShotSeconds, aspect: '9:16' });

test('a cut on the recipe\'s length and shot pace passes; a cut 3 s long or with half the shot length fails that rule', () => {
  assert.ok(judgeCut({ variant, numbers, measured: measured(15.2, 1.9) }).every(r => r.pass));
  const long = judgeCut({ variant, numbers, measured: measured(18, 1.9) });
  assert.deepEqual(long.map(r => [r.rule, r.pass]), [['length', false], ['average shot', true]]);
  const fast = judgeCut({ variant, numbers, measured: measured(15, 0.9) });
  assert.deepEqual(fast.map(r => [r.rule, r.pass]), [['length', true], ['average shot', false]]);
  assert.equal(judgeCut({ variant, numbers: null, measured: measured(15, 1) }).length, 1);
});

test('the overall result fails on any failed rule or a failed or errored reav verify, and a verify that did not run does not fail it', () => {
  const pass = [{ pass: true }];
  assert.equal(overallOf(pass, { status: 'passed' }), 'passed');
  assert.equal(overallOf(pass, { status: 'not run' }), 'passed');
  assert.equal(overallOf(pass, { status: 'failed' }), 'failed');
  assert.equal(overallOf(pass, { status: 'error' }), 'failed');
  assert.equal(overallOf([{ pass: false }], { status: 'passed' }), 'failed');
});

test('the gate card line names the result, the failed rules and the cut, and an unchecked variant says so', () => {
  const c = { overall: 'failed', rows: [{ rule: 'length', pass: false }, { rule: 'average shot', pass: true }], verify: { status: 'passed' }, cut_sha256: 'ab12'.repeat(16) };
  assert.equal(checkLine('v1', c), 'v1 | failed (length) | reav verify passed | ab12ab12ab12');
  assert.equal(checkLine('v2', undefined), 'v2 | not checked');
});

test('checks are kept per variant and a later check of the same variant replaces the earlier one', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ci-checks-'));
  assert.deepEqual(await readChecks(dir), {});
  await recordCheck(dir, 'a', { overall: 'failed' }); await recordCheck(dir, 'b', { overall: 'passed' }); await recordCheck(dir, 'a', { overall: 'passed' });
  assert.deepEqual(await readChecks(dir), { a: { overall: 'passed' }, b: { overall: 'passed' } });
});

async function reavMachine() {
  const root = await mkdtemp(join(tmpdir(), 'ci-final-'));
  const scripts = join(root, 'home', '.agents', 'skills', 'reav', 'scripts');
  await mkdir(scripts, { recursive: true });
  await writeFile(join(scripts, 'fetch.py'), '');
  await writeFile(join(root, 'cut.mp4'), 'not a real video, only its bytes are hashed');
  return { settings: { workspace: join(root, 'work'), media_dir: join(root, 'media') }, roots: [join(root, 'home')], scripts, root };
}

test('a delivered cut goes to reav fetch as a file path into a folder named by its digest, then measure runs, and the same file is not measured twice', async () => {
  const m = await reavMachine(); const calls = [];
  const run = (cmd, args) => { calls.push(args); return { status: 0, stderr: '' }; };
  const first = await measureCut({ ...m, app: 'harudoku', name: 'v1', file: join(m.root, 'cut.mp4'), run });
  assert.match(first.dir, /harudoku\/cut-v1-[0-9a-f]{12}$/);
  assert.equal(first.sha256.length, 64);
  assert.deepEqual(calls.map(a => [a[1].split('/').pop(), a.at(-1) === first.dir ? 'folder' : a.at(-1)]), [['fetch.py', join(m.root, 'cut.mp4')], ['measure.py', 'folder']]);
  assert.equal(calls[0][2], first.dir);
  await mkdir(join(first.dir, 'measures'), { recursive: true }); await writeFile(join(first.dir, 'manifest.json'), '{}'); await writeFile(join(first.dir, 'measures', 'shots.json'), '[]');
  calls.length = 0;
  await measureCut({ ...m, app: 'harudoku', name: 'v1', file: join(m.root, 'cut.mp4'), run });
  assert.equal(calls.length, 0);
  await assert.rejects(measureCut({ ...m, app: 'harudoku', name: 'v2', file: join(m.root, 'cut.mp4'), run: () => ({ status: 1, stderr: 'ffmpeg missing\n' }) }), /reav fetch.py failed for v2: ffmpeg missing/);
});

test('compare runs on every cut and verify only when the reference has a recipe; a failed verify is a recorded result, a failed compare is an error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ci-cv-')); const reference = join(dir, 'ref'); const cut = join(dir, 'cut');
  await mkdir(reference); await mkdir(cut);
  const calls = []; const ok = status => (cmd, args) => { calls.push(args.map(a => a.split('/').pop())); return { status: args[1].endsWith('verify.py') ? status : 0, stdout: 'rule length: fail\n', stderr: '' }; };
  const bare = compareAndVerify({ scripts: '/s', uv: 'uv', reference, cut, run: ok(0) });
  assert.deepEqual(bare, { compare: { status: 'ran', report: join(cut, 'compare.md') }, verify: { status: 'not run', reason: 'the reference folder has no reav recipe.json' } });
  await writeFile(join(reference, 'recipe.json'), '{}');
  assert.equal(compareAndVerify({ scripts: '/s', uv: 'uv', reference, cut, run: ok(0) }).verify.status, 'passed');
  const failed = compareAndVerify({ scripts: '/s', uv: 'uv', reference, cut, run: ok(1) });
  assert.equal(failed.verify.status, 'failed'); assert.match(failed.verify.output, /rule length: fail/);
  assert.equal(compareAndVerify({ scripts: '/s', uv: 'uv', reference, cut, run: ok(2) }).verify.status, 'error');
  assert.deepEqual(calls.find(c => c[1] === 'verify.py'), ['run', 'verify.py', 'ref', 'cut', '--made']);
  assert.deepEqual(calls[0], ['run', 'compare.py', 'ref', 'cut']);
  assert.throws(() => compareAndVerify({ scripts: '/s', uv: 'uv', reference, cut, run: () => ({ status: 1, stderr: 'no measures' }) }), /reav compare failed: no measures/);
});
