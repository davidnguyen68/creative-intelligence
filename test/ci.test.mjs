// Chat approvals through `bin/ci status`. The team chose to accept approvals
// given in the agent chat, marked "Approved in chat"; the skills.sh audit of
// v1.0.0 (Snyk E004) found that any agent could record one for any approver on
// its own account of the conversation and then run the step. These tests hold
// the narrowed path: only the named approver's own machine records it, and the
// approver's words are written on the item where the team can read them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));
const ci = join(root, 'skills/creative-intel/bin/ci');
const standIn = join(root, 'test/notion-stand-in.mjs');
const productLead = '1d4d872b-594c-81b3-9a6f-0002c6a4e0b1';
const uaManager = '1d4d872b-594c-81c7-8e21-0002a3f1c7d4';
const bot = '1d4d872b-594c-8120-b5a3-0027f3e1d0aa';
const itemId = '2c3d872b-594c-80f1-a7c2-e8d4b1f09a33';

const text = content => [{ type: 'text', text: { content, link: null }, annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default' }, plain_text: content, href: null }];

function workspace({ role = 'ua_manager', approver = uaManager, lastEditor = bot } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-test-'));
  const settings = join(dir, 'settings.json');
  writeFileSync(settings, JSON.stringify({ role, video_home: false, teamspace: 'Hyper Cats Studio', approvers: { product_lead: productLead, ua_manager: uaManager }, time_limit_minutes: 2880, workspace: dir, databases: { HaruDoku: '2c3d872b-594c-80a9-b1e7-f0c5d2a8e611' } }));
  const state = join(dir, 'notion.json');
  writeFileSync(state, JSON.stringify({
    bot: { object: 'user', id: bot, name: 'Creative intel', avatar_url: null, type: 'bot', bot: { owner: { type: 'workspace', workspace: true }, workspace_name: 'Hyper Cats Studio' } },
    blocks: {},
    pages: { [itemId]: {
      object: 'page', id: itemId, created_time: '2026-12-16T03:12:00.000Z', last_edited_time: '2026-12-16T03:12:00.000Z',
      created_by: { object: 'user', id: bot }, last_edited_by: { object: 'user', id: lastEditor },
      parent: { type: 'database_id', database_id: '2c3d872b-594c-80a9-b1e7-f0c5d2a8e611' }, archived: false,
      url: 'https://www.notion.so/Find-apps-similar-to-HaruDoku-2c3d872b594c80f1a7c2e8d4b1f09a33',
      properties: {
        Name: { id: 'title', type: 'title', title: text('Find apps similar to HaruDoku') },
        App: { id: 'Q%3Bm%5C', type: 'rich_text', rich_text: text('HaruDoku') },
        Status: { id: 'sT%3Ex', type: 'select', select: { id: 'Status-Pending', name: 'Pending', color: 'default' } },
        'Approval source': { id: 'aPs%7C', type: 'select', select: null },
        Action: { id: 'Ac%5Bt', type: 'rich_text', rich_text: text('Search Google Play for the words below, keep apps with 1M+ installs updated within 90 days, shortlist 12 with one line why.') },
        Settings: { id: 'St%7Bs', type: 'rich_text', rich_text: text('Search words: sudoku cats, cat puzzle, number puzzle, cozy sudoku. Minimum installs: 1,000,000. Updated within: 90 days. Shortlist size: 12.') },
        Approver: { id: 'Ap%5Dv', type: 'people', people: [{ object: 'user', id: approver }] },
        Result: { id: 'Rs%3Dl', type: 'rich_text', rich_text: [] },
      },
    } },
  }, null, 2));
  return { dir, settings, state, log: join(dir, 'requests.jsonl') };
}

function run(space, ...args) {
  const result = spawnSync(process.execPath, ['--import', standIn, ci, ...args], { encoding: 'utf8', env: { ...process.env, CREATIVE_INTEL_CONFIG: space.settings, NOTION_TOKEN: 'stand-in', NOTION_STAND_IN_STATE: space.state, NOTION_STAND_IN_LOG: space.log } });
  return { ...result, page: JSON.parse(readFileSync(space.state, 'utf8')).pages[itemId], blocks: JSON.parse(readFileSync(space.state, 'utf8')).blocks[itemId] || [], writes: existsSync(space.log) ? readFileSync(space.log, 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(r => r.method !== 'GET') : [] };
}

test('the named approver on their own machine records a chat approval with their words on the item', t => {
  const space = workspace();
  t.after(() => rmSync(space.dir, { recursive: true }));
  const result = run(space, 'status', itemId, 'Approved', '--chat', 'Approve, go ahead with those four search words');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.page.properties.Status.select.name, 'Approved');
  assert.equal(result.page.properties['Approval source'].select.name, 'Approved in chat');
  assert.equal(result.blocks.length, 1);
  assert.match(result.blocks[0].quote.rich_text.map(r => r.plain_text).join(''), /^Approved in chat by the named approver \(ua_manager\) at \d{4}-\d\d-\d\dT[\d:.]+Z: "Approve, go ahead with those four search words"$/);
});

test('a chat approval for a step whose approver is not this machine\'s person is refused and nothing is written', t => {
  const space = workspace({ role: 'product_lead' });
  t.after(() => rmSync(space.dir, { recursive: true }));
  const result = run(space, 'status', itemId, 'Approved', '--chat', 'approve');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /named approver/);
  assert.deepEqual(result.writes, []);
  assert.equal(result.page.properties.Status.select.name, 'Pending');
});

test('a chat approval without the approver\'s words is refused and nothing is written', t => {
  const space = workspace();
  t.after(() => rmSync(space.dir, { recursive: true }));
  for (const words of [[], ['  ']]) {
    const result = run(space, 'status', itemId, 'Approved', '--chat', ...words);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /exact words/);
    assert.deepEqual(result.writes, []);
  }
});

test('a recorded chat approval starts the step only while the integration is still the last editor', t => {
  const space = workspace();
  t.after(() => rmSync(space.dir, { recursive: true }));
  assert.equal(run(space, 'status', itemId, 'Approved', '--chat', 'approve').status, 0);
  const state = JSON.parse(readFileSync(space.state, 'utf8'));
  state.pages[itemId].last_edited_by = { object: 'user', id: productLead };
  writeFileSync(space.state, JSON.stringify(state));
  const snapshot = JSON.parse(run(space, 'read', itemId).stdout).snapshot;
  const refused = run(space, 'status', itemId, 'Running', '--confirm', snapshot);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /not attributable/);
  assert.equal(refused.page.properties.Status.select.name, 'Approved');
  state.pages[itemId].last_edited_by = { object: 'user', id: bot };
  writeFileSync(space.state, JSON.stringify(state));
  const started = run(space, 'status', itemId, 'Running', '--confirm', snapshot);
  assert.equal(started.status, 0, started.stderr);
  assert.equal(started.page.properties.Status.select.name, 'Running');
});
