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
  assert.deepEqual(parseCollect(settingsFromBlocks(asRead(collectBlocks(settings))), list), { studios: ['Oakever Games'], max: 10, analysisTop: 10, analysisDepth: 'quick', standardTop: 3, sources: ['meta'], tiktok: null });
  const capEdited = asRead(collectBlocks(settings));
  capEdited.find(b => b.type === 'paragraph' && b.paragraph.rich_text[0].plain_text === '10').paragraph.rich_text[0].plain_text = '15';
  assert.equal(parseCollect(settingsFromBlocks(capEdited), list).max, 15);
  assert.equal(settingsFromBlocks([]), null);
});

// Intent: the shortlist page carries mechanic checks, screenshots and rejected games without changing what is approved (captain messages 613, 619, 624).
import { fullSize, readPicksInput } from '../lib/screens.mjs';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const evidence = picks.map(p => ({ ...p, checks: 'colored regions, X notes, hearts', screens: ['https://play-lh.googleusercontent.com/a=w1080-h1920', 'https://play-lh.googleusercontent.com/b=w1080-h1920'] }));
const REJECTED = [{ id: 'com.easybrain.sudoku.android', title: 'Sudoku.com', why: 'numbers, not colored regions' }];
const readBack = blocks => blocks.map((b, i) => ({ id: String(i), type: b.type, [b.type]: { rich_text: (b[b.type].rich_text ?? []).map(r => ({ plain_text: r.text.content, href: r.text.link?.url ?? null, text: r.text })) } }));

test('a page with checks, screenshots and a rejected list reads back to exactly the shortlist', () => {
  const settings = settingsFromBlocks(readBack(shortlistBlocks(WORDS, evidence, REJECTED)));
  assert.equal(settings, cardSettings(WORDS, picks));
  assert.ok(!settings.includes('Sudoku.com') && !settings.includes('com.easybrain.sudoku.android'));
});

test('evidence stays inside its numbered item and a page over 100 blocks is refused', () => {
  const blocks = shortlistBlocks(WORDS, evidence, REJECTED);
  const item = blocks.find(b => b.type === 'numbered_list_item');
  assert.deepEqual(item.numbered_list_item.children.map(b => b.type), ['paragraph', 'image', 'image']);
  assert.throws(() => shortlistBlocks(WORDS, Array.from({ length: 100 }, () => picks[0])), /over 100 blocks/);
});

test('a Play screenshot link is asked for at full size and a picks file reads as a list or as {picks, rejected}', () => {
  assert.equal(fullSize('https://play-lh.googleusercontent.com/abc=w526-h296-rw'), 'https://play-lh.googleusercontent.com/abc=w1080-h1920');
  assert.deepEqual(readPicksInput([{ id: 'a' }]), { picks: [{ id: 'a' }], rejected: [] });
  assert.deepEqual(readPicksInput({ picks: [{ id: 'a', checks: 'x' }], rejected: [{ id: 'b', why: 'y' }] }), { picks: [{ id: 'a', checks: 'x' }], rejected: [{ id: 'b', why: 'y' }] });
  assert.throws(() => readPicksInput({}), /list or/);
});

test('ci screens reaches its own command and asks for package names', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-cfg-'));
  writeFileSync(join(dir, 's.json'), JSON.stringify({ role: 'ua', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u1' }, time_limit_minutes: 60, workspace: dir }));
  const run = spawnSync('node', ['bin/ci', 'screens', 'harudoku'], { env: { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 's.json') }, encoding: 'utf8' });
  assert.match(run.stderr + run.stdout, /Pass the package names/);
  const withIds = spawnSync('node', ['bin/ci', 'screens', 'harudoku', 'com.oakever.meowdoku'], { env: { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 's.json'), CHROME_PATH: join(dir, 'no-chrome') }, encoding: 'utf8' });
  assert.notEqual(withIds.status, 0);
  assert.doesNotMatch(withIds.stderr, /is not defined/);
});

// The audit text must stay outside the parsed paragraphs of the fingerprint section, or it joins the approved settings.
test('an untrusted quote appended to a collect page, even one quoting a Studio line, leaves the approved settings unchanged', () => {
  const settings = collectSettings({ apps: [{ id: 'a', title: 'A', studio: 'Oakever Games' }] }, ['Oakever Games'], 10);
  const page = asRead(collectBlocks(settings));
  const note = { id: 'n', type: 'quote', quote: { rich_text: [{ plain_text: 'A note says: "ok\nStudio: Evil Studio"', text: { content: 'x' } }] } };
  const approved = 'Sources: Meta Ad Library\nMax ads per studio: 10\nAnalysis top: 10\nAnalysis depth: quick\nStandard top: 3\nStudio: Oakever Games\nShortlist: e8ee0bd7cff3b504';
  assert.equal(settingsFromBlocks(page), approved);
  assert.equal(settingsFromBlocks([...page, note]), approved);
});

// Intent: the collect page shows the sources and TikTok filters the UA Manager approves, and deleting a source or retyping a
// filter on the page is what gets approved (goal: extra sources on the same approve-or-edit card).
test('the collect page reads back its sources and TikTok filters, and an edit on the page changes what is approved', () => {
  const list = { apps: [{ id: 'a', title: 'A', studio: 'Oakever Games' }] };
  const more = { sources: ['meta', 'tiktok', 'google'], tiktok: { industry: 'Games', region: 'US', period: 180, max: 20, keep: 'all' } };
  const settings = collectSettings(list, ['Oakever Games'], 10, more);
  assert.deepEqual(parseCollect(settingsFromBlocks(asRead(collectBlocks(settings))), list), { studios: ['Oakever Games'], max: 10, analysisTop: 10, analysisDepth: 'quick', standardTop: 3, ...more });
  const page = asRead(collectBlocks(settings));
  const without = page.filter(b => !(b.type === 'bulleted_list_item' && b.bulleted_list_item.rich_text[0].plain_text === 'Google Ads Transparency Center'));
  without.find(b => b.type === 'paragraph' && b.paragraph.rich_text[0].plain_text === 'Region: US').paragraph.rich_text[0].plain_text = 'Region: JP';
  without.find(b => b.type === 'paragraph' && b.paragraph.rich_text[0].plain_text === 'Industry: Games').paragraph.rich_text[0].plain_text = 'Industry: all industries';
  const edited = parseCollect(settingsFromBlocks(without), list);
  assert.deepEqual(edited.sources, ['meta', 'tiktok']);
  assert.deepEqual(edited.tiktok, { industry: null, region: 'JP', period: 180, max: 20, keep: 'all' });
});
