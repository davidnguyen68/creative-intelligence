// Pure helpers for Ad Library ads: no browser, no Notion.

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

// An ad's store link is a Play package id, or an App Store id on iOS ads.
export function matchApp(storeLinks, apps) {
  for (const link of storeLinks) {
    for (const app of apps) {
      if (new RegExp(`[?&]id=${escapeRe(app.id)}(?:&|$)`).test(link)) return { app, link };
      if (app.appleId && new RegExp(`/id${app.appleId}(?:\\b|$)`).test(link)) return { app, link };
    }
  }
  return null;
}
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Longest-running first, then the most copies: a creative that survives and is duplicated is a working one.
export function rankAds(ads) {
  return [...ads].sort((a, b) => (b.daysRunning ?? -1) - (a.daysRunning ?? -1) || (b.copies ?? 0) - (a.copies ?? 0));
}

export function topForAnalysis(ads, count = 10) {
  return new Set(rankAds(ads).slice(0, count).map(a => a.libraryId));
}
