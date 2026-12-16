// Intent: the approved simpler Notion setup for skill 1 (CRI-44): the team key is asked once per Mac in a hidden dialog
// and kept in the login Keychain, only a Hyper Cats Studio key is accepted, the environment comes before the Keychain,
// and doctor says where the key came from, whose it is, which sites answer and whether this is a Claude cloud thread.
// Teamspace Home is the page the team connection was added to (captain's answer on the plan), so doctor finds it.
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
const standIns = join(root, 'test/stand-ins');
const onlyMac = process.platform !== 'darwin' && 'the Keychain is macOS only';

const teamKey = 'ntn_418273645912kQ7bX2rLmN9vPz4sT6wYcD1eF3gH5j';
const personalKey = 'ntn_502938476120aB8cD7eF6gH5iJ4kL3mN2oP1qR0sT9u';
const teamBot = { object: 'user', id: '1d4d872b-594c-8120-b5a3-0027f3e1d0aa', name: 'Creative intel', avatar_url: null, type: 'bot', bot: { owner: { type: 'workspace', workspace: true }, workspace_name: 'Hyper Cats Studio' } };
const personalBot = { object: 'user', id: '21ad872b-594c-8131-a0f4-00277c9e5b12', name: 'Reading list', avatar_url: null, type: 'bot', bot: { owner: { type: 'workspace', workspace: true }, workspace_name: 'Personal notes' } };
const homeId = '2b1d872b-594c-80c4-9e11-c3f0a7d2b845';
const text = content => [{ type: 'text', text: { content, link: null }, annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default' }, plain_text: content, href: null }];
const keychainItem = 'creative-intel-notion/hyper-cats-studio';

function computer({ keychain = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-connect-'));
  const space = { dir, settings: join(dir, 'settings.json'), state: join(dir, 'notion.json'), log: join(dir, 'requests.jsonl'), keychain: join(dir, 'keychain.json'), calls: join(dir, 'calls.jsonl') };
  writeFileSync(space.settings, JSON.stringify({ role: 'ua_manager', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: '1d4d872b-594c-81c7-8e21-0002a3f1c7d4' }, time_limit_minutes: 2880, workspace: dir }));
  writeFileSync(space.keychain, JSON.stringify(keychain));
  writeFileSync(space.state, JSON.stringify({
    keys: { [teamKey]: teamBot, [personalKey]: personalBot },
    blocks: {},
    pages: { [homeId]: {
      object: 'page', id: homeId, created_time: '2026-11-02T08:40:00.000Z', last_edited_time: '2026-12-15T10:05:00.000Z',
      parent: { type: 'workspace', workspace: true }, archived: false, in_trash: false,
      url: 'https://www.notion.so/Teamspace-Home-2b1d872b594c80c49e11c3f0a7d2b845',
      properties: { title: { id: 'title', type: 'title', title: text('Teamspace Home') } }
    } }
  }));
  return space;
}

function run(space, args, extra = {}) {
  const env = { ...process.env, PATH: `${standIns}:${process.env.PATH}`, CREATIVE_INTEL_CONFIG: space.settings, NOTION_STAND_IN_STATE: space.state, NOTION_STAND_IN_LOG: space.log, KEYCHAIN_STAND_IN: space.keychain, STAND_IN_CALLS: space.calls, ...extra };
  for (const name of ['NOTION_TOKEN', 'NOTION_API_BASE', 'CLAUDE_CODE_REMOTE', 'NOTION_STAND_IN_OFFLINE']) if (!(name in extra)) delete env[name];
  const result = spawnSync(process.execPath, ['--import', standIn, ci, ...args], { encoding: 'utf8', env });
  const calls = existsSync(space.calls) ? readFileSync(space.calls, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  return { ...result, calls, keychain: JSON.parse(readFileSync(space.keychain, 'utf8')) };
}

test('on a new Mac, connect keeps the Hyper Cats Studio key from the hidden dialog, and doctor then finds it and Teamspace Home', { skip: onlyMac }, t => {
  const space = computer(); t.after(() => rmSync(space.dir, { recursive: true }));
  const connected = run(space, ['connect'], { DIALOG_STAND_IN: teamKey });
  assert.equal(connected.status, 0, connected.stderr);
  assert.deepEqual(JSON.parse(connected.stdout), { saved: 'keychain', integration: 'Creative intel', workspace: 'Hyper Cats Studio' });
  assert.deepEqual(connected.keychain, { [keychainItem]: teamKey });
  assert.ok(connected.calls.some(c => c.program === 'osascript' && c.args.some(a => a.includes('with hidden answer'))));
  for (const call of connected.calls) assert.ok(!call.args.some(a => a.includes(teamKey)), `${call.program} got the key as an argument`);
  assert.ok(!connected.stdout.includes(teamKey) && !connected.stderr.includes(teamKey));

  const doctor = run(space, ['doctor']);
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.notion_key, 'keychain');
  assert.equal(report.notion_integration, 'Creative intel');
  assert.equal(report.notion_workspace, 'Hyper Cats Studio');
  assert.equal(report.hyper_cats_studio, true);
  assert.deepEqual(report.parent_page, { id: homeId, title: 'Teamspace Home', url: 'https://www.notion.so/Teamspace-Home-2b1d872b594c80c49e11c3f0a7d2b845' });
  assert.equal(report.claude_cloud_thread, false);
  assert.ok(!doctor.stdout.includes(teamKey));
});

test('connect refuses a key from another workspace, a key Notion rejects and a cancelled dialog, and saves nothing', { skip: onlyMac }, t => {
  const space = computer(); t.after(() => rmSync(space.dir, { recursive: true }));
  const cases = [
    [personalKey, /belongs to Personal notes, not Hyper Cats Studio; nothing was saved/],
    ['ntn_000000000000zZ9yY8xX7wW6vV5uU4tT3sS2rR1qQ0', /Notion did not accept this key; nothing was saved/],
    ['cancel', /No key was entered; nothing was saved/],
    ['my notion password', /not a Notion key/]
  ];
  let result;
  for (const [answer, refusal] of cases) {
    result = run(space, ['connect'], { DIALOG_STAND_IN: answer });
    assert.equal(result.status, 1, answer);
    assert.match(result.stderr, refusal);
    assert.deepEqual(result.keychain, {});
  }
  assert.ok(!result.calls.some(c => c.program === 'security' && c.args[0] === '-i'), 'nothing was sent to the Keychain');
});

test('a key in the environment is used before the Keychain one, and doctor says which and whose it is', { skip: onlyMac }, t => {
  const space = computer({ keychain: { [keychainItem]: teamKey } }); t.after(() => rmSync(space.dir, { recursive: true }));
  const doctor = run(space, ['doctor'], { NOTION_TOKEN: personalKey });
  const report = JSON.parse(doctor.stdout);
  assert.equal(doctor.status, 1);
  assert.equal(report.notion_key, 'environment');
  assert.equal(report.notion_workspace, 'Personal notes');
  assert.equal(report.hyper_cats_studio, false);
  assert.equal(report.parent_page, null);
  assert.ok(!doctor.calls.some(c => c.program === 'security'), 'the Keychain was not read');
});

test('in a Claude cloud thread with no key and Notion blocked, doctor names the thread and each site that does not answer', t => {
  const space = computer(); t.after(() => rmSync(space.dir, { recursive: true }));
  const doctor = run(space, ['doctor'], { CLAUDE_CODE_REMOTE: 'true', NOTION_STAND_IN_OFFLINE: 'api.notion.com,play.google.com,www.facebook.com' });
  const report = JSON.parse(doctor.stdout);
  assert.equal(doctor.status, 1);
  assert.equal(report.claude_cloud_thread, true);
  assert.equal(report.notion_key, 'none');
  assert.deepEqual(report.sites, { 'api.notion.com': false, 'play.google.com': false, 'www.facebook.com': false });
});

test('disconnect removes the kept key, and doctor then reports none', { skip: onlyMac }, t => {
  const space = computer({ keychain: { [keychainItem]: teamKey } }); t.after(() => rmSync(space.dir, { recursive: true }));
  const removed = run(space, ['disconnect']);
  assert.deepEqual(JSON.parse(removed.stdout), { removed: true });
  assert.deepEqual(removed.keychain, {});
  assert.equal(JSON.parse(run(space, ['doctor']).stdout).notion_key, 'none');
  const users = run(space, ['users']);
  assert.equal(users.status, 1);
  assert.match(users.stderr, /bin\/ci connect/);
});
