// CRI-63: stub connector observations exercise the approved Studio-only save and recovery decisions offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideStudioSave, REQUIRED_TOOLS } from '../lib/studio-save-check.mjs';

const input = () => ({
  connection: { authenticated: true },
  parent: { id: '43821cb750be813fbbdcd0a4984bcede', readable: true, studioVerified: true, ancestryVerified: true, excluded: false },
  tools: [...REQUIRED_TOOLS], matches: [],
  preview: { parentId: '43821cb750be813fbbdcd0a4984bcede', runId: '2026-12-17T00:00:00Z', summary: 'Local research report', schema: 'Competitor ads', view: 'By start date descending', rows: [{ source: 'Meta', id: '4653164618336391' }] }
});
const approved = value => ({ ...value, confirmation: { confirmed: true, fingerprint: decideStudioSave(value).fingerprint } });

test('CRI-63 refuses wrong or unverified destinations before saving', () => {
  for (const parent of [{ studioVerified: false }, { ancestryVerified: false }, { excluded: true }, { id: 'personal-page' }]) {
    const value = input(); Object.assign(value.parent, parent);
    assert.equal(decideStudioSave(approved(value)).action, 'manual-export');
  }
});

test('CRI-63 falls back when a connector tool or connection is missing', () => {
  for (const tool of REQUIRED_TOOLS) {
    const value = input(); value.tools = value.tools.filter(name => name !== tool);
    assert.equal(decideStudioSave(value).action, 'manual-export');
  }
  const value = input(); value.connection.authenticated = false;
  assert.equal(decideStudioSave(value).action, 'manual-export');
});

test('CRI-63 cancellation and stale confirmation do not create a report', () => {
  const value = approved(input());
  assert.equal(decideStudioSave(value).action, 'create-report');
  assert.equal(decideStudioSave({ ...value, confirmation: { ...value.confirmation, cancelled: true } }).action, 'manual-export');
  value.preview.rows.push({ source: 'Google', id: 'google-CR14063957280760528897' });
  assert.equal(decideStudioSave(value).action, 'preview');
});

test('CRI-63 inspects a matching report instead of creating a duplicate', () => {
  const value = approved(input()); value.matches = [{ id: 'existing-report' }];
  assert.deepEqual(decideStudioSave(value), { action: 'inspect-existing', reportId: 'existing-report' });
  value.matches.push({ id: 'second-report' });
  assert.equal(decideStudioSave(value).action, 'manual-export');
});

test('CRI-63 stops on uncertain partial saves and asks for a new recovery preview', () => {
  const value = input(); value.matches = [{ id: 'existing-report' }];
  value.recovery = { reportId: 'existing-report', authoritativeRead: false, ambiguous: true, conflicting: false, missing: ['Meta:4653164618336391'] };
  assert.equal(decideStudioSave(value).action, 'manual-export');
  value.recovery.authoritativeRead = true; value.recovery.ambiguous = false;
  value.preview.resume = { reportId: 'existing-report', missing: value.recovery.missing };
  assert.equal(decideStudioSave(value).action, 'preview');
  assert.deepEqual(decideStudioSave(approved(value)), { action: 'resume-missing', reportId: 'existing-report', missing: ['Meta:4653164618336391'] });
  value.recovery.conflicting = true;
  assert.equal(decideStudioSave(approved(value)).action, 'manual-export');
});
