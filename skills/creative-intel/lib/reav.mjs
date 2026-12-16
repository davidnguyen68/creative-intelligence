// Hands a video to reav (github.com/kunchenguid/reav) on the video home computer. reav downloads the link into its own
// evidence folder and measures it there; this module only finds reav, runs its two scripts and keeps the folder private.
import { spawn, spawnSync } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';
import { availableParallelism, homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { NOTION_FILE_HOSTS, assertMediaUrl } from './media.mjs';

const SKILL_DIRS = ['.agents/skills', '.claude/skills', '.codex/skills', '.cursor/skills', '.gemini/skills', '.github/skills'];
const exists = async path => { try { await access(path); return true; } catch { return false; } };

export async function findReav(workspace, roots = [homedir(), ...(workspace ? [workspace] : [])]) {
  for (const root of roots) for (const dir of SKILL_DIRS) {
    const scripts = join(root, dir, 'reav', 'scripts');
    if (await exists(join(scripts, 'fetch.py'))) return scripts;
  }
  throw Error('reav is not installed on this computer: run npx skills add kunchenguid/reav -g');
}

// Local copies live outside the working copy, so the repository can never pick them up.
export function mediaRoot(settings) {
  const root = resolve(settings.media_dir || join(homedir(), '.creative-intel', 'media'));
  const rel = relative(resolve(settings.workspace), root);
  if (!rel || (!rel.startsWith('..') && !isAbsolute(rel))) throw Error('media_dir must be outside the working copy; videos and frames never go in the repository');
  return root;
}
export const evidenceDir = (settings, app, libraryId) => join(mediaRoot(settings), app, libraryId);

const uvPath = async () => { const own = join(homedir(), '.local', 'bin', 'uv'); return spawnSync('uv', ['--version'], { stdio: 'ignore' }).status === 0 ? 'uv' : (await exists(own) ? own : 'uv'); };

// The link is a short-lived signed address Notion gave for its own copy; it goes to reav as an argument, never into a shell,
// and is not printed. A folder reav already fetched is kept, and one whose measuring failed is measured again, never refetched.
export async function fetchAndMeasure({ settings, app, libraryId, url, hosts = NOTION_FILE_HOSTS, run = spawnSync, roots }) {
  assertMediaUrl(url, hosts);
  const scripts = await findReav(settings.workspace, roots);
  const dir = evidenceDir(settings, app, libraryId);
  const fetched = await exists(join(dir, 'manifest.json'));
  if (fetched && await exists(join(dir, 'measures', 'shots.json'))) return { dir, reused: true };
  if (!fetched) await mkdir(join(mediaRoot(settings), app), { recursive: true, mode: 0o700 });
  const uv = await uvPath();
  for (const [script, args] of [...(fetched ? [] : [['fetch.py', [dir, '--', url]]]), ['measure.py', [dir]]]) {
    const result = await run(uv, ['run', join(scripts, script), ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (result.status !== 0) throw Error(`reav ${script} failed for ${libraryId}: ${String(result.stderr).split('\n').filter(Boolean).slice(-2).join(' ').replace(/https?:\/\/\S+/g, '[link]')}`);
  }
  return { dir, reused: false };
}

// The async twin of spawnSync for the parallel run: same `{status, stderr}` answer, and only the last 64 KB of stderr kept.
export const runAsync = (cmd, args) => new Promise(resolve => {
  const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let stderr = '';
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-65536); });
  child.on('error', error => resolve({ status: 1, stderr: error.message }));
  child.on('close', status => resolve({ status: status ?? 1, stderr }));
});

// reav's measuring is CPU and disk heavy (ffmpeg), so the run is capped: the setting or --parallel, never above 4 and never
// above half this computer's cores. The default is 2.
export const parallelLimit = (asked, cores = availableParallelism()) => Math.max(1, Math.min(Number.isInteger(asked) && asked > 0 ? asked : 2, 4, Math.floor(cores / 2)));

// Fetches and measures every job with at most `parallel` at once. One ad failing never stops the others; each answer says which.
export async function fetchAndMeasureAll({ jobs, parallel, settings, app, run = runAsync, roots }) {
  const results = new Array(jobs.length); let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++; const { libraryId, url, hosts } = jobs[i];
      try { results[i] = { libraryId, ...(await fetchAndMeasure({ settings, app, libraryId, url, hosts, run, roots })) }; } catch (error) { results[i] = { libraryId, error: error.message }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallelLimit(parallel), jobs.length) }, worker));
  return results;
}
