// Intent: collect and store run only as the exact Next step the UA Manager approved, unedited since it started running, and
// only for the studios and cap on that card (approved plan: approval for each exact step).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, checkStep, collectSettings, parseCollect, shortlistDigest, snapshot, validateBatch, checkCollected } from '../lib/steps.mjs';

const list = { apps: [{ id: 'com.oakever.meowdoku', title: 'Meowdoku', studio: 'Oakever Games' }, { id: 'com.easybrain.number.puzzle.game', title: 'Sudoku', studio: 'Easybrain' }] };
const good = { step: { app: 'harudoku', action: ACTIONS.collect, settings: 'Max ads per studio: 10', approver: 'u-ua', status: 'Running', last_edited_by: 'bot' }, page: { parent: { database_id: 'aaaa-bbbb' } }, app: 'harudoku', database: 'aaaabbbb', approverId: 'u-ua', botId: 'bot', action: ACTIONS.collect, confirmed: snapshot({ action: ACTIONS.collect, settings: 'Max ads per studio: 10' }) };
const mutate = patch => ({ ...good, step: { ...good.step, ...patch.step }, page: patch.page ?? good.page, ...(patch.root ?? {}) });

test('the approved, running, unedited step in the app\'s database passes', () => { assert.doesNotThrow(() => checkStep(good)); });

test('a step is refused when it is elsewhere, for another app or action, for another approver, not Running, or edited by a person', () => {
  assert.throws(() => checkStep(mutate({ page: { parent: { database_id: 'other' } } })), /database/);
  assert.throws(() => checkStep(mutate({ step: { app: 'artstory' } })), /belongs to/);
  assert.throws(() => checkStep(mutate({ step: { action: `${ACTIONS.collect} and more` } })), /exact step/);
  assert.throws(() => checkStep(mutate({ step: { approver: 'someone-else' } })), /UA Manager/);
  assert.throws(() => checkStep(mutate({ step: { status: 'Approved' } })), /not Running/);
  assert.throws(() => checkStep(mutate({ step: { last_edited_by: 'a-person' } })), /edited after/);
  assert.throws(() => checkStep(mutate({ step: { settings: 'Max ads per studio: 50' } })), /differ from what was confirmed/);
  assert.throws(() => checkStep(mutate({ root: { confirmed: undefined } })), /differ from what was confirmed/);
});

test('the card\'s studios and cap are read back, and a changed shortlist, unknown studio or bad cap is refused', () => {
  const settings = collectSettings(list, ['Oakever Games'], 10);
  assert.deepEqual(parseCollect(settings, list), { studios: ['Oakever Games'], max: 10 });
  assert.throws(() => parseCollect(settings.replace('Max ads per studio: 10', 'Max ads per studio: 500'), list), /1-50/);
  assert.throws(() => parseCollect(`${settings}\nStudio: Unknown Studio`, list), /unknown studio/);
  assert.throws(() => parseCollect(settings, { apps: [...list.apps, { id: 'x', studio: 'New' }] }), /shortlist changed/);
  assert.notEqual(shortlistDigest(list), shortlistDigest({ apps: list.apps.slice(0, 1) }));
});

const ad = (libraryId, extra = {}) => ({ libraryId, adLibraryLink: `https://www.facebook.com/ads/library/?id=${libraryId}`, packageName: 'com.oakever.meowdoku', competitorApp: 'Meowdoku', studio: 'Oakever Games', storeLink: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku', ...extra });

test('a batch is accepted only for approved apps and studios, within the cap, with a matching store link and Library link', () => {
  assert.doesNotThrow(() => validateBatch([ad('1120217957592147'), ad('1120217957592148')], list, ['Oakever Games'], 2));
  assert.throws(() => validateBatch([ad('1120217957592147', { packageName: 'com.other.app' })], list, ['Oakever Games'], 2), /approved app/);
  assert.throws(() => validateBatch([ad('1120217957592147')], list, ['Easybrain'], 2), /approved app/);
  assert.throws(() => validateBatch([ad('1120217957592147'), ad('1120217957592148'), ad('1120217957592149')], list, ['Oakever Games'], 2), /over the approved cap/);
  assert.throws(() => validateBatch([ad('1120217957592147', { adLibraryLink: 'https://evil.example/?id=1' })], list, ['Oakever Games'], 2), /Library link/);
  assert.throws(() => validateBatch([ad('1120217957592147', { storeLink: 'https://play.google.com/store/apps/details?id=com.other.app' })], list, ['Oakever Games'], 2), /no store link/);
});

test('collected ads are stored only for the approved shortlist and the exact step that collected them', () => {
  const approved = { ...list, approved: true, stepId: 'sl-1' };
  const ads = { stepId: 'c-1', stepEditedTime: 't1', shortlist: shortlistDigest(approved), shortlistStep: 'sl-1' };
  const check = (over = {}, l = approved) => checkCollected({ list: l, ads: { ...ads, ...over }, stepId: 'c-1', editedTime: 't1', app: 'harudoku' });
  assert.doesNotThrow(() => check());
  assert.throws(() => check({}, { ...approved, approved: false, stepId: undefined }), /not approved/);
  assert.throws(() => check({ shortlistStep: 'sl-0' }), /do not come from this approved step/);
  assert.throws(() => check({ stepId: 'c-0' }), /do not come from/);
  assert.throws(() => check({ stepEditedTime: 't0' }), /do not come from/);
  assert.throws(() => check({}, null), /not approved/);
});

test('a teardown step runs only as the exact approved teardown action, and a step assigned to someone else names the role it expected', () => {
  const settings = 'Depth: standard\nAd: 1120217957592147 | Oakever Games, 85 days running, 1 copies, 2:12';
  const teardown = { ...good, action: ACTIONS.teardown, step: { ...good.step, action: ACTIONS.teardown, settings }, confirmed: snapshot({ action: ACTIONS.teardown, settings }) };
  assert.doesNotThrow(() => checkStep(teardown));
  assert.throws(() => checkStep({ ...teardown, action: ACTIONS.collect }), /exact step/);
  assert.throws(() => checkStep({ ...teardown, step: { ...teardown.step, approver: 'u-video' }, roleLabel: 'UA Manager' }), /assigned to the UA Manager/);
});
