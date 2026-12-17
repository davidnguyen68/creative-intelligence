// Intent: Google Ads Transparency Center ads are read by advertiser from the public page's own answers, keeping when each
// ad was first and last shown and a YouTube link where the ad is a YouTube video (goal: extra source). The fixtures are real
// logged-out reads of the advertiser Playrix: the first eight video ads of 10K and one ad's preview script; and, for local
// research's image and text ads (CRI-59), the first three answers to the Image and Text filters for Hungry Studio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseSuggestions, pickAdvertiser, parseCreatives, pickRunning, youtubeIdIn, centerUrl, adLink, toAd, FORMAT_CODES } from '../lib/googleads.mjs';

const fixture = async name => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const creatives = parseCreatives(JSON.parse(await fixture('google-playrix-creatives.json')));
const suggestions = parseSuggestions(JSON.parse(await fixture('google-playrix-suggestions.json')));
const NOW = new Date('2026-12-16T09:00:00Z');

test('the advertiser search answer gives its name, id, country and ad count', () => {
  assert.deepEqual(suggestions, [{ name: 'Playrix', id: 'AR07574878651376730113', country: 'IE', adsUpTo: 10000 }]);
  assert.deepEqual(parseSuggestions({ 1: [{ 2: { 1: 'playrix.com' } }, { 1: { 1: 'X', 2: 'not-an-id' } }] }), []);
});

test('the advertiser is the one named exactly as the studio, ignoring case, never a near match', () => {
  assert.equal(pickAdvertiser(suggestions, ' playrix ')?.id, 'AR07574878651376730113');
  assert.equal(pickAdvertiser(suggestions, 'Playrix Games'), null);
  const twins = [{ name: 'Playrix', id: 'AR1000000000', adsUpTo: 50 }, { name: 'Playrix', id: 'AR2000000000', adsUpTo: 10000 }];
  assert.equal(pickAdvertiser(twins, 'Playrix').id, 'AR2000000000');
});

test('a creative keeps its ids, its format and the days it was first and last shown', () => {
  assert.equal(creatives.length, 8);
  assert.deepEqual(creatives[0], {
    advertiserId: 'AR07574878651376730113', creativeId: 'CR14063957280760528897', format: 3, firstShown: '2026-03-29', lastShown: '2026-12-16', advertiserName: 'Playrix',
    previewUrl: creatives[0].previewUrl, imageUrl: null
  });
  assert.match(creatives[0].previewUrl, /^https:\/\/displayads-formats\.googleusercontent\.com\/ads\/preview\/content\.js\?/);
});

test('the ads picked are those shown in the last week, the longest running first, up to the cap', () => {
  assert.deepEqual(pickRunning(creatives, NOW, 3).map(c => c.creativeId), ['CR00677231276456935425', 'CR14063957280760528897', 'CR09270825386751557633']);
  assert.equal(pickRunning(creatives, new Date('2027-02-01T00:00:00Z'), 8).length, 0, 'none was shown in the week before');
  assert.equal(pickRunning(creatives.map(c => ({ ...c, format: 1 })), NOW, 8).length, 0, 'only video ads');
});

test('a YouTube-hosted ad\'s preview script names its video and an HTML5 ad\'s does not', async () => {
  assert.equal(youtubeIdIn(await fixture('google-preview-youtube.txt')), 'uM6M-RLK2bo');
  assert.equal(youtubeIdIn('(function(){var a="https://tpc.googlesyndication.com/sadbundle/1/index.html"})()'), null);
});

test('the Center addresses are the advertiser page and the ad\'s own page', () => {
  assert.equal(centerUrl('AR07574878651376730113'), 'https://adstransparency.google.com/advertiser/AR07574878651376730113?region=anywhere&format=VIDEO&hl=en');
  assert.equal(centerUrl('AR07574878651376730113', ''), 'https://adstransparency.google.com/advertiser/AR07574878651376730113');
  assert.equal(adLink('AR07574878651376730113', 'CR14063957280760528897'), 'https://adstransparency.google.com/advertiser/AR07574878651376730113/creative/CR14063957280760528897?region=anywhere');
});

test('an ad row keeps the studio, the first and last shown days, the days running and the YouTube link and thumbnail', () => {
  const ad = toAd(creatives[2], { studio: 'Playrix', now: NOW, videoId: 'uM6M-RLK2bo', advertiserId: 'AR07574878651376730113' });
  assert.equal(ad.libraryId, 'google-CR00209655057572954113');
  assert.deepEqual([ad.started, ad.lastShown, ad.daysRunning], ['2026-11-20', '2026-12-16', 26]);
  assert.deepEqual([ad.videoUrl, ad.posterUrl], ['https://www.youtube.com/watch?v=uM6M-RLK2bo', 'https://i.ytimg.com/vi/uM6M-RLK2bo/hqdefault.jpg']);
  assert.equal(ad.pageUrl, 'https://adstransparency.google.com/advertiser/AR07574878651376730113');
  const html5 = toAd(creatives[0], { studio: 'Playrix', now: NOW, videoId: null, advertiserId: 'AR07574878651376730113' });
  assert.deepEqual([html5.videoUrl, html5.posterUrl], [null, null]);
});

const images = parseCreatives(JSON.parse(await fixture('google-hungry-image.json')));
const texts = parseCreatives(JSON.parse(await fixture('google-hungry-text.json')));
const HUNGRY_READ = new Date('2026-11-10T09:00:00Z');

test('CRI-59 the Center\'s Text, Image and Video filters answer format codes 1, 2 and 3', () => {
  assert.deepEqual(FORMAT_CODES, { text: 1, image: 2, video: 3 });
  assert.deepEqual([...new Set(texts.map(c => c.format))], [1]);
  assert.deepEqual([...new Set(images.map(c => c.format))], [2]);
});

test('CRI-59 an image or text ad keeps the archived picture the Center shows for it', () => {
  assert.equal(images[0].imageUrl, 'https://tpc.googlesyndication.com/archive/simgad/15807957761031405055');
  assert.equal(texts[0].imageUrl, 'https://tpc.googlesyndication.com/archive/simgad/522727553761895314');
  const ad = toAd(texts[0], { studio: 'Hungry Studio, s. r. o.', now: HUNGRY_READ, videoId: null, advertiserId: texts[0].advertiserId });
  assert.deepEqual([ad.format, ad.imageUrl, ad.videoUrl, ad.started, ad.lastShown], ['text', 'https://tpc.googlesyndication.com/archive/simgad/522727553761895314', null, '2026-10-18', '2026-11-09']);
  assert.equal(toAd(creatives[0], { studio: 'Playrix', now: NOW, videoId: null, advertiserId: 'AR07574878651376730113' }).format, 'video');
});

test('CRI-59 local research keeps running image and text ads; the team flow\'s default stays video only', () => {
  const all = [...creatives, ...images, ...texts];
  assert.deepEqual(pickRunning(all, HUNGRY_READ, 20, ['image', 'text']).map(c => c.creativeId).sort(), [...images.slice(0, 2), ...texts].map(c => c.creativeId).sort(), 'the third image was last shown on 31 October, over 7 days before');
  assert.ok(pickRunning(all, HUNGRY_READ, 20).every(c => c.format === 3));
  assert.equal(pickRunning([...images, ...texts], new Date('2026-12-17T09:00:00Z'), 20, ['image', 'text']).length, 0, 'last shown over 7 days before the read');
});
