// Phase 1 reader: Google Play search and "Similar games" in a fresh logged-out Chrome.
import { launch, sleep } from './browser.mjs';
import { readDetail, chooseDetailReads } from './gplay.mjs';

const PAUSE = 3000;
const MAX_DETAIL_PAGES = 80; // the default keeps a run to a few minutes at the polite pace; `ci find --reads` raises it

export async function findCandidates({ words, seedCount = 15, reads = MAX_DETAIL_PAGES, knownMatches = [] }) {
  const browser = await launch();
  const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
  const candidates = new Map();
  const navigate = async url => {
    await sleep(PAUSE);
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok()) throw Error(`Google Play answered ${response?.status() ?? 'nothing'} for ${url}`);
    await sleep(1500);
  };
  const cards = () => page.locator('a[href*="/store/apps/details?id="]').evaluateAll(links => links.map(a => {
    const id = new URL(a.href).searchParams.get('id');
    const lines = a.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    return { id, title: lines[0], studio: lines[1] };
  }).filter(x => x.id && x.title && x.studio));
  const playUrl = id => `https://play.google.com/store/apps/details?id=${encodeURIComponent(id)}&hl=en&gl=US`;
  try {
    for (const word of words) {
      await navigate(`https://play.google.com/store/search?c=apps&hl=en&gl=US&q=${encodeURIComponent(word)}`);
      for (const app of await cards()) {
        const known = candidates.get(app.id) ?? { ...app, url: playUrl(app.id), foundBy: [], similarTo: [] };
        if (!known.foundBy.includes(word)) known.foundBy.push(word);
        candidates.set(app.id, known);
      }
    }
    // Games a person already knows share the mechanic are searched for Similar games first; their own words rarely
    // appear in titles (themed names such as Meowdoku), so word search alone misses them.
    for (const id of knownMatches) if (!candidates.has(id)) candidates.set(id, { id, title: id, studio: '', url: playUrl(id), foundBy: ['known match'], similarTo: [] });
    // Apps that several words agree on are the best seeds for the Similar games lists.
    const seeds = [...knownMatches.map(id => candidates.get(id)), ...[...candidates.values()].filter(c => !knownMatches.includes(c.id)).sort((a, b) => b.foundBy.length - a.foundBy.length)].slice(0, seedCount);
    // A known match Google Play does not list (a game only on another store) is recorded and skipped, so the
    // searches already read are not lost.
    const missing = (app, error) => { if (!app.foundBy.includes('known match') || !/Google Play answered 404/.test(error.message)) throw error; app.notFound = true; };
    for (const seed of seeds) {
      try { await navigate(seed.url); } catch (error) { missing(seed, error); continue; }
      const similar = await page.locator('section').filter({ has: page.getByRole('heading', { name: /similar (?:apps|games)/i }) })
        .locator('a[href*="/store/apps/details?id="]').evaluateAll(links => links.map(a => new URL(a.href).searchParams.get('id')).filter(Boolean));
      for (const card of (await cards()).filter(c => similar.includes(c.id))) {
        const known = candidates.get(card.id) ?? { ...card, url: playUrl(card.id), foundBy: [], similarTo: [] };
        if (!known.similarTo.includes(seed.id)) known.similarTo.push(seed.id);
        candidates.set(card.id, known);
      }
    }
    // The installs and update date sit on each app's own page. Pages are read within a budget split between
    // search hits and Similar-only apps; any candidate left unread is marked so nothing is silently skipped.
    const chosen = new Set(chooseDetailReads([...candidates.values()], reads).map(a => a.id));
    for (const app of candidates.values()) {
      app.examined = chosen.has(app.id);
      if (!app.examined) continue;
      try { await navigate(app.url); } catch (error) { missing(app, error); app.examined = false; continue; }
      Object.assign(app, readDetail(await page.locator('body').innerText()));
      if (!app.studio) {
        const first = async selector => (await page.locator(selector).count()) ? (await page.locator(selector).first().innerText()).trim() : '';
        app.title = await first('h1') || app.id; app.studio = await first('a[href*="/store/apps/dev"]');
      }
    }
  } finally { await browser.close(); }
  return [...candidates.values()];
}

// Reads each app's own Play page for its installs and last update. A page that fails is recorded with its error and
// the rest are still read; a wall or block answers as such an error.
export async function readApps(apps) {
  const browser = await launch();
  const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
  const read = new Map();
  try {
    for (const app of apps) {
      try {
        await sleep(PAUSE);
        const response = await page.goto(app.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        if (!response?.ok()) throw Error(`Google Play answered ${response?.status() ?? 'nothing'}`);
        await sleep(1500);
        const { installs, updated } = readDetail(await page.locator('body').innerText());
        read.set(app.id, { installs, updated });
      } catch (error) { read.set(app.id, { installs: null, error: error.message.split('\n')[0] }); }
    }
  } finally { await browser.close(); }
  return read;
}
