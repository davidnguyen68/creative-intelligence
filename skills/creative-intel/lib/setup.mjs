// Creates an app's Notion hub: Next steps, Competitor apps and Competitor ads, with the sorted views.
import { api, text, queryAll, plain } from './notion.mjs';
import { TEARDOWN_PROPERTIES } from './teardown.mjs';
import { SOURCE_NAMES } from './ads.mjs';
import { PARENT_TITLE } from './key.mjs';

const select = names => ({ select: { options: names.map(name => ({ name })) } });

export const NEXT_STEPS = { Name: { title: {} }, App: { rich_text: {} }, Status: select(['Pending', 'Approved', 'Edit', 'Running', 'Done', 'Failed']), Action: { rich_text: {} }, Settings: { rich_text: {} }, Approver: { people: {} }, Result: { rich_text: {} } };

export const APPS = {
  Name: { title: {} }, Package: { rich_text: {} }, Studio: { rich_text: {} }, 'Play link': { url: {} },
  Installs: { rich_text: {} }, 'Last updated': { date: {} }, Why: { rich_text: {} }, Status: select(['Shortlisted', 'Approved', 'Removed'])
};

// Columns added after the first release; setup adds them to a board made before, which never loses a column or a row.
export const SOURCE_COLUMNS = {
  Source: select(Object.values(SOURCE_NAMES)),
  Likes: { number: {} }, 'CTR top %': { number: {} }, Budget: select(['Low', 'Medium', 'High']),
  Format: select(['Video', 'Image + text', 'Text only']), 'Ad text': { rich_text: {} }, Images: { files: {} }, 'Images error': { rich_text: {} }
};

export const adsSchema = appsDataSourceId => ({
  'Library ID': { title: {} },
  'Competitor app': { relation: { data_source_id: appsDataSourceId, type: 'single_property', single_property: {} } },
  Studio: { rich_text: {} }, Package: { rich_text: {} },
  'Ad Library link': { url: {} }, 'Video link': { url: {} }, Video: { files: {} }, Poster: { files: {} },
  'Start date': { date: {} }, 'Last seen': { date: {} }, 'Days running': { number: {} }, Copies: { number: {} },
  Platforms: { multi_select: { options: ['Facebook', 'Instagram', 'Threads', 'Audience Network', 'Messenger', 'WhatsApp', 'Other'].map(name => ({ name })) } },
  'EU reach': { number: {} }, Page: { rich_text: {} }, Headline: { rich_text: {} }, Length: { rich_text: {} },
  Status: select(['Active', 'Not seen']), 'On video home': { checkbox: {} }, 'Send to analysis': { checkbox: {} },
  'MP4 not attached': { checkbox: {} }, 'MP4 error': { rich_text: {} }, Notes: { rich_text: {} },
  ...TEARDOWN_PROPERTIES,
  ...SOURCE_COLUMNS
});

export const ADS_VIEWS = [
  { name: 'By start date', property: 'Start date' },
  { name: 'By days running', property: 'Days running' },
  { name: 'By copies', property: 'Copies' },
  { name: 'By EU reach', property: 'EU reach' },
  { name: 'By last seen', property: 'Last seen' },
  { name: 'By likes', property: 'Likes' },
  { name: 'By CTR rank', property: 'CTR top %', direction: 'ascending' }, // "Top 5%" is better than "Top 90%"
  { name: 'By budget band', property: 'Budget' }, // a select sorts in its option order, so High comes first
  { name: 'By source', property: 'Source', direction: 'ascending' }
];

async function children(blockId) {
  const all = []; let cursor;
  do {
    const page = await api(`blocks/${blockId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    all.push(...page.results);
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return all;
}

// A database that already sits under the hub is reused, so a rerun after a failure, or from another machine,
// resumes instead of creating a second copy.
async function ensureDatabase(hubId, title, properties, kids) {
  const found = kids.find(k => k.type === 'child_database' && k.child_database?.title === title);
  if (found) {
    const db = await api(`databases/${found.id}`);
    return { id: db.id, dataSourceId: db.data_sources?.[0]?.id, url: db.url };
  }
  const db = await api('databases', 'POST', { parent: { type: 'page_id', page_id: hubId }, title: text(title), initial_data_source: { properties } });
  const dataSourceId = db.data_sources?.[0]?.id;
  if (!dataSourceId) throw Error(`Notion returned no data source for ${title}`);
  return { id: db.id, dataSourceId, url: db.url };
}

// Every view is a table of the whole database; only the sort differs, largest or newest first unless the view says otherwise.
async function ensureAdsViews(ads, fresh) {
  const listed = (await api(`views?database_id=${ads.id}`)).results ?? [];
  const views = [];
  for (const v of listed) views.push(v.name ? v : await api(`views/${v.id}`));
  const names = new Set(views.map(v => v.name));
  // Notion's starter view is reused only on a database created in this run; on an existing board every view belongs to the team.
  let spare = fresh ? views.find(v => v.name === 'Default view' && !v.filter) : null;
  for (const view of ADS_VIEWS) {
    if (names.has(view.name)) continue;
    const sorts = [{ property: view.property, direction: view.direction ?? 'descending' }];
    if (spare) { await api(`views/${spare.id}`, 'PATCH', { name: view.name, sorts }); spare = null; }
    else await api('views', 'POST', { database_id: ads.id, data_source_id: ads.dataSourceId, name: view.name, type: 'table', sorts });
  }
}

// An existing board gets the columns it lacks. Rows written before Source existed are all Meta's (their key is a bare number),
// so they are filled in once; a row that already has a Source is never touched.
async function upgradeAds(ads) {
  const source = await api(`data_sources/${ads.dataSourceId}`);
  const missing = Object.fromEntries(Object.entries(SOURCE_COLUMNS).filter(([name]) => !source.properties?.[name]));
  if (Object.keys(missing).length) await api(`data_sources/${ads.dataSourceId}`, 'PATCH', { properties: missing });
  const rows = await queryAll(ads.dataSourceId, { property: 'Source', select: { is_empty: true } });
  for (const row of rows) {
    if (row.properties.Source?.select || !/^\d+$/.test(plain(row.properties['Library ID']))) continue;
    await api(`pages/${row.id}`, 'PATCH', { properties: { Source: { select: { name: SOURCE_NAMES.meta } } } });
  }
}

const bare = id => String(id).replace(/-/g, '');
const titleOf = page => (Object.values(page.properties ?? {}).find(p => p.type === 'title')?.title ?? []).map(t => t.plain_text).join('');
const summary = page => ({ id: page.id, title: titleOf(page), url: page.url });

// The page hubs go under: the saved one, else Teamspace Home. The integration's search sees only pages the team
// connection reaches, so a page with that exact title is the connected one; two are ambiguous and pick neither.
export async function connectedParent(savedId) {
  if (savedId) return summary(await api(`pages/${savedId}`));
  const found = []; let cursor;
  do {
    const result = await api('search', 'POST', { query: PARENT_TITLE, filter: { property: 'object', value: 'page' }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    found.push(...result.results);
    cursor = result.has_more ? result.next_cursor : null;
  } while (cursor);
  const homes = found.filter(page => !page.in_trash && !page.archived && titleOf(page) === PARENT_TITLE);
  if (homes.length > 1) throw Error(`The team connection reaches ${homes.length} pages named ${PARENT_TITLE} (${homes.map(page => page.url).join(', ')}); set hub_parent_page_id to the one to use`);
  return homes[0] ? summary(homes[0]) : null;
}

// A saved hub that is still alive under another parent means the caller passed the wrong parent; creating a hub there
// would leave the saved board behind and make the next store write to an empty one.
export async function setupHub({ app, title, parentPageId, savedHubId }) {
  const saved = savedHubId ? await api(`pages/${savedHubId}`).catch(() => null) : null;
  const savedParent = saved?.parent?.page_id;
  if (savedParent && !saved.in_trash && !saved.archived && bare(savedParent) !== bare(parentPageId)) throw Error(`The saved hub is under page ${savedParent}, not ${parentPageId}; pass its real parent`);
  let hub = (await children(parentPageId)).find(k => k.type === 'child_page' && k.child_page?.title === title);
  if (!hub) hub = await api('pages', 'POST', {
    parent: { type: 'page_id', page_id: parentPageId },
    properties: { title: { title: text(title) } },
    children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: text(`Competitor creative research for ${app}. Approve or edit each Next step card; the agent continues from there. Ads are listed by Library ID; sort them with the views on Competitor ads.`) } }]
  });
  const kids = await children(hub.id);
  const nextSteps = await ensureDatabase(hub.id, 'Next steps', NEXT_STEPS, kids);
  const apps = await ensureDatabase(hub.id, 'Competitor apps', APPS, kids);
  const adsExisted = kids.some(k => k.type === 'child_database' && k.child_database?.title === 'Competitor ads');
  const ads = await ensureDatabase(hub.id, 'Competitor ads', adsSchema(apps.dataSourceId), kids);
  if (adsExisted) await upgradeAds(ads);
  await ensureAdsViews(ads, !adsExisted);
  return { hub_page_id: hub.id, hub_url: hub.url ?? (await api(`pages/${hub.id}`)).url, next_steps: nextSteps, apps, ads };
}
