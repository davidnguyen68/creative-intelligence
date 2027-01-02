// CRI-63: changed approval and over-limit picks must stop before any ad collection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { settingsDigest } from '../lib/local-research.mjs';
import { readDetail } from '../lib/gplay.mjs';
import palmsee from './fixtures/palmsee-play.json' with { type: 'json' };

const bin = resolve(import.meta.dirname, '../bin/local-research');
const meow = { id: 'com.oakever.meowdoku', title: 'Meowdoku: Brain Puzzle Games', studio: 'Oakever Games', url: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku', ...readDetail(readFileSync(new URL('./fixtures/meowdoku-play.txt', import.meta.url), 'utf8')) };
const daysAgo = back => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
const settings = { approved: true, app: 'Meowdoku', features: 'Sudoku logic puzzles', words: ['sudoku'], limits: { text: 20 }, minInstalls: 100000, sources: ['tiktok-library'], tiktokDates: { from: daysAgo(46), to: daysAgo(16) }, maxApps: 1 };

test('CRI-63 refuses changed settings and over-limit picks before collection', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'approval-')));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: root }).status, 0);
    writeFileSync(join(root, '.gitignore'), '/research-local/\n');
    const dir = join(root, 'research-local', 'meowdoku', 'run'); mkdirSync(dir, { recursive: true });
    const run = { ...settings, approvalDigest: settingsDigest(settings), phase: 'selecting', created: '2026-12-16T00:00:00Z', sourcesResult: {}, picks: [] };
    writeFileSync(join(dir, 'candidates.json'), JSON.stringify([meow, palmsee]));
    const picks = join(root, 'picks.json'); writeFileSync(picks, JSON.stringify([{ id: meow.id, why: 'Sudoku logic puzzles' }, { id: palmsee.id, why: 'Candidate' }]));
    const invoke = () => spawnSync(process.execPath, [bin, 'collect', dir, picks], { cwd: root, encoding: 'utf8' });
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, maxApps: 2 }));
    let result = invoke();
    assert.notEqual(result.status, 0); assert.match(result.stderr, /settings changed/);
    writeFileSync(join(dir, 'run.json'), JSON.stringify(run));
    result = invoke();
    assert.notEqual(result.status, 0); assert.match(result.stderr, /exceed the approved/);
    assert.equal(JSON.parse(readFileSync(join(dir, 'run.json'))).phase, 'selecting');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
