// Intent: TikTok Creative Center top ads are read from the public page's own list answer, keeping the signals it publishes
// (likes, CTR rank, budget band) and an MP4 link; a brand is tied to a shortlisted app only by exact name (goal: extra source).
// The fixture is the first four ads of a real logged-out read: industry Games, region US, last 180 days, 302 listed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseMaterial, topAdsUrl, adLink, checkSearch } from '../lib/tiktok.mjs';
import { matchBrand } from '../lib/ads.mjs';
import { shortName } from '../lib/adlibrary.mjs';

const { data } = JSON.parse(await readFile(new URL('./fixtures/tiktok-games-us-180.json', import.meta.url), 'utf8'));
const read = (m, apps = []) => parseMaterial(m, { region: 'US', period: 180, apps, shortName });
const rentPlease = { id: 'com.example.rentplease', title: 'Rent Please!-Landlord Sim', studio: 'Example Studio' };

test('an ad keeps its likes, CTR rank, budget band, length, link and a video link', () => {
  const ad = read(data.materials[0]);
  assert.equal(ad.libraryId, 'tiktok-7157957505971716098');
  assert.equal(ad.adLibraryLink, 'https://ads.tiktok.com/business/creativecenter/topads/7157957505971716098/pc/en');
  assert.equal(ad.likes, 239518);
  assert.equal(ad.ctrTopPercent, 13);
  assert.equal(ad.budget, 'High');
  assert.equal(ad.duration, '0:42');
  assert.equal(new URL(ad.videoUrl).hostname, 'v16m-default.tiktokcdn.com');
  assert.match(ad.videoUrl, /mime_type=video_mp4/);
  assert.deepEqual(ad.platforms, ['TikTok']);
});

test('the budget band follows the page: 0 is Low, 1 Medium, 2 High', () => {
  assert.deepEqual(data.materials.map(m => m.cost), [2, 2, 1, 2]);
  assert.equal(read(data.materials[2]).budget, 'Medium');
});

test('a brand is tied to a shortlisted app only by its exact name; otherwise the ad stays a category ad', () => {
  const tied = read(data.materials[0], [rentPlease]);
  assert.deepEqual([tied.packageName, tied.competitorApp, tied.studio], ['com.example.rentplease', 'Rent Please!-Landlord Sim', 'Example Studio']);
  const category = read(data.materials[0], [{ ...rentPlease, title: 'Rent Please Tycoon' }]);
  assert.deepEqual([category.packageName, category.competitorApp, category.studio], ['', null, 'Rent Please!-Landlord Sim']);
  assert.equal(read(data.materials[3]).studio, '');
  assert.equal(matchBrand('Meowdoku', [{ id: 'x', title: 'Meowdoku: Brain Puzzle Games' }], shortName)?.id, 'x');
  assert.equal(matchBrand('Meowdoku Clone', [{ id: 'x', title: 'Meowdoku: Brain Puzzle Games' }], shortName), null);
  assert.equal(matchBrand('', [{ id: 'x', title: '' }], shortName), null);
});

test('a material with no video file is skipped', () => {
  assert.equal(read({ ...data.materials[0], video_info: { ...data.materials[0].video_info, video_url: {} } }), null);
  assert.equal(read({ ...data.materials[0], id: '../x' }), null);
});

test('the page address carries region, period and the industry code, and bad filters are refused', () => {
  assert.equal(topAdsUrl({ region: 'US', period: 180, industry: 'Games' }), 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?period=180&region=US&industry=25');
  assert.equal(topAdsUrl({ region: 'JP', period: 30 }), 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?period=30&region=JP');
  assert.equal(adLink('7157957505971716098'), 'https://ads.tiktok.com/business/creativecenter/topads/7157957505971716098/pc/en');
  assert.doesNotThrow(() => checkSearch({ industry: 'Apps', region: 'VN', period: 7 }));
  assert.throws(() => checkSearch({ industry: 'Puzzle', region: 'US', period: 30 }), /industry must be one of/);
  assert.throws(() => checkSearch({ region: 'us', period: 30 }), /two-letter/);
  assert.throws(() => checkSearch({ region: 'US', period: 14 }), /7, 30, 180/);
});
