// Intent: phase 1 keeps only apps with 1M+ installs updated within 90 days and a shortlist of 1 to 15 with a reason; the captain accepted a short shortlist when few games share the mechanic (CRI-4 floor card). The floor is a parameter, tested below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDetail, qualifies, parseInstalls, checkPicks, chooseDetailReads } from '../lib/gplay.mjs';

const page = readFileSync(new URL('./fixtures/meowdoku-play.txt', import.meta.url), 'utf8');

test('installs and update date are read from a real Google Play page', () => {
  const d = readDetail(page);
  assert.equal(d.installs, '10M+');
  assert.equal(d.updated, '2026-12-10');
  assert.match(d.description, /^Looking for a game that soothes the soul/);
  assert.equal(parseInstalls('10M+'), 10_000_000);
  assert.equal(parseInstalls('500K+'), 500_000);
});

test('the filter needs 1M installs and an update within 90 days', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  assert.equal(qualifies({ installs: '10M+', updated: '2026-12-10' }, now), true);
  assert.equal(qualifies({ installs: '500K+', updated: '2026-12-10' }, now), false);
  assert.equal(qualifies({ installs: '10M+', updated: '2026-09-01' }, now), false);
  assert.equal(qualifies({ installs: '10M+', updated: null }, now), false);
  assert.equal(qualifies({ installs: null, updated: '2026-12-10' }, now), false);
});

test('a shortlist holds 1-15 qualifying apps with a reason', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  const cands = Array.from({ length: 12 }, (_, i) => ({ id: `com.x.a${i}`, title: `A${i}`, studio: 'S', url: `https://play.google.com/store/apps/details?id=com.x.a${i}`, installs: '5M+', updated: '2026-12-01' }));
  const picks = cands.map(c => ({ id: c.id, why: 'same mechanic' }));
  assert.equal(checkPicks(picks, cands, now).length, 12);
  assert.equal(checkPicks(picks.slice(0, 3), cands, now).length, 3);
  assert.throws(() => checkPicks([], cands, now), /1-15/);
  assert.throws(() => checkPicks([...picks, picks[0], picks[1], picks[2], picks[3]], cands, now), /1-15/);
  assert.throws(() => checkPicks([...picks.slice(0, 11), { id: 'com.x.a11', why: ' ' }], cands, now), /why/);
  cands[3].installs = '100K+';
  assert.throws(() => checkPicks(picks, cands, now), /1M installs/);
});

test('detail reads are shared between search hits and Similar-only apps, so neither starves the other', () => {
  const hits = Array.from({ length: 10 }, (_, i) => ({ id: `hit${i}`, foundBy: ['cat sudoku'], similarTo: [] }));
  const similar = Array.from({ length: 10 }, (_, i) => ({ id: `sim${i}`, foundBy: [], similarTo: ['hit0'] }));
  const chosen = chooseDetailReads([...hits, ...similar], 8).map(a => a.id);
  assert.equal(chosen.length, 8);
  assert.equal(chosen.filter(id => id.startsWith('sim')).length, 4);
  assert.equal(chooseDetailReads([...hits.slice(0, 2), ...similar], 8).filter(a => a.id.startsWith('sim')).length, 6);
});

// Intent: the captain asked for a 200K+ install floor for HaruDoku instead of 1M (CRI-4 shortlist card, message 627).
test('a lower install floor keeps the 500K+ app, and picks are checked against that floor', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  const app = { id: 'com.honeybadger.queens', title: 'Queenzle', studio: 'Honey Badger', url: 'u', installs: '500K+', updated: '2026-12-14' };
  assert.equal(qualifies(app, now), false);
  assert.equal(qualifies(app, now, 200_000), true);
  assert.equal(qualifies({ ...app, installs: '100K+' }, now, 200_000), false);
  assert.throws(() => checkPicks([{ id: app.id, why: 'same' }], [app], now), /Below 1M installs/);
  assert.equal(checkPicks([{ id: app.id, why: 'same' }], [app], now, 200_000).length, 1);
});
