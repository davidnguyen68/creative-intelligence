import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const REQUIRED_TOOLS = ['read-page', 'create-page', 'create-database', 'create-row', 'create-view', 'read-back'];
const fingerprint = preview => createHash('sha256').update(JSON.stringify(preview)).digest('hex');

// Observations must come from the active connector; this helper cannot establish identity or permissions itself.
export function decideStudioSave(input) {
  const { connection, parent, tools, preview, matches, confirmation, recovery } = input;
  const stop = reason => ({ action: 'manual-export', reason });
  if (connection?.authenticated !== true || parent?.readable !== true || parent.permissionsVerified !== true) return stop('Connection or page access is not confirmed.');
  if (parent.studioVerified !== true || parent.ancestryVerified !== true || parent.excluded !== false ||
      !parent.id) return stop('The destination or its ancestry is not verified as an allowed Studio page.');
  if (!Array.isArray(tools) || REQUIRED_TOOLS.some(name => !tools.includes(name))) return stop('Required connector tools are missing.');
  if (!preview || preview.parentId !== parent.id || !preview.runId || !Array.isArray(preview.rows) ||
      !preview.workspace || !preview.parentTitle || !preview.parentLink || !preview.visibility ||
      !preview.reportTitle || !preview.summary || !preview.schema || !preview.view) return stop('The complete preview does not match the checked parent.');
  if (confirmation?.cancelled === true) return stop('Save cancelled.');
  if (!Array.isArray(matches) || matches.some(match => !match?.id)) return stop('Existing reports could not be checked.');
  if (matches.length > 1) return stop('Multiple reports match the run; reconcile manually.');
  if ((preview.resume !== undefined || recovery !== undefined) && !recovery) return stop('Recovery requires a fresh read of the existing report.');
  if (matches.length === 1 && !recovery) return { action: 'inspect-existing', reportId: matches[0].id };
  if (recovery) {
    if (matches.length !== 1 || matches[0].id !== recovery.reportId ||
        recovery.authoritativeRead !== true || recovery.ambiguous !== false || recovery.conflicting !== false || !Array.isArray(recovery.missing)) return stop('The partial save is uncertain or conflicts with the preview.');
    if (!recovery.missing.length) return { action: 'verify-existing', reportId: recovery.reportId };
    if (recovery.missing.some(item => typeof item !== 'string' || !item.trim()) ||
        new Set(recovery.missing).size !== recovery.missing.length) return stop('Missing operations are unclear or duplicated.');
    if (preview.resume?.reportId !== recovery.reportId || JSON.stringify(preview.resume?.missing) !== JSON.stringify(recovery.missing)) return stop('The recovery preview does not match the missing work.');
  }
  const digest = fingerprint(preview);
  if (confirmation?.confirmed !== true || confirmation.fingerprint !== digest) return { action: 'preview', fingerprint: digest };
  if (recovery) return { action: 'resume-missing', reportId: recovery.reportId, missing: recovery.missing };
  return { action: 'create-report' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(decideStudioSave(JSON.parse(await readFile(process.argv[2], 'utf8'))), null, 2)); }
  catch (error) { console.error(`Cannot check save: ${error.message}`); process.exitCode = 1; }
}
