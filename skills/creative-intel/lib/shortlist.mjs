// The phase 1 Next step card: search words and shortlist as editable plain lines, and the reverse parse.
import { api, text, plain, queryAll } from './notion.mjs';
import { qualifies, floorLabel, MIN_INSTALLS } from './gplay.mjs';

export function cardSettings(words, picks) {
  return [`Search words: ${words.join(', ')}`, ...picks.map(p => `- ${p.id} | ${p.title} | ${p.studio} | ${p.why}`)].join('\n');
}

// Reads the card after the UA Manager edited it. Removing a line drops the app; editing the words or the reason
// is honoured. The same rules as the search apply again: 4-6 words, no duplicates, every app a known
// candidate that still meets the install floor `find` was run with and a recent update, and a reason on every line.
export function parseSettings(settings, candidates, now = new Date(), min = MIN_INSTALLS) {
  const lines = settings.split('\n').map(s => s.trim()).filter(Boolean);
  const words = lines.find(l => /^Search words:/i.test(l))?.replace(/^Search words:\s*/i, '').split(',').map(s => s.trim()).filter(Boolean) ?? [];
  if (words.length < 4 || words.length > 6) throw Error('The card needs 4-6 search words');
  const seen = new Set();
  const picks = lines.filter(l => l.startsWith('- ')).map(l => {
    const [id, , , ...why] = l.slice(2).split('|').map(s => s.trim());
    const app = candidates.find(c => c.id === id);
    if (!app) throw Error(`${id} is not a known candidate; ask the agent to run the search again with it`);
    if (seen.has(id)) throw Error(`${id} is listed twice`);
    seen.add(id);
    if (!qualifies(app, now, min)) throw Error(`${id} has under ${floorLabel(min)} installs or no update in 90 days`);
    if (!why.join('').trim()) throw Error(`${id} needs a one-line reason`);
    return { id, title: app.title, studio: app.studio, url: app.url, installs: app.installs, updated: app.updated, why: why.join(' | ').trim() };
  });
  if (!picks.length || picks.length > 15) throw Error('The card needs 1-15 apps');
  return { words, picks };
}

const rt = (content, extra = {}) => ({ type: 'text', text: { content: String(content).slice(0, 1900), ...(extra.link ? { link: { url: extra.link } } : {}) }, annotations: { bold: Boolean(extra.bold), code: Boolean(extra.code) } });
const block = (type, ...rich) => ({ object: 'block', type, [type]: { rich_text: rich } });
// Evidence sits inside its numbered item so Notion keeps counting 1, 2, 3; settingsFromBlocks reads top-level blocks only.
const withChildren = (item, children) => children.length ? { ...item, [item.type]: { ...item[item.type], children } } : item;
const callout = content => ({ object: 'block', type: 'callout', callout: { rich_text: [rt(content)], icon: { type: 'emoji', emoji: '✅' } } });

// The Next step's page body. The body is what the UA Manager reads and edits (delete a bullet or a numbered
// item to drop it, retype a reason); settingsFromBlocks turns it back into the settings lines that are approved.
export function shortlistBlocks(words, picks, rejected = []) {
  const blocks = [
    callout('Approving this lets phase 2 read the public Ad Library for the studios of these apps. Nothing is collected until you approve. To change anything, edit this page before approving: delete a search word or an app to drop it, or retype a reason.'),
    block('heading_2', rt('Search words')),
    ...words.map(w => block('bulleted_list_item', rt(w))),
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
  const max = lines.find(l => l.startsWith('Max ads per studio:'));
  const digest = lines.find(l => l.startsWith('Shortlist:'))?.slice(10).trim();
  return [
    callout('Approving this lets the agent read each studio\'s running video ads in the public Ad Library (logged out, all countries) and write one Notion row per ad with its MP4. Edit this page before approving: delete a studio to drop it, or retype the number under Cap.'),
    block('heading_2', rt('Cap')), block('paragraph', rt(max.split(':')[1].trim())),
    block('heading_2', rt('Studios')),
    ...lines.filter(l => l.startsWith('Studio:')).map(l => block('bulleted_list_item', rt(l.slice(7).trim()))),
    block('heading_2', rt('Shortlist fingerprint')), block('paragraph', rt(digest, { code: true }))
  ];
}

// The settings lines the page body stands for, or null when the page has no such body (an older card).
export function settingsFromBlocks(blocks) {
  const content = b => (b[b.type]?.rich_text ?? []).map(x => x.plain_text ?? x.text?.content ?? '').join('');
  let section = null; const out = []; let words = null; let any = false;
  for (const b of blocks) {
    const t = content(b);
    if (b.type === 'heading_2') { section = /^Search words/.test(t) ? 'words' : /^Shortlist \(/.test(t) ? 'apps' : /^Studios/.test(t) ? 'studios' : /^Cap/.test(t) ? 'cap' : /^Shortlist fingerprint/.test(t) ? 'digest' : null; if (section) any = true; if (section === 'words') words = []; continue; }
    if (section === 'words' && b.type === 'bulleted_list_item' && t.trim()) words.push(t.trim());
    else if (section === 'apps' && b.type === 'numbered_list_item') {
      const title = (b[b.type].rich_text[0]);
      const id = new URL(title.href ?? title.text?.link?.url ?? 'x:/').searchParams.get('id');
      const [head, ...rest] = t.split('\nWhy: ');
      const studio = head.slice(title.plain_text?.length ?? title.text.content.length).split(' · ')[1] ?? '';
      out.push(`- ${id} | ${title.plain_text ?? title.text.content} | ${studio.trim()} | ${rest.join('\nWhy: ').trim()}`);
    } else if (section === 'studios' && b.type === 'bulleted_list_item' && t.trim()) out.push(`Studio: ${t.trim()}`);
    else if (section === 'cap' && b.type === 'paragraph' && t.trim()) out.push(/^\d+$/.test(t.trim()) ? `Max ads per studio: ${t.trim()}` : t.trim());
    else if (section === 'digest' && b.type === 'paragraph' && t.trim()) out.push(`Shortlist: ${t.trim()}`);
  }
  if (!any) return null;
  return [...(words ? [`Search words: ${words.join(', ')}`] : []), ...out].join('\n');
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
