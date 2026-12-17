// Intent: CRI-61 keeps analysis video-only, including rows with older media attachments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cards from './fixtures/meta-cards.json' with { type: 'json' };
import { startFake } from './fake-notion.mjs';
import { initSelection } from '../lib/store.mjs';
import { adRows } from '../lib/teardown-store.mjs';

test('CRI-61 an image row with an older MP4 is not selected or exposed for video analysis', async () => {
  const fake = await startFake();
  try {
    const card = cards[2];
    fake.state.pages.push({ id: 'row1', parent: { data_source_id: 'ds1' }, raw: {}, properties: {
      'Library ID': { title: [{ plain_text: card.libraryId }] }, Studio: { rich_text: [{ plain_text: card.pageName }] },
      Format: { select: { name: 'Image + text' } }, 'Days running': { number: 50 }, Copies: { number: card.copies },
      Video: { files: [{ type: 'file', name: `${card.libraryId}.mp4`, file: { url: 'https://file.notion.so/old.mp4' } }] }
    } });
    assert.equal((await adRows('ds1'))[0].video, null);
    assert.equal(await initSelection('ds1'), 0);
    assert.equal(fake.state.pages[0].raw['Send to analysis'], undefined);
  } finally { await fake.close(); }
});
