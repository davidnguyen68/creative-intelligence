// Pure helpers for Ad Library ads: no browser, no Notion.
import { sourceOfKey } from './media.mjs';
import { youtubeIds, youtubeUrl } from './winners.mjs';

// The Library shows platforms only as icons. These SVG path prefixes were matched to the
// names Meta shows on hover; an icon not listed here is reported as "Other".
const PLATFORM_ICONS = {
  'M12 6.022C12 2.6': 'Facebook',
  'M6 3.227a2.773 2': 'Instagram',
  'M6.006.06c1.72 0': 'Threads',
  'M6 0c3.17 0 5.74': 'Audience Network',
  'M6 0C2.706 0 0 2': 'Messenger',
  'M4.28 2.92a.523.': 'WhatsApp'
};
export function platformName(pathPrefix) {
  return PLATFORM_ICONS[pathPrefix.slice(0, 16)] ?? 'Other';
}

const plainName = name => String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const DAY = 864e5;

export function parseStarted(text) {
  const date = text ? new Date(`${text} UTC`) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

export function daysRunning(started, now) {
  if (!started) return null;
  return Math.max(0, Math.floor((now - new Date(`${started}T00:00:00Z`)) / DAY));
}

// The Library lists reach for ads shown in the EU only, inside the ad details; absent otherwise.
export function parseEuReach(detailText) {
  const m = detailText.match(/(?:EU\s+)?(?:total\s+)?reach\s*[:\n ]\s*([\d,.]+)\s*([KkMm])?/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * ({ k: 1e3, m: 1e6 }[m[2]?.toLowerCase()] ?? 1));
}

// An ad's store link is a Play details page with the package id, or an App Store page with the numeric id.
// Hosts and paths are parsed, so an unrelated site carrying the same id in its query never matches.
export function storeTarget(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  // Meta's own redirector wraps advertisers' links as http://play.google.com/..., so plain http counts for a store host.
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.hostname === 'play.google.com' && u.pathname === '/store/apps/details') return { store: 'play', id: u.searchParams.get('id') };
  if (u.hostname === 'apps.apple.com' || u.hostname === 'itunes.apple.com') { const m = u.pathname.match(/\/id(\d+)(?:\/|$)/); if (m) return { store: 'apple', id: m[1] }; }
  return null;
}

export function matchApp(storeLinks, apps) {
  for (const link of storeLinks) {
    const target = storeTarget(link);
    if (!target) continue;
    for (const app of apps) {
      if (target.store === 'play' && target.id === app.id) return { app, link };
      if (target.store === 'apple' && app.appleId && target.id === String(app.appleId)) return { app, link };
    }
  }
  return null;
}

// Meta may show a wall at any point of a run, with ads still visible behind it. Called with the page address
// and text after every scroll and detail read. Ordinary page text such as the "Log in" button does not match.
export function detectWall(url, text) {
  if (/checkpoint|captcha/i.test(url) || /\/login(?:\/|\?|$)/i.test(url)) return 'Meta showed a login wall or checkpoint';
  if (/security check|confirm (?:your identity|you are human)|checkpoint|captcha/i.test(text)) return 'Meta showed a checkpoint or captcha';
  if (/log in to continue|you must log in/i.test(text)) return 'Meta showed a login wall';
  return null;
}

// Longest-running first, then the most copies: a creative that survives and is duplicated is a working one.
export function rankAds(ads) {
  return [...ads].sort((a, b) => (b.daysRunning ?? -1) - (a.daysRunning ?? -1) || (b.copies ?? 0) - (a.copies ?? 0));
}

export const STUDIO_CAP = 3;

// How reav can read an ad's video: the MP4 Notion keeps, or, for a Google Transparency ad, its public YouTube link
// (the same page winners-fetch hands to reav). `mp4` is the Notion file link, or true where only its presence matters.
// Anything else has no readable video: it is never ticked and never proposed.
export function videoSource({ libraryId, mp4, videoLink }) {
  if (mp4) return { kind: 'mp4', url: mp4 === true ? null : mp4 };
  const id = sourceOfKey(libraryId) === 'google' ? youtubeIds(videoLink)[0] : null;
  return id ? { kind: 'youtube', url: youtubeUrl(id) } : null;
}

// The default tick: the longest-running ads that can be analysed, at most `perStudio` from one studio so a single
// studio's many copies cannot take all ten. An ad without a studio name is not capped.
export function topForAnalysis(ads, count = 10, perStudio = STUDIO_CAP) {
  const taken = new Map(); const picked = [];
  for (const ad of rankAds(ads)) {
    if (picked.length >= count) break;
    if (ad.analysable === false) continue;
    const studio = plainName(ad.studio);
    if (studio && (taken.get(studio) ?? 0) >= perStudio) continue;
    if (studio) taken.set(studio, (taken.get(studio) ?? 0) + 1);
    picked.push(ad.libraryId);
  }
  return new Set(picked);
}

// The names the Source column and the approved card use for each library.
export const SOURCE_NAMES = { meta: 'Meta Ad Library', tiktok: 'TikTok Creative Center', google: 'Google Ads Transparency Center' };

// Meta's ads carry no source field, so an ad without one is Meta's.
export const adSource = ad => ad.source ?? 'meta';


// TikTok's Creative Center shows a brand name but no store link, so a brand is tied to a shortlisted app only when its
// name is exactly the app's Play title or short title. Anything looser would pass off an unrelated game's ad as a
// competitor's.
export function matchBrand(brand, apps, shortName) {
  const wanted = plainName(brand);
  if (!wanted) return null;
  return apps.find(app => [app.title, shortName(app.title)].some(name => plainName(name) === wanted)) ?? null;
}
