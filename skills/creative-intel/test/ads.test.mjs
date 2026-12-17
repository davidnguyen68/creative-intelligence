// Intent: phase 2 keeps ads whose store link matches the package, ranks "Send to analysis" by days running then copies,
// and reads platforms and start dates the way the Library shows them (CRI-2 brief).
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchApp, rankAds, topForAnalysis, videoSource, parseStarted, daysRunning, platformName, parseEuReach, detectWall } from '../lib/ads.mjs';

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
import { shortName, libraryUrl } from '../lib/adlibrary.mjs';
test('the app name is searched without the Play subtitle', () => {
  assert.equal(shortName('Meowdoku: Brain Puzzle Games'), 'Meowdoku');
  assert.equal(shortName('Queens Master: Sudoku Puzzle'), 'Queens Master');
  assert.equal(shortName('Queenzle - Queen Puzzle Game'), 'Queenzle');
  assert.equal(shortName('Cat Sudoku Brain Puzzle'), 'Cat Sudoku Brain Puzzle');
});

// Intent (CRI-22 part fix-ad-selection-teardown, item 2): the top-10 default ticks only ads reav can read, and no one studio takes all ten.
test('ads with no readable video are never ticked, and the next-longest ad takes the place', () => {
  const ads = [{ libraryId: 'a', daysRunning: 90, analysable: false }, { libraryId: 'b', daysRunning: 80, analysable: true }, { libraryId: 'c', daysRunning: 70, analysable: true }];
  assert.deepEqual([...topForAnalysis(ads, 2)], ['b', 'c']);
});

test('one studio gets at most three of the ten ticks, however long its ads run', () => {
  const ads = [
    ...Array.from({ length: 8 }, (_, i) => ({ libraryId: `big${i}`, studio: 'Playrix', daysRunning: 200 - i })),
    ...Array.from({ length: 4 }, (_, i) => ({ libraryId: `small${i}`, studio: `Studio ${i}`, daysRunning: 50 - i }))
  ];
  assert.deepEqual([...topForAnalysis(ads, 10)], ['big0', 'big1', 'big2', 'small0', 'small1', 'small2', 'small3']);
  assert.deepEqual([...topForAnalysis(ads, 10, 1)].filter(id => id.startsWith('big')), ['big0']);
  assert.equal(topForAnalysis(ads.map(a => ({ ...a, studio: 'playrix ' })), 10).size, 3, 'case and spacing do not make a second studio');
});

test('a video is readable from Notion\'s MP4, or from a Google ad\'s YouTube link, and from nothing else', () => {
  const mp4 = 'https://file.notion.so/a.mp4';
  assert.deepEqual(videoSource({ libraryId: 'tiktok-7157957505971716098', mp4 }), { kind: 'mp4', url: mp4 });
  assert.deepEqual(videoSource({ libraryId: 'google-CR07574878651376730113', videoLink: 'https://www.youtube.com/watch?v=Ab3_dEfGh1J' }), { kind: 'youtube', url: 'https://www.youtube.com/watch?v=Ab3_dEfGh1J' });
  assert.equal(videoSource({ libraryId: 'google-CR07574878651376730113', videoLink: null }), null, 'an HTML5 Google ad has no link');
  assert.equal(videoSource({ libraryId: 'google-CR07574878651376730113', videoLink: 'https://example.com/watch?v=Ab3_dEfGh1J' }), null);
  assert.equal(videoSource({ libraryId: '1120217957592147', videoLink: 'https://www.youtube.com/watch?v=Ab3_dEfGh1J' }), null, 'only Google ads are read from YouTube');
});

// Intent: CRI-59 widens local research to image and text ads while the team flow stays video only.
test('the team flow searches Meta for video ads only; local research searches every media type', () => {
  assert.match(libraryUrl('Playrix'), /&media_type=video&/);
  assert.match(libraryUrl('Playrix', ['video', 'image', 'text']), /&media_type=all&/);
  assert.match(libraryUrl('Playrix', ['image']), /&media_type=all&/);
  assert.match(libraryUrl('Playrix'), /active_status=active&ad_type=all&country=ALL/);
});
