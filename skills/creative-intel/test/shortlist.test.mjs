// Intent: the UA Manager approves or edits search words and shortlist on one Next step card (captain message 570).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardSettings, parseSettings } from '../lib/shortlist.mjs';

const candidates = [
  { id: 'com.oakever.meowdoku', title: 'Meowdoku', studio: 'Oakever Games', url: 'u1', installs: '10M+', updated: '2026-12-10' },
  { id: 'com.easybrain.number.puzzle.game', title: 'Number Match', studio: 'Easybrain', url: 'u2', installs: '50M+', updated: '2026-12-01' }
];
const picks = candidates.map(c => ({ ...c, why: 'same logic puzzle' }));

test('the card text parses back to the same words and apps', () => {
  const { words, picks: back } = parseSettings(cardSettings(['cat sudoku', 'queens puzzle'], picks), candidates);
  assert.deepEqual(words, ['cat sudoku', 'queens puzzle']);
  assert.deepEqual(back.map(p => p.id), picks.map(p => p.id));
});

test('edits to words and reasons are honoured and a deleted line drops the app', () => {
  const edited = cardSettings(['cat sudoku'], picks).replace('cat sudoku', 'cat logic, queens').split('\n').slice(0, 2).join('\n').replace('same logic puzzle', 'closest theme | cats');
  const { words, picks: back } = parseSettings(edited, candidates);
  assert.deepEqual(words, ['cat logic', 'queens']);
  assert.equal(back.length, 1);
  assert.equal(back[0].why, 'closest theme | cats');
});

test('an app that is not a known candidate is refused', () => {
  assert.throws(() => parseSettings('Search words: a\n- com.unknown | X | Y | z', candidates), /not a known candidate/);
});
