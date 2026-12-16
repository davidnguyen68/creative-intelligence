// Intent: a release note is written only under the team's existing Workflow versions page, once per version, and
// the command refuses rather than create a versions page elsewhere (captain's consent card and CRI-14 finding on CRI-4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { startFake } from './fake-notion.mjs';

test('release-note writes each version once under the configured versions page and creates no versions page', async () => {
  const fake = await startFake();
  try {
    const dir = mkdtempSync(join(tmpdir(), 'ci-rel-'));
    const settings = extra => writeFileSync(join(dir, 's.json'), JSON.stringify({ role: 'ua', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u1' }, time_limit_minutes: 60, workspace: dir, ...extra }));
    // Async, because the stand-in Notion server shares this process and a blocking spawn would starve it.
    const ci = (...a) => new Promise(resolve => execFile('node', ['bin/ci', 'release-note', ...a], { env: { ...process.env, CREATIVE_INTEL_CONFIG: join(dir, 's.json') } }, (error, stdout, stderr) => resolve({ status: error ? 1 : 0, stdout, stderr })));
    settings({});
    const bare = await ci('x');
    assert.equal(bare.status, 1);
    assert.match(bare.stderr, /workflow_versions_page_id/);
    assert.equal(fake.state.hubs.length, 0);

    settings({ workflow_versions_page_id: 'versions-1' });
    assert.equal((await ci('phases 1-2', '--version', '1.1.0')).status, 0);
    assert.match((await ci('phases 1-2', '--version', '1.1.0')).stdout, /"existed": true/);
    assert.equal((await ci('first release', '--version', '1.0.0', '--parent', 'versions-1')).status, 0);
    assert.deepEqual(fake.state.hubs.map(h => [h.title, h.parent.page_id]).sort(), [['Workflow 1.0.0', 'versions-1'], ['Workflow 1.1.0', 'versions-1']]);
    assert.notEqual((await ci('x', '--version', 'v2')).status, 0);
  } finally { await fake.close(); }
});
