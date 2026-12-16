// Intent: Notion keeps every byte of each MP4 (captain message 562): single part to 20 MiB, multi-part beyond, and a
// short upload is an error, never an attachment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFake } from './fake-notion.mjs';

const { uploadFile } = await import('../lib/notion.mjs');
const MiB = 1024 * 1024;

async function upload(size, options) {
  const fake = await startFake(options);
  const dir = await mkdtemp(join(tmpdir(), 'ci-test-'));
  try {
    await writeFile(join(dir, 'f.mp4'), Buffer.alloc(size, 7));
    const id = await uploadFile(join(dir, 'f.mp4'), 'f.mp4', 'video/mp4');
    return fake.state.uploads.get(id);
  } finally { await rm(dir, { recursive: true, force: true }); await fake.close(); }
}

test('a file just over 10 MiB goes up whole in one part', async () => {
  const u = await upload(10 * MiB + 1);
  assert.equal(u.mode, 'single_part');
  assert.deepEqual(u.parts, [10 * MiB + 1]);
});

test('a file of exactly 20 MiB is one part and 20 MiB plus one byte is three parts with every byte', async () => {
  assert.deepEqual((await upload(20 * MiB)).parts, [20 * MiB]);
  const u = await upload(20 * MiB + 1);
  assert.equal(u.mode, 'multi_part');
  assert.deepEqual(u.parts, [10 * MiB, 10 * MiB, 1]);
});

test('an upload Notion reports as shorter than the file is rejected', async () => {
  await assert.rejects(upload(3 * MiB, { shortBy: 1 }), /Notion holds \d+ of \d+ bytes/);
});
