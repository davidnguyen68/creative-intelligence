// The phase 1 Next step card: search words and shortlist as editable plain lines, and the reverse parse.
import { api, text, plain, queryAll } from './notion.mjs';
import { qualifies, floorLabel, MIN_INSTALLS } from './gplay.mjs';

export function cardSettings(words, picks, min = MIN_INSTALLS) {
  return [`Search words: ${words.join(', ')}`, `Install floor: ${min}`, ...picks.map(p => `- ${p.id} | ${p.title} | ${p.studio} | ${p.why}`)].join('\n');
}

// Reads the card after the UA Manager edited it. Removing a line drops the app; editing the words or the reason
// is honoured. The same rules as the search apply again: 4-6 words, no duplicates, every app a known
// candidate that still meets the install floor `find` was run with, and a reason on every line.
export function parseSettings(settings, candidates, now = new Date(), min = MIN_INSTALLS) {
  const lines = settings.split('\n').map(s => s.trim()).filter(Boolean);
  const words = lines.find(l => /^Search words:/i.test(l))?.replace(/^Search words:\s*/i, '').split(',').map(s => s.trim()).filter(Boolean) ?? [];
  if (words.length < 4 || words.length > 6) throw Error('The card needs 4-6 search words');
  const floor = lines.find(l => /^Install floor:/i.test(l))?.replace(/^Install floor:\s*/i, '');
  if (!/^\d+$/.test(floor ?? '') || !Number.isSafeInteger(Number(floor))) throw Error('The card needs a non-negative whole-number install floor');
  min = Number(floor);
  const seen = new Set();
  const picks = lines.filter(l => l.startsWith('- ')).map(l => {
    const [id, , , ...why] = l.slice(2).split('|').map(s => s.trim());
    const app = candidates.find(c => c.id === id);
    if (!app) throw Error(`${id} is not a known candidate; ask the agent to run the search again with it`);
    if (seen.has(id)) throw Error(`${id} is listed twice`);
    seen.add(id);
    if (!qualifies(app, now, min)) throw Error(`${id} has under ${floorLabel(min)} installs or unread installs`);
    if (!why.join('').trim()) throw Error(`${id} needs a one-line reason`);
    return { id, title: app.title, studio: app.studio, url: app.url, installs: app.installs, updated: app.updated, why: why.join(' | ').trim() };
  });
  if (!picks.length || picks.length > 15) throw Error('The card needs 1-15 apps');
  return { words, picks, minInstalls: min };
}

const rt = (content, extra = {}) => ({ type: 'text', text: { content: String(content).slice(0, 1900), ...(extra.link ? { link: { url: extra.link } } : {}) }, annotations: { bold: Boolean(extra.bold), code: Boolean(extra.code) } });
const block = (type, ...rich) => ({ object: 'block', type, [type]: { rich_text: rich } });
// Evidence sits inside its numbered item so Notion keeps counting 1, 2, 3; settingsFromBlocks reads top-level blocks only.
const withChildren = (item, children) => children.length ? { ...item, [item.type]: { ...item[item.type], children } } : item;
const callout = content => ({ object: 'block', type: 'callout', callout: { rich_text: [rt(content)], icon: { type: 'emoji', emoji: '✅' } } });

// The Next step's page body. The body is what the UA Manager reads and edits (delete a bullet or a numbered
// item to drop it, retype a reason); settingsFromBlocks turns it back into the settings lines that are approved.
export function shortlistBlocks(words, picks, rejected = [], min = MIN_INSTALLS) {
  const blocks = [
    callout('Approving this lets phase 2 read the public Ad Library for the studios of these apps. Nothing is collected until you approve. To change anything, edit this page before approving: delete a search word or an app to drop it, or retype a reason.'),
    block('heading_2', rt('Search words')),
    ...words.map(w => block('bulleted_list_item', rt(w))),
    block('heading_2', rt('Install floor')), block('paragraph', rt(String(min))),
    block('heading_2', rt(`Shortlist (${picks.length} apps)`)),
    ...picks.map(p => withChildren(
      block('numbered_list_item', rt(p.title, { bold: true, link: p.url }), rt(` · ${p.studio} · ${p.installs} installs · updated ${p.updated ?? 'unknown'}\nWhy: `), rt(p.why)),
      [...(p.checks ? [block('paragraph', rt(`Mechanic check: ${p.checks}`))] : []),
        ...(p.screens ?? []).slice(0, 3).map(url => ({ object: 'block', type: 'image', image: { type: 'external', external: { url } } }))]))
  ];
  if (rejected.length) blocks.push(block('heading_2', rt(`Rejected after checking (${rejected.length})`)), ...rejected.map(r => block('bulleted_list_item', rt(r.title ?? r.id, { bold: true }), rt(`: ${r.why}`))));
  if (blocks.length > 100) throw Error('The page would hold over 100 blocks; shorten the shortlist or its screenshots');
  return blocks;
}

export function collectBlocks(settings) {
  const lines = settings.split('\n');
  const limits = lines.filter(l => /^(Video limit|Image limit|Text limit|Install floor):/.test(l));
  const analysisTop = lines.find(l => l.startsWith('Analysis top:'))?.slice(13).trim();
  const analysisDepth = lines.find(l => l.startsWith('Analysis depth:'))?.slice(15).trim();
  const standardTop = lines.find(l => l.startsWith('Standard top:'))?.slice(13).trim();
  const digest = lines.find(l => l.startsWith('Shortlist:'))?.slice(10).trim();
  const sources = lines.find(l => l.startsWith('Sources:'))?.slice(8).split(',').map(x => x.trim()).filter(Boolean) ?? [];
  const tiktok = Object.fromEntries(lines.filter(l => l.startsWith('TikTok ')).map(l => [l.slice(7, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  return [
    callout('Approving this lets the agent read the public sources listed below, logged out. The selected ads need a separate named approval before storage or analysis. Edit this page before approving: delete a source or studio, or change a format limit or filter.'),
    block('heading_2', rt('Format limits and install floor')), ...limits.map(line => block('paragraph', rt(line))),
    block('heading_2', rt('Analysis top')), block('paragraph', rt(analysisTop)),
    block('heading_2', rt('Analysis depth')), block('paragraph', rt(analysisDepth)),
    block('heading_2', rt('Standard top')), block('paragraph', rt(standardTop)),
    block('heading_2', rt('Sources')), ...sources.map(name => block('bulleted_list_item', rt(name))),
    ...(tiktok.region ? [block('heading_2', rt('TikTok filters')),
      ...[['Industry', tiktok.industry ?? 'all industries'], ['Region', tiktok.region], ['Period', tiktok.period], ['Max', tiktok.max], ['Keep', tiktok.keep]].map(([k, v]) => block('paragraph', rt(`${k}: ${v}`)))] : []),
    block('heading_2', rt('Studios')),
    ...lines.filter(l => l.startsWith('Studio:')).map(l => block('bulleted_list_item', rt(l.slice(7).trim()))),
    block('heading_2', rt('Shortlist fingerprint')), block('paragraph', rt(digest, { code: true }))
  ];
}

// The settings lines the page body stands for, or null when the page has no such body (an older card).
export function settingsFromBlocks(blocks) {
  const content = b => (b[b.type]?.rich_text ?? []).map(x => x.plain_text ?? x.text?.content ?? '').join('');
  let section = null; const out = []; let words = null; let any = false; let sources = null;
  for (const b of blocks) {
    const t = content(b);
    if (b.type === 'heading_2') { section = /^Search words/.test(t) ? 'words' : /^Shortlist \(/.test(t) ? 'apps' : /^Studios/.test(t) ? 'studios' : /^Format limits and install floor/.test(t) ? 'limits' : /^Install floor$/.test(t) ? 'floor' : /^Analysis top/.test(t) ? 'analysis' : /^Analysis depth/.test(t) ? 'depth' : /^Standard top/.test(t) ? 'standard' : /^Sources/.test(t) ? 'sources' : /^TikTok filters/.test(t) ? 'tiktok' : /^Shortlist fingerprint/.test(t) ? 'digest' : null; if (section) any = true; if (section === 'words') words = []; if (section === 'sources') sources = []; continue; }
    if (section === 'words' && b.type === 'bulleted_list_item' && t.trim()) words.push(t.trim());
    else if (section === 'apps' && b.type === 'numbered_list_item') {
      const title = (b[b.type].rich_text[0]);
      const id = new URL(title.href ?? title.text?.link?.url ?? 'x:/').searchParams.get('id');
      const [head, ...rest] = t.split('\nWhy: ');
      const studio = head.slice(title.plain_text?.length ?? title.text.content.length).split(' · ')[1] ?? '';
      out.push(`- ${id} | ${title.plain_text ?? title.text.content} | ${studio.trim()} | ${rest.join('\nWhy: ').trim()}`);
    } else if (section === 'studios' && b.type === 'bulleted_list_item' && t.trim()) out.push(`Studio: ${t.trim()}`);
    else if (section === 'limits' && b.type === 'paragraph' && t.trim()) out.push(t.trim());
    else if (section === 'floor' && b.type === 'paragraph' && t.trim()) out.push(`Install floor: ${t.trim()}`);
    else if (section === 'analysis' && b.type === 'paragraph' && t.trim()) out.push(`Analysis top: ${t.trim()}`);
    else if (section === 'depth' && b.type === 'paragraph' && t.trim()) out.push(`Analysis depth: ${t.trim()}`);
    else if (section === 'standard' && b.type === 'paragraph' && t.trim()) out.push(`Standard top: ${t.trim()}`);
    else if (section === 'digest' && b.type === 'paragraph' && t.trim()) out.push(`Shortlist: ${t.trim()}`);
    else if (section === 'sources' && b.type === 'bulleted_list_item' && t.trim()) sources.push(t.trim());
    else if (section === 'tiktok' && b.type === 'paragraph' && t.trim()) {
      const [, key, value] = t.trim().match(/^(Industry|Region|Period|Max|Keep):\s*(.*)$/) ?? [];
      if (key && !(key === 'Industry' && /^all industries$/i.test(value))) out.push(`TikTok ${key.toLowerCase()}: ${value}`);
      else if (!key) out.push(t.trim());
    }
  }
  if (!any) return null;
  return [...(words ? [`Search words: ${words.join(', ')}`] : []), ...(sources ? [`Sources: ${sources.join(', ')}`] : []), ...out].join('\n');
}

export async function writeApps(dataSourceId, picks) {
  const known = new Map((await queryAll(dataSourceId)).map(p => [plain(p.properties.Package), p.id]));
  const ids = new Map();
  for (const app of picks) {
    const properties = {
      Name: { title: text(app.title) }, Package: { rich_text: text(app.id) }, Studio: { rich_text: text(app.studio) },
      'Play link': { url: app.url }, Installs: { rich_text: text(app.installs) }, 'Last updated': { date: app.updated ? { start: app.updated } : null },
      Why: { rich_text: text(app.why) }, Status: { select: { name: 'Approved' } }
    };
    const page = known.has(app.id)
      ? await api(`pages/${known.get(app.id)}`, 'PATCH', { properties })
      : await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    ids.set(app.id, page.id);
  }
  return ids;
}
