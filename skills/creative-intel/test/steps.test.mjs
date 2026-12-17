// Intent: collect and store run only as the exact Next step the UA Manager approved, unedited since it started running, and
// only for the studios and cap on that card (approved plan: approval for each exact step).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, SOURCES, checkStep, collectSettings, parseCollect, shortlistDigest, snapshot, validateBatch, checkCollected } from '../lib/steps.mjs';

const list = { minInstalls: 100000, apps: [{ id: 'com.oakever.meowdoku', title: 'Meowdoku', studio: 'Oakever Games', installs: '10M+', why: 'Logic puzzle' }, { id: 'com.easybrain.number.puzzle.game', title: 'Sudoku', studio: 'Easybrain', installs: '10M+', why: 'Logic puzzle' }] };
const limits = { video: 2, image: 2, text: 2 };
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
  assert.deepEqual(parseCollect(settings, list), { studios: ['Oakever Games'], limits: { video: 20, image: 20, text: 20 }, minInstalls: 100000, analysisTop: 10, analysisDepth: 'quick', standardTop: 3, sources: ['meta'], tiktok: null });
  assert.throws(() => parseCollect(settings.replace('Video limit: 20', 'Video limit: -1'), list), /non-negative limits/);
  assert.throws(() => parseCollect(`${settings}\nStudio: Unknown Studio`, list), /unknown studio/);
  assert.throws(() => parseCollect(settings, { ...list, apps: [...list.apps, { id: 'x', studio: 'New', installs: '1M+', why: 'Same' }] }), /shortlist changed/);
  assert.notEqual(shortlistDigest(list), shortlistDigest({ apps: list.apps.slice(0, 1) }));
});

const ad = (libraryId, extra = {}) => ({ libraryId, format: 'video', active: true, videoUrl: 'https://video.xx.fbcdn.net/ad.mp4', adLibraryLink: `https://www.facebook.com/ads/library/?id=${libraryId}`, packageName: 'com.oakever.meowdoku', competitorApp: 'Meowdoku', studio: 'Oakever Games', storeLink: 'https://play.google.com/store/apps/details?id=com.oakever.meowdoku', ...extra });

test('a batch is accepted only for approved apps and studios, within the cap, with a matching store link and Library link', () => {
  assert.doesNotThrow(() => validateBatch([ad('1120217957592147'), ad('1120217957592148')], list, ['Oakever Games'], limits));
  assert.throws(() => validateBatch([ad('1120217957592147', { packageName: 'com.other.app' })], list, ['Oakever Games'], limits), /approved app/);
  assert.throws(() => validateBatch([ad('1120217957592147')], list, ['Easybrain'], limits), /approved app/);
  assert.throws(() => validateBatch([ad('1120217957592147'), ad('1120217957592148'), ad('1120217957592149')], list, ['Oakever Games'], limits), /exceeds its approved limit/);
  assert.throws(() => validateBatch([ad('1120217957592147', { adLibraryLink: 'https://evil.example/?id=1' })], list, ['Oakever Games'], limits), /Library link/);
  assert.throws(() => validateBatch([ad('1120217957592147', { storeLink: 'https://play.google.com/store/apps/details?id=com.other.app' })], list, ['Oakever Games'], limits), /no store link/);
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
  const settings = 'Depth: standard\nAd: 1120217957592147 | Oakever Games, 85 days running, 1 copy, 2:12';
  const teardown = { ...good, action: ACTIONS.teardown, step: { ...good.step, action: ACTIONS.teardown, settings }, confirmed: snapshot({ action: ACTIONS.teardown, settings }) };
  assert.doesNotThrow(() => checkStep(teardown));
  assert.throws(() => checkStep({ ...teardown, action: ACTIONS.collect }), /exact step/);
  assert.throws(() => checkStep({ ...teardown, step: { ...teardown.step, approver: 'u-video' }, roleLabel: 'UA Manager' }), /assigned to the UA Manager/);
});

// Intent: a collect run reads only the libraries on the approved card, TikTok only with the card's filters, and the card's
// edits count (goal: TikTok Creative Center and Google's Ads Transparency Center as extra sources).
const ALL = { observed: '2026-12-16', sources: ['meta', 'tiktok', 'google'], tiktok: { industry: 'Games', region: 'US', period: 180, max: 20, keep: 'all' } };

test('the card names its sources and TikTok filters, and a card with no Sources line reads as Meta only', () => {
  const settings = collectSettings(list, ['Oakever Games'], 10, ALL);
  assert.match(settings, /^Sources: Meta Ad Library, TikTok Creative Center, Google Ads Transparency Center$/m);
  assert.deepEqual(parseCollect(settings, list), { studios: ['Oakever Games'], limits: { video: 20, image: 20, text: 20 }, minInstalls: 100000, analysisTop: 10, analysisDepth: 'quick', standardTop: 3, sources: ALL.sources, tiktok: ALL.tiktok });
  assert.deepEqual(parseCollect(settings.replace(/^Sources:.*\n/m, ''), list).sources, ['meta']);
  const noIndustry = collectSettings(list, ['Oakever Games'], 10, { ...ALL, tiktok: { ...ALL.tiktok, industry: undefined } });
  assert.equal(parseCollect(noIndustry, list).tiktok.industry, null);
  assert.equal(SOURCES.google, 'Google Ads Transparency Center');
});

test('a source or TikTok filter the card cannot run is refused', () => {
  const settings = collectSettings(list, ['Oakever Games'], 10, ALL);
  assert.throws(() => parseCollect(settings.replace('TikTok Creative Center', 'Snapchat Spotlight'), list), /Sources must be/);
  assert.throws(() => parseCollect(settings.replace('Google Ads Transparency Center', 'Meta Ad Library'), list), /Sources must be/);
  assert.throws(() => parseCollect(settings.replace('TikTok industry: Games', 'TikTok industry: Puzzle'), list), /industry must be one of Games, Apps/);
  assert.throws(() => parseCollect(settings.replace('TikTok region: US', 'TikTok region: usa'), list), /two-letter/);
  assert.throws(() => parseCollect(settings.replace('TikTok period: 180', 'TikTok period: 90'), list), /7, 30, 180/);
  assert.throws(() => parseCollect(settings.replace('TikTok max: 20', 'TikTok max: 500'), list), /TikTok max/);
  assert.throws(() => parseCollect(settings.replace('TikTok keep: all', 'TikTok keep: some'), list), /all or matched/);
});

const google = (key, extra = {}) => ({ source: 'google', libraryId: `google-${key}`, adLibraryLink: `https://adstransparency.google.com/advertiser/AR07574878651376730113/creative/${key}?region=anywhere`, packageName: '', competitorApp: null, studio: 'Oakever Games', pageName: 'Oakever Games', format: 'video', active: true, lastShown: '2026-12-16', pageUrl: 'https://adstransparency.google.com/advertiser/AR07574878651376730113', videoUrl: 'https://www.youtube.com/watch?v=uM6M-RLK2bo', ...extra });
const tiktok = (id, extra = {}) => ({ source: 'tiktok', libraryId: `tiktok-${id}`, adLibraryLink: `https://ads.tiktok.com/business/creativecenter/topads/${id}/pc/en`, region: 'US', period: 180, packageName: '', competitorApp: null, studio: 'Rent Please!-Landlord Sim', ...extra });

test('a batch holds only ads from the card\'s sources, each valid for its own library', () => {
  const batch = [ad('1120217957592147'), google('CR00209655057572954113'), tiktok('7157957505971716098')];
  assert.doesNotThrow(() => validateBatch(batch, list, ['Oakever Games'], limits, {}, ALL));
  assert.throws(() => validateBatch(batch, list, ['Oakever Games'], limits, {}, { sources: ['meta'], tiktok: null }), /not a source on the approved card/);
  assert.throws(() => validateBatch([google('CR00209655057572954113', { studio: 'Playrix' })], list, ['Oakever Games'], limits, {}, ALL), /approved studio/);
  assert.throws(() => validateBatch([google('CR00209655057572954113', { adLibraryLink: 'https://evil.example/advertiser/AR07574878651376730113/creative/CR00209655057572954113?region=anywhere' })], list, ['Oakever Games'], limits, {}, ALL), /Transparency Center link/);
  assert.throws(() => validateBatch([google('CR00209655057572954113', { videoUrl: 'https://evil.example/watch?v=uM6M-RLK2bo' })], list, ['Oakever Games'], limits, {}, ALL), /not a YouTube link/);
  assert.doesNotThrow(() => validateBatch([google('CR14063957280760528897', { videoUrl: null })], list, ['Oakever Games'], limits, {}, ALL));
  assert.throws(() => validateBatch([tiktok('7157957505971716098', { adLibraryLink: 'https://evil.example/topads/7157957505971716098/pc/en' })], list, ['Oakever Games'], limits, {}, ALL), /Creative Center link/);
  assert.throws(() => validateBatch([tiktok('7157957505971716098', { region: 'JP' })], list, ['Oakever Games'], limits, {}, ALL), /another region or period/);
  assert.throws(() => validateBatch([tiktok('7157957505971716098', { packageName: 'com.other.app', competitorApp: 'Other', studio: 'Other' })], list, ['Oakever Games'], limits, {}, ALL), /not on the shortlist/);
  assert.throws(() => validateBatch([tiktok('7157957505971716098')], list, ['Oakever Games'], limits, {}, { ...ALL, tiktok: { ...ALL.tiktok, keep: 'matched' } }), /matches no shortlisted app/);
});

test('format limits apply across Meta and Google, and TikTok has its own cap', () => {
  const metaTwo = [ad('1120217957592147'), ad('1120217957592148')];
  const googleTwo = [google('CR00209655057572954113'), google('CR06628410426482753537')];
  assert.throws(() => validateBatch([...metaTwo, ...googleTwo], list, ['Oakever Games'], limits, {}, ALL), /video exceeds/);
  assert.throws(() => validateBatch([...googleTwo, google('CR12454161550619443201')], list, ['Oakever Games'], limits, {}, ALL), /video exceeds its approved limit/);
  const three = ['7157957505971716098', '7057780849739759617', '7638546773103968277'].map(id => tiktok(id));
  assert.throws(() => validateBatch(three, list, ['Oakever Games'], limits, {}, { ...ALL, tiktok: { ...ALL.tiktok, max: 2 } }), /tiktok exceeds its approved limit/);
});
