import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, realpath, lstat, writeFile, rename, unlink, link } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';
import { findCandidates } from './play.mjs';
import { collectStudio } from './adlibrary.mjs';
import { collectGoogle } from './googleads.mjs';
import { download, AD_MEDIA_HOSTS, assertAdKey } from './media.mjs';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const slug = text => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const save = async (path, value) => { const tmp = `${path}.${randomBytes(8).toString('hex')}.tmp`; await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' }); await rename(tmp, path); };

export function validateSettings(s) {
  if (!s || s.approved !== true || typeof s.app !== 'string' || !slug(s.app) || !Array.isArray(s.words) || !s.words.length || s.words.some(w => typeof w !== 'string' || !w.trim())) throw Error('Provide the app and search words approved by the teammate.');
  if (!Number.isSafeInteger(s.limit) || s.limit < 1) throw Error('The total video limit must be a positive integer.');
  if (!Array.isArray(s.sources) || !s.sources.length || s.sources.some(x => !['meta', 'google', 'tiktok-library'].includes(x)) || new Set(s.sources).size !== s.sources.length) throw Error('Choose distinct sources: meta, google, tiktok-library.');
  return { app: s.app.trim(), words: s.words.map(x => x.trim()), limit: s.limit, sources: s.sources, approved: true };
}

async function ensureDestination(root, path) {
  const rel = relative(root, path);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || !rel.startsWith(`research-local${sep}`)) throw Error('Destination must be inside research-local in the clone.');
  let current = root;
  for (const part of rel.split(sep)) {
    current = join(current, part);
    try { if ((await lstat(current)).isSymbolicLink()) throw Error(`Symlink refused: ${current}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  try { git(['check-ignore', '-q', '--', rel], root); } catch { throw Error('Destination is not ignored by Git.'); }
  if (git(['ls-files', '--', rel], root)) throw Error('Destination contains tracked files.');
}

async function verifyVideo(path) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path).href, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2, null, { timeout: 30000 });
    await page.locator('video').evaluate(async video => { video.muted = true; await video.play(); if (video.paused) throw Error('Video did not play'); });
  } finally { await browser.close(); }
}

const clean = value => String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');
export function summary(run, ads) {
  const date = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(run.created));
  const lines = [`# Research: ${clean(run.app)}`, '', `Date: ${date}`, `Approved keywords: ${run.words.map(clean).join(', ')}`, `Video limit: ${run.limit}`, '', '## Comparable apps', ''];
  for (const app of run.picks ?? []) lines.push(`- [${clean(app.title)}](${app.url}) — ${clean(app.studio)}: ${clean(app.why)}`);
  if (!run.picks?.length) lines.push('- No comparable apps selected yet.');
  lines.push('', '## Ads', '');
  for (const ad of ads) lines.push(`- [${clean(ad.source)} ${clean(ad.libraryId)}](${ad.adLibraryLink}) — ${clean(ad.pageName || ad.studio)}; first seen ${clean(ad.started || 'unknown')}; ${clean(ad.status)}${ad.reason ? `: ${clean(ad.reason)}` : ''}`);
  if (!ads.length) lines.push('- No ads recorded.');
  lines.push('', '## Sources and gaps', '', ...Object.entries(run.sourcesResult ?? {}).map(([name, status]) => `- ${clean(name)}: ${clean(status)}`), '', `Saved videos: ${ads.filter(a => a.status === 'saved').length}; link only or failed: ${ads.filter(a => a.status !== 'saved').length}.`, '');
  return lines.join('\n');
}

async function persist(root, dir, run, ads) {
  for (const name of ['run.json', 'ads.json', 'SUMMARY.md']) await ensureDestination(root, join(dir, name));
  await save(join(dir, 'run.json'), run);
  await save(join(dir, 'ads.json'), ads);
  const target = join(dir, 'SUMMARY.md');
  const tmp = `${target}.${randomBytes(8).toString('hex')}.tmp`;
  await writeFile(tmp, summary(run, ads), { flag: 'wx' });
  await rename(tmp, target);
}

function picksFrom(input, candidates) {
  if (!Array.isArray(input) || !input.length) throw Error('Select at least one candidate with a reason.');
  const seen = new Set();
  return input.map(item => {
    const app = candidates.find(c => c.id === item.id);
    if (!app || seen.has(item.id) || !app.studio || !item.why?.trim()) throw Error('Each pick needs a unique candidate, studio and reason.');
    seen.add(item.id);
    return { id: app.id, title: app.title, studio: app.studio, url: app.url, why: item.why.trim() };
  });
}

export async function main(args) {
  const [command, arg, selection] = args;
  const root = await realpath(git(['rev-parse', '--show-toplevel'], process.cwd()));
  if (command === 'find') {
    const settings = validateSettings(await json(resolve(arg)));
    const dir = join(root, 'research-local', slug(settings.app), `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}`);
    await ensureDestination(root, dir);
    await mkdir(dir, { recursive: true });
    const run = { ...settings, created: new Date().toISOString(), phase: 'searching', sourcesResult: {}, picks: [] };
    await persist(root, dir, run, []);
    console.log(`Run: ${dir}`);
    try {
      const candidates = await findCandidates({ words: settings.words, seedCount: 5, reads: 20 });
      await ensureDestination(root, join(dir, 'candidates.json'));
      await save(join(dir, 'candidates.json'), candidates);
      run.phase = 'selecting'; run.sourcesResult['Google Play'] = `${candidates.length} candidates; select only verified matches`;
    } catch (error) { run.phase = 'search-failed'; run.sourcesResult['Google Play'] = `Blocked or failed: ${error.message}`; }
    await persist(root, dir, run, []);
    return;
  }
  if (command !== 'collect' || !arg || !selection) throw Error('Usage: local-research find <approved-settings.json> | collect <run-directory> <picks.json>');
  const dir = resolve(arg);
  await ensureDestination(root, dir);
  const run = await json(join(dir, 'run.json'));
  validateSettings(run);
  if (run.phase !== 'selecting') throw Error('This run is not awaiting a selection; start a new run.');
  const candidates = await json(join(dir, 'candidates.json'));
  run.picks = picksFrom(await json(resolve(selection)), candidates);
  run.phase = 'collecting';
  const ads = [];
  await ensureDestination(root, join(dir, 'videos'));
  await mkdir(join(dir, 'videos'), { recursive: true });
  await persist(root, dir, run, ads);
  const studios = [...new Set(run.picks.map(a => a.studio))];
  if (run.sources.includes('meta')) {
    for (const studio of studios) {
      if (ads.filter(a => a.status === 'saved').length >= run.limit) break;
      try {
        const result = await collectStudio({ studio, apps: run.picks.filter(a => a.studio === studio), max: run.limit });
        run.sourcesResult[`Meta: ${studio}`] = result.stopped ? `Blocked: ${result.stopped}` : `${result.ads.length} matched ads`;
        for (const ad of result.ads) {
          if (ads.some(a => a.libraryId === ad.libraryId)) continue;
          assertAdKey(ad.libraryId);
          const record = { source: 'Meta', libraryId: ad.libraryId, adLibraryLink: ad.adLibraryLink, studio, pageName: ad.pageName, competitorApp: ad.competitorApp, started: ad.started, status: 'link only' };
          ads.push(record);
          if (ads.filter(a => a.status === 'saved').length < run.limit) {
            const target = join(dir, 'videos', `${ad.libraryId}.mp4`), partial = `${target}.${randomBytes(8).toString('hex')}.part`;
            let created = false;
            try {
              await ensureDestination(root, target);
              await ensureDestination(root, partial);
              await download(ad.videoUrl, partial, AD_MEDIA_HOSTS);
              await link(partial, target);
              created = true;
              await unlink(partial);
              await verifyVideo(target);
              record.status = 'saved';
            } catch (error) { await unlink(partial).catch(() => {}); if (created) await unlink(target).catch(() => {}); record.status = 'failed'; record.reason = `Download or video validation failed: ${error.message.split('\n')[0]}`; }
          }
          await persist(root, dir, run, ads);
        }
        if (result.stopped) break;
      } catch (error) { run.sourcesResult[`Meta: ${studio}`] = `Failed: ${error.message.split('\n')[0]}`; }
      await persist(root, dir, run, ads);
    }
  }
  if (run.sources.includes('google')) {
    for (const studio of studios) {
      try {
        const result = await collectGoogle({ studio, max: run.limit });
        run.sourcesResult[`Google: ${studio}`] = result.stopped ? `Blocked: ${result.stopped}` : !result.advertiser ? 'No exact advertiser found; this does not prove there are no ads' : `${result.ads.length} advertiser ads; app match unverified`;
        for (const ad of result.ads) if (!ads.some(a => a.libraryId === ad.libraryId)) ads.push({ source: 'Google', libraryId: ad.libraryId, adLibraryLink: ad.adLibraryLink, studio, pageName: ad.pageName, started: ad.started, status: 'link only', reason: 'Advertiser match only; Google does not provide a downloadable MP4 or app match.' });
      } catch (error) { run.sourcesResult[`Google: ${studio}`] = `Failed: ${error.message.split('\n')[0]}`; }
      await persist(root, dir, run, ads);
    }
  }
  if (run.sources.includes('tiktok-library')) run.sourcesResult['TikTok Ad Library'] = 'Not implemented; the existing Creative Center Top Ads collector is a different source.';
  run.phase = 'done';
  await persist(root, dir, run, ads);
  console.log(`Results: ${dir}`);
}
