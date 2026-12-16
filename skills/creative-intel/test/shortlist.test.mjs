// Intent: the UA Manager approves or edits search words and shortlist on one Next step card (captain message 570).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardSettings, parseSettings } from '../lib/shortlist.mjs';

const candidates = [
  { id: 'com.oakever.meowdoku', title: 'Meowdoku', studio: 'Oakever Games', url: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku', installs: '10M+', updated: '2026-12-10' },
  { id: 'com.easybrain.number.puzzle.game', title: 'Number Match', studio: 'Easybrain', url: 'https://play.google.com/store/apps/details?id=com.easybrain.number.puzzle.game', installs: '50M+', updated: '2026-12-01' }
];
const picks = candidates.map(c => ({ ...c, why: 'same logic puzzle' }));
const WORDS = ['cat sudoku', 'queens puzzle', 'logic puzzle', 'brain game'];
const NOW = new Date('2026-12-16T00:00:00Z');

test('the card text parses back to the same words and apps', () => {
  const { words, picks: back } = parseSettings(cardSettings(WORDS, picks), candidates, NOW);
  assert.deepEqual(words, WORDS);
  assert.deepEqual(back.map(p => p.id), picks.map(p => p.id));
});

test('edits to words and reasons are honoured and a deleted line drops the app', () => {
  const edited = cardSettings(WORDS, picks).replace('brain game', 'cat logic').split('\n').slice(0, 2).join('\n').replace('same logic puzzle', 'closest theme | cats');
  const { words, picks: back } = parseSettings(edited, candidates, NOW);
  assert.deepEqual(words, ['cat sudoku', 'queens puzzle', 'logic puzzle', 'cat logic']);
  assert.equal(back.length, 1);
  assert.equal(back[0].why, 'closest theme | cats');
});

test('an app that is not a known candidate is refused', () => {
  assert.throws(() => parseSettings('Search words: a, b, c, d\n- com.unknown | X | Y | z', candidates, NOW), /not a known candidate/);
});

test('edited cards are held to the search rules: word count, duplicates, eligibility and a reason on every line', () => {
  const card = cardSettings(WORDS, picks);
  assert.throws(() => parseSettings(card.replace(/^Search words:.*$/m, 'Search words: a, b'), candidates, NOW), /4-6 search words/);
  assert.throws(() => parseSettings(`${card}\n${card.split('\n')[1]}`, candidates, NOW), /listed twice/);
  assert.throws(() => parseSettings(card, [{ ...candidates[0], installs: '500K+' }, candidates[1]], NOW), /under 1M installs/);
  assert.throws(() => parseSettings(card.replace('same logic puzzle', ''), candidates, NOW), /one-line reason/);
});

// Intent: the card is a real page, not text in the Settings field (captain message 613).
import { collectBlocks, settingsFromBlocks, shortlistBlocks } from '../lib/shortlist.mjs';
import { collectSettings, parseCollect } from '../lib/steps.mjs';

const asRead = blocks => blocks.map((b, i) => ({ id: String(i), type: b.type, [b.type]: { rich_text: b[b.type].rich_text.map(r => ({ plain_text: r.text.content, href: r.text.link?.url ?? null, text: r.text })) } }));

test('the page body stands for exactly the settings lines the card used to carry', () => {
  assert.equal(settingsFromBlocks(asRead(shortlistBlocks(WORDS, picks))), cardSettings(WORDS, picks));
});

test('deleting an app and retyping a reason on the page are read back', () => {
  const blocks = asRead(shortlistBlocks(WORDS, picks));
  const edited = blocks.filter(b => !(b.type === 'numbered_list_item' && b.numbered_list_item.rich_text[0].plain_text === 'Number Match'));
  edited.find(b => b.type === 'numbered_list_item').numbered_list_item.rich_text[2].plain_text = 'closest theme';
  const { picks: back } = parseSettings(settingsFromBlocks(edited), candidates, NOW);
  assert.deepEqual(back.map(p => [p.id, p.why]), [['com.oakever.meowdoku', 'closest theme']]);
});

test('the collect page reads back to the collect settings, and a page without a body reads as null', () => {
  const list = { apps: [{ id: 'a', title: 'A', studio: 'Oakever Games' }] };
  const settings = collectSettings(list, ['Oakever Games'], 10);
  assert.deepEqual(parseCollect(settingsFromBlocks(asRead(collectBlocks(settings))), list), { studios: ['Oakever Games'], max: 10 });
  const capEdited = asRead(collectBlocks(settings));
  capEdited.find(b => b.type === 'paragraph' && b.paragraph.rich_text[0].plain_text === '10').paragraph.rich_text[0].plain_text = '15';
  assert.equal(parseCollect(settingsFromBlocks(capEdited), list).max, 15);
  assert.equal(settingsFromBlocks([]), null);
});
