import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, realpath, lstat, writeFile, rename, unlink, link } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';
import { findCandidates, readApps } from './play.mjs';
import { parseInstalls } from './gplay.mjs';
import { rankAds } from './ads.mjs';
import { collectStudio } from './adlibrary.mjs';
import { collectGoogle } from './googleads.mjs';
import { collectTikTok, readTikTokKey, MAX_SEARCH_TERM, NEEDS_KEY } from './tiktok-library.mjs';
import { download, assertAdKey, sourceOfKey, mediaHostsFor } from './media.mjs';
import { exportModel, toCsv } from './local-export.mjs';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const slug = text => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const save = async (path, value) => { const tmp = `${path}.${randomBytes(8).toString('hex')}.tmp`; await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' }); await rename(tmp, path); };

export const FORMATS = ['video', 'image', 'text'];
export const FORMAT_NAMES = { video: 'Video', image: 'Image + text', text: 'Text only' };
export const DEFAULT_LIMITS = { video: 20, image: 20, text: 20 };
export const DEFAULT_MIN_INSTALLS = 100_000;

// The approved settings name every number the teammate saw: a limit per format (0 leaves a format out) and the install
// floor. Nothing is filled in, so a run never uses a number nobody approved.
const isDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value) === true;

export function validateSettings(s, now = new Date()) {
  if (!s || s.approved !== true || typeof s.app !== 'string' || !slug(s.app) || !Array.isArray(s.words) || !s.words.length || s.words.some(w => typeof w !== 'string' || !w.trim())) throw Error('Provide the app and search words approved by the teammate.');
  const limits = s.limits;
  if (!limits || typeof limits !== 'object' || Array.isArray(limits) || !Object.keys(limits).length || Object.keys(limits).some(f => !FORMATS.includes(f)) || Object.values(limits).some(n => !Number.isSafeInteger(n) || n < 0) || !Object.values(limits).some(n => n > 0)) throw Error('Give the approved limit for each format as limits: video, image and text, each a whole number (0 leaves a format out), at least one above 0.');
  if (!Number.isSafeInteger(s.minInstalls) || s.minInstalls < 0) throw Error('Give the approved Google Play install floor as minInstalls, a whole number (100000 by default).');
  if (!Array.isArray(s.sources) || !s.sources.length || s.sources.some(x => !['meta', 'google', 'tiktok-library'].includes(x)) || new Set(s.sources).size !== s.sources.length) throw Error('Choose distinct sources: meta, google, tiktok-library.');
  if (typeof s.features !== 'string' || !s.features.trim()) throw Error('Provide the approved distinguishing features.');
  if (s.maxApps != null && (!Number.isSafeInteger(s.maxApps) || s.maxApps < 1)) throw Error('maxApps must be a positive whole number or omitted for no fixed maximum.');
  const tiktok = s.sources.includes('tiktok-library');
  const yearAgo = new Date(now); yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  if (tiktok && (!isDay(s.tiktokDates?.from) || !isDay(s.tiktokDates?.to) || s.tiktokDates.from > s.tiktokDates.to || s.tiktokDates.from < yearAgo.toISOString().slice(0, 10) || s.tiktokDates.to >= now.toISOString().slice(0, 10))) throw Error('Give the approved TikTok publish dates as tiktokDates: {"from":"YYYY-MM-DD","to":"YYYY-MM-DD"}, from no more than one year ago and to before today (UTC), as TikTok requires.');
  if (tiktok && s.words.some(w => w.trim().length > MAX_SEARCH_TERM)) throw Error(`TikTok search words can have at most ${MAX_SEARCH_TERM} characters.`);
  return { ...(tiktok ? { tiktokDates: { from: s.tiktokDates.from, to: s.tiktokDates.to } } : {}), app: s.app.trim(), features: s.features.trim(), words: s.words.map(x => x.trim()), limits: Object.fromEntries(FORMATS.filter(f => f in limits).map(f => [f, limits[f]])), minInstalls: s.minInstalls, sources: s.sources, approved: true, ...(s.maxApps != null ? { maxApps: s.maxApps } : {}) };
}

export const settingsDigest = settings => createHash('sha256').update(JSON.stringify(validateSettings(settings))).digest('hex');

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

// Chrome shows a picture file as a lone <img>; a file it cannot decode leaves that image with no width.
async function verifyImages(paths) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    for (const path of paths) {
      await page.goto(pathToFileURL(path).href, { waitUntil: 'load', timeout: 30000 });
      if (!await page.evaluate(() => document.querySelector('img')?.naturalWidth > 0)) throw Error('Picture did not open');
    }
  } finally { await browser.close(); }
}

const clean = value => String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');
const short = (text, max = 160) => { const one = clean(text).trim(); return one.length > max ? `${one.slice(0, max - 1)}…` : one; };
const number = n => new Intl.NumberFormat('en-US').format(n);

// Each criterion with the reason it holds, so a teammate reading the summary knows why these ads and not others.
export const CRITERIA = [
  ['Apps', 'only picked apps that match the described features and have at least the install floor on Google Play, so the ads come from proven, comparable games.'],
  ['Running', 'only ads still running (Meta active ads, Google and TikTok ads shown within the last 7 days), so the ads show what competitors run now.'],
  ['Formats', 'video, image + text (one picture or a carousel) and text only, each counted separately, so one format cannot crowd out the others.'],
  ['Distinct', 'copies of the same video, picture or ad text count once; the longest-running copy is kept with the number of copies found, so the places go to different creatives.'],
  ['Order', 'within each format, longest running first, then most copies: an ad a competitor keeps running and copies is one they keep paying for.'],
  ['Keep', 'up to the approved limit per format, with no cap per app, so the places go to the longest-running creatives wherever they come from.']
];

function adLine(ad) {
  const parts = [clean(ad.pageName || ad.studio)];
  if (ad.competitorApp) parts.push(`for ${clean(ad.competitorApp)}`);
  parts.push(ad.daysRunning === null || ad.daysRunning === undefined ? `first seen ${clean(ad.started || 'unknown')}` : `running ${ad.daysRunning} days since ${clean(ad.started)}`);
  if (ad.copies > 1) parts.push(`${ad.copies} copies`);
  if (ad.sameCreative?.length) parts.push(`same creative as ${ad.sameCreative.map(clean).join(', ')}`);
  if (ad.format === 'image' && ad.files?.length > 1) parts.push(`carousel of ${ad.files.length} pictures`);
  if (ad.files?.length) parts.push(ad.files.map(f => `\`${clean(f)}\``).join(', '));
  if (ad.videoLink) parts.push(`[YouTube](${ad.videoLink})`);
  if (ad.imageLink) parts.push(`[picture](${ad.imageLink})`);
  parts.push(`${clean(ad.status)}${ad.reason ? `: ${clean(ad.reason)}` : ''}`);
  const words = ad.adText ? `\n  > ${short(ad.adText)}` : '';
  return `- [${clean(ad.source)} ${clean(ad.libraryId)}](${ad.adLibraryLink}) — ${parts.join('; ')}${words}`;
}

export function summary(run, ads) {
  const date = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(run.created));
  const limits = Object.entries(run.limits ?? {}).map(([f, n]) => `${FORMAT_NAMES[f]} ${n}`).join(', ');
  const lines = [`# Research: ${clean(run.app)}`, '', `Date: ${date}`, `Approved features: ${clean(run.features || 'not recorded')}`, `Approved keywords: ${run.words.map(clean).join(', ')}`, `Limit per format: ${limits}`, `Install floor: ${number(run.minInstalls)} Google Play installs`, '', '## How ads were chosen', '', ...CRITERIA.map(([name, why]) => `- ${name}: ${why}`), '- Days running says how long an ad has run. It is not a measure of results.', '', '## Comparable apps', ''];
  const kept = (run.picks ?? []).filter(app => app.floor === 'passed' || app.floor === undefined);
  lines.push(`Comparable apps: ${run.maxApps == null ? 'no fixed maximum' : `maximum ${run.maxApps}`}; ${kept.length} eligible of ${(run.picks ?? []).length} selected${run.maxApps != null && kept.length < run.maxApps ? `; ${run.maxApps - kept.length} below the maximum, not filled with weak matches` : ''}.`, '');
  for (const app of kept) lines.push(`- [${clean(app.title)}](${app.url}) — ${clean(app.studio)}${app.installs ? ` (${clean(app.installs)} installs)` : ''}: ${clean(app.why)}`);
  if (!kept.length) lines.push('- No comparable apps selected yet.');
  const skipped = (run.picks ?? []).filter(app => app.floor === 'below' || app.floor === 'unread');
  if (skipped.length) {
    lines.push('', '### Picked but skipped', '');
    for (const app of skipped) lines.push(`- [${clean(app.title)}](${app.url}) — ${app.floor === 'below' ? `below the install floor: ${clean(app.installs)} installs` : `installs could not be read${app.installsError ? ` (${clean(app.installsError)})` : ''}, so the floor was not shown to pass`}`);
  }
  if (run.skips?.length) {
    lines.push('', '### Considered but not selected', '');
    for (const app of run.skips) lines.push(`- ${clean(app.title)}: ${clean(app.why)}`);
  }
  for (const format of Object.keys(run.limits ?? {})) {
    if (!run.limits[format]) continue;
    const list = ads.filter(ad => ad.format === format);
    const result = run.formatsResult?.[format];
    lines.push('', `## ${FORMAT_NAMES[format]} ads (${result?.kept ?? 0} of ${run.limits[format]})`, '');
    if (result) lines.push(`${result.matched} running ads matched; ${result.kept} distinct kept${result.duplicates ? `; ${result.duplicates} ${result.duplicates === 1 ? 'copy' : 'copies'} of kept creatives folded in` : ''}${result.failed ? `; ${result.failed} failed to save` : ''}.`, '');
    for (const ad of list) lines.push(adLine(ad));
    if (!list.length) lines.push('- No ads recorded.');
  }
  lines.push('', '## Sources and gaps', '', ...Object.entries(run.sourcesResult ?? {}).map(([name, status]) => `- ${clean(name)}: ${clean(status)}`), '');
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
  if (run.phase === 'done') {
    const model = exportModel(run, ads);
    for (const [name, content] of [['REPORT.md', model.summary], ['ADS.csv', toCsv(model)], ['EXPORT.json', `${JSON.stringify(model, null, 2)}\n`]]) {
      const dest = join(dir, name);
      await ensureDestination(root, dest);
      const temporary = `${dest}.${randomBytes(8).toString('hex')}.tmp`;
      await writeFile(temporary, content, { flag: 'wx' });
      await rename(temporary, dest);
    }
  }
}

export function picksFrom(input, candidates, maxApps) {
  if (!Array.isArray(input) || !input.length) throw Error('Select at least one candidate with a reason.');
  if (maxApps != null && input.length > maxApps) throw Error('Selected apps exceed the approved comparable-app maximum.');
  const seen = new Set();
  return input.map(item => {
    const app = candidates.find(c => c.id === item.id);
    if (!app || seen.has(item.id) || !app.studio || !item.why?.trim()) throw Error('Each pick needs a unique candidate, studio and reason.');
    seen.add(item.id);
    return { id: app.id, title: app.title, studio: app.studio, url: app.url, installs: app.installs ?? null, why: item.why.trim() };
  });
}

// An app passes only when its installs were read and reach the floor: unread installs are never assumed to pass.
export function checkFloor(picks, read, minInstalls) {
  return picks.map(app => {
    const fresh = read.get(app.id);
    const installs = fresh?.installs ?? app.installs ?? null;
    const count = parseInstalls(installs);
    const floor = count === null ? 'unread' : count >= minInstalls ? 'passed' : 'below';
    return { ...app, installs, floor, ...(count === null && fresh?.error ? { installsError: fresh.error } : {}) };
  });
}

// Ad text is compared after trimming: words that differ only in spacing or line breaks are the same text.
export const textKey = text => String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

// What makes two ads the same creative before any file is read: the same text-only words, the same Google YouTube
// video, or the same archived Google picture. Meta has already folded identical ads into one card ("N ads use this
// creative"); its videos and pictures are compared by the downloaded file's hash instead.
export function creativeKey(ad) {
  if (ad.source === 'Google') return ad.videoLink ? `youtube:${ad.videoLink}` : ad.imageLink ? `picture:${ad.imageLink}` : null;
  if (ad.format === 'text') return textKey(ad.adText) ? `text:${textKey(ad.adText)}` : null;
  return null;
}

const MAX_FAILED_IN_ROW = 10;

// Fills each format's places with distinct creatives, longest running first, then most copies. `keep(ad)` saves one ad
// and answers { status, files?, hash?, reason?, discard? }; a hash already kept makes the ad a copy and its files are
// discarded. A file is opened in Chrome (`verify`) only once it is known not to be a copy. A failed save takes no
// place and the next ad is tried; ten failed media saves in a row from one source mean its media host is refusing, so
// the format stops trying that source. `ready` holds the saves made ahead of ranking, as links arrived: that cutoff
// was applied to them then, and null marks an ad it left unsaved.
export async function chooseAds(pool, limits, keep, progress = async () => {}, ready = new Map()) {
  const chosen = []; const result = {};
  for (const [format, limit] of Object.entries(limits)) {
    if (!limit) continue;
    const ranked = rankAds(pool.filter(ad => ad.format === format));
    const byKey = new Map(); const candidates = []; const failed = [];
    const tally = result[format] = { limit, matched: ranked.length, kept: 0, duplicates: 0, failed: 0 };
    const failedInRow = new Map();
    const fold = (record, ad) => { record.ad.copies = (record.ad.copies ?? 1) + (ad.copies ?? 1); record.ad.sameCreative.push(ad.libraryId); };
    for (const ad of ranked) {
      const key = creativeKey(ad);
      if (key && byKey.has(key)) { fold(byKey.get(key), ad); continue; }
      const early = ready.get(ad.libraryId);
      if (early === null || (!early && failedInRow.get(ad.source) >= MAX_FAILED_IN_ROW)) continue;
      const saved = early ?? await keep(ad);
      if (saved.hash && byKey.has(`hash:${saved.hash}`)) { await saved.discard?.(); fold(byKey.get(`hash:${saved.hash}`), ad); continue; }
      if (saved.verify) {
        try { await saved.verify(); }
        catch (error) { await saved.discard?.(); Object.assign(saved, { status: 'failed', reason: `Saved file did not open in Chrome: ${error.message.split('\n')[0]}`, files: undefined, hash: undefined }); }
      }
      const record = { ad: { ...ad, sameCreative: [], status: saved.status, ...(saved.files ? { files: saved.files } : {}), ...(saved.reason ? { reason: saved.reason } : {}) }, discard: saved.discard };
      if (saved.status === 'failed') {
        tally.failed++; failed.push(record.ad);
        if (format !== 'text') failedInRow.set(ad.source, (failedInRow.get(ad.source) ?? 0) + 1);
      }
      else {
        failedInRow.set(ad.source, 0); candidates.push(record);
        if (key) byKey.set(key, record);
        if (saved.hash) byKey.set(`hash:${saved.hash}`, record);
      }
      const best = rankAds(candidates.map(item => item.ad)).slice(0, limit);
      tally.kept = best.length; tally.duplicates = best.reduce((n, item) => n + item.sameCreative.length, 0);
      await progress([...chosen, ...best, ...failed], result);
    }
    const best = rankAds(candidates.map(item => item.ad)).slice(0, limit);
    const kept = new Set(best);
    for (const item of candidates) if (!kept.has(item.ad)) await item.discard?.();
    tally.kept = best.length; tally.duplicates = best.reduce((n, item) => n + item.sameCreative.length, 0);
    chosen.push(...rankAds([...best, ...failed]));
  }
  return { ads: chosen, result };
}

const hashFile = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const pictureExt = url => { try { return new URL(url).pathname.match(/\.(jpe?g|png|webp|gif)$/i)?.[0].toLowerCase() ?? '.jpg'; } catch { return '.jpg'; } };
const MAX_PICTURES = 10;

async function fetchTo(root, url, target, hosts) {
  const partial = `${target}.${randomBytes(8).toString('hex')}.part`;
  await ensureDestination(root, target);
  await ensureDestination(root, partial);
  try {
    await download(url, partial, hosts);
    await link(partial, target);
  } finally { await unlink(partial).catch(() => {}); }
}

function mediaKeeper(root, dir, media) {
  return async ad => {
    if (ad.source === 'Google') return { status: 'link only', reason: 'Advertiser match only; Google does not provide a downloadable file or app match.' };
    const reason = [ad.unverified, ad.textUnread && 'TikTok did not return its text'].filter(Boolean).join('; ');
    const note = reason ? { reason } : {};
    // A text ad whose text was not read holds nothing to keep or compare.
    if (ad.format === 'text') return ad.textUnread ? { status: 'failed', reason } : { status: 'saved', ...note };
    const urls = media.get(ad.libraryId) ?? [];
    const video = ad.format === 'video';
    const made = [];
    const discard = async () => { for (const path of made) await unlink(path).catch(() => {}); };
    try {
      if (!urls.length) throw Error('Media link missing');
      const hashes = [];
      // Meta's carousels stop at ten pictures; every file TikTok returns is saved.
      for (const [i, url] of (ad.source === 'Meta' ? urls.slice(0, MAX_PICTURES) : urls).entries()) {
        const target = video ? join(dir, 'videos', `${ad.libraryId}${i ? `-${i + 1}` : ''}.mp4`) : join(dir, 'images', `${ad.libraryId}-${i + 1}${pictureExt(url)}`);
        await fetchTo(root, url, target, mediaHostsFor(sourceOfKey(ad.libraryId))); made.push(target);
        hashes.push(await hashFile(target));
      }
      const hash = video && hashes.length === 1 ? hashes[0] : createHash('sha256').update(hashes.join('\n')).digest('hex');
      const verify = video ? async () => { for (const path of made) await verifyVideo(path); } : () => verifyImages(made);
      return { status: 'saved', ...note, hash, files: made.map(p => relative(dir, p)), discard, verify };
    } catch (error) {
      await discard();
      return { status: 'failed', reason: `Download failed: ${error.message.split('\n')[0]}` };
    }
  };
}

export async function main(args) {
  const [command, arg, selection] = args;
  const root = await realpath(git(['rev-parse', '--show-toplevel'], process.cwd()));
  if (command === 'find') {
    const settings = validateSettings(await json(resolve(arg)));
    const dir = join(root, 'research-local', slug(settings.app), `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}`);
    await ensureDestination(root, dir);
    await mkdir(dir, { recursive: true });
    const run = { ...settings, approvalDigest: settingsDigest(settings), created: new Date().toISOString(), phase: 'searching', sourcesResult: {}, picks: [] };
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
  if (!run.approvalDigest || run.approvalDigest !== settingsDigest(run)) throw Error('Approved research settings changed or are missing; obtain fresh approval and start a new run.');
  if (run.phase !== 'selecting') throw Error('This run is not awaiting a selection; start a new run.');
  const candidates = await json(join(dir, 'candidates.json'));
  const selectionInput = await json(resolve(selection));
  const picks = picksFrom(Array.isArray(selectionInput) ? selectionInput : selectionInput.picks, candidates, run.maxApps);
  const skips = Array.isArray(selectionInput) ? [] : selectionInput.skips;
  if (!Array.isArray(skips)) throw Error('Supply considered-but-skipped apps with reasons.');
  const seen = new Set(picks.map(p => p.id));
  run.skips = skips.map(item => {
    const app = candidates.find(c => c.id === item.id);
    if (!app || seen.has(item.id) || typeof item.why !== 'string' || !item.why.trim()) throw Error('Each skipped app needs a unique candidate and reason.');
    seen.add(item.id);
    return { id: app.id, title: app.title, why: item.why.trim() };
  });
  run.picks = picks;
  run.phase = 'collecting';
  await persist(root, dir, run, []);
  // Every pick's installs come from its own Play page: the find step reads only some candidates' pages.
  const unread = picks.filter(app => parseInstalls(app.installs) === null);
  let read = new Map();
  if (unread.length) {
    try { read = await readApps(unread); }
    catch (error) { run.sourcesResult['Google Play installs'] = `Failed: ${error.message.split('\n')[0]}`; }
  }
  run.picks = checkFloor(picks, read, run.minInstalls);
  const eligible = run.picks.filter(app => app.floor === 'passed');
  const skipped = run.picks.length - eligible.length;
  run.sourcesResult['Install floor'] = `${eligible.length} of ${run.picks.length} picked apps have at least ${number(run.minInstalls)} installs${skipped ? `; ${skipped} skipped` : ''}`;
  await persist(root, dir, run, []);
  const formats = Object.keys(run.limits).filter(f => run.limits[f] > 0);
  const pool = []; const media = new Map(); const staged = new Map();
  for (const folder of ['videos', 'images']) { await ensureDestination(root, join(dir, folder)); await mkdir(join(dir, folder), { recursive: true }); }
  const keeper = mediaKeeper(root, dir, media);
  const studios = [...new Set(eligible.map(a => a.studio))];
  if (run.sources.includes('meta')) {
    for (const studio of studios) {
      try {
        const result = await collectStudio({ studio, apps: eligible.filter(a => a.studio === studio), max: Infinity, formats, reach: false });
        const counts = formats.map(f => `${result.ads.filter(a => a.format === f).length} ${FORMAT_NAMES[f].toLowerCase()}`).join(', ');
        run.sourcesResult[`Meta: ${studio}`] = result.stopped ? `Blocked: ${result.stopped}` : `${result.ads.length} matched running ads (${counts})`;
        for (const ad of result.ads) {
          if (pool.some(a => a.libraryId === ad.libraryId)) continue;
          assertAdKey(ad.libraryId);
          media.set(ad.libraryId, ad.format === 'video' ? [ad.videoUrl] : ad.imageUrls);
          pool.push({ source: 'Meta', format: ad.format, libraryId: ad.libraryId, adLibraryLink: ad.adLibraryLink, studio, pageName: ad.pageName, competitorApp: ad.competitorApp, packageName: ad.packageName, started: ad.started, daysRunning: ad.daysRunning, copies: ad.copies, headline: ad.headline, adText: ad.adText, active: ad.active, duration: ad.duration, platforms: ad.platforms, euReach: ad.euReach });
        }
        if (result.stopped) { await persist(root, dir, run, []); break; }
      } catch (error) { run.sourcesResult[`Meta: ${studio}`] = `Failed: ${error.message.split('\n')[0]}`; }
      await persist(root, dir, run, []);
    }
  }
  if (run.sources.includes('google')) {
    for (const studio of studios) {
      try {
        const result = await collectGoogle({ studio, max: Infinity, formats });
        run.sourcesResult[`Google: ${studio}`] = result.stopped ? `Blocked: ${result.stopped}` : !result.advertiser ? 'No exact advertiser found; this does not prove there are no ads' : `${result.ads.length} running advertiser ads; app match unverified`;
        for (const ad of result.ads) if (!pool.some(a => a.libraryId === ad.libraryId)) pool.push({ source: 'Google', format: ad.format, libraryId: ad.libraryId, adLibraryLink: ad.adLibraryLink, studio, pageName: ad.pageName, started: ad.started, lastShown: ad.lastShown, daysRunning: ad.daysRunning, copies: null, videoLink: ad.videoUrl, imageLink: ad.imageUrl });
      } catch (error) { run.sourcesResult[`Google: ${studio}`] = `Failed: ${error.message.split('\n')[0]}`; }
      await persist(root, dir, run, []);
    }
  }
  if (run.sources.includes('tiktok-library')) {
    const key = await readTikTokKey(root);
    if (!key) run.sourcesResult['TikTok Ad Library'] = NEEDS_KEY;
    else if (!eligible.length) run.sourcesResult['TikTok Ad Library'] = 'Not searched: no picked app passed the install floor';
    else {
      try {
        const failedInRow = { video: 0, image: 0 };
        const result = await collectTikTok({ ...key, words: run.words, dates: run.tiktokDates, apps: eligible, onAd: async (ad, urls) => {
          media.set(assertAdKey(ad.libraryId), urls);
          if (ad.format === 'text' || !(run.limits[ad.format] > 0)) return;
          const saved = failedInRow[ad.format] < MAX_FAILED_IN_ROW ? await keeper(ad) : null;
          staged.set(ad.libraryId, saved);
          if (saved) failedInRow[ad.format] = saved.status === 'failed' ? failedInRow[ad.format] + 1 : 0;
        } });
        run.sourcesResult['TikTok Ad Library'] = result.note;
        pool.push(...result.ads);
      } catch (error) { run.sourcesResult['TikTok Ad Library'] = `Failed: ${error.message.split('\n')[0]}`; }
    }
    await persist(root, dir, run, []);
  }
  const { ads, result } = await chooseAds(pool, run.limits, keeper, (sofar, tally) => persist(root, dir, { ...run, formatsResult: tally }, sofar), staged);
  const placed = new Set(ads.map(ad => ad.libraryId));
  for (const [id, saved] of staged) if (!placed.has(id)) await saved?.discard?.();
  run.formatsResult = result;
  run.phase = 'done';
  await persist(root, dir, run, ads);
  console.log(`Results: ${dir}`);
}
