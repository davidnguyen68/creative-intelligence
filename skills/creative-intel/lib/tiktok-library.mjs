// TikTok Ad Library through TikTok's official Commercial Content API, the only route TikTok allows a program.
// library.tiktok.com pages are never read and no challenge is ever solved. This is not lib/tiktok.mjs, which reads
// Creative Center Top Ads, a different source.
import { execFileSync } from 'node:child_process';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { daysRunning } from './ads.mjs';

const API = 'https://open.tiktokapis.com/v2';
// The codes TikTok's query accepts. Its Supported Countries page also lists BR, which the query refuses, as it does TR.
export const COUNTRIES = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'IS', 'LI', 'GB', 'CH'];
export const MAX_SEARCH_TERM = 50;
const ACTIVE_WITHIN_DAYS = 7;
const QUERY_FIELDS = 'ad.id,ad.first_shown_date,ad.last_shown_date,ad.status,ad.videos,ad.image_urls,ad.reach,advertiser.business_id,advertiser.business_name,advertiser.paid_for_by';
const DETAIL_FIELDS = 'ad.id,ad.download_url,ad.videos,ad.image_urls';
// Asked apart from the rest: TikTok has answered HTTP 500 to a request naming ad.title.
const TITLE_FIELDS = 'ad.id,ad.title';
const RATE_LIMIT_RETRIES = 6;
// Later result pages often answer HTTP 500: a live search needed six tries for one page.
const SEARCH_RETRIES = 10;
// Single-ad lookups fail the same way: live ones answered by the fourth try, and some not within three.
const LOOKUP_RETRIES = 5;
const serverBackoff = attempt => Math.min(2000 * 2 ** attempt, 30_000);
const MAX_TITLE_FAILURES = 5;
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
  // Error text reaches saved summaries, and TikTok's own words are part of it.
  // Longest first, so hiding one value never leaves part of another behind.
  const redact = text => [key, secret, token].filter(Boolean).sort((a, b) => b.length - a.length).reduce((out, value) => out.split(value).join('[hidden]').split(encodeURIComponent(value)).join('[hidden]'), text);
  // `sourceWide`: TikTok refuses the key or any further request, so no other search or ad can succeed either.
  const failure = (message, sourceWide) => Object.assign(Error(redact(message)), { sourceWide });
  async function send(url, options, serverRetries) {
    for (let attempt = 0; ; attempt++) {
      let response;
      try { response = await fetchImpl(url, { ...options, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000) }); }
      catch (error) {
        if (attempt >= serverRetries) throw failure(String(error?.message ?? error), false);
        await sleep(serverBackoff(attempt));
        continue;
      }
      if (attempt < (response.status === 429 ? RATE_LIMIT_RETRIES : response.status >= 500 ? serverRetries : 0)) {
        const asked = Number(response.headers.get('retry-after'));
        await sleep(asked > 0 ? asked * 1000 : response.status === 429 ? 2000 * 2 ** attempt : serverBackoff(attempt));
        continue;
      }
      let body = null;
      try { body = parseAnswer(await response.text()); } catch { /* reported by status below */ }
      return { response, body };
    }
  }
  async function authorize() {
    if (token && Date.now() < expires) return token;
    try {
      const { response, body } = await send(`${API}/oauth/token/`, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_key: key, client_secret: secret, grant_type: 'client_credentials' }).toString() }, 4);
      if (!response.ok || !body?.access_token) throw Error(`TikTok refused the key: ${body?.error ?? `HTTP ${response.status}`}${body?.error_description ? ` (${body.error_description})` : ''}`);
      token = body.access_token;
      expires = Date.now() + (Number(body.expires_in ?? 7200) - 60) * 1000;
      return token;
    } catch (error) { throw failure(error.message, true); }
  }
  async function ask(path, fields, payload, serverRetries) {
    const bearer = await authorize();
    const { response, body } = await send(`${API}/research/adlib/ad/${path}/?fields=${fields}`, { headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: payload }, serverRetries);
    const code = body?.error?.code;
    if (!response.ok || !body?.data || (code && code !== 'ok')) throw failure(`TikTok ${path} failed: HTTP ${response.status}${code ? ` ${code}` : ''}${body?.error?.message ? ` (${body.error.message})` : ''}`, [401, 403, 429].includes(response.status));
    return body.data;
  }
  const oneAd = (id, fields, serverRetries) => {
    if (!/^\d{8,25}$/.test(id)) throw failure(`Not a TikTok ad ID: ${String(id).slice(0, 40)}`, false);
    return ask('detail', fields, `{"ad_id":${id}}`, serverRetries);
  };
  return {
    query: body => ask('query', QUERY_FIELDS, JSON.stringify(body), SEARCH_RETRIES),
    detail: id => oneAd(id, DETAIL_FIELDS, LOOKUP_RETRIES),
    title: id => oneAd(id, TITLE_FIELDS, LOOKUP_RETRIES)
  };
}

const compact = date => date.replaceAll('-', '');
const day = value => { const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(value ?? '')); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const videoUrls = ad => (ad?.videos ?? ad?.ad_videos ?? []).map(v => v?.url).filter(Boolean);
const imageUrls = ad => (ad?.image_urls ?? []).filter(Boolean);
export const adPage = id => `https://library.tiktok.com/ads/detail/?ad_id=${id}`;

export function playPackage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'play.google.com' && u.pathname === '/store/apps/details' ? u.searchParams.get('id') : null;
  } catch { return null; }
}

export async function searchAds(api, word, dates, onPage = async () => {}) {
  const found = new Map(); const asked = new Set(); let pages = 0; let searchId;
  const query = { filters: { ad_published_date_range: { min: compact(dates.from), max: compact(dates.to) }, country_code_list: COUNTRIES }, search_term: word, max_count: 10 };
  try {
    for (;;) {
      const data = await api.query(searchId ? { ...query, search_id: searchId } : query);
      const more = String(data.has_more);
      const rows = data.ads ?? (more === 'false' ? [] : null);
      if (!Array.isArray(rows) || (more !== 'true' && more !== 'false')) throw Error('TikTok answered a page without its ads or has_more');
      pages++;
      const before = found.size;
      for (const item of rows) if (item?.ad?.id) found.set(String(item.ad.id), item);
      const refusal = await onPage(rows);
      if (more === 'false') return { found, pages, incomplete: null };
      if (refusal) throw Object.assign(Error(refusal), { sourceWide: true });
      // The same search_id may name the next page: only a repeated one that brought no new ad ends the search.
      if (!data.search_id || (asked.has(data.search_id) && found.size === before)) throw Error('TikTok reported more results but no further page could be reached');
      searchId = data.search_id;
      asked.add(searchId);
    }
  } catch (error) {
    return { found, pages, incomplete: error.message.split('\n')[0], refused: Boolean(error.sourceWide) };
  }
}

// `onAd(ad, mediaLinks)` is awaited as soon as an ad's links arrive: they expire.
export async function collectTikTok({ key, secret, words, dates, apps, now = new Date(), onAd = async () => {}, ...options }) {
  const api = tiktokApi({ key, secret }, options);
  const seen = new Set(); const ads = [];
  let running = 0; let linked = 0; let matched = 0; let empty = 0; let unread = 0; let uncaptioned = 0; let titlesFailed = 0;
  let detailError = ''; let titleError = ''; let refusal = '';

  async function take(item) {
    const id = String(item?.ad?.id ?? '');
    if (!id || seen.has(id)) return;
    seen.add(id);
    const started = day(item.ad.first_shown_date); const last = day(item.ad.last_shown_date);
    if (!started || !last || item.ad.status === 'inactive' || daysRunning(last, now) > ACTIVE_WITHIN_DAYS) return;
    running++;
    let detail = null; let title = null;
    if (!refusal) {
      try { detail = (await api.detail(id)).ad ?? {}; }
      catch (error) { detailError = error.message.split('\n')[0]; if (error.sourceWide) refusal = detailError; }
    }
    // Captions TikTok keeps failing on are left unread; the package match is still asked for every ad.
    if (!refusal && titlesFailed < MAX_TITLE_FAILURES) {
      try { title = String((await api.title(id)).ad?.title ?? '').trim(); titlesFailed = 0; }
      catch (error) { titlesFailed++; titleError = error.message.split('\n')[0]; if (error.sourceWide) refusal = titleError; }
    }
    if (!detail) unread++;
    if (title === null) uncaptioned++;
    const videos = videoUrls(detail).length ? videoUrls(detail) : videoUrls(item.ad);
    const images = imageUrls(detail).length ? imageUrls(detail) : imageUrls(item.ad);
    // Without video or picture only text is left: an unread caption does not make the ad empty.
    const format = videos.length ? 'video' : images.length ? 'image' : title === '' ? null : 'text';
    if (!format) { empty++; return; }
    if (detail?.download_url) linked++;
    const packageName = playPackage(detail?.download_url);
    const app = apps.find(a => a.id === packageName);
    if (app) matched++;
    const advertiser = item.advertiser?.business_name || 'Advertiser not named by TikTok';
    const libraryId = `tiktok-${id}`;
    const ad = {
      source: 'TikTok', format, libraryId, adLibraryLink: adPage(id), studio: app?.studio ?? advertiser, pageName: advertiser, competitorApp: app?.title ?? null, packageName: app?.id ?? '',
      started, lastShown: last, daysRunning: daysRunning(started, now), copies: 1, headline: null, adText: title, active: true, platforms: ['TikTok'],
      paidBy: item.advertiser?.paid_by ?? item.advertiser?.paid_for_by ?? '', reach: item.ad.reach?.unique_users_seen ?? '',
      verification: app ? 'Play package matched' : 'Advertiser link; app match unverified',
      ...(app ? {} : { unverified: packageName ? `app match unverified: its download link names ${packageName}, not a picked app` : detail ? 'advertiser only; app match unverified' : 'its details were not read; app match unverified' }),
      ...(title === null ? { textUnread: true } : {})
    };
    ads.push(ad);
    await onAd(ad, format === 'video' ? videos : images);
  }

  const searches = []; let answered = false;
  for (const word of words) {
    if (refusal) { searches.push(`'${word}' not searched`); continue; }
    const { found, pages, incomplete, refused } = await searchAds(api, word, dates, async rows => { for (const item of rows) await take(item); return refusal; });
    if (refused) refusal = incomplete;
    if (pages) answered = true;
    searches.push(pages ? `'${word}' ${found.size} ads in ${pages} ${pages === 1 ? 'page' : 'pages'}${incomplete ? `, INCOMPLETE (${incomplete})` : ', all pages read'}` : `'${word}' failed (${incomplete})`);
  }
  if (!answered) throw Error(refusal || searches.join('; '));
  const note = [
    `published ${dates.from} to ${dates.to} in the ${COUNTRIES.length} countries TikTok's API accepts (Brazil and Türkiye are not covered): ${searches.join('; ')}`,
    `${seen.size} distinct ads, ${running} shown in the last ${ACTIVE_WITHIN_DAYS} days`,
    `download link filled on ${linked} of ${ads.length}; ${matched} matched a picked app, ${ads.length - matched} unverified`,
    ...(empty ? [`${empty} had no video, picture or text`] : []),
    ...(unread ? [`${unread} details not read (${detailError || refusal})`] : []),
    ...(uncaptioned ? [`${uncaptioned} ad texts not read (${titleError || refusal})`] : [])
  ].join('. ');
  return { ads, note };
}
