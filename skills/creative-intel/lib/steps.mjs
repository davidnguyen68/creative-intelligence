// Binds a run to the exact Next step the UA Manager approved, never to any page that happens to say Running.
import { createHash } from 'node:crypto';
import { storeTarget } from './ads.mjs';

export const ACTIONS = {
  shortlist: 'Approve the search words and the shortlist of competitor apps. Phase 2 then reads each studio\'s ads from the public Ad Library.',
  teardown: 'Break down the listed competitor ads with reav on the video home computer: take each MP4 from its Notion row, measure and read it locally, and write the eight teardown fields back to the row. Videos and frames stay on that computer.',
  patterns: 'Approve the patterns drawn from the teardowns. Phase 4 then drafts ad briefs from them.',
  briefs_approved: 'Approve the listed ad briefs and their variants. Approval lets the Video Team be handed the briefs; nothing is produced or launched by it.',
  briefs_production: 'Hand the listed approved ad briefs to the Video Team to produce, from our own footage only.',
  briefs_final: 'Approve the finished cuts of the listed briefs: every variant in 9:16, 4:5 and 1:1, named exactly as in its brief.',
  briefs_live: 'Record that the listed briefs are live in Meta, each ad named exactly as its variant name. This records the launch; it launches nothing and moves no budget.',
  collect: 'Collect and store competitor ads: read each listed studio\'s running video ads in the public Ad Library (logged out, all countries) and write one Notion row per ad with its MP4.'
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

export function collectSettings(list, studios, max) {
  return [`Max ads per studio: ${max}`, `Shortlist: ${shortlistDigest(list)}`, ...studios.map(s => `Studio: ${s}`)].join('\n');
}

// Reads the approved card, so edits made before approval count and flags cannot override them.
export function parseCollect(settings, list) {
  const lines = settings.split('\n').map(s => s.trim()).filter(Boolean);
  const max = Number(lines.find(l => l.startsWith('Max ads per studio:'))?.split(':')[1]);
  if (!Number.isInteger(max) || max < 1 || max > 50) throw Error('Max ads per studio must be 1-50');
  if (lines.find(l => l.startsWith('Shortlist:'))?.split(':')[1].trim() !== shortlistDigest(list)) throw Error('The shortlist changed after this step was proposed');
  const known = new Set(list.apps.map(a => a.studio));
  const studios = lines.filter(l => l.startsWith('Studio:')).map(l => l.slice(7).trim());
  if (!studios.length || studios.some(s => !known.has(s)) || new Set(studios).size !== studios.length) throw Error('The step lists no studios, an unknown studio or a duplicate');
  return { studios, max };
}

// Stored ads must come from this exact collect step, run against the shortlist that is still the approved one.
export function checkCollected({ list, ads, stepId, editedTime, app }) {
  if (!list?.approved) throw Error('The shortlist is not approved; approve the shortlist step again before storing');
  if (!ads || ads.stepId !== stepId || ads.shortlist !== shortlistDigest(list) || ads.shortlistStep !== list.stepId || ads.stepEditedTime !== editedTime) throw Error(`The collected ads do not come from this approved step; run ci collect ${app} first`);
}

// Everything about to be written must be an ad of an approved app, studio and cap, with its own Library link and
// a store link for that app; nothing else reaches the board.
export function validateBatch(ads, list, studios, max, appleIds = {}) {
  const perStudio = new Map();
  for (const ad of ads) {
    const app = list.apps.find(a => a.id === ad.packageName);
    if (!app || app.studio !== ad.studio || !studios.includes(ad.studio) || app.title !== ad.competitorApp) throw Error(`Ad ${ad.libraryId} is not for an approved app and studio`);
    if (ad.adLibraryLink !== `https://www.facebook.com/ads/library/?id=${ad.libraryId}`) throw Error(`Ad ${ad.libraryId} has an unexpected Library link`);
    const target = storeTarget(ad.storeLink ?? '');
    if (!target || !((target.store === 'play' && target.id === app.id) || (target.store === 'apple' && appleIds[app.id] && target.id === String(appleIds[app.id])))) throw Error(`Ad ${ad.libraryId} has no store link for ${app.id}`);
    perStudio.set(ad.studio, (perStudio.get(ad.studio) ?? 0) + 1);
  }
  for (const [studio, n] of perStudio) if (n > max) throw Error(`${studio} has ${n} ads, over the approved cap of ${max}`);
}

// Moving a step to Running already needed an attributable approval; an Approved step is accepted when it is attributable
// the same way (the approver was its last editor, or the integration recorded their words in chat).
export const isApproved = (step, botId) => ['Running', 'Done'].includes(step.status) || (step.status === 'Approved' && (step.verified || (step.approval_source === 'Approved in chat' && step.last_edited_by === botId)));
