// Creates an app's Notion hub: Next steps, Competitor apps and Competitor ads, with the sorted views.
import { api, text } from './notion.mjs';

const select = names => ({ select: { options: names.map(name => ({ name })) } });

export const NEXT_STEPS = { Name: { title: {} }, App: { rich_text: {} }, Status: select(['Pending', 'Approved', 'Edit', 'Running', 'Done', 'Failed']), 'Approval source': select(['Approved in chat']), Action: { rich_text: {} }, Settings: { rich_text: {} }, Approver: { people: {} }, Result: { rich_text: {} } };

export const APPS = {
  Name: { title: {} }, Package: { rich_text: {} }, Studio: { rich_text: {} }, 'Play link': { url: {} },
  Installs: { rich_text: {} }, 'Last updated': { date: {} }, Why: { rich_text: {} }, Status: select(['Shortlisted', 'Approved', 'Removed'])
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
  'MP4 not attached': { checkbox: {} }, Notes: { rich_text: {} }
});

export const ADS_VIEWS = [
  { name: 'By start date', property: 'Start date' },
  { name: 'By days running', property: 'Days running' },
  { name: 'By copies', property: 'Copies' },
  { name: 'By EU reach', property: 'EU reach' }
];

async function makeDatabase(parent, title, properties) {
  const db = await api('databases', 'POST', { parent: { type: 'page_id', page_id: parent }, title: text(title), initial_data_source: { properties } });
  const dataSourceId = db.data_sources?.[0]?.id;
  if (!dataSourceId) throw Error(`Notion returned no data source for ${title}`);
  return { id: db.id, dataSourceId, url: db.url };
}

// Every view is a table of the whole database; only the sort differs, newest or largest first.
async function makeAdsViews(ads) {
  const { results } = await api(`views?database_id=${ads.id}`);
  const first = results?.[0];
  const viewId = first && (first.id ?? first);
  for (const [index, view] of ADS_VIEWS.entries()) {
    const sorts = [{ property: view.property, direction: 'descending' }];
    if (index === 0 && viewId) await api(`views/${viewId}`, 'PATCH', { name: view.name, sorts });
    else await api('views', 'POST', { database_id: ads.id, data_source_id: ads.dataSourceId, name: view.name, type: 'table', sorts });
  }
}

export async function setupHub({ app, title, parentPageId }) {
  const hub = await api('pages', 'POST', {
    parent: { type: 'page_id', page_id: parentPageId },
    properties: { title: { title: text(title) } },
    children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: text(`Competitor creative research for ${app}. Approve or edit each Next step card; the agent continues from there. Ads are listed by Library ID; sort them with the views on Competitor ads.`) } }]
  });
  const nextSteps = await makeDatabase(hub.id, 'Next steps', NEXT_STEPS);
  const apps = await makeDatabase(hub.id, 'Competitor apps', APPS);
  const ads = await makeDatabase(hub.id, 'Competitor ads', adsSchema(apps.dataSourceId));
  await makeAdsViews(ads);
  return { hub_page_id: hub.id, hub_url: hub.url, next_steps: nextSteps, apps, ads };
}
