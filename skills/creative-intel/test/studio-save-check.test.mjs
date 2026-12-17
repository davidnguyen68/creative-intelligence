import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideStudioSave } from '../lib/studio-save-check.mjs';
import { exportModel } from '../lib/local-export.mjs';
import cards from './fixtures/meta-cards.json' with { type: 'json' };

// The Studio report guide requires another destination, capability and duplicate check after Save.
function approved() {
  const run = { app: 'Gardenscapes', created: '2026-12-17T00:00:00Z' };
  const model = exportModel(run, [{ ...cards[0], source: 'Meta', format: 'video' }]);
  const input = {
    connection: { authenticated: true },
    parent: { id: 'research', readable: true, permissionsVerified: true, studioVerified: true, ancestryVerified: true, excluded: false },
    tools: ['read-page', 'create-page', 'create-database', 'create-row', 'create-view', 'read-back'],
    matches: [],
    preview: {
      workspace: 'Hyper Cats Studio', parentId: 'research', parentTitle: 'Research',
      parentLink: 'https://example.org/research', visibility: 'Inherited from Research',
      reportTitle: `Gardenscapes ${run.created}`, runId: run.created, summary: model.summary,
      schema: model.columns, view: 'By start date descending', rows: model.rows
    }
  };
  const decision = decideStudioSave(input);
  assert.equal(decision.action, 'preview');
  input.confirmation = { confirmed: true, fingerprint: decision.fingerprint };
  return input;
}

test('a different parent, excluded ancestry or uncertain Studio identity stops a confirmed save', () => {
  for (const change of [{ studioVerified: false }, { ancestryVerified: false }, { excluded: true }, { id: 'other' }]) {
    const input = approved();
    Object.assign(input.parent, change);
    assert.equal(decideStudioSave(input).action, 'manual-export');
  }
});

test('losing any required capability or access falls back to manual export', () => {
  const input = approved();
  for (const tool of input.tools) {
    const tools = input.tools.filter(name => name !== tool);
    assert.equal(decideStudioSave({ ...input, tools }).action, 'manual-export');
  }
  input.parent.permissionsVerified = false;
  assert.equal(decideStudioSave(input).action, 'manual-export');
  input.parent.permissionsVerified = true;
  input.connection.authenticated = false;
  assert.equal(decideStudioSave(input).action, 'manual-export');
});

test('only an unchanged preview with uncancelled Save permits creation', () => {
  const input = approved();
  assert.equal(decideStudioSave(input).action, 'create-report');
  input.confirmation.cancelled = true;
  assert.equal(decideStudioSave(input).action, 'manual-export');
  input.confirmation.cancelled = false;
  input.preview.rows[0].Copies++;
  assert.equal(decideStudioSave(input).action, 'preview');
});

test('inspect one matching report and stop on multiple or unknown matches', () => {
  const input = approved();
  input.matches = [{ id: 'existing-report' }];
  assert.deepEqual(decideStudioSave(input), { action: 'inspect-existing', reportId: 'existing-report' });
  input.matches.push({ id: 'second-report' });
  assert.equal(decideStudioSave(input).action, 'manual-export');
  delete input.matches;
  assert.equal(decideStudioSave(input).action, 'manual-export');
});

test('partial saves require authoritative reconciliation and fresh confirmation for missing rows only', () => {
  const input = approved();
  const reportId = 'existing-report';
  const missing = [`Meta:${cards[0].libraryId}`];
  input.preview.resume = { reportId, missing };
  assert.equal(decideStudioSave(input).action, 'manual-export');
  input.matches = [{ id: reportId }];
  input.recovery = { reportId, authoritativeRead: true, ambiguous: false, conflicting: false, missing };
  const decision = decideStudioSave(input);
  assert.equal(decision.action, 'preview');
  input.confirmation.fingerprint = decision.fingerprint;
  assert.deepEqual(decideStudioSave(input), { action: 'resume-missing', reportId, missing });
  for (const change of [{ authoritativeRead: false }, { ambiguous: true }, { conflicting: true }, { reportId: 'other' }, { missing: ['view'] }]) {
    const recovery = { ...input.recovery, ...change };
    assert.equal(decideStudioSave({ ...input, recovery }).action, 'manual-export');
  }
  input.recovery.missing = [];
  assert.deepEqual(decideStudioSave(input), { action: 'verify-existing', reportId });
});
