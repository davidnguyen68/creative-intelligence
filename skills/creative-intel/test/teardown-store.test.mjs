// Intent (CRI-2 part ad-teardown): the eight teardown columns exist on the Competitor ads board, a teardown writes only text to the
// row and ticks On video home, and the Patterns page is replaced in place so the team's link keeps working.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startFake } from './fake-notion.mjs';
import { TEARDOWN_PROPERTIES } from '../lib/teardown.mjs';

const { ensureTeardownFields, adRows, upsertPatternsPage, writeTeardown } = await import('../lib/teardown-store.mjs');
const { api } = await import('../lib/notion.mjs');

const para = content => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ text: { content } }] } });
const adPage = (ds, id, extra = {}) => ({ parent: { type: 'data_source_id', data_source_id: ds }, properties: { 'Library ID': { title: [{ text: { content: id } }] }, ...extra } });

test('only the missing teardown columns are added, and a second call adds nothing', async () => {
  const fake = await startFake();
  try {
    fake.state.sources.set('ds1', { Hook: { rich_text: {} }, 'Days running': { number: {} } });
    const added = await ensureTeardownFields('ds1');
    assert.deepEqual(added.sort(), Object.keys(TEARDOWN_PROPERTIES).filter(n => n !== 'Hook').sort());
    assert.deepEqual(await ensureTeardownFields('ds1'), []);
    assert.equal(fake.state.requests.filter(r => r.method === 'PATCH' && r.path === 'data_sources/ds1').length, 1);
  } finally { await fake.close(); }
});

test('rows report their MP4 link only for a Notion-hosted .mp4, and a filled Hook marks the teardown done', async () => {
  const fake = await startFake();
  try {
    await api('pages', 'POST', adPage('ds1', '1120217957592147', { Video: { files: [{ type: 'file', name: '1120217957592147.mp4', file: { url: 'https://file.notion.so/x.mp4' } }] }, 'Send to analysis': { checkbox: true }, 'Days running': { number: 85 } }));
    await api('pages', 'POST', adPage('ds1', '1129435459794319', { Video: { files: [{ type: 'external', name: 'a.mp4', external: { url: 'https://evil.example/a.mp4' } }] }, Hook: { rich_text: [{ text: { content: 'Shown: a cat' } }] } }));
    const rows = await adRows('ds1');
    assert.equal(rows[0].videoUrl, 'https://file.notion.so/x.mp4'); assert.equal(rows[0].send, true); assert.equal(rows[0].torn, false); assert.equal(rows[0].daysRunning, 85);
    assert.equal(rows[1].videoUrl, null); assert.equal(rows[1].torn, true);
  } finally { await fake.close(); }
});

test('a teardown writes the eight text fields and ticks On video home, and no file property', async () => {
  const fake = await startFake();
  try {
    const page = await api('pages', 'POST', adPage('ds1', '1120217957592147'));
    const td = { hook: { shown: 'a', on_screen_text: 'b', why_it_stops_the_scroll: 'c' }, visual_style: 'v', components: [{ name: 'hook', start: 0, end: 2, what: 'w' }], absent: ['gameplay'], pace: { shots: 4, average_shot_seconds: 2, duration_seconds: 8 }, text_and_voice: 't', sound: 's', call_to_action: 'cta', why_it_likely_works: 'y' };
    await writeTeardown(page.id, td);
    const raw = fake.state.pages[0].raw;
    assert.equal(raw['On video home'].checkbox, true);
    assert.equal(raw.Pace.rich_text[0].text.content, '4 shots in 0:08.0, average shot 2 s (measured by reav)');
    assert.equal(raw.Video, undefined);
  } finally { await fake.close(); }
});

test('the Patterns page is created once and replaced in place on a rerun', async () => {
  const fake = await startFake();
  try {
    const hub = await api('pages', 'POST', { parent: { type: 'page_id', page_id: 'root' }, properties: { title: { title: [{ text: { content: 'HaruDoku creative research' } }] } } });
    const first = await upsertPatternsPage(hub.id, 'harudoku', [para('first run')]);
    assert.equal(first.created, true);
    fake.state.blocks.get(first.id).push({ ...para('Team note: check the opening'), id: 'team-note' });
    const second = await upsertPatternsPage(hub.id, 'harudoku', [para('second run'), para('more')]);
    assert.equal(second.created, false); assert.equal(second.id, first.id);
    assert.equal(fake.state.hubs.filter(h => h.title === 'Patterns: harudoku').length, 1);
    const pageBlocks = fake.state.blocks.get(first.id);
    assert.equal(pageBlocks.find(b => b.id === 'team-note').paragraph.rich_text[0].text.content, 'Team note: check the opening');
    const generated = pageBlocks.find(b => b.type === 'toggle');
    assert.deepEqual(fake.state.blocks.get(generated.id).map(b => b.paragraph.rich_text[0].text.content), ['This section is replaced on each run; keep team notes outside it.', 'second run', 'more']);
  } finally { await fake.close(); }
});

test('CRI-22 review choice: replacing a legacy Patterns page removes its earlier content', async () => {
  const fake = await startFake();
  try {
    const hub = await api('pages', 'POST', { parent: { type: 'page_id', page_id: 'root' }, properties: { title: { title: [{ text: { content: 'HaruDoku creative research' } }] } } });
    const old = await api('pages', 'POST', { parent: { type: 'page_id', page_id: hub.id }, properties: { title: { title: [{ text: { content: 'Patterns: harudoku' } }] } }, children: [para('Earlier pattern')] });
    await upsertPatternsPage(hub.id, 'harudoku', [para('Current pattern')]);
    const pageBlocks = fake.state.blocks.get(old.id);
    assert.deepEqual(pageBlocks.map(b => b.type), ['toggle']);
    assert.equal(fake.state.blocks.get(pageBlocks[0].id)[1].paragraph.rich_text[0].text.content, 'Current pattern');
  } finally { await fake.close(); }
});

test('a Patterns page longer than Notion\'s 100 blocks per request is written in order, in chunks', async () => {
  const fake = await startFake();
  try {
    const hub = await api('pages', 'POST', { parent: { type: 'page_id', page_id: 'root' }, properties: { title: { title: [{ text: { content: 'HaruDoku creative research' } }] } } });
    const many = n => Array.from({ length: n }, (_, i) => para(`block ${i}`));
    const sizes = () => fake.state.requests.filter(r => r.body?.children).map(r => r.body.children.length);
    const made = await upsertPatternsPage(hub.id, 'harudoku', many(230));
    assert.deepEqual(sizes(), [1, 100, 100, 31]);
    assert.deepEqual(fake.state.blocks.get(fake.state.blocks.get(made.id)[0].id).slice(1).map(b => b.paragraph.rich_text[0].text.content), many(230).map(b => b.paragraph.rich_text[0].text.content));
    fake.state.requests.length = 0;
    await upsertPatternsPage(hub.id, 'harudoku', many(120));
    assert.deepEqual(sizes(), [1, 100, 21]);
    assert.equal(fake.state.blocks.get(fake.state.blocks.get(made.id)[0].id).length, 121);
  } finally { await fake.close(); }
});
