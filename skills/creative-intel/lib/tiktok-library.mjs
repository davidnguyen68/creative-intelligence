// TikTok Ad Library through TikTok's official Commercial Content API, the only route TikTok allows a program.
// library.tiktok.com pages are never read and no challenge is ever solved. This is not lib/tiktok.mjs, which reads
// Creative Center Top Ads, a different source.
import { execFileSync } from 'node:child_process';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { daysRunning } from './ads.mjs';

const API = 'https://open.tiktokapis.com/v2';
// Every code on the API's Supported Countries page.
export const COUNTRIES = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'IS', 'LI', 'GB', 'CH', 'BR'];
export const MAX_SEARCH_TERM = 50;
const ACTIVE_WITHIN_DAYS = 7;
const QUERY_FIELDS = 'ad.id,ad.first_shown_date,ad.last_shown_date,ad.status,ad.videos,ad.image_urls,ad.reach,advertiser.business_id,advertiser.business_name,advertiser.paid_for_by';
const DETAIL_FIELDS = 'ad.id,ad.title,ad.download_url,ad.videos,ad.image_urls';
const RETRIES = 6;
const KEY_NAMES = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'];

export const NEEDS_KEY = `Needs a key: set ${KEY_NAMES.join(' and ')} in your environment or in the Git-ignored .env file at the clone root`;

// The teammate's own key: from their environment, else from a .env file Git ignores. Never a team credential.
export async function readTikTokKey(root, env = process.env) {
  let file = {};
  try {
    const path = join(root, '.env');
    if ((await lstat(path)).isFile()) {
      execFileSync('git', ['check-ignore', '-q', '--', '.env'], { cwd: root, stdio: 'ignore' });
      file = parseEnv(await readFile(path, 'utf8'));
    }
  } catch { /* no usable .env: a missing, tracked or unignored file is not read */ }
  const [key, secret] = KEY_NAMES.map(name => (env[name] || file[name] || '').trim());
  return key && secret ? { key, secret } : null;
}

// Ad and business IDs are 64-bit: keep the digits as text so none is rounded.
export const parseAnswer = text => JSON.parse(text.replace(/("(?:id|ad_id|business_id)"\s*:\s*)(\d{16,})/g, '$1"$2"'));

export function tiktokApi({ key, secret }, { fetchImpl = fetch, sleep = ms => new Promise(done => setTimeout(done, ms)) } = {}) {
  let token = null; let expires = 0;
  // Waits and asks again while TikTok answers 429.
  async function send(url, options) {
    for (let attempt = 0; ; attempt++) {
      const response = await fetchImpl(url, { ...options, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000) });
      if (response.status === 429 && attempt < RETRIES) {
        const asked = Number(response.headers.get('retry-after'));
        await sleep(asked > 0 ? asked * 1000 : 2000 * 2 ** attempt);
        continue;
      }
      let body = null;
      try { body = parseAnswer(await response.text()); } catch { /* reported by status below */ }
      return { response, body };
    }
  }
  async function authorize() {
    if (token && Date.now() < expires) return token;
    const { response, body } = await send(`${API}/oauth/token/`, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_key: key, client_secret: secret, grant_type: 'client_credentials' }).toString() });
    if (!response.ok || !body?.access_token) throw Error(`TikTok refused the key: ${body?.error ?? `HTTP ${response.status}`}${body?.error_description ? ` (${body.error_description})` : ''}`);
    token = body.access_token;
    expires = Date.now() + (Number(body.expires_in ?? 7200) - 60) * 1000;
    return token;
  }
  async function ask(path, fields, payload) {
    const bearer = await authorize();
    const { response, body } = await send(`${API}/research/adlib/ad/${path}/?fields=${fields}`, { headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: payload });
    const code = body?.error?.code;
    if (!response.ok || !body?.data || (code && code !== 'ok')) throw Error(`TikTok ${path} failed: HTTP ${response.status}${code ? ` ${code}` : ''}${body?.error?.message ? ` (${body.error.message})` : ''}`);
    return body.data;
  }
  return {
    query: body => ask('query', QUERY_FIELDS, JSON.stringify(body)),
    detail: id => {
      if (!/^\d{8,25}$/.test(id)) throw Error(`Not a TikTok ad ID: ${String(id).slice(0, 40)}`);
      return ask('detail', DETAIL_FIELDS, `{"ad_id":${id}}`);
    }
  };
}

const compact = date => date.replaceAll('-', '');
const day = value => { const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(value ?? '')); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const videoUrls = ad => (ad?.videos ?? ad?.ad_videos ?? []).map(v => v?.url).filter(Boolean);
const imageUrls = ad => (ad?.image_urls ?? []).filter(Boolean);
export const adPage = id => `https://library.tiktok.com/ads/detail/?ad_id=${id}`;

// The Google Play package an ad's download link names, if it is a Play link.
export function playPackage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'play.google.com' && u.pathname === '/store/apps/details' ? u.searchParams.get('id') : null;
  } catch { return null; }
}

// Every page of one search word's results, ten ads a page, until TikTok says there are no more.
export async function searchAds(api, word, dates) {
  const found = new Map(); let pages = 0; let searchId; let empty = 0;
  const query = { filters: { ad_published_date_range: { min: compact(dates.from), max: compact(dates.to) }, country_code_list: COUNTRIES }, search_term: word, max_count: 10 };
  try {
    for (;;) {
      const data = await api.query(searchId ? { ...query, search_id: searchId } : query);
      pages++;
      const before = found.size;
      for (const item of data.ads ?? []) if (item?.ad?.id) found.set(String(item.ad.id), item);
      if (String(data.has_more) !== 'true') return { found, pages, incomplete: null };
      empty = found.size === before ? empty + 1 : 0;
      searchId = data.search_id;
      if (!searchId || empty >= 3) return { found, pages, incomplete: 'TikTok reported more results but returned no new ads' };
    }
  } catch (error) {
    if (!pages) throw error;
    return { found, pages, incomplete: error.message.split('\n')[0] };
  }
}

// Searches each approved word, keeps the ads still running, and reads each one's detail to match its Play link to a
// picked app. An ad without such a match stays as an advertiser-level, unverified result.
export async function collectTikTok({ key, secret, words, dates, apps, now = new Date(), ...options }) {
  const api = tiktokApi({ key, secret }, options);
  const found = new Map(); const searches = [];
  for (const word of words) {
    const result = await searchAds(api, word, dates);
    for (const [id, item] of result.found) found.set(id, item);
    searches.push(`'${word}' ${result.found.size} ads in ${result.pages} ${result.pages === 1 ? 'page' : 'pages'}${result.incomplete ? `, INCOMPLETE (${result.incomplete})` : ', all pages read'}`);
  }
  const running = [...found].filter(([, item]) => {
    const last = day(item.ad.last_shown_date);
    return day(item.ad.first_shown_date) && last && item.ad.status !== 'inactive' && daysRunning(last, now) <= ACTIVE_WITHIN_DAYS;
  });
  const ads = []; const media = new Map();
  let linked = 0; let matched = 0; let empty = 0; let unread = 0; let unreadInRow = 0; let detailError = '';
  for (const [id, item] of running) {
    let detail = null;
    // After five failures in a row TikTok is refusing; the remaining ads are kept from the search answer alone.
    if (unreadInRow < 5) {
      try { detail = (await api.detail(id)).ad ?? {}; unreadInRow = 0; }
      catch (error) { unreadInRow++; detailError = error.message.split('\n')[0]; }
    }
    if (!detail) unread++;
    const videos = videoUrls(detail).length ? videoUrls(detail) : videoUrls(item.ad);
    const images = imageUrls(detail).length ? imageUrls(detail) : imageUrls(item.ad);
    const title = String(detail?.title ?? '').trim();
    const format = videos.length ? 'video' : images.length ? 'image' : title ? 'text' : null;
    if (!format) { empty++; continue; }
    if (detail?.download_url) linked++;
    const packageName = playPackage(detail?.download_url);
    const app = apps.find(a => a.id === packageName);
    if (app) matched++;
    const advertiser = item.advertiser?.business_name ?? '';
    const started = day(item.ad.first_shown_date);
    const libraryId = `tiktok-${id}`;
    media.set(libraryId, format === 'video' ? videos : images);
    ads.push({
      source: 'TikTok', format, libraryId, adLibraryLink: adPage(id), studio: app?.studio ?? advertiser, pageName: advertiser, competitorApp: app?.title ?? null, packageName: app?.id ?? '',
      started, lastShown: day(item.ad.last_shown_date), daysRunning: daysRunning(started, now), copies: 1, headline: null, adText: title, active: true, platforms: ['TikTok'],
      paidBy: item.advertiser?.paid_by ?? item.advertiser?.paid_for_by ?? '', reach: item.ad.reach?.unique_users_seen ?? '',
      verification: app ? 'Play package matched' : 'Advertiser link; app match unverified',
      ...(app ? {} : { unverified: packageName ? `app match unverified: its download link names ${packageName}, not a picked app` : 'advertiser only; app match unverified' })
    });
  }
  const note = [
    `published ${dates.from} to ${dates.to} in the ${COUNTRIES.length} countries the API covers: ${searches.join('; ')}`,
    `${found.size} distinct ads, ${running.length} shown in the last ${ACTIVE_WITHIN_DAYS} days`,
    `download link filled on ${linked} of ${ads.length}; ${matched} matched a picked app, ${ads.length - matched} unverified`,
    ...(empty ? [`${empty} had no video, picture or text`] : []),
    ...(unread ? [`${unread} details not read (${detailError})`] : [])
  ].join('. ');
  return { ads, media, note };
}
