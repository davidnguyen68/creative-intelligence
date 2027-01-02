// CRI-63: the same text-only model feeds the manual export and the connector preview.
export const COLUMNS = ['Library ID', 'Ad Library link', 'Competitor app', 'Copies', 'Days running', 'EU reach', 'Headline', 'Last seen', 'Length', 'Notes', 'Package', 'Page', 'Platforms', 'Start date', 'Status', 'Studio', 'Source', 'Format', 'Ad text', 'Verification', 'Local save outcome', 'Selection rank'];
export const OMITTED = ['Poster', 'Video', 'Video link', 'MP4 error', 'MP4 not attached', 'On video home', 'Send to analysis'];

const text = value => String(value ?? '').replace(/https?:\/\/\S+/gi, '[link omitted]').replace(/(?:\/[\w.~-]+){2,}/g, '[path omitted]').replace(/\b(?:token|password|secret|api[_ -]?key)\s*[:=]\s*\S+/gi, '[credential omitted]').replace(/<[^>]*>/g, '').replace(/@(?=\w)/g, '@\u200b').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
const publicLink = value => {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || !['www.facebook.com', 'adstransparency.google.com', 'library.tiktok.com'].includes(u.hostname)) return '';
    if (u.hostname === 'www.facebook.com' && u.pathname !== '/ads/library/') return '';
    if (u.hostname === 'adstransparency.google.com' && !/^\/advertiser\/[^/]+\/creative\/[^/]+\/?$/.test(u.pathname)) return '';
    if (u.hostname === 'library.tiktok.com' && (u.pathname !== '/ads/detail/' || !/^\d+$/.test(u.searchParams.get('ad_id') ?? ''))) return '';
    u.hash = '';
    if (u.hostname === 'library.tiktok.com') { const id = u.searchParams.get('ad_id'); u.search = ''; u.searchParams.set('ad_id', id); }
    else if (u.hostname === 'www.facebook.com') { const id = u.searchParams.get('id'); if (!/^\d+$/.test(id ?? '')) return ''; u.search = ''; u.searchParams.set('id', id); }
    else u.search = '';
    return u.href;
  } catch { return ''; }
};
const md = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/([`*_{}\[\]()#+.!|>~-])/g, '\\$1').replace(/\r?\n/g, ' ');
const numeric = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : '';
const duration = value => { const m = typeof value === 'string' && /^(\d+):(\d{2})$/.exec(value); return m && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : numeric(value); };
const date = value => { if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''; const d = new Date(`${value}T00:00:00Z`); return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value ? value : ''; };

export function exportModel(run, ads) {
  const rank = {};
  const rows = ads.map(ad => {
    const format = text(ad.format);
    rank[format] = (rank[format] ?? 0) + 1;
    const missing = [];
    const fields = { 'EU reach': numeric(ad.euReach), 'Last seen': date(ad.lastShown), Length: duration(ad.duration ?? ad.length), Platforms: text(Array.isArray(ad.platforms) ? ad.platforms.join(', ') : ad.platforms) };
    for (const [key, value] of Object.entries(fields)) if (value === '') missing.push(`${key} unavailable`);
    const row = {
      'Library ID': text(ad.libraryId), 'Ad Library link': publicLink(ad.adLibraryLink), 'Competitor app': text(ad.competitorApp), Copies: numeric(ad.copies), 'Days running': numeric(ad.daysRunning), ...fields,
      Headline: text(ad.headline), Notes: missing.join('; '), Package: text(ad.packageName), Page: text(ad.pageName), 'Start date': date(ad.started), Status: ad.active === true ? 'Active' : text(ad.adStatus), Studio: text(ad.studio), Source: text(ad.source), Format: format, 'Ad text': text(ad.adText), Verification: ad.source === 'Google' ? 'Advertiser link; app match unverified' : text(ad.verification || 'Source match recorded'), 'Local save outcome': text([ad.status, ad.reason].filter(Boolean).join(': ')), 'Selection rank': rank[format]
    };
    for (const key of COLUMNS) if (row[key] === '' && !['Notes', 'Ad Library link'].includes(key)) missing.push(`${key} unavailable`);
    row.Notes = [...new Set(missing)].join('; ');
    if (!row['Ad Library link']) row.Notes += '; Public ad link unavailable or refused';
    return Object.fromEntries(COLUMNS.map(key => [key, row[key] ?? '']));
  }).sort ( (a, b) => (b['Start date'] || '').localeCompare(a['Start date'] || '') );
  const lines = [`# Research: ${md(text(run.app))}`, '', `Run: ${md(text(run.created || 'unavailable'))}`, `Features: ${md(text(run.features))}`, `Keywords: ${(run.words ?? []).map(x => md(text(x))).join(', ')}`, `Sources: ${(run.sources ?? []).map(x => md(text(x))).join(', ')}`, `Install floor: ${numeric(run.minInstalls)}`, `Comparable-app maximum: ${run.maxApps ?? 'unlimited'}`, `Selected: ${(run.picks ?? []).length}; eligible: ${(run.picks ?? []).filter(a => a.floor === 'passed').length}${run.maxApps != null && (run.picks ?? []).filter(a => a.floor === 'passed').length < run.maxApps ? '; below the maximum; no weak matches added' : ''}`,  `Format limits: ${Object.entries(run.limits ?? {}).map(([k, v]) => `${md(text(k))} ${numeric(v)}`).join(', ')}`, '', '## Selection rules', 'Apps match features and meet the install floor; unread installs are excluded. Only running ads qualify. Formats have separate limits. Distinct creatives are kept once, longest-running copy first, with copies counted. Within each format, longest-running then most copies rank first. No ad cap per app. Days running does not measure performance.', '', '## Comparable apps and skips', ...((run.picks ?? []).map(a => `- ${md(text(a.title))}: ${md(text(a.why))}; ${md(text(a.floor || 'not checked'))}; installs ${md(text(a.installs || 'unavailable'))}${a.installsError ? `; ${md(text(a.installsError))}` : ''}`)), ...((run.skips ?? []).map(a => `- ${md(text(a.title))}: skipped; ${md(text(a.why))}`)), '', '## Format results', ...Object.entries(run.formatsResult ?? {}).map(([k, v]) => `- ${md(text(k))}: ${numeric(v.kept)} kept of ${numeric(v.limit)}; ${numeric(v.matched)} matched, ${numeric(v.duplicates)} duplicates, ${numeric(v.failed)} failed`), '', '## Sources and gaps', ...Object.entries(run.sourcesResult ?? {}).map(([k, v]) => `- ${md(text(k))}: ${md(text(v))}`), '', `## Ads (${rows.length})`, ...rows.map(row => `- ${COLUMNS.map(k => `${k}: ${md(row[k] === '' ? 'unavailable' : row[k])}`).join(' | ')}`), ''];
  return { columns: COLUMNS, rows, summary: lines.join('\n') };
}

const csvCell = value => {
  let s = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export const toCsv = model => [model.columns, ...model.rows.map(row => model.columns.map(column => row[column]))].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
