// Intent: CRI-61 counts all copies of a distinct creative, even after the format's limit is filled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cards from './fixtures/meta-cards.json' with { type: 'json' };
import google from './fixtures/google-playrix-creatives.json' with { type: 'json' };
import { parseCreatives, toAd } from '../lib/googleads.mjs';
import { chooseAds } from '../lib/local-research.mjs';
import { selectTeamAds } from '../lib/team-selection.mjs';

const video = { ...cards[0], source: 'Meta', format: 'video', studio: cards[0].pageName, daysRunning: 8 };

test('CRI-61 local and team count copies of a recorded creative after the format is full', async () => {
  const keep = async () => ({ status: 'saved', hash: 'recorded-video' });
  const local = await chooseAds([video, video], { video: 1 }, keep);
  const team = await selectTeamAds([{ ...video, source: 'meta' }, { ...video, source: 'meta' }], { video: 1 }, keep);
  assert.deepEqual(local.ads.map(ad => [ad.libraryId, ad.copies]), [[video.libraryId, 6]]);
  assert.deepEqual(team.ads.map(ad => [ad.libraryId, ad.copies]), [[video.libraryId, 6]]);
});

test('CRI-61 same-day recorded creatives are ordered by their folded copy counts', async () => {
  const records = parseCreatives(google).filter(ad => ad.firstShown === '2026-11-20');
  const ads = records.map(record => ({ ...toAd(record, { studio: 'Playrix', advertiserId: record.advertiserId, videoId: null, now: new Date('2026-12-16') }), source: 'Google' }));
  const { ads: chosen } = await chooseAds([ads[0], ads[1], ads[1]], { video: 1 }, async ad => ({ status: 'link only', hash: ad.libraryId }));
  assert.deepEqual(chosen.map(ad => [ad.libraryId, ad.copies]), [['google-CR06628410426482753537', 2]]);
});
