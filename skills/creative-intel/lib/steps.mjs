// Binds a run to the exact Next step the UA Manager approved, never to any page that happens to say Running.
import { createHash } from 'node:crypto';
import { storeTarget, adSource, SOURCE_NAMES as SOURCES } from './ads.mjs';
import { INDUSTRIES, PERIODS, adLink as tiktokLink } from './tiktok.mjs';
import { adLink as googleLink } from './googleads.mjs';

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
  collect: 'Collect and store competitor ads: read the public ad libraries named in the settings (Meta Ad Library, TikTok Creative Center, Google Ads Transparency Center; logged out, no paid service) for the listed studios and filters, write one Notion row per ad with its MP4 where the library serves a file, and analyse the top eligible collected ads by days running and copies on the video home computer.'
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

export const shortlistDigest = list => sha(JSON.stringify(list.apps.map(a => [a.id, a.title, a.studio, a.appleId ?? null]).sort()));

export function collectSettings(list, studios, max, more = {}) {
  const sources = more.sources ?? ['meta'];
  const tiktok = sources.includes('tiktok') ? more.tiktok : null;
  return [`Max ads per studio: ${max}`, `Shortlist: ${shortlistDigest(list)}`, `Analysis top: ${more.analysisTop ?? 10}`, `Analysis depth: ${more.analysisDepth ?? 'quick'}`, `Standard top: ${more.standardTop ?? 3}`, `Sources: ${sources.map(s => SOURCES[s]).join(', ')}`,
    ...(tiktok ? [...(tiktok.industry ? [`TikTok industry: ${tiktok.industry}`] : []), `TikTok region: ${tiktok.region}`, `TikTok period: ${tiktok.period}`, `TikTok max: ${tiktok.max}`, `TikTok keep: ${tiktok.keep ?? 'all'}`] : []),
    ...studios.map(s => `Studio: ${s}`)].join('\n');
}

// Reads the approved card, so edits made before approval count and flags cannot override them. A card with no Sources
// line reads Meta only, the narrowest reading.
export function parseCollect(settings, list) {
  const lines = settings.split('\n').map(s => s.trim()).filter(Boolean);
  const value = key => lines.find(l => l.startsWith(`${key}:`))?.slice(key.length + 1).trim();
  const max = Number(value('Max ads per studio'));
  const analysisTop = Number(value('Analysis top'));
  const analysisDepth = value('Analysis depth') ?? 'quick';
  const standardTop = Number(value('Standard top') ?? 3);
  if (!['quick', 'standard'].includes(analysisDepth)) throw Error('Analysis depth must be quick or standard');
  if (!Number.isInteger(standardTop) || standardTop < 0 || standardTop > 20) throw Error('Standard top must be 0-20');
  if (!Number.isInteger(analysisTop) || analysisTop < 1 || analysisTop > 20) throw Error('Analysis top must be 1-20');
  if (!Number.isInteger(max) || max < 1 || max > 50) throw Error('Max ads per studio must be 1-50');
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
  return { studios, max, sources, tiktok, analysisTop, analysisDepth, standardTop };
}

// Stored ads must come from this exact collect step, run against the shortlist that is still the approved one.
export function checkCollected({ list, ads, stepId, editedTime, app }) {
  if (!list?.approved) throw Error('The shortlist is not approved; approve the shortlist step again before storing');
  if (!ads || ads.stepId !== stepId || ads.shortlist !== shortlistDigest(list) || ads.shortlistStep !== list.stepId || ads.stepEditedTime !== editedTime) throw Error(`The collected ads do not come from this approved step; run ci collect ${app} first`);
}

// Everything about to be written must be an ad from a source on the approved card, inside that source's cap, with its own
// library link. Meta's ads must also belong to an approved app and studio with a store link for it; Google's to an
// approved studio; TikTok's to the card's filters, tied to an approved app only when the brand is that app's name.
export function validateBatch(ads, list, studios, max, appleIds = {}, card = { sources: ['meta'], tiktok: null }) {
  const perGroup = new Map();
  for (const ad of ads) {
    const source = adSource(ad);
    if (!card.sources.includes(source)) throw Error(`Ad ${ad.libraryId} is from ${source}, which is not a source on the approved card`);
    if (source === 'meta') validateMeta(ad, list, studios, appleIds);
    else if (source === 'google') validateGoogle(ad, studios);
    else validateTikTok(ad, list, card.tiktok);
    const group = source === 'tiktok' ? 'tiktok' : `${source}:${ad.studio}`;
    perGroup.set(group, (perGroup.get(group) ?? 0) + 1);
    const cap = source === 'tiktok' ? card.tiktok.max : max;
    if (perGroup.get(group) > cap) throw Error(`${source === 'tiktok' ? 'TikTok' : `${ad.studio} on ${SOURCES[source]}`} has ${perGroup.get(group)} ads, over the approved cap of ${cap}`);
  }
}

function validateMeta(ad, list, studios, appleIds) {
  const app = list.apps.find(a => a.id === ad.packageName);
  if (!app || app.studio !== ad.studio || !studios.includes(ad.studio) || app.title !== ad.competitorApp) throw Error(`Ad ${ad.libraryId} is not for an approved app and studio`);
  if (ad.adLibraryLink !== `https://www.facebook.com/ads/library/?id=${ad.libraryId}`) throw Error(`Ad ${ad.libraryId} has an unexpected Library link`);
  const target = storeTarget(ad.storeLink ?? '');
  if (!target || !((target.store === 'play' && target.id === app.id) || (target.store === 'apple' && appleIds[app.id] && target.id === String(appleIds[app.id])))) throw Error(`Ad ${ad.libraryId} has no store link for ${app.id}`);
}

function validateGoogle(ad, studios) {
  const key = ad.libraryId.match(/^google-(CR\d{10,25})$/)?.[1];
  const advertiser = ad.pageUrl?.match(/^https:\/\/adstransparency\.google\.com\/advertiser\/(AR\d+)$/)?.[1];
  if (!key || !advertiser || !studios.includes(ad.studio)) throw Error(`Ad ${ad.libraryId} is not a Google ad of an approved studio`);
  if (ad.adLibraryLink !== googleLink(advertiser, key)) throw Error(`Ad ${ad.libraryId} has an unexpected Transparency Center link`);
  if (ad.videoUrl && !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(ad.videoUrl)) throw Error(`Ad ${ad.libraryId} has a video link that is not a YouTube link`);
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
