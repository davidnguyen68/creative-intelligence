// Intent: the trial database's rows and MP4s move into the team database and the trial is archived only once the
// team database holds every ad with its MP4 (captain's trial_db answer: move to team, then archive).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { startFake } from './fake-notion.mjs';

const { migrateTrial } = await import('../lib/migrate.mjs');
const { download } = await import('../lib/media.mjs');
const IDS = ['1120217957592147', '2200733270819687', '1129435459794319'];
const file = (id, ext) => ({ files: [{ name: `${id}.${ext}`, type: 'file', file: { url: `https://prod-files-secure.s3.us-west-2.amazonaws.com/${id}.${ext}` } }] });
const fetchFile = async (_url, path) => writeFile(path, Buffer.alloc(2048));
const leftovers = async () => (await readdir(tmpdir())).filter(n => n.startsWith('ci-trial-'));

function seed(fake, { title = 'Competitor creatives (trial)', noVideo = [], ids = IDS } = {}) {
  fake.state.databases.push({ id: 'trial-db', parent: {}, data_sources: [{ id: 'trial-ds' }], title: [{ plain_text: title }] });
  for (const id of ids) fake.state.pages.push({ id: `t-${id}`, parent: { data_source_id: 'trial-ds' }, raw: {}, properties: {
    'Library ID': { title: [{ plain_text: id }] }, Studio: { rich_text: [{ plain_text: 'Oakever Games' }] }, Package: { rich_text: [{ plain_text: 'com.oakever.meowdoku' }] },
    'Competitor app': { rich_text: [{ plain_text: 'Meowdoku' }] }, Notes: { rich_text: [{ plain_text: 'strong hook' }] }, 'Days running': { number: 31 }, Copies: { number: 2 },
    Started: { date: { start: '2026-11-15' } }, 'Video URL': { url: `https://video.fbcdn.net/${id}.mp4` },
    Video: noVideo.includes(id) ? { files: [] } : file(id, 'mp4'), Poster: file(id, 'jpg') } });
}

test('every trial ad arrives with its MP4, team notes are kept, and only then the trial is archived', async () => {
  const fake = await startFake();
  try {
    seed(fake);
    const before = await leftovers();
    const result = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile });
    assert.equal(result.moved, 3); assert.equal(result.archived, true);
    const rows = fake.state.pages.filter(p => p.parent.data_source_id === 'team-ds');
    assert.equal(rows.length, 3);
    for (const r of rows) {
      assert.equal(r.raw.Video.files[0].type, 'file_upload');
      assert.match(r.raw.Notes.rich_text[0].text.content, /^strong hook\nMoved from the trial database/);
    }
    assert.equal(fake.state.databases.find(d => d.id === 'trial-db').in_trash, true);
    assert.deepEqual(await leftovers(), before);
  } finally { await fake.close(); }
});

test('a trial row with no MP4 is a failure and the trial is not archived', async () => {
  const fake = await startFake();
  try {
    seed(fake, { noVideo: [IDS[1]] });
    const result = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile });
    assert.equal(result.archived, false);
    assert.match(result.failed.join('\n'), new RegExp(`${IDS[1]} Video: the trial row has no Notion-hosted MP4`));
    assert.equal(fake.state.databases.find(d => d.id === 'trial-db').in_trash, undefined);
  } finally { await fake.close(); }
});

test('a retry repairs a destination row that lost its MP4 instead of skipping its ID, then archives', async () => {
  const fake = await startFake();
  try {
    seed(fake);
    fake.state.pages.push({ id: 'd1', parent: { data_source_id: 'team-ds' }, raw: {}, properties: { 'Library ID': { title: [{ plain_text: IDS[0] }] }, Video: { files: [] }, Poster: { files: [] } } });
    const result = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile });
    assert.equal(result.repaired, 1); assert.equal(result.moved, 2); assert.equal(result.archived, true);
    assert.equal(fake.state.pages.find(p => p.id === 'd1').raw.Video.files[0].type, 'file_upload');
  } finally { await fake.close(); }
});

test('the wrong database, a changed row count or a bad ID stops everything before any write or archive', async () => {
  const fake = await startFake();
  try {
    seed(fake, { title: 'Competitor ads' });
    await assert.rejects(migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile }), /not the single-source/);
    fake.state.databases[0].title = [{ plain_text: 'Competitor creatives (trial)' }];
    await assert.rejects(migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', fetchFile }), /Expected 22/);
    fake.state.databases[0].data_sources.push({ id: 'second-ds' });
    await assert.rejects(migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile }), /not the single-source/);
    fake.state.databases[0].data_sources.pop();
    await assert.rejects(migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'trial-ds', expect: 3, fetchFile }), /not the single-source/);
    fake.state.pages[0].properties['Library ID'] = { title: [{ plain_text: '../x' }] };
    await assert.rejects(migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile }), /Not a Library ID/);
    assert.equal(fake.state.pages.filter(p => p.parent.data_source_id === 'team-ds').length, 0);
    assert.equal(fake.state.databases[0].in_trash, undefined);
  } finally { await fake.close(); }
});

test('a trial file link outside Notion\'s file hosting is refused and blocks the archive', async () => {
  const fake = await startFake();
  try {
    seed(fake);
    fake.state.pages[0].properties.Video.files[0].file.url = 'http://127.0.0.1:9/secret.mp4';
    const noNetwork = (url, path, hosts) => download(url, path, hosts, async () => { throw Error('network is off in tests'); });
    const result = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile: noNetwork });
    assert.equal(result.archived, false);
    assert.match(result.failed.join('\n'), /Media link refused/);
  } finally { await fake.close(); }
});

test('the trial is not archived when Notion accepted the rows but the team database does not hold the MP4s', async () => {
  const fake = await startFake({ dropVideo: true });
  try {
    seed(fake);
    const result = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile });
    assert.equal(result.archived, false);
    assert.equal(result.failed.filter(f => /not in the team database with an MP4/.test(f)).length, 3);
    assert.equal(fake.state.databases.find(d => d.id === 'trial-db').in_trash, undefined);
  } finally { await fake.close(); }
});

test('a poster listed before the video is not copied as the MP4, and a trial changed under the same IDs blocks the archive', async () => {
  const fake = await startFake();
  try {
    seed(fake);
    const first = fake.state.pages[0].properties;
    first.Video = { files: [...file(IDS[0], 'jpg').files, ...file(IDS[0], 'mp4').files] };
    const urls = [];
    const result = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile: async (url, path) => { urls.push(url); if (url.endsWith(`${IDS[0]}.mp4`)) fake.state.pages[1].last_edited_time = 'edited by a person'; return writeFile(path, Buffer.alloc(2048)); } });
    assert.equal(fake.state.pages.find(p => p.parent.data_source_id === 'team-ds' && p.raw['Library ID'].title[0].text.content === IDS[0]).raw.Video.files[0].name, `${IDS[0]}.mp4`);
    assert.ok(urls.some(u => u.endsWith(`${IDS[0]}.mp4`)), 'the real MP4 was fetched');
    assert.equal(result.archived, false);
    assert.match(result.failed.join('\n'), /trial changed/);
  } finally { await fake.close(); }
});

test('a Notion-hosted trial poster that is not a .jpg is a failure, and the shared trial fact is written before the trash', async () => {
  const fake = await startFake();
  try {
    seed(fake);
    fake.state.pages[2].properties.Poster = file(IDS[2], 'png');
    const failed = await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile });
    assert.equal(failed.archived, false);
    assert.match(failed.failed.join('\n'), new RegExp(`${IDS[2]} Poster: the trial poster is not a .jpg`));
    const fake2 = await startFake();
    try {
      seed(fake2);
      let trashedWhenMarked = 'unset';
      await migrateTrial({ trialDatabaseId: 'trial-db', dataSourceId: 'team-ds', expect: 3, fetchFile, beforeArchive: async () => { trashedWhenMarked = fake2.state.databases.find(d => d.id === 'trial-db').in_trash; } });
      assert.equal(trashedWhenMarked, undefined);
      assert.equal(fake2.state.databases.find(d => d.id === 'trial-db').in_trash, true);
    } finally { await fake2.close(); }
  } finally { await fake.close(); }
});
