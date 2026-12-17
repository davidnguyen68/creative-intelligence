// Binds a run to the exact Next step the UA Manager approved, never to any page that happens to say Running.
import { createHash } from 'node:crypto';
import { storeTarget, adSource, SOURCE_NAMES as SOURCES } from './ads.mjs';
import { INDUSTRIES, PERIODS, adLink as tiktokLink } from './tiktok.mjs';
import { adLink as googleLink } from './googleads.mjs';
import { DEFAULT_LIMITS, DEFAULT_MIN_INSTALLS } from './local-research.mjs';
import { assertAdKey, assertMediaUrl, AD_MEDIA_HOSTS } from './media.mjs';
import { qualifies } from './gplay.mjs';

export { SOURCES };
export const ACTIONS = {
  shortlist: 'Approve the search words and the shortlist of competitor apps. Phase 2 then reads each studio\'s ads from the public Ad Library.',
  teardown: 'Break down the listed competitor ads with reav on the video home computer: take each MP4 from its Notion row, measure and read it locally, and write the eight teardown fields back to the row. Videos and frames stay on that computer.',
  patterns: 'Approve the Patterns page, including our winners and competitor patterns. Phase 4 then drafts ad briefs from it.',
  winners: 'Rank our own past videos by their Google and Meta results, take the top ones for this app, and break each down with reav on the video home computer: read it from its public YouTube page, measure and read it locally, and add an Our winners section to the app\'s Patterns page. Read-only on campaigns: no ad account, budget or campaign is touched. Videos and frames stay on that computer.',
  winnersSection: 'Approve the Our winners section of the Patterns page. Briefs then draw on these proven hooks of our own before competitors\'.',
  briefs_approved: 'Approve the listed ad briefs and their variants. Approval hands the briefs to the Video Team to produce from our own footage; nothing is launched by it.',
  briefs_production: 'Hand the listed approved ad briefs to the Video Team to produce, from our own footage only.',
  briefs_final: 'Approve the finished cuts of the listed briefs: every variant in 9:16, 4:5 and 1:1, named exactly as in its brief.',
  briefs_live: 'Record that the listed briefs are live in Meta, each ad named exactly as its variant name. This records the launch; it launches nothing and moves no budget.',
  review: 'Record the Product Lead\'s decision on each listed live ad variant from the weekly review. A decision changes no campaign: the UA Manager makes every change in Meta, and a fresh variant is launched only inside Meta\'s creative test, never as a new ad set.',
  collect: 'Collect competitor ads from the approved public sources, formats and studios. Show the selected batch for a separate named approval before storing or analysing it.',
  store: 'Store and analyse the exact selected competitor ad batch named in the settings, subject to the approved collection rules.'
};
const dashless = id => String(id ?? '').replace(/-/g, '');
const sha = value => createHash('sha256').update(value).digest('hex').slice(0, 16);

// The exact action and settings a person approved; the agent shows them, and Running needs this value back.
export const snapshot = step => sha(`${step.action}\n${step.settings}`);

// `step` is the parsed item and `page` the raw Notion page. The action must be the exact text of the step,
// the settings must be what was confirmed before Running, and the last editor must be the integration that
// moved the item to Running: a person editing it afterwards withdraws the approval.
export function checkStep({ step, page, app, database, approverId, botId, action, confirmed, roleLabel = 'UA Manager' }) {
  if (dashless(page.parent?.database_id) !== dashless(database)) throw Error('The step is not in this app\'s Next steps database');
  if (step.app !== app) throw Error(`The step belongs to ${step.app}, not ${app}`);
  if (step.action !== action) throw Error('The step\'s action is not the exact step this command runs');
  if (!approverId || step.approver !== approverId) throw Error(`The step is not assigned to the ${roleLabel}`);
  if (step.status !== 'Running') throw Error(`The step is ${step.status}, not Running`);
  if (step.last_edited_by !== botId) throw Error('The step was edited after it started running; ask for approval again');
  if (!confirmed || confirmed !== snapshot(step)) throw Error('The step\'s action or settings differ from what was confirmed before it ran');
}

export const shortlistDigest = list => sha(JSON.stringify({ stepId: list.stepId ?? null, words: list.words ?? [], minInstalls: list.minInstalls ?? null, apps: list.apps.map(a => [a.id, a.title, a.studio, a.appleId ?? null, a.installs ?? null, a.why ?? null]).sort((a, b) => a[0].localeCompare(b[0])) }));

// Analysis is recorded later and cannot alter the selected batch that was shown for approval.
export const batchDigest = batch => {
  const { analysis, ...selected } = batch;
  return sha(JSON.stringify(selected));
};
export const batchSettings = (batch, collectStepId) => {
  const ads = [...batch.studios.flatMap(report => report.ads), ...(batch.google ?? []).flatMap(report => report.ads), ...(batch.tiktok?.ads ?? [])];
  return [`Collect step: ${collectStepId}`, `Batch: ${batchDigest(batch)}`, ...ads.map(ad => `Ad: ${ad.libraryId} | ${ad.source ?? 'meta'} | ${ad.format ?? 'video'} | ${ad.studio} | ${ad.daysRunning ?? 'unknown'} days | ${ad.copies ?? 'unknown'} copies | ${ad.adLibraryLink}`)].join('\n');
};
export function checkBatchApproval(step, batch, collectStepId) {
  if (step.settings !== batchSettings(batch, collectStepId)) throw Error('The selected batch changed after it was proposed; propose it again');
}

export function collectSettings(list, studios, max, more = {}) {
  const sources = more.sources ?? ['meta'];
  const tiktok = sources.includes('tiktok') ? more.tiktok : null;
  const limits = more.limits ?? DEFAULT_LIMITS;
  return [`Video limit: ${limits.video}`, `Image limit: ${limits.image}`, `Text limit: ${limits.text}`, `Install floor: ${more.minInstalls ?? list.minInstalls ?? DEFAULT_MIN_INSTALLS}`, `Shortlist: ${shortlistDigest(list)}`, `Analysis top: ${more.analysisTop ?? 10}`, `Analysis depth: ${more.analysisDepth ?? 'quick'}`, `Standard top: ${more.standardTop ?? 3}`, `Sources: ${sources.map(s => SOURCES[s]).join(', ')}`,
    ...(tiktok ? [...(tiktok.industry ? [`TikTok industry: ${tiktok.industry}`] : []), `TikTok region: ${tiktok.region}`, `TikTok period: ${tiktok.period}`, `TikTok max: ${tiktok.max}`, `TikTok keep: ${tiktok.keep ?? 'all'}`] : []),
    ...studios.map(s => `Studio: ${s}`)].join('\n');
}

// Reads the approved card, so edits made before approval count and flags cannot override them. A card with no Sources
// line reads Meta only, the narrowest reading.
export function parseCollect(settings, list) {
  const lines = settings.split('\n').map(s => s.trim()).filter(Boolean);
  const value = key => lines.find(l => l.startsWith(`${key}:`))?.slice(key.length + 1).trim();
  const limitNames = ['video', 'image', 'text'];
  const limits = Object.fromEntries(limitNames.map(name => [name, Number(value(`${name[0].toUpperCase()}${name.slice(1)} limit`))]));
  const minInstalls = Number(value('Install floor'));
  if (limitNames.some(name => !/^\d+$/.test(value(`${name[0].toUpperCase()}${name.slice(1)} limit`) ?? '') || !Number.isSafeInteger(limits[name])) || !Object.values(limits).some(Boolean)) throw Error('A new collect proposal needs non-negative limits for all three formats, with at least one above zero');
  if (!/^\d+$/.test(value('Install floor') ?? '') || !Number.isSafeInteger(minInstalls)) throw Error('A new collect proposal needs a non-negative install floor');
  if (list.minInstalls !== minInstalls) throw Error('The install floor changed after the shortlist was approved; approve a new shortlist');
  if (!list.apps.every(app => qualifies(app, undefined, minInstalls) && app.why?.trim())) throw Error('The shortlist contains an app below the install floor, unread installs or no feature-match reason');
  const analysisTop = Number(value('Analysis top'));
  const analysisDepth = value('Analysis depth') ?? 'quick';
  const standardTop = Number(value('Standard top') ?? 3);
  if (!['quick', 'standard'].includes(analysisDepth)) throw Error('Analysis depth must be quick or standard');
  if (!Number.isInteger(standardTop) || standardTop < 0 || standardTop > 20) throw Error('Standard top must be 0-20');
  if (!Number.isInteger(analysisTop) || analysisTop < 1 || analysisTop > 20) throw Error('Analysis top must be 1-20');
  if (value('Shortlist') !== shortlistDigest(list)) throw Error('The shortlist changed after this step was proposed');
  const known = new Set(list.apps.map(a => a.studio));
  const studios = lines.filter(l => l.startsWith('Studio:')).map(l => l.slice(7).trim());
  if (!studios.length || studios.some(s => !known.has(s)) || new Set(studios).size !== studios.length) throw Error('The step lists no studios, an unknown studio or a duplicate');
  const named = (value('Sources') ?? SOURCES.meta).split(',').map(s => s.trim());
  const sources = named.map(name => Object.entries(SOURCES).find(([, label]) => label === name)?.[0]);
  if (sources.includes(undefined) || new Set(sources).size !== sources.length) throw Error(`Sources must be a list of ${Object.values(SOURCES).join(', ')}`);
  let tiktok = null;
  if (sources.includes('tiktok')) {
    tiktok = { industry: value('TikTok industry') ?? null, region: value('TikTok region'), period: Number(value('TikTok period')), max: Number(value('TikTok max')), keep: value('TikTok keep') ?? 'all' };
    if (tiktok.industry && !INDUSTRIES[tiktok.industry]) throw Error(`TikTok industry must be one of ${Object.keys(INDUSTRIES).join(', ')}`);
    if (!/^[A-Z]{2}$/.test(tiktok.region ?? '')) throw Error('TikTok region must be a two-letter country code such as US');
    if (!PERIODS.includes(tiktok.period)) throw Error(`TikTok period must be ${PERIODS.join(', ')} days`);
    if (!Number.isInteger(tiktok.max) || tiktok.max < 1 || tiktok.max > 50) throw Error('TikTok max must be 1-50');
    if (!['all', 'matched'].includes(tiktok.keep)) throw Error('TikTok keep must be all or matched');
  }
  return { studios, limits, minInstalls, sources, tiktok, analysisTop, analysisDepth, standardTop };
}

// Stored ads must come from this exact collect step, run against the shortlist that is still the approved one.
export function checkCollected({ list, ads, stepId, editedTime, app }) {
  if (!list?.approved) throw Error('The shortlist is not approved; approve the shortlist step again before storing');
  if (!ads || ads.stepId !== stepId || ads.shortlist !== shortlistDigest(list) || ads.shortlistStep !== list.stepId || ads.stepEditedTime !== editedTime) throw Error(`The collected ads do not come from this approved step; run ci collect ${app} first`);
}

// Everything about to be written must be an ad from a source on the approved card, inside that source's cap, with its own
// library link. Meta's ads must also belong to an approved app and studio with a store link for it; Google's to an
// approved studio; TikTok's to the card's filters, tied to an approved app only when the brand is that app's name.
export function validateBatch(ads, list, studios, limits, appleIds = {}, card = { sources: ['meta'], tiktok: null }) {
  const perGroup = new Map(); const ids = new Set();
  for (const ad of ads) {
    const source = adSource(ad);
    assertAdKey(ad.libraryId);
    if (ids.has(ad.libraryId)) throw Error(`Duplicate ad ${ad.libraryId}`);
    ids.add(ad.libraryId);
    if (!card.sources.includes(source)) throw Error(`Ad ${ad.libraryId} is from ${source}, which is not a source on the approved card`);
    if (source === 'meta') validateMeta(ad, list, studios, appleIds);
    else if (source === 'google') validateGoogle(ad, studios);
    else validateTikTok(ad, list, card.tiktok);
    if (source !== 'tiktok' && (!['video', 'image', 'text'].includes(ad.format) || !ad.active)) throw Error(`Ad ${ad.libraryId} has an invalid format or is not active`);
    if (source === 'google') {
      const observed = String(card.observed ?? '').slice(0, 10);
      const age = (Date.parse(`${observed}T00:00:00Z`) - Date.parse(`${ad.lastShown}T00:00:00Z`)) / 864e5;
      if (!Number.isFinite(age) || age < 0 || age > 7) throw Error(`Ad ${ad.libraryId} was not shown within seven days`);
    }
    const group = source === 'tiktok' ? 'tiktok' : ad.format;
    perGroup.set(group, (perGroup.get(group) ?? 0) + 1);
    const cap = source === 'tiktok' ? card.tiktok.max : limits?.[group];
    if (!Number.isSafeInteger(cap) || perGroup.get(group) > cap) throw Error(`${group} exceeds its approved limit`);
  }
}

function validateMeta(ad, list, studios, appleIds) {
  const app = list.apps.find(a => a.id === ad.packageName);
  if (!app || app.studio !== ad.studio || !studios.includes(ad.studio) || app.title !== ad.competitorApp) throw Error(`Ad ${ad.libraryId} is not for an approved app and studio`);
  if (!/^\d{8,25}$/.test(ad.libraryId) || ad.adLibraryLink !== `https://www.facebook.com/ads/library/?id=${ad.libraryId}`) throw Error(`Ad ${ad.libraryId} has an unexpected Library link`);
  if (ad.format === 'video') assertMediaUrl(ad.videoUrl, AD_MEDIA_HOSTS);
  if (ad.format === 'image') {
    if (!Array.isArray(ad.imageUrls) || !ad.imageUrls.length || ad.imageUrls.length > 10) throw Error(`Ad ${ad.libraryId} has an invalid image list`);
    for (const url of ad.imageUrls) assertMediaUrl(url, AD_MEDIA_HOSTS);
  }
  const target = storeTarget(ad.storeLink ?? '');
  if (!target || !((target.store === 'play' && target.id === app.id) || (target.store === 'apple' && appleIds[app.id] && target.id === String(appleIds[app.id])))) throw Error(`Ad ${ad.libraryId} has no store link for ${app.id}`);
}

function validateGoogle(ad, studios) {
  const key = ad.libraryId.match(/^google-(CR\d{10,25})$/)?.[1];
  const advertiser = ad.pageUrl?.match(/^https:\/\/adstransparency\.google\.com\/advertiser\/(AR\d+)$/)?.[1];
  if (!key || !advertiser || !studios.includes(ad.studio) || String(ad.pageName ?? '').trim().toLowerCase() !== ad.studio.trim().toLowerCase() || ad.packageName || ad.competitorApp) throw Error(`Ad ${ad.libraryId} is not an exact advertiser match for an approved studio`);
  if (ad.adLibraryLink !== googleLink(advertiser, key)) throw Error(`Ad ${ad.libraryId} has an unexpected Transparency Center link`);
  if (ad.videoUrl && !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(ad.videoUrl)) throw Error(`Ad ${ad.libraryId} has a video link that is not a YouTube link`);
  if (ad.imageUrl && !/^https:\/\/tpc\.googlesyndication\.com\/archive\/simgad\/\d+$/.test(ad.imageUrl)) throw Error(`Ad ${ad.libraryId} has an unexpected archived picture link`);
}

function validateTikTok(ad, list, tiktok) {
  const id = ad.libraryId.match(/^tiktok-(\d{8,25})$/)?.[1];
  if (!id || ad.adLibraryLink !== tiktokLink(id)) throw Error(`Ad ${ad.libraryId} has an unexpected Creative Center link`);
  if (ad.region !== tiktok.region || ad.period !== tiktok.period) throw Error(`Ad ${ad.libraryId} was read for another region or period than the card's`);
  const app = list.apps.find(a => a.id === ad.packageName);
  if (ad.packageName && (!app || app.studio !== ad.studio || app.title !== ad.competitorApp)) throw Error(`Ad ${ad.libraryId} is tied to an app that is not on the shortlist`);
  if (!ad.packageName && tiktok.keep === 'matched') throw Error(`Ad ${ad.libraryId} matches no shortlisted app, and the card keeps matches only`);
}

// An approval is attributable only while its sole approver is its last editor.
export const isApproved = (step, botId) => (step.status === 'Approved' && step.verified) || (['Running', 'Done'].includes(step.status) && step.last_edited_by === botId && step.result === `confirmed-notion ${snapshot(step)}`);
