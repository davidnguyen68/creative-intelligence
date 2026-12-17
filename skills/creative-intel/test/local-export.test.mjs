// CRI-63: the manual CSV and connector preview share a complete, safe model of recorded local ads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportModel, toCsv, COLUMNS, OMITTED } from '../lib/local-export.mjs';
import cards from './fixtures/meta-cards.json' with { type: 'json' };

const run = { app: 'Mahjong', features: 'Tile matching', words: ['mahjong'], sources: ['meta'], minInstalls: 100000, maxApps: 1, limits: { text: 20 }, picks: [{ title: 'Mahjong', why: 'Tile matching', floor: 'passed', installs: '10M+' }], formatsResult: { text: { kept: 1, limit: 20, matched: 1, duplicates: 0, failed: 0 } }, sourcesResult: { Meta: 'One matched ad' } };
const card = cards[3];
const ad = { source: 'Meta', format: 'text', libraryId: card.libraryId, adLibraryLink: `https://www.facebook.com/ads/library/?id=${card.libraryId}`, pageName: card.pageName, adText: card.adText, headline: card.headline, copies: card.copies, started: '2026-11-08', daysRunning: 39, active: true, status: 'saved' };

test('CRI-63 maps the reference fields and produces one newest-first model for CSV and preview', () => {
  const model = exportModel(run, [ad, { ...ad, libraryId: '1234567890', started: null, source: 'Google' }]);
  assert.equal(COLUMNS.length, 22);
  assert.equal(OMITTED.length, 7);
  assert.deepEqual(model.rows.map(row => row['Library ID']), [card.libraryId, '1234567890']);
  assert.equal(model.rows[0]['Ad text'], card.adText.trim());
  assert.equal(model.rows[0].Status, 'Active');
  assert.match(model.rows[0].Notes, /EU reach unavailable/);
  assert.match(model.rows[1].Verification, /unverified/);
  assert.match(model.summary, /Features: Tile matching/);
  assert.match(model.summary, /Days running does not measure performance/);
  assert.match(toCsv(model), /"Library ID","Ad Library link"/);
});

test('CRI-63 prevents formula cells and excludes unsafe links, local paths and credential-shaped text', () => {
  const model = exportModel(run, [{ ...ad, headline: '=HYPERLINK("https://example.com")', adText: 'See /Users/example/private and token=secret', adLibraryLink: 'https://evil.example/private' }]);
  assert.equal(model.rows[0]['Ad Library link'], '');
  assert.doesNotMatch(model.summary, /\/Users\/example|token=secret|evil\.example/);
  assert.match(toCsv(model), /"'=HYPERLINK/);
});
