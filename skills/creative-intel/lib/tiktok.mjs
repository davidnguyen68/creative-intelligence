// Collects top ads from TikTok's public Creative Center in a fresh, logged-out Chrome: no TikTok sign-in, no API key, no
// paid service. It stops, without retry, when TikTok shows a wall. Logged out, the page lists 20 ads at a time with
// "View More" and shows likes, a CTR rank and a budget band beside each; those are the signals kept.
import { launch, sleep, ordinaryUserAgent } from './browser.mjs';
import { matchBrand } from './ads.mjs';

export const INDUSTRIES = { Games: '25', Apps: '20' }; // the page's own category codes; sub-categories return nothing logged out
export const PERIODS = [7, 30, 180];
export const BUDGET_BANDS = ['Low', 'Medium', 'High']; // the page prints Low, Medium or High for the numbers 0, 1, 2
const VIDEO_QUALITY = ['720p', '1080p', '540p', '480p', '360p'];
const MAX_PAGES = 5;

export const topAdsUrl = ({ region, period, industry }) =>
  `https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?period=${period}&region=${region}${industry ? `&industry=${INDUSTRIES[industry]}` : ''}`;
export const adLink = id => `https://ads.tiktok.com/business/creativecenter/topads/${id}/pc/en`;

export function checkSearch({ industry, region, period }) {
  if (industry && !INDUSTRIES[industry]) throw Error(`TikTok industry must be one of ${Object.keys(INDUSTRIES).join(', ')}`);
  if (!/^[A-Z]{2}$/.test(region ?? '')) throw Error('TikTok region must be a two-letter country code such as US');
  if (!PERIODS.includes(period)) throw Error(`TikTok period must be ${PERIODS.join(', ')} days`);
}

const clock = seconds => Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}` : null;

// One entry of the page's own list response. Returns null for a material with no downloadable video.
export function parseMaterial(m, { region, period, apps = [], shortName = t => t }) {
  const qualities = m.video_info?.video_url ?? {};
  const quality = VIDEO_QUALITY.find(q => qualities[q]);
  if (!/^\d{8,25}$/.test(String(m.id)) || !quality) return null;
  const app = matchBrand(m.brand_name, apps, shortName);
  return {
    source: 'tiktok', libraryId: `tiktok-${m.id}`, adLibraryLink: adLink(m.id), region, period,
    competitorApp: app?.title ?? null, packageName: app?.id ?? '', studio: app ? app.studio : (m.brand_name || ''),
    pageName: m.brand_name || null, pageUrl: null, headline: m.ad_title || null, duration: clock(m.video_info.duration),
    started: null, daysRunning: null, copies: null, active: true, platforms: ['TikTok'],
    videoUrl: qualities[quality], posterUrl: m.video_info.cover || null,
    likes: Number.isFinite(m.like) ? m.like : null,
    // ctr is the page's "Top N%" rank written as a fraction: 0.44 prints as Top 44%, so smaller is better.
    ctrTopPercent: Number.isFinite(m.ctr) ? Math.round(m.ctr * 100) : null,
    budget: BUDGET_BANDS[m.cost] ?? null,
    euReach: null
  };
}

const wallOf = text => /access to ads\.tiktok\.com was denied|captcha|verify you are human/i.test(text) ? 'TikTok showed an access denial or captcha' : null;

export async function collectTikTok({ region, period, industry: category, max, apps = [], shortName, now = new Date(), log = () => {} }) {
  checkSearch({ industry: category, region, period });
  const url = topAdsUrl({ region, period, industry: category });
  const report = { source: 'tiktok', runDate: now.toISOString(), url, region, period, industry: category ?? null, total: null, seen: 0, ads: [], stopped: null };
  const browser = await launch();
  try {
    const context = await browser.newContext({ userAgent: ordinaryUserAgent(browser), locale: 'en-US', viewport: { width: 1400, height: 1000 } });
    const page = await context.newPage();
    const lists = [];
    page.on('response', async r => {
      if (!/\/creative_radar_api\/v1\/top_ads\/v2\/list\?/.test(r.url())) return;
      try { const body = await r.json(); if (body.code === 0 && body.data?.materials) lists.push(body.data); } catch { /* not a list answer */ }
    });
    const waitForList = async (count, ms) => { for (let waited = 0; lists.length <= count && waited < ms; waited += 500) await sleep(500); return lists.length > count; };
    try { await page.goto(url, { waitUntil: 'commit', timeout: 45000 }); }
    catch (error) { report.stopped = `TikTok refused the page: ${error.message.split('\n')[0]}`; return report; }
    if (!await waitForList(0, 45000)) { report.stopped = wallOf(await page.locator('body').innerText().catch(() => '')) ?? 'TikTok showed no ads and no result count'; return report; }
    await page.addStyleTag({ content: '.byted-modal-wrapper,.byted-modal-mask,[class*=CreativeCenterRevampPopup]{display:none!important}' }); // a sign-up promotion covers the button
    const byId = new Map();
    const absorb = () => { for (const data of lists) { report.total = data.pagination?.total_count ?? report.total; for (const m of data.materials) { const ad = parseMaterial(m, { region, period, apps, shortName }); if (ad && !byId.has(ad.libraryId)) byId.set(ad.libraryId, { ...ad, foundByQuery: `${category ?? 'all industries'} ${region} ${period}d` }); } } report.seen = byId.size; };
    absorb();
    for (let pages = 1; byId.size < max && pages < MAX_PAGES && lists.at(-1).pagination?.has_more; pages++) {
      report.stopped = wallOf(await page.locator('body').innerText().catch(() => ''));
      if (report.stopped) break;
      const before = lists.length;
      await sleep(3000);
      try { await page.getByText('View More', { exact: true }).first().click({ timeout: 5000 }); } catch { break; }
      // Logged out, TikTok may stop answering "View More"; that ends the read without a wall.
      if (!await waitForList(before, 20000)) break;
      absorb();
    }
    report.ads = [...byId.values()].slice(0, max);
    log(`TikTok ${category ?? 'all industries'} ${region} ${period}d: ${report.total ?? '?'} listed, read ${report.seen}, kept ${report.ads.length}`);
  } finally { await browser.close(); }
  return report;
}
