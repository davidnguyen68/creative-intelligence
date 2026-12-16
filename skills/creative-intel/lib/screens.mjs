// Store screenshots of an app, read from its public Google Play page in a fresh logged-out Chrome.
import { launch, sleep } from './browser.mjs';

// Play serves one image at many sizes through the =w..-h.. suffix; the full-size form is what a person can read.
export const fullSize = url => url.replace(/=(?:w\d+-h\d+|s\d+)[^/]*$/, '') + '=w1080-h1920';

// Accepts both shapes of a picks file: the plain list, or {picks, rejected} when each pick carries its mechanic check.
export function readPicksInput(input) {
  const picks = Array.isArray(input) ? input : input?.picks;
  if (!Array.isArray(picks)) throw Error('The picks file must be a list or {picks, rejected}');
  return { picks, rejected: Array.isArray(input) ? [] : input.rejected ?? [] };
}

export async function screenshotUrls(ids, { perApp = 4, log = () => {} } = {}) {
  const browser = await launch();
  const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
  const out = {};
  try {
    for (const id of ids) {
      await sleep(3000);
      const response = await page.goto(`https://play.google.com/store/apps/details?id=${encodeURIComponent(id)}&hl=en&gl=US`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!response?.ok()) throw Error(`Google Play answered ${response?.status() ?? 'nothing'} for ${id}`);
      await sleep(1500);
      const srcs = await page.locator('img[alt*="creenshot"]').evaluateAll(imgs => imgs.map(i => i.currentSrc || i.src).filter(s => /googleusercontent\.com/.test(s)));
      out[id] = [...new Set(srcs.map(fullSize))].slice(0, perApp);
      log(`${id}: ${out[id].length} screenshots`);
    }
  } finally { await browser.close(); }
  return out;
}
