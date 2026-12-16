// Intent: CRI-22 requires Notion-only approval by the named last editor and a shown snapshot.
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

test('chat approval is refused even for the named approver', t => {
  const space = workspace(); t.after(() => rmSync(space.dir, { recursive: true }));
  const result = run(space, 'status', itemId, 'Approved', '--chat', 'Approve, go ahead with those four search words');
  assert.equal(result.status, 1); assert.match(result.stderr, /set Approved in Notion/);
  assert.deepEqual(result.writes, []); assert.equal(result.page.properties.Status.select.name, 'Pending');
});

test('a different person cannot record a chat approval', t => {
  const space = workspace({ role: 'product_lead' }); t.after(() => rmSync(space.dir, { recursive: true }));
  const result = run(space, 'status', itemId, 'Approved', '--chat', 'approve');
  assert.equal(result.status, 1); assert.deepEqual(result.writes, []);
});

test('approval cannot be set through the command even without chat words', t => {
  const space = workspace(); t.after(() => rmSync(space.dir, { recursive: true }));
  for (const words of [[], ['  ']]) {
    const result = run(space, 'status', itemId, 'Approved', '--chat', ...words);
    assert.equal(result.status, 1); assert.match(result.stderr, /set Approved in Notion/); assert.deepEqual(result.writes, []);
  }
});

test('only the named last editor can start a Notion-approved step with its shown snapshot', t => {
  const space = workspace(); t.after(() => rmSync(space.dir, { recursive: true }));
  const state = JSON.parse(readFileSync(space.state, 'utf8'));
  const page = state.pages[itemId]; page.properties.Status.select.name = 'Approved';
  page.last_edited_by = { object: 'user', id: productLead }; writeFileSync(space.state, JSON.stringify(state));
  const shown = JSON.parse(run(space, 'read', itemId).stdout).snapshot;
  const noConfirm = run(space, 'status', itemId, 'Running');
  assert.equal(noConfirm.status, 1); assert.doesNotMatch(noConfirm.stderr, new RegExp(shown));
  const refused = run(space, 'status', itemId, 'Running', '--confirm', shown);
  assert.equal(refused.status, 1); assert.match(refused.stderr, /last editor/);
  page.last_edited_by = { object: 'user', id: uaManager }; writeFileSync(space.state, JSON.stringify(state));
  const stale = run(space, 'status', itemId, 'Running', '--confirm', '0000000000000000');
  assert.equal(stale.status, 1); assert.match(stale.stderr, /changed/);
  const started = run(space, 'status', itemId, 'Running', '--confirm', shown);
  assert.equal(started.status, 0, started.stderr); assert.equal(started.page.properties.Status.select.name, 'Running');
});
