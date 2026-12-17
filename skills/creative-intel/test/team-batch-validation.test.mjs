// Intent: CRI-61 binds storage to the named exact batch and accepts Google only as a recent exact advertiser link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/google-playrix-creatives.json' with { type: 'json' };
import { parseCreatives, toAd } from '../lib/googleads.mjs';
import { batchSettings, checkBatchApproval, validateBatch } from '../lib/steps.mjs';

const observed = '2026-12-16T12:00:00.000Z';
const record = parseCreatives(fixture)[0];
const ad = toAd(record, { studio: 'Playrix', advertiserId: record.advertiserId, videoId: null, now: new Date(observed) });
const list = { apps: [{ id: 'com.playrix.gardenscapes', title: 'Gardenscapes', studio: 'Playrix' }] };
const limits = { video: 20, image: 20, text: 20 };
const card = { sources: ['google'], tiktok: null, observed };
const batch = { runDate: observed, studios: [], google: [{ ads: [ad] }], tiktok: null };

test('CRI-61 recorded Google ad is accepted only as a recent exact advertiser link', () => {
  assert.doesNotThrow(() => validateBatch([ad], list, ['Playrix'], limits, {}, card));
  assert.throws(() => validateBatch([{ ...ad, pageName: 'Another advertiser' }], list, ['Playrix'], limits, {}, card), /exact advertiser/);
  assert.throws(() => validateBatch([{ ...ad, competitorApp: 'Gardenscapes' }], list, ['Playrix'], limits, {}, card), /exact advertiser/);
  assert.throws(() => validateBatch([{ ...ad, lastShown: '2026-12-08' }], list, ['Playrix'], limits, {}, card), /seven days/);
  assert.doesNotThrow(() => validateBatch([{ ...ad, lastShown: '2026-12-09' }], list, ['Playrix'], limits, {}, card));
  assert.throws(() => validateBatch([ad, ad], list, ['Playrix'], limits, {}, card), /Duplicate ad/);
  assert.throws(() => validateBatch([ad], list, ['Playrix'], { ...limits, video: 0 }, {}, card), /approved limit/);
});

test('CRI-61 named batch approval rejects a changed recorded ad or collection step', () => {
  const step = { settings: batchSettings(batch, 'collect-step') };
  assert.doesNotThrow(() => checkBatchApproval(step, batch, 'collect-step'));
  assert.throws(() => checkBatchApproval(step, { ...batch, google: [{ ads: [{ ...ad, adLibraryLink: 'https://example.com/' }] }] }, 'collect-step'), /changed/);
  assert.throws(() => checkBatchApproval(step, batch, 'another-step'), /changed/);
});
