// Google Play parsing and the Phase 1 filter: pure functions over page text.

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

export function parseInstalls(text) {
  const m = String(text ?? '').match(/^([\d,.]+)\s*([KMB])?\+?$/i);
  if (!m) return null;
  return Math.round(Number(m[1].replace(/,/g, '')) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2]?.toUpperCase()] ?? 1));
}

// Play prints "Oct 29, 2026"; returns an ISO date.
export function parseUpdated(text) {
  const m = String(text ?? '').match(/([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})/);
  if (!m || !(m[1] in MONTHS)) return null;
  return new Date(Date.UTC(Number(m[3]), MONTHS[m[1]], Number(m[2]))).toISOString().slice(0, 10);
}

export function readDetail(pageText) {
  return {
    installs: pageText.match(/([\d,.]+[KMB]?\+)\s*\n\s*Downloads/i)?.[1] ?? null,
    updated: parseUpdated(pageText.match(/Updated on\s*\n?\s*([^\n]+)/i)?.[1]),
    description: pageText.split(/About this (?:game|app)/)[1]?.split(/Updated on/)[0]?.replace(/^\s*arrow_forward\s*/, '').trim() ?? ''
  };
}

export const MIN_INSTALLS = 1_000_000;
export const floorLabel = min => min >= 1e6 ? `${min / 1e6}M` : `${min / 1e3}K`;
export const MAX_AGE_DAYS = 90;

// An app is kept only when both facts were read: an unread fact is never assumed to pass.
export function qualifies(app, now = new Date(), min = MIN_INSTALLS) {
  const installs = parseInstalls(app.installs);
  if (installs === null || installs < min || !app.updated) return false;
  return (now - new Date(`${app.updated}T00:00:00Z`)) / 864e5 <= MAX_AGE_DAYS;
}

// 10-15 is the target; fewer are allowed because only the apps that truly share the mechanic at the install floor
// belong on it (a short, true shortlist beats one padded with another mechanic).
export function checkPicks(picks, candidates, now = new Date(), min = MIN_INSTALLS) {
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 15) throw Error('Choose 1-15 apps.');
  const seen = new Set();
  return picks.map(({ id, why }) => {
    const app = candidates.find(c => c.id === id);
    if (!app || seen.has(id)) throw Error(`Unknown or duplicate app: ${id}`);
    if (!app.studio || !app.url) throw Error(`Missing studio or Play link: ${id}`);
    if (!qualifies(app, now, min)) throw Error(`Below ${floorLabel(min)} installs or not updated in 90 days: ${id}`);
    if (!why?.trim()) throw Error(`One line why is required: ${id}`);
    seen.add(id);
    return { id: app.id, title: app.title, studio: app.studio, url: app.url, installs: app.installs, updated: app.updated, why: why.trim() };
  });
}

// Detail pages are read for both sources: half the budget for apps the search words found, half for apps only
// the Similar games lists revealed, each pool ordered by how many seeds or words agree. Unused budget in one
// pool goes to the other. Returns the apps to read; the rest are reported as not examined.
export function chooseDetailReads(candidates, budget) {
  const found = candidates.filter(c => c.foundBy.length).sort((a, b) => b.foundBy.length - a.foundBy.length);
  const similar = candidates.filter(c => !c.foundBy.length).sort((a, b) => b.similarTo.length - a.similarTo.length);
  const half = Math.floor(budget / 2);
  const takeFound = Math.min(found.length, Math.max(half, budget - similar.length));
  const takeSimilar = Math.min(similar.length, budget - takeFound);
  return [...found.slice(0, takeFound), ...similar.slice(0, takeSimilar)];
}
