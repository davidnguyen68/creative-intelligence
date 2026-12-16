// The final gate's check: the delivered cut is measured by reav, compared with a reference and tested against the
// brief's recipe numbers, and the result is kept beside the brief so the Final cut gate card can show it.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export const LENGTH_TOLERANCE = 0.05;
export const SHOT_TOLERANCE = 0.3;
// Beside the briefs folder, not in it: every .json there is read as a brief.
export const checksFile = projectDir => join(projectDir, 'final-checks.json');

export async function readChecks(projectDir) {
  try { return JSON.parse(await readFile(checksFile(projectDir), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}
export async function recordCheck(projectDir, name, result) {
  const all = await readChecks(projectDir); all[name] = result;
  await mkdir(projectDir, { recursive: true });
  await writeFile(checksFile(projectDir), JSON.stringify(all, null, 2) + '\n');
}

const within = (value, target, share) => Math.abs(value - target) <= share * target;

// `numbers` are the recipe's measured numbers and `measured` is reav's reading of the delivered cut (readMeasured).
// Only what reav measures is judged: length and the average shot against the recipe. Hook, look and sound are not.
export function judgeCut({ variant, numbers, measured }) {
  const rows = [
    { rule: 'length', expected: `${variant.length_seconds} s, within ${LENGTH_TOLERANCE * 100}% or 1 s`, measured: `${measured.duration} s`, pass: Math.abs(measured.duration - variant.length_seconds) <= Math.max(1, LENGTH_TOLERANCE * variant.length_seconds) }
  ];
  if (numbers) rows.push({ rule: 'average shot', expected: `${numbers.shot_seconds} s, within ${SHOT_TOLERANCE * 100}%`, measured: `${measured.averageShotSeconds} s`, pass: within(measured.averageShotSeconds, numbers.shot_seconds, SHOT_TOLERANCE) });
  return rows;
}

// One line per variant for the gate card: the result, never a pass for what reav does not measure.
export function checkLine(name, c) {
  if (!c) return `${name} | not checked`;
  const failed = c.rows.filter(r => !r.pass).map(r => r.rule);
  return `${name} | ${c.overall}${failed.length ? ` (${failed.join(', ')})` : ''} | reav verify ${c.verify.status} | ${c.cut_sha256.slice(0, 12)}`;
}
export const overallOf = (rows, verify) => rows.every(r => r.pass) && verify.status !== 'failed' && verify.status !== 'error' ? 'passed' : 'failed';
