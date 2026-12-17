// Intent: CRI-61 approved the same install-floor rule for local and team research, without an update cutoff.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDetail, qualifies } from '../lib/gplay.mjs';
import { checkFloor, DEFAULT_MIN_INSTALLS, DEFAULT_LIMITS } from '../lib/local-research.mjs';
import { collectSettings, parseCollect } from '../lib/steps.mjs';

const detail = readDetail(readFileSync(new URL('./fixtures/meowdoku-play.txt', import.meta.url), 'utf8'));
const app = { id: 'com.oakever.meowdoku', title: 'Meowdoku: Brain Puzzle Games', studio: 'Oakever Games', url: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku', ...detail };

test('CRI-61 recorded Play app has identical local and team eligibility without an update cutoff', () => {
  const local = checkFloor([app], new Map(), DEFAULT_MIN_INSTALLS)[0].floor === 'passed';
  assert.equal(local, true);
  assert.equal(qualifies(app, new Date('2028-01-01T00:00:00Z')), local);
  assert.equal(qualifies({ ...app, installs: null }, new Date('2028-01-01T00:00:00Z')), false);
  assert.equal(qualifies(app, new Date('2028-01-01T00:00:00Z'), 20_000_000), false);
});

test('CRI-61 team collection approval carries the local per-format limits', () => {
  const list = { apps: [{ ...app, why: 'Cat placement logic puzzles' }], minInstalls: DEFAULT_MIN_INSTALLS };
  const settings = collectSettings(list, [app.studio], undefined, { limits: DEFAULT_LIMITS, minInstalls: DEFAULT_MIN_INSTALLS });
  const parsed = parseCollect(settings, list);
  assert.deepEqual(parsed.limits, { video: 20, image: 20, text: 20 });
  assert.equal(parsed.minInstalls, 100_000);
});
