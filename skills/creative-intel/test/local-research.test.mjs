import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateSettings, summary } from '../lib/local-research.mjs';
import { parseCreatives, toAd } from '../lib/googleads.mjs';
import fixture from './fixtures/google-playrix-creatives.json' with { type: 'json' };
import palmsee from './fixtures/palmsee-play.json' with { type: 'json' };

const settings = { approved: true, app: 'Palm reader', words: ['Palm reader'], limit: 1, sources: ['meta', 'google', 'tiktok-library'] };
const bin = resolve(import.meta.dirname, '../bin/local-research');
const importGuard = `data:text/javascript,${encodeURIComponent(`import { registerHooks } from 'node:module'; registerHooks({ resolve(specifier, context, next) { const result = next(specifier, context); if (/\\/(notion|key)\\.mjs$/.test(result.url)) throw Error('Team credential module imported'); return result; } });`)}`;

test('CRI-50 requires an approved app, search words and explicit positive limit', () => {
  assert.deepEqual(validateSettings(settings), settings);
  assert.equal(validateSettings({ ...settings, limit: 21 }).limit, 21);
  assert.throws(() => validateSettings({ ...settings, approved: false }), /approved/);
  assert.throws(() => validateSettings({ ...settings, limit: 0 }), /positive integer/);
  assert.throws(() => validateSettings({ ...settings, words: [] }), /approved/);
});

test('CRI-50 summary preserves a public Google ad link and its match uncertainty', () => {
  const creative = parseCreatives(fixture)[0];
  const ad = toAd(creative, { studio: 'Playrix', now: new Date('2026-12-16'), videoId: null, advertiserId: creative.advertiserId });
  const result = summary({ app: 'Gardenscapes', created: '2026-12-16T00:00:00Z', words: ['garden puzzle'], limit: 20, picks: [], sourcesResult: { Google: 'Advertiser only; app match unverified' } }, [{ ...ad, source: 'Google', status: 'link only', reason: 'App match unverified' }]);
  assert.match(result, /https:\/\/adstransparency\.google\.com\/advertiser\/AR07574878651376730113\/creative\/CR14063957280760528897/);
  assert.match(result, /link only: App match unverified/);
});

test('CRI-50 collection preserves run settings and writes an honest source gap', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'local-research-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    writeFileSync(join(dir, '.gitignore'), '/research-local/\n');
    const runDir = join(dir, 'research-local', 'palm-reader', 'run');
    mkdirSync(runDir, { recursive: true });
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...settings, sources: ['tiktok-library'], created: '2026-12-16T00:00:00Z', phase: 'selecting', sourcesResult: {}, picks: [] }));
    writeFileSync(join(runDir, 'candidates.json'), JSON.stringify([palmsee]));
    const picks = join(dir, 'picks.json');
    writeFileSync(picks, JSON.stringify([{ id: palmsee.id, why: 'Play describes palm readings from a photo.' }]));
    const result = spawnSync(process.execPath, ['--import', importGuard, bin, 'collect', runDir, picks], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
    assert.equal(run.app, 'Palm reader');
    assert.equal(run.phase, 'done');
    assert.equal(run.picks[0].id, 'com.palmsee.app');
    assert.match(readFileSync(join(runDir, 'SUMMARY.md'), 'utf8'), /TikTok Ad Library.*Not implemented/);
    assert.deepEqual(JSON.parse(readFileSync(join(runDir, 'ads.json'), 'utf8')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Local research does not load the team Notion or Keychain modules', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'local-research-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    const input = join(dir, 'settings.json');
    writeFileSync(input, JSON.stringify({ ...settings, approved: false }));
    const result = spawnSync(process.execPath, ['--import', importGuard, bin, 'find', input], { cwd: dir, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Provide the app and search words approved/);
    assert.doesNotMatch(result.stderr, /Team credential module imported/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CRI-50 refuses an unignored or symlinked research destination before searching', () => {
  const dir = mkdtempSync(join(tmpdir(), 'local-research-'));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    const input = join(dir, 'settings.json');
    writeFileSync(input, JSON.stringify(settings));
    const invoke = () => spawnSync(process.execPath, [bin, 'find', input], { cwd: dir, encoding: 'utf8' });
    let result = invoke();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not ignored by Git/);
    writeFileSync(join(dir, '.gitignore'), '/research-local/\n');
    mkdirSync(join(dir, 'elsewhere'));
    symlinkSync(join(dir, 'elsewhere'), join(dir, 'research-local'));
    result = invoke();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Symlink refused/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
