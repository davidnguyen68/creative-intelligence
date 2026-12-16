// Phase 2 reader: running video ads from the public Meta Ad Library in a fresh, logged-out Chrome.
// No Facebook sign-in, no Meta API, no paid service. It stops, without retry, on a login wall or checkpoint.
import { launch, sleep } from './browser.mjs';
import { matchApp, parseStarted, daysRunning, parseEuReach, platformName, detectWall } from './ads.mjs';

const MAX_SEEN = 300;       // ads read per search, so a run stays slow and small
const STUDIO_BUDGET_MS = 7 * 60 * 1000;
const PAUSE = 4000;

const libraryUrl = (q) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&media_type=video&q=${encodeURIComponent(`"${q}"`)}&search_type=keyword_exact_phrase`;

// Reads every ad card in the page. The card holds no platform names, only icons, so their SVG paths are returned.
function readAds() {
  const leaves = [...document.querySelectorAll('span,div')].filter(e => e.children.length === 0 && /^Library ID: \d+$/.test(e.textContent.trim()));
  return leaves.map(l => {
    let c = l;
    while (c.parentElement && (c.parentElement.innerText.match(/Library ID:/g) || []).length === 1) c = c.parentElement;
    const lines = c.innerText.split('\n').map(s => s.trim()).filter(s => s && s !== '​');
    const find = re => lines.map(s => s.match(re)).find(Boolean);
    const sponsored = lines.indexOf('Sponsored');
    const v = c.querySelector('video');
    const decode = href => { try { return href.includes('l.facebook.com/l.php') ? new URL(href).searchParams.get('u') : href; } catch { return href; } };
    const page = [...c.querySelectorAll('a')].find(a => /facebook\.com\/(?!l\.php|ads)/.test(a.href));
    const label = [...c.querySelectorAll('span,div')].find(e => e.children.length === 0 && e.textContent.trim() === 'Platforms');
    return {
      libraryId: l.textContent.trim().replace('Library ID: ', ''),
      active: lines.includes('Active'),
      startedText: find(/^Started running on (.+)$/)?.[1] ?? null,
      copies: Number(find(/^(\d+) ads? use this creative/)?.[1] ?? 1),
      pageName: sponsored > 0 ? lines[sponsored - 1] : null,
      pageUrl: page?.href ?? null,
      headline: sponsored >= 0 ? lines[sponsored + 1] ?? null : null,
      duration: find(/^\d+:\d+ \/ (\d+:\d+)$/)?.[1] ?? null,
      videoUrl: v?.src || null,
      posterUrl: v?.poster || null,
      platformIcons: label ? [...label.parentElement.querySelectorAll('svg path')].map(p => p.getAttribute('d')).filter(d => d.length > 20) : [],
      storeLinks: [...c.querySelectorAll('a')].map(a => decode(a.href))
    };
  });
}

function judge(text, url, hasAds, total, status) {
  const wall = detectWall(url, text);
  if (wall) return wall;
  if (!hasAds && total === null && !/No ads match|0 results/i.test(text)) return `Meta showed neither ads nor a result count (HTTP ${status})`;
  return null;
}

const wallOf = async page => detectWall(page.url(), await page.locator('body').innerText().catch(() => ''));

// Reach is only in the ad details of ads shown in the EU, so the dialog is opened for kept ads alone.
// A missing dialog means no reach; a wall behind it is returned so the run stops.
async function euReach(page, libraryId) {
  let reach = null;
  try {
    const card = page.getByText(`Library ID: ${libraryId}`, { exact: true }).first();
    const details = card.locator('xpath=ancestor::*[.//text()[contains(., "See ad details")]][1]').getByText('See ad details').first();
    await details.click({ timeout: 5000 });
    await sleep(2500);
    const text = await page.locator('[role=dialog]').filter({ hasText: 'Ad details' }).first().innerText({ timeout: 5000 });
    reach = parseEuReach(text);
    await page.keyboard.press('Escape');
    await sleep(500);
  } catch { /* no details dialog for this ad */ }
  return { reach, wall: await wallOf(page) };
}

// Ads carry the short game name, not Play's subtitle: the exact phrase "Meowdoku: Brain Puzzle Games" found 296 ads and
// none linked to the Play package, while "Meowdoku" found the ones that do.
export const shortName = title => title.split(/\s*[:\-–—|]\s+/)[0].trim() || title;

// Collects one studio's ads: its exact name first, then each unmatched app's short name and full Play title.
export async function collectStudio({ studio, apps, max = 20, now = new Date(), log = () => {} }) {
  const browser = await launch();
  const report = { studio, runDate: now.toISOString(), attempts: [], ads: [], stopped: null };
  const matchedIds = () => new Set(report.ads.map(a => a.packageName));
  const started = Date.now();
  try {
    const queries = [{ q: studio }, ...apps.flatMap(a => [...new Set([shortName(a.title), a.title])].map(q => ({ q, app: a })))];
    for (const { q, app } of queries) {
      if (app ? matchedIds().has(app.id) : false) continue;
      if (q !== studio && apps.every(a => matchedIds().has(a.id))) break;
      if (Date.now() - started > STUDIO_BUDGET_MS) { report.timeBudgetUsed = true; break; }
      const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1400, height: 1000 } });
      const page = await context.newPage();
      const url = libraryUrl(q);
      const attempt = { query: q, url, seen: 0, kept: 0, total: null, httpStatus: null };
      report.attempts.push(attempt);
      try {
        const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        attempt.httpStatus = response?.status() ?? null; // Meta answers 403 yet still lists ads: the page content decides.
        await page.waitForFunction(() => /Library ID: \d+|~?[\d,]+\+? results?|No ads match|isn.t available|Log in to continue/i.test(document.body?.innerText ?? ''), null, { timeout: 45000 }).catch(() => {});
        await sleep(2000);
        const text = await page.locator('body').innerText();
        const hasAds = /Library ID: \d+/.test(text);
        const total = text.match(/~?([\d,]+)\+?\s+results?/);
        attempt.total = total ? Number(total[1].replace(/,/g, '')) : null;
        report.stopped = judge(text, page.url(), hasAds, attempt.total, attempt.httpStatus);
        if (report.stopped) { attempt.pageText = text.slice(0, 600); break; }
        const byId = new Map();
        let stale = 0;
        while (byId.size < MAX_SEEN && stale < 2 && Date.now() - started < STUDIO_BUDGET_MS) {
          const before = byId.size;
          for (const ad of await page.evaluate(readAds)) byId.set(ad.libraryId, ad);
          attempt.seen = byId.size;
          report.stopped = await wallOf(page);
          if (report.stopped) break;
          const kept = [...byId.values()].filter(ad => ad.videoUrl && matchApp(ad.storeLinks, apps)).length;
          if (kept >= max || (attempt.total !== null && byId.size >= attempt.total)) break;
          stale = byId.size === before ? stale + 1 : 0;
          const shown = () => page.evaluate(() => (document.body.innerText.match(/Library ID:/g) || []).length);
          const shownBefore = await shown();
          await page.mouse.wheel(0, 8000);
          await sleep(PAUSE);
          // Meta loads the next page slowly; wait for growth before judging that the list has ended.
          for (let i = 0; i < 8 && await shown() === shownBefore; i++) await sleep(1500);
        }
        if (!report.stopped) report.stopped = await wallOf(page); // the last scroll may have brought a wall in
        for (const ad of byId.values()) {
          const m = matchApp(ad.storeLinks, apps);
          if (!m || !ad.videoUrl || report.ads.some(a => a.libraryId === ad.libraryId) || report.ads.length >= max) continue;
          const startedDate = parseStarted(ad.startedText);
          report.ads.push({
            libraryId: ad.libraryId, adLibraryLink: `https://www.facebook.com/ads/library/?id=${ad.libraryId}`,
            competitorApp: m.app.title, packageName: m.app.id, studio, pageName: ad.pageName, pageUrl: ad.pageUrl,
            headline: ad.headline, duration: ad.duration, started: startedDate, daysRunning: daysRunning(startedDate, now),
            copies: ad.copies, active: ad.active, platforms: [...new Set(ad.platformIcons.map(platformName))],
            storeLink: m.link, videoUrl: ad.videoUrl, posterUrl: ad.posterUrl, foundByQuery: q, euReach: null
          });
        }
        for (const ad of report.ads.filter(a => a.foundByQuery === q)) {
          if (report.stopped) break;
          const result = await euReach(page, ad.libraryId);
          ad.euReach = result.reach;
          report.stopped = result.wall;
        }
        attempt.kept = report.ads.filter(a => a.foundByQuery === q).length;
        log(`${studio}: "${q}" seen ${attempt.seen}, kept ${attempt.kept}`);
      } finally { await context.close(); }
      if (report.stopped) break;
      await sleep(PAUSE);
    }
  } finally { await browser.close(); }
  return report;
}
