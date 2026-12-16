// Intent: the Workflow versions page records both released versions once each under the app's hub page
// (first mate's handoff on CRI-11's unfinished part; the captain's "Workflow versions" mirror in the plan).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { startFake } from './fake-notion.mjs';

test('release-note writes Workflow 1.0.0 and 1.1.0 under one Workflow versions page and never twice', async () => {
  const fake = await startFake();
  try {
    const dir = mkdtempSync(join(tmpdir(), 'ci-rel-'));
    writeFileSync(join(dir, 's.json'), JSON.stringify({ role: 'ua', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u1' }, time_limit_minutes: 60, workspace: dir }));
    // Async, because the stand-in Notion server shares this process and a blocking spawn would starve it.
    const ci = (...a) => new Promise(resolve => execFile('node', ['bin/ci', 'release-note', ...a, '--parent', 'hub-1'], { env: { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 's.json') } }, (error, stdout) => resolve({ status: error ? 1 : 0, stdout })));
    assert.equal((await ci('first release', '--version', '1.0.0')).status, 0);
    assert.equal((await ci('phases 1-2', '--version', '1.1.0')).status, 0);
    const again = await ci('phases 1-2', '--version', '1.1.0');
    assert.match(again.stdout, /"existed": true/);
    const titles = fake.state.hubs.map(h => h.title);
    assert.deepEqual(titles.sort(), ['Workflow 1.0.0', 'Workflow 1.1.0', 'Workflow versions']);
    assert.notEqual((await ci('x', '--version', 'v2')).status, 0);
    // Neither a configured versions page nor --parent: refuse, never create one somewhere else.
    const bare = await new Promise(resolve => execFile('node', ['bin/ci', 'release-note', 'x'], { env: { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 's.json') } }, (error, stdout, stderr) => resolve({ status: error ? 1 : 0, stderr })));
    assert.equal(bare.status, 1);
    assert.match(bare.stderr, /workflow_versions_page_id/);
    assert.equal(fake.state.hubs.filter(h => h.title === 'Workflow versions').length, 1);
  } finally { await fake.close(); }
});
