// Intent: the hub lives in the team teamspace with Competitor ads views sorted by start date, days running, copies and EU reach
// (CRI-2 brief) and by each source's own signals (likes, CTR rank, budget band, last seen), with a Source column; setup can be
// rerun, after a failure or from another machine, without creating a second hub, and upgrades a board made before Source existed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { startFake } from './fake-notion.mjs';

const { setupHub } = await import('../lib/setup.mjs');
const SPECIFIED_VIEWS = [['By start date', 'Start date', 'descending'], ['By days running', 'Days running', 'descending'], ['By copies', 'Copies', 'descending'], ['By EU reach', 'EU reach', 'descending'],
  ['By last seen', 'Last seen', 'descending'], ['By likes', 'Likes', 'descending'], ['By CTR rank', 'CTR top %', 'ascending'], ['By budget band', 'Budget', 'descending'], ['By source', 'Source', 'ascending']];
const viewsOf = (state, dbId) => state.views.filter(v => v.database_id === dbId);

test('setup makes the hub, three databases and the nine specified sorted views', async () => {
  const fake = await startFake();
  try {
    const hub = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    assert.deepEqual(fake.state.databases.map(d => d.title[0].plain_text), ['Next steps', 'Competitor apps', 'Competitor ads']);
    const adsDb = fake.state.databases[2];
    assert.equal(adsDb.properties['Competitor app'].relation.data_source_id, hub.apps.dataSourceId);
    for (const name of ['Send to analysis', 'On video home', 'EU reach', 'Start date', 'Days running', 'Copies', 'Platforms', 'Ad Library link', 'Video link', 'Poster', 'Video', 'Last seen', 'Page', 'Headline', 'Status', 'MP4 not attached', 'Source', 'Likes', 'CTR top %', 'Budget']) assert.ok(adsDb.properties[name], name);
    assert.deepEqual(viewsOf(fake.state, adsDb.id).map(v => [v.name, v.sorts[0].property, v.sorts[0].direction]), SPECIFIED_VIEWS);
    assert.deepEqual(adsDb.properties.Source.select.options.map(o => o.name), ['Meta Ad Library', 'TikTok Creative Center', 'Google Ads Transparency Center']);
    assert.deepEqual(adsDb.properties.Budget.select.options.map(o => o.name), ['Low', 'Medium', 'High']);
  } finally { await fake.close(); }
});

test('a second setup run reuses the hub, databases and views instead of creating copies', async () => {
  const fake = await startFake();
  try {
    const first = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const second = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    assert.equal(fake.state.hubs.length, 1);
    assert.equal(fake.state.databases.length, 3);
    assert.equal(viewsOf(fake.state, fake.state.databases[2].id).length, 9);
    assert.equal(second.ads.dataSourceId, first.ads.dataSourceId);
  } finally { await fake.close(); }
});

test('setup with a parent other than the saved hub\'s refuses and creates no second hub', async () => {
  const fake = await startFake();
  try {
    const first = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    await assert.rejects(setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: first.hub_page_id, savedHubId: first.hub_page_id }), /pass its real parent/);
    assert.equal(fake.state.hubs.length, 1);
    const again = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1', savedHubId: first.hub_page_id });
    assert.equal(again.hub_page_id, first.hub_page_id);
  } finally { await fake.close(); }
});

test('a setup that died after the first database resumes with the missing databases and views', async () => {
  const fake = await startFake();
  try {
    const first = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    fake.state.databases.splice(1); // simulates the crash: only Next steps was written
    fake.state.views.splice(1);
    const again = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    assert.equal(fake.state.hubs.length, 1);
    assert.deepEqual(fake.state.databases.map(d => d.title[0].plain_text), ['Next steps', 'Competitor apps', 'Competitor ads']);
    assert.equal(again.next_steps.id, first.next_steps.id);
    assert.equal(viewsOf(fake.state, again.ads.id).length, 9);
  } finally { await fake.close(); }
});

test('a team-sorted Default view on an existing board is kept as it is when the nine views are added', async () => {
  const fake = await startFake();
  try {
    await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const adsDb = fake.state.databases[2];
    fake.state.views = fake.state.views.filter(v => v.database_id !== adsDb.id);
    const teamSort = [{ property: 'Page', direction: 'ascending' }];
    fake.state.views.push({ id: 'team-default', database_id: adsDb.id, name: 'Default view', sorts: teamSort });
    await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const kept = fake.state.views.find(v => v.id === 'team-default');
    assert.equal(kept.name, 'Default view'); assert.deepEqual(kept.sorts, teamSort);
    assert.equal(viewsOf(fake.state, adsDb.id).length, 10);
  } finally { await fake.close(); }
});

test('a view the team made is never renamed or re-sorted when setup adds the missing views', async () => {
  const fake = await startFake();
  try {
    await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const adsDb = fake.state.databases[2];
    const sortedByTeam = [{ property: 'Page', direction: 'ascending' }];
    fake.state.views = fake.state.views.filter(v => v.database_id !== adsDb.id);
    fake.state.views.push({ id: 'team-view', database_id: adsDb.id, name: 'Our shortlist', sorts: sortedByTeam });
    await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const team = fake.state.views.find(v => v.id === 'team-view');
    assert.equal(team.name, 'Our shortlist'); assert.deepEqual(team.sorts, sortedByTeam);
    assert.deepEqual(viewsOf(fake.state, adsDb.id).map(v => v.name).sort(), [...SPECIFIED_VIEWS.map(v => v[0]), 'Our shortlist'].sort());
  } finally { await fake.close(); }
});

const row = (id, libraryId, source) => ({ id, parent: { data_source_id: 'ADS' }, properties: { 'Library ID': { title: [{ plain_text: libraryId }] }, Source: { select: source ? { name: source } : null } }, raw: {} });

test('a board made before Source existed gets the new columns and its numbered ads are filled in as Meta, and nothing else is touched', async () => {
  const fake = await startFake();
  try {
    await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const adsDb = fake.state.databases[2];
    const ds = adsDb.data_sources[0].id;
    const old = { ...adsDb.properties };
    for (const name of ['Source', 'Likes', 'CTR top %', 'Budget']) delete old[name];
    fake.state.sources.set(ds, old);
    fake.state.views = fake.state.views.filter(v => v.database_id !== adsDb.id || ['By start date', 'By days running', 'By copies', 'By EU reach'].includes(v.name));
    fake.state.pages.push(...[row('r1', '1120217957592147'), row('r2', 'google-CR14063957280760528897', 'Google Ads Transparency Center'), row('r3', 'tiktok-7157957505971716098'), row('r4', '1129435459794319', 'Meta Ad Library')].map(p => ({ ...p, parent: { data_source_id: ds } })));
    await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    for (const name of ['Source', 'Likes', 'CTR top %', 'Budget']) assert.ok(fake.state.sources.get(ds)[name], name);
    assert.equal(fake.state.pages.find(p => p.id === 'r1').raw.Source.select.name, 'Meta Ad Library');
    assert.equal(fake.state.requests.filter(r => r.method === 'PATCH' && r.path.startsWith('pages/')).length, 1, 'only the one blank numbered row is written');
    assert.equal(viewsOf(fake.state, adsDb.id).length, 9);
  } finally { await fake.close(); }
});

// Intent: Hyper Cats Studio's Teamspace Home already has the team connection (captain's answer on the CRI-44 plan), so setup
// finds it and builds the hub there instead of asking for a parent page; two connected pages of that name are never guessed between.
const teamspaceHome = id => ({ id, url: `https://www.notion.so/Teamspace-Home-${id}`, parent: { type: 'workspace', workspace: true }, title: 'Teamspace Home' });

test('setup with no parent given builds the hub under the connected Teamspace Home, and refuses when two pages have that name', async () => {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-parent-'));
  try {
    await writeFile(join(dir, 's.json'), JSON.stringify({ role: 'ua_manager', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u1' }, time_limit_minutes: 60, workspace: dir }));
    // Async, because the stand-in Notion server shares this process and a blocking spawn would starve it.
    const ci = (...a) => new Promise(resolve => execFile('node', ['bin/ci', ...a], { env: { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 's.json') } }, (error, stdout, stderr) => resolve({ status: error ? 1 : 0, stdout, stderr })));
    fake.state.hubs.push(teamspaceHome('2b1d872b594c80c49e11c3f0a7d2b845'));
    const made = await ci('setup', 'palm-reader');
    assert.equal(made.status, 0, made.stderr);
    const hub = fake.state.hubs.find(h => h.title === 'palm-reader creative research');
    assert.equal(hub.parent.page_id, '2b1d872b594c80c49e11c3f0a7d2b845');
    assert.equal(JSON.parse(await readFile(join(dir, 'projects', 'palm-reader', 'notion.json'), 'utf8')).hub_page_id, hub.id);

    fake.state.hubs.push(teamspaceHome('3c2e983c605d91d50f22d4a1b8e3c956'));
    const refused = await ci('setup', 'harudoku');
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /2 pages named Teamspace Home/);
    assert.ok(!fake.state.hubs.some(h => h.title === 'harudoku creative research'));
  } finally { await rm(dir, { recursive: true, force: true }); await fake.close(); }
});
