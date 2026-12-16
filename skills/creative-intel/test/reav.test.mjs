// Intent (CRI-2 part ad-teardown): videos and frames stay on the video home computer outside the repository; reav receives the
// Notion file link and downloads it itself; no hosted listening. Only Notion's own file hosts may be handed to reav.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evidenceDir, fetchAndMeasure, fetchAndMeasureAll, findReav, mediaRoot, parallelLimit } from '../lib/reav.mjs';
import { YOUTUBE_HOSTS } from '../lib/media.mjs';

const URL_OK = 'https://prod-files-secure.s3.us-west-2.amazonaws.com/abc/1120217957592147.mp4?X-Amz-Signature=deadbeef';
async function machine() {
  const root = await mkdtemp(join(tmpdir(), 'ci-reav-'));
  const scripts = join(root, 'home', '.agents', 'skills', 'reav', 'scripts');
  await mkdir(scripts, { recursive: true });
  await writeFile(join(scripts, 'fetch.py'), '');
  return { settings: { workspace: join(root, 'work'), media_dir: join(root, 'media') }, roots: [join(root, 'home')], scripts, root };
}
const recorder = effects => { const calls = []; return { calls, run: (cmd, args) => { calls.push([cmd, ...args]); effects?.(args); return { status: 0, stderr: '' }; } }; };

test('the Notion link goes to reav\'s fetch.py as an argument, then measure.py runs on the same private folder', async () => {
  const m = await machine(); const rec = recorder();
  const done = await fetchAndMeasure({ ...m, app: 'harudoku', libraryId: '1120217957592147', url: URL_OK, run: rec.run });
  const dir = join(m.settings.media_dir, 'harudoku', '1120217957592147');
  assert.equal(done.dir, dir);
  assert.deepEqual(rec.calls.map(c => c.slice(1)), [['run', join(m.scripts, 'fetch.py'), dir, '--', URL_OK], ['run', join(m.scripts, 'measure.py'), dir]]);
});

test('a link that is not on Notion\'s file hosts, or not https, never reaches reav', async () => {
  const m = await machine(); const rec = recorder();
  for (const url of ['https://evil.example/a.mp4', 'http://prod-files-secure.s3.us-west-2.amazonaws.com/a.mp4', 'https://169.254.169.254/latest', 'https://user:pw@file.notion.so/a.mp4']) {
    await assert.rejects(fetchAndMeasure({ ...m, app: 'harudoku', libraryId: '1120217957592147', url, run: rec.run }), /refused|not a URL/);
  }
  assert.equal(rec.calls.length, 0);
});

test('a folder reav already measured is reused, and one whose measuring failed is measured again without fetching again', async () => {
  const m = await machine(); const dir = evidenceDir(m.settings, 'harudoku', '1120217957592147');
  await mkdir(join(dir, 'measures'), { recursive: true });
  await writeFile(join(dir, 'manifest.json'), '{}');
  const rec = recorder();
  const measuredOnly = await fetchAndMeasure({ ...m, app: 'harudoku', libraryId: '1120217957592147', url: URL_OK, run: rec.run });
  assert.equal(measuredOnly.reused, false);
  assert.deepEqual(rec.calls.map(c => c[2].split('/').pop()), ['measure.py']);
  await writeFile(join(dir, 'measures', 'shots.json'), '[]');
  const again = recorder();
  assert.equal((await fetchAndMeasure({ ...m, app: 'harudoku', libraryId: '1120217957592147', url: URL_OK, run: again.run })).reused, true);
  assert.equal(again.calls.length, 0);
});

test('a reav failure is reported without the signed link in the message', async () => {
  const m = await machine();
  const run = () => ({ status: 1, stderr: `ValueError: could not fetch ${URL_OK}\n` });
  await assert.rejects(fetchAndMeasure({ ...m, app: 'harudoku', libraryId: '1120217957592147', url: URL_OK, run }), error => /fetch\.py failed/.test(error.message) && !error.message.includes('Signature'));
});

test('local copies may not live inside the working copy, and reav must be installed', async () => {
  const m = await machine();
  assert.throws(() => mediaRoot({ workspace: m.settings.workspace, media_dir: join(m.settings.workspace, 'projects', 'media') }), /outside the working copy/);
  assert.throws(() => mediaRoot({ workspace: m.settings.workspace, media_dir: m.settings.workspace }), /outside the working copy/);
  assert.equal(mediaRoot(m.settings), m.settings.media_dir);
  assert.equal(await findReav(m.settings.workspace, m.roots), m.scripts);
  await assert.rejects(findReav(m.settings.workspace, [await mkdtemp(join(tmpdir(), 'ci-nothing-'))]), /reav is not installed/);
});

test('our own video is read from its public YouTube page only, and the same link is refused for a Notion file', async () => {
  const m = await machine(); const rec = recorder();
  const watch = 'https://www.youtube.com/watch?v=AAAAAAAAAA1';
  const done = await fetchAndMeasure({ ...m, app: 'harudoku', libraryId: 'own-AAAAAAAAAA1', url: watch, hosts: YOUTUBE_HOSTS, run: rec.run });
  assert.equal(done.dir, join(m.settings.media_dir, 'harudoku', 'own-AAAAAAAAAA1'));
  assert.deepEqual(rec.calls[0].slice(1), ['run', join(m.scripts, 'fetch.py'), done.dir, '--', watch]);
  await assert.rejects(fetchAndMeasure({ ...m, app: 'harudoku', libraryId: 'x', url: watch, run: recorder().run }), /refused/);
  for (const url of ['https://youtu.be/AAAAAAAAAA1', 'https://www.youtube.com.evil.example/watch?v=AAAAAAAAAA1', 'http://www.youtube.com/watch?v=AAAAAAAAAA1']) {
    await assert.rejects(fetchAndMeasure({ ...m, app: 'harudoku', libraryId: 'y', url, hosts: YOUTUBE_HOSTS, run: recorder().run }), /refused/);
  }
});

// Intent (CRI-22 part fix-ad-selection-teardown, item 3): one call fetches and measures every ad, at most a few at a time.
test('every job is fetched and measured, never more than the limit at once, and one failure does not stop the others', async () => {
  const m = await machine(); let running = 0; let peak = 0; const seen = [];
  const run = async (_cmd, args) => {
    running++; peak = Math.max(peak, running); seen.push(args[1].split('/').pop());
    await new Promise(resolve => setTimeout(resolve, 15)); running--;
    return args[4]?.includes('tiktok-bad') ? { status: 1, stderr: 'fetch failed' } : { status: 0, stderr: '' };
  };
  const dirOf = id => join(m.settings.media_dir, 'harudoku', id);
  const jobs = ['tiktok-7157957505971716001', 'tiktok-7157957505971716002', 'tiktok-bad', 'tiktok-7157957505971716004', 'tiktok-7157957505971716005'].map(libraryId => ({ libraryId, url: `https://file.notion.so/${libraryId}.mp4`, hosts: undefined }));
  const results = await fetchAndMeasureAll({ jobs, parallel: 2, settings: m.settings, app: 'harudoku', run, roots: m.roots });
  assert.deepEqual(results.map(r => r.libraryId), jobs.map(j => j.libraryId), 'answers keep the order of the step');
  assert.deepEqual(results.map(r => r.error ? 'failed' : 'ok'), ['ok', 'ok', 'failed', 'ok', 'ok']);
  assert.match(results[2].error, /fetch\.py failed for tiktok-bad/);
  assert.equal(results[0].dir, dirOf('tiktok-7157957505971716001'));
  assert.equal(peak, 2);
  assert.equal(seen.filter(n => n === 'measure.py').length, 4, 'the failed ad is not measured');
});

test('the parallel limit is 2 by default, at most 4, and never more than half the cores', () => {
  assert.equal(parallelLimit(undefined, 16), 2);
  assert.equal(parallelLimit(9, 16), 4);
  assert.equal(parallelLimit(4, 4), 2);
  assert.equal(parallelLimit(3, 2), 1);
  assert.equal(parallelLimit(-1, 16), 2);
});
