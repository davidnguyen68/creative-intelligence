// Collects ads from Google's public Ads Transparency Center, by advertiser, in a fresh logged-out Chrome: no Google
// sign-in, no API, no paid service. The Center shows when an ad was first and last shown and no impressions. Its video
// ads are YouTube videos or HTML5 players, never a downloadable file, so a row keeps the YouTube link when there is one.
// The team flow reads video ads only; local research also reads image and text ads, whose rendered picture the Center
// keeps as an archived image, so their row keeps that picture's link.
import { launch, sleep } from './browser.mjs';

const DAY = 864e5;
const ACTIVE_WITHIN_DAYS = 7; // the Center lists ads from any time; an ad last shown longer ago than this is not running
const PREVIEW_HOST = 'displayads-formats.googleusercontent.com';
// The Center's format codes, read from its own answers to its Text, Image and Video filters (a logged-out read in
// December 2026 of an advertiser with all three: the Text filter answered only code 1, Image only 2, Video only 3).
export const FORMAT_CODES = { text: 1, image: 2, video: 3 };
const FORMAT_FILTERS = { text: 'TEXT', image: 'IMAGE', video: 'VIDEO' };
const formatOfCode = code => Object.keys(FORMAT_CODES).find(name => FORMAT_CODES[name] === code) ?? null;
export const centerUrl = (advertiserId, query = 'region=anywhere&format=VIDEO') => `https://adstransparency.google.com/advertiser/${advertiserId}${query ? `?${query}&hl=en` : ''}`;
export const adLink = (advertiserId, creativeId) => `https://adstransparency.google.com/advertiser/${advertiserId}/creative/${creativeId}?region=anywhere`;
export const youtubeLink = id => `https://www.youtube.com/watch?v=${id}`;
export const thumbnailLink = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const day = seconds => new Date(Number(seconds) * 1000).toISOString().slice(0, 10);

// The Center answers searches with numbered fields: suggestion 1.1 is [name, advertiser id, country code].
export function parseSuggestions(body) {
  return (body?.['1'] ?? []).map(entry => entry?.['1']).filter(a => /^AR\d{10,30}$/.test(a?.['2'] ?? ''))
    .map(a => ({ name: a['1'], id: a['2'], country: a['3'] ?? null, adsUpTo: Number(a['4']?.['2']?.['2']) || null }));
}

// The advertiser whose name is the studio's, ignoring case; the one with the most ads when several share it.
export function pickAdvertiser(suggestions, studio) {
  const wanted = studio.trim().toLowerCase();
  return suggestions.filter(a => a.name.trim().toLowerCase() === wanted).sort((a, b) => (b.adsUpTo ?? 0) - (a.adsUpTo ?? 0))[0] ?? null;
}

// Creative fields: 1 advertiser id, 2 creative id, 3.1.4 preview address, 3.3.2 an archived picture of the ad (image and
// text ads), 4 format (FORMAT_CODES), 6.1 and 7.1 first and last shown in seconds, 12 advertiser name.
const ARCHIVED_IMAGE = /https:\/\/tpc\.googlesyndication\.com\/archive\/simgad\/\d+/;
export function parseCreatives(body) {
  return (body?.['1'] ?? []).map(c => ({
    advertiserId: c['1'], creativeId: c['2'], previewUrl: c['3']?.['1']?.['4'] ?? null, imageUrl: String(c['3']?.['3']?.['2'] ?? '').match(ARCHIVED_IMAGE)?.[0] ?? null, format: c['4'],
    firstShown: c['6']?.['1'] ? day(c['6']['1']) : null, lastShown: c['7']?.['1'] ? day(c['7']['1']) : null, advertiserName: c['12'] ?? null
  })).filter(c => /^AR\d+$/.test(c.advertiserId) && /^CR\d{10,25}$/.test(c.creativeId));
}

// An ad is running when it was last shown within a week of the day it was read; the longest running come first.
export function pickRunning(creatives, now, max, formats = ['video']) {
  const dayOf = date => Math.floor((now - new Date(`${date}T00:00:00Z`)) / DAY);
  const codes = formats.map(name => FORMAT_CODES[name]);
  return creatives.filter(c => codes.includes(c.format) && c.firstShown && c.lastShown && dayOf(c.lastShown) <= ACTIVE_WITHIN_DAYS)
    .sort((a, b) => dayOf(b.firstShown) - dayOf(a.firstShown)).slice(0, max);
}

// A YouTube-hosted ad's preview script names its video's thumbnail; an HTML5 ad's does not.
export const youtubeIdIn = script => script.match(/ytimg\.com\/vi\/([\w-]{11})/)?.[1] ?? null;

async function videoIdOf(previewUrl) {
  const url = new URL(previewUrl);
  if (url.protocol !== 'https:' || url.hostname !== PREVIEW_HOST) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    return response.ok ? youtubeIdIn(await response.text()) : null;
  } catch { return null; }
}

export const toAd = (c, { studio, now, videoId, advertiserId }) => ({
  source: 'google', libraryId: `google-${c.creativeId}`, adLibraryLink: adLink(c.advertiserId, c.creativeId), format: formatOfCode(c.format),
  competitorApp: null, packageName: '', studio, pageName: c.advertiserName, pageUrl: centerUrl(c.advertiserId, ''),
  headline: null, duration: null, started: c.firstShown, lastShown: c.lastShown,
  daysRunning: Math.max(0, Math.floor((now - new Date(`${c.firstShown}T00:00:00Z`)) / DAY)), copies: null, active: true, platforms: [],
  videoUrl: videoId ? youtubeLink(videoId) : null, posterUrl: videoId ? thumbnailLink(videoId) : null, imageUrl: c.format === FORMAT_CODES.video ? null : c.imageUrl ?? null, foundByQuery: advertiserId, euReach: null
});

const wallOf = (url, text) => /google\.com\/sorry\//.test(url) || /unusual traffic|not a robot|captcha/i.test(text) ? 'Google showed an unusual-traffic check or captcha' : null;

// Each format is read through the Center's own filter, so one format's ads cannot fill the first page of another's.
export async function collectGoogle({ studio, max = 20, formats = ['video'], now = new Date(), log = () => {} }) {
  const report = { source: 'google', studio, runDate: now.toISOString(), advertiser: null, seen: 0, ads: [], stopped: null };
  const browser = await launch();
  try {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1400, height: 1200 } });
    const page = await context.newPage();
    const answered = new Map();
    page.on('response', async r => {
      const rpc = r.url().match(/\/anji\/_\/rpc\/(\w+\/\w+)/)?.[1];
      if (!rpc || answered.has(rpc)) return;
      try { answered.set(rpc, await r.json()); } catch { /* an empty or non-JSON answer */ }
    });
    const waitFor = async (rpc, ms) => { for (let waited = 0; !answered.has(rpc) && waited < ms; waited += 500) await sleep(500); return answered.get(rpc); };
    await page.goto('https://adstransparency.google.com/?region=anywhere&format=VIDEO&hl=en', { waitUntil: 'domcontentloaded', timeout: 45000 });
    report.stopped = wallOf(page.url(), await page.locator('body').innerText().catch(() => ''));
    if (report.stopped) return report;
    const box = page.locator('input').first();
    await box.click({ timeout: 20000 });
    await box.fill(studio);
    const advertiser = pickAdvertiser(parseSuggestions(await waitFor('SearchService/SearchSuggestions', 20000)), studio);
    if (!advertiser) { log(`${studio}: no advertiser with exactly that name in the Ads Transparency Center`); return report; }
    report.advertiser = advertiser;
    for (const format of formats) {
      answered.delete('SearchService/SearchCreatives');
      await page.goto(centerUrl(advertiser.id, `region=anywhere&format=${FORMAT_FILTERS[format]}`), { waitUntil: 'domcontentloaded', timeout: 45000 });
      const creatives = parseCreatives(await waitFor('SearchService/SearchCreatives', 30000));
      report.stopped = wallOf(page.url(), await page.locator('body').innerText().catch(() => ''));
      if (report.stopped) return report;
      report.seen += creatives.length;
      for (const c of pickRunning(creatives, now, max, [format])) {
        const videoId = format === 'video' && c.previewUrl ? await videoIdOf(c.previewUrl) : null;
        report.ads.push(toAd(c, { studio, now, videoId, advertiserId: advertiser.id }));
        if (format === 'video') await sleep(300); // paces the preview reads above
      }
    }
    log(`${studio}: Google advertiser ${advertiser.id}, read ${report.seen}, kept ${report.ads.length}`);
  } finally { await browser.close(); }
  return report;
}
