// Binds a run to the exact Next step the UA Manager approved, never to any page that happens to say Running.
import { createHash } from 'node:crypto';

export const ACTIONS = { shortlist: 'Approve the search words', collect: 'Collect and store competitor ads' };
const dashless = id => String(id ?? '').replace(/-/g, '');

// `step` is the parsed item and `page` the raw Notion page. The last editor must be the integration that moved the
// item to Running: a person editing it afterwards withdraws the approval.
export function checkStep({ step, page, app, database, approverId, botId, action }) {
  if (dashless(page.parent?.database_id) !== dashless(database)) throw Error('The step is not in this app\'s Next steps database');
  if (step.app !== app) throw Error(`The step belongs to ${step.app}, not ${app}`);
  if (!step.action.startsWith(action)) throw Error(`The step is not a "${action}" step`);
  if (!approverId || step.approver !== approverId) throw Error('The step is not assigned to the UA Manager');
  if (step.status !== 'Running') throw Error(`The step is ${step.status}, not Running`);
  if (step.last_edited_by !== botId) throw Error('The step was edited after it started running; ask for approval again');
}

export const shortlistDigest = list => createHash('sha256').update(JSON.stringify(list.apps.map(a => [a.id, a.studio]).sort())).digest('hex').slice(0, 16);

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
