// Intent: CRI-61 adds format, ad text and image attachments without replacing existing team media or notes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cards from './fixtures/meta-cards.json' with { type: 'json' };
import { startFake } from './fake-notion.mjs';
import { storeAds } from '../lib/store.mjs';

const image = { ...cards[2], format: 'image', studio: cards[2].pageName, adLibraryLink: `https://www.facebook.com/ads/library/?id=${cards[2].libraryId}`, started: '2026-11-08', daysRunning: 38 };
const textAd = { ...cards[3], format: 'text', studio: cards[3].pageName, adLibraryLink: `https://www.facebook.com/ads/library/?id=${cards[3].libraryId}`, started: '2026-11-01', daysRunning: 45 };

test('CRI-61 a recorded carousel and text ad store their format and copy; reruns preserve notes and image attachments', async () => {
  const fake = await startFake();
  try {
    await storeAds({ ads: [image, textAd], dataSourceId: 'ds1', observed: '2026-12-16' });
    const [first, second] = fake.state.pages;
    assert.equal(first.raw.Format.select.name, 'Image + text');
    assert.equal(first.raw['Ad text'].rich_text.map(part => part.text.content).join(''), image.adText);
    assert.equal(first.raw.Images.files.length, 4);
    assert.equal(second.raw.Format.select.name, 'Text only');
    assert.equal(second.raw['Ad text'].rich_text.map(part => part.text.content).join(''), textAd.adText);
    assert.equal(second.raw['MP4 not attached'].checkbox, false);
    first.raw.Notes = { rich_text: [{ text: { content: 'Team note' } }] };
    first.properties.Notes = { rich_text: [{ plain_text: 'Team note' }] };
    const stored = first.raw.Images;
    await storeAds({ ads: [image, textAd], dataSourceId: 'ds1', observed: '2026-12-17' });
    assert.equal(fake.state.pages.length, 2);
    assert.deepEqual(first.raw.Images, stored);
    assert.equal(first.raw.Notes.rich_text[0].text.content, 'Team note');
    assert.equal(fake.state.requests.filter(req => req.method === 'DELETE').length, 0);
  } finally { await fake.close(); }
});
