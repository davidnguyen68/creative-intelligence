// The phase 1 Next step card: search words and shortlist as editable plain lines, and the reverse parse.
import { api, text, plain, queryAll } from './notion.mjs';
import { qualifies } from './gplay.mjs';

export function cardSettings(words, picks) {
  return [`Search words: ${words.join(', ')}`, ...picks.map(p => `- ${p.id} | ${p.title} | ${p.studio} | ${p.why}`)].join('\n');
}

// Reads the card after the UA Manager edited it. Removing a line drops the app; editing the words or the reason
// is honoured. The same rules as the search apply again: 4-6 words, no duplicates, every app a known
// candidate that still has 1M+ installs and a recent update, and a reason on every line.
export function parseSettings(settings, candidates, now = new Date()) {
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
    if (!qualifies(app, now)) throw Error(`${id} has under 1M installs or no update in 90 days`);
    if (!why.join('').trim()) throw Error(`${id} needs a one-line reason`);
    return { id, title: app.title, studio: app.studio, url: app.url, installs: app.installs, updated: app.updated, why: why.join(' | ').trim() };
  });
  if (!picks.length || picks.length > 15) throw Error('The card needs 1-15 apps');
  return { words, picks };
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
