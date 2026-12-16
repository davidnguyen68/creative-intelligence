// Intent: the hub lives in the team teamspace with Competitor ads views sorted by start date, days running, copies and EU reach
// (CRI-2 brief), and setup can be rerun, after a failure or from another machine, without creating a second hub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startFake } from './fake-notion.mjs';

const { setupHub } = await import('../lib/setup.mjs');
const SPECIFIED_VIEWS = [['By start date', 'Start date'], ['By days running', 'Days running'], ['By copies', 'Copies'], ['By EU reach', 'EU reach']];
const viewsOf = (state, dbId) => state.views.filter(v => v.database_id === dbId);

test('setup makes the hub, three databases and the four specified sorted views', async () => {
  const fake = await startFake();
  try {
    const hub = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    assert.deepEqual(fake.state.databases.map(d => d.title[0].plain_text), ['Next steps', 'Competitor apps', 'Competitor ads']);
    const adsDb = fake.state.databases[2];
    assert.equal(adsDb.properties['Competitor app'].relation.data_source_id, hub.apps.dataSourceId);
    for (const name of ['Send to analysis', 'On video home', 'EU reach', 'Start date', 'Days running', 'Copies', 'Platforms', 'Ad Library link', 'Video link', 'Poster', 'Video', 'Last seen', 'Page', 'Headline', 'Status', 'MP4 not attached']) assert.ok(adsDb.properties[name], name);
    assert.deepEqual(viewsOf(fake.state, adsDb.id).map(v => [v.name, v.sorts[0].property, v.sorts[0].direction]), SPECIFIED_VIEWS.map(([n, p]) => [n, p, 'descending']));
  } finally { await fake.close(); }
});

test('a second setup run reuses the hub, databases and views instead of creating copies', async () => {
  const fake = await startFake();
  try {
    const first = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    const second = await setupHub({ app: 'harudoku', title: 'harudoku creative research', parentPageId: 'parent-1' });
    assert.equal(fake.state.hubs.length, 1);
    assert.equal(fake.state.databases.length, 3);
    assert.equal(viewsOf(fake.state, fake.state.databases[2].id).length, 4);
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
    assert.equal(viewsOf(fake.state, again.ads.id).length, 4);
  } finally { await fake.close(); }
});

test('a team-sorted Default view on an existing board is kept as it is when the four views are added', async () => {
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
    assert.equal(viewsOf(fake.state, adsDb.id).length, 5);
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
    assert.deepEqual(viewsOf(fake.state, adsDb.id).map(v => v.name).sort(), ['By EU reach', 'By copies', 'By days running', 'By start date', 'Our shortlist']);
  } finally { await fake.close(); }
});
