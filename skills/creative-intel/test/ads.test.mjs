// Intent: phase 2 keeps ads whose store link matches the package, ranks "Send to analysis" by days running then copies,
// and reads platforms and start dates the way the Library shows them (CRI-2 brief).
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchApp, rankAds, topForAnalysis, parseStarted, daysRunning, platformName, parseEuReach, detectWall } from '../lib/ads.mjs';

const apps = [{ id: 'com.oakever.meowdoku', title: 'Meowdoku', appleId: '6738000001' }];

test('a Play store link with the package matches, a longer package does not', () => {
  assert.equal(matchApp(['https://play.google.com/store/apps/details?id=com.oakever.meowdoku&referrer=x'], apps)?.app.id, 'com.oakever.meowdoku');
  assert.equal(matchApp(['http://play.google.com/store/apps/details?id=com.oakever.meowdoku'], apps)?.app.id, 'com.oakever.meowdoku'); // as Meta's redirector wrapped it in the live Library
  assert.equal(matchApp(['ftp://play.google.com/store/apps/details?id=com.oakever.meowdoku'], apps), null);
  assert.equal(matchApp(['https://play.google.com/store/apps/details?id=com.oakever.meowdoku2'], apps), null);
  assert.equal(matchApp(['https://apps.apple.com/us/app/meowdoku/id6738000001'], apps)?.app.id, 'com.oakever.meowdoku');
  assert.equal(matchApp(['https://example.com/?id=com.oakever.meowdoku'], apps), null);
  assert.equal(matchApp(['https://play.google.com.evil.example/store/apps/details?id=com.oakever.meowdoku'], apps), null);
  assert.equal(matchApp(['https://play.google.com/store/search?id=com.oakever.meowdoku'], apps), null);
  assert.equal(matchApp(['https://apps.apple.com/us/app/other/id6738000001'], [{ id: 'com.oakever.meowdoku' }]), null);
});

test('a wall is detected at any point, and the ordinary Log in button is not one', () => {
  const ordinary = 'Meta Ad Library\nLog in\nAd Library report\nLibrary ID: 1120217957592147\nStarted running on 15 Nov 2026';
  assert.equal(detectWall('https://www.facebook.com/ads/library/?q=x', ordinary), null);
  assert.match(detectWall('https://www.facebook.com/ads/library/?q=x', `${ordinary}\nLog in to continue`), /login wall/);
  assert.match(detectWall('https://www.facebook.com/login/?next=x', ordinary), /login/);
  assert.match(detectWall('https://www.facebook.com/checkpoint/1501092823525282/', ordinary), /checkpoint/);
  assert.match(detectWall('https://www.facebook.com/ads/library/', `${ordinary}\nConfirm you are human`), /checkpoint or captcha/);
});

test('start date and days running come from the Library text', () => {
  assert.equal(parseStarted('15 Nov 2026'), '2026-11-15');
  assert.equal(parseStarted('garbled'), null);
  assert.equal(daysRunning('2026-11-15', new Date('2026-12-16T05:00:00Z')), 31);
});

test('ranking puts days running first and copies break ties', () => {
  const ads = [{ libraryId: 'a', daysRunning: 10, copies: 9 }, { libraryId: 'b', daysRunning: 31, copies: 1 }, { libraryId: 'c', daysRunning: 31, copies: 4 }, { libraryId: 'd', daysRunning: null, copies: 50 }];
  assert.deepEqual(rankAds(ads).map(a => a.libraryId), ['c', 'b', 'a', 'd']);
  assert.deepEqual([...topForAnalysis(ads, 2)], ['c', 'b']);
});

test('platform icons map to the names Meta shows on hover', () => {
  assert.equal(platformName('M12 6.022C12 2.696 9.314'), 'Facebook');
  assert.equal(platformName('M6 3.227a2.773 2.773 0 1'), 'Instagram');
  assert.equal(platformName('M6 0c3.17 0 5.74 2.511 5'), 'Audience Network');
  assert.equal(platformName('M0 0H12V12H0z'), 'Other');
});

test('EU reach is read when the details show it and is null otherwise', () => {
  assert.equal(parseEuReach('Ad details\nEU transparency\nReach: 12,345\nTargeting'), 12345);
  assert.equal(parseEuReach('Ad details\nClose\nActive\nLibrary ID: 1562614379215496\nPlatforms'), null);
});

// Intent: phase 2 searches the game's name as ads carry it (live Library: "Meowdoku" matched, the full Play title did not).
import { shortName } from '../lib/adlibrary.mjs';
test('the app name is searched without the Play subtitle', () => {
  assert.equal(shortName('Meowdoku: Brain Puzzle Games'), 'Meowdoku');
  assert.equal(shortName('Queens Master: Sudoku Puzzle'), 'Queens Master');
  assert.equal(shortName('Queenzle - Queen Puzzle Game'), 'Queenzle');
  assert.equal(shortName('Cat Sudoku Brain Puzzle'), 'Cat Sudoku Brain Puzzle');
});
