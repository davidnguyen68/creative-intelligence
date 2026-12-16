// Intent: collect and store run only as the exact Next step the UA Manager approved, unedited since it started running, and
// only for the studios and cap on that card (approved plan: approval for each exact step).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, checkStep, collectSettings, parseCollect, shortlistDigest } from '../lib/steps.mjs';

const list = { apps: [{ id: 'com.oakever.meowdoku', studio: 'Oakever Games' }, { id: 'com.easybrain.number.puzzle.game', studio: 'Easybrain' }] };
const good = { step: { app: 'harudoku', action: `${ACTIONS.collect}: read ads`, approver: 'u-ua', status: 'Running', last_edited_by: 'bot' }, page: { parent: { database_id: 'aaaa-bbbb' } }, app: 'harudoku', database: 'aaaabbbb', approverId: 'u-ua', botId: 'bot', action: ACTIONS.collect };
const mutate = patch => ({ ...good, step: { ...good.step, ...patch.step }, page: patch.page ?? good.page, ...(patch.root ?? {}) });

test('the approved, running, unedited step in the app\'s database passes', () => { assert.doesNotThrow(() => checkStep(good)); });

test('a step is refused when it is elsewhere, for another app or action, for another approver, not Running, or edited by a person', () => {
  assert.throws(() => checkStep(mutate({ page: { parent: { database_id: 'other' } } })), /database/);
  assert.throws(() => checkStep(mutate({ step: { app: 'artstory' } })), /belongs to/);
  assert.throws(() => checkStep(mutate({ step: { action: 'Approve the search words' } })), /not a/);
  assert.throws(() => checkStep(mutate({ step: { approver: 'someone-else' } })), /UA Manager/);
  assert.throws(() => checkStep(mutate({ step: { status: 'Approved' } })), /not Running/);
  assert.throws(() => checkStep(mutate({ step: { last_edited_by: 'a-person' } })), /edited after/);
});

test('the card\'s studios and cap are read back, and a changed shortlist, unknown studio or bad cap is refused', () => {
  const settings = collectSettings(list, ['Oakever Games'], 10);
  assert.deepEqual(parseCollect(settings, list), { studios: ['Oakever Games'], max: 10 });
  assert.throws(() => parseCollect(settings.replace('Max ads per studio: 10', 'Max ads per studio: 500'), list), /1-50/);
  assert.throws(() => parseCollect(`${settings}\nStudio: Unknown Studio`, list), /unknown studio/);
  assert.throws(() => parseCollect(settings, { apps: [...list.apps, { id: 'x', studio: 'New' }] }), /shortlist changed/);
  assert.notEqual(shortlistDigest(list), shortlistDigest({ apps: list.apps.slice(0, 1) }));
});
