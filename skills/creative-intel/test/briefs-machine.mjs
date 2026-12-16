// Shared by the briefs flow tests: a Notion stand-in with an approved Patterns page, three saved competitor teardowns and
// the settings a UA Manager machine has, plus the helpers that approve a Next step the way `ci status` leaves it.
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { startFake } from './fake-notion.mjs';
import { ACTIONS, snapshot } from '../lib/steps.mjs';

const run = promisify(execFile);
const ci = fileURLToPath(new URL('../bin/ci', import.meta.url));
export const IDS = ['1120217957592147', '1129435459794319', '1129435459794320'];
export const NAMES = ['hda_vid_gameplay_catsolve_cute_wincta_15s_v1', 'hda_vid_gameplay_catsolve_cute_wincta_hook2_15s_v2', 'hda_vid_gameplay_catsolve_cute_wincta_20s_v3', 'hda_vid_gameplay_catsolve_cute_wincta_4x5_15s_v4'];
// Real reav numbers for a public 15 s promo (8 shots), as in teardown-flow.test.mjs.
export const teardown = { pace: { shots: 8, average_shot_seconds: 1.881, duration_seconds: 15, aspect: '16:9' }, components: [{ name: 'hook', start: 0, end: 2.3 }, { name: 'gameplay', start: 2.3, end: 10.6 }, { name: 'win', start: 11, end: 13 }, { name: 'end_card', start: 13, end: 15 }] };
export const concept = (patch = {}) => ({
  game_code: 'hda', title: 'Cat solves the grid', idea: 'A cat paws numbers into a sudoku grid until the board lights up.', theme: 'gameplay', recipe: 'catsolve', intro: 'cute', outro: 'wincta',
  pattern: 'Logo reveal opens', reference_ads: [IDS[0]], footage: 'Our HaruDoku level 12 capture and the Haru cat idle loop.',
  base: { hook: 'A cat paw lands on the grid.', length_seconds: 15 },
  variants: [{ change: 'hook', value: 'The grid is almost full and one cell blinks.', why: 'Tests a puzzle-first opening.' }, { change: 'length', value: 20, why: 'Tests a longer middle.' }, { change: 'ratio', value: '4:5', why: 'Tests feed framing.' }],
  ...patch
});
export const plainOf = (rt = []) => rt.map(t => t.text?.content ?? t.plain_text).join('');

export async function machine({ patternsApproved = true } = {}) {
  const fake = await startFake();
  const dir = await mkdtemp(join(tmpdir(), 'ci-briefs-'));
  const workspace = join(dir, 'work'); const project = join(workspace, 'projects', 'harudoku');
  await mkdir(join(project, 'teardowns'), { recursive: true });
  await writeFile(join(project, 'notion.json'), JSON.stringify({ hub_page_id: 'hub1', ads: { id: 'adsdb', dataSourceId: 'ds1' } }));
  await writeFile(join(project, 'patterns.json'), JSON.stringify({ app: 'harudoku', page: 'https://notion.test/patterns', teardowns: 3, summary: 'Logo-first promos with steady beat cuts.', patterns: [{ title: 'Logo reveal opens', what: 'w', ads: [IDS[0], IDS[1]], so_what: 's' }, { title: 'Grid fills on the beat', what: 'w', ads: [IDS[1], IDS[2]], so_what: 's' }] }));
  for (const id of IDS) await writeFile(join(project, 'teardowns', `${id}.json`), JSON.stringify({ libraryId: id, studio: 'Easybrain', teardown }));
  const config = join(dir, 'settings.json');
  await writeFile(config, JSON.stringify({ role: 'ua_manager', video_home: false, teamspace: 'Hyper Cats Studio', approvers: { ua_manager: 'u-ua', product_lead: 'u-pl', video_lead: 'u-vl' }, time_limit_minutes: 2880, workspace, databases: { harudoku: 'nsdb' } }));
  fake.state.hubs.push({ id: 'hub1', url: 'https://notion.test/hub1', parent: { page_id: 'root' }, title: 'HaruDoku creative research' });
  IDS.forEach((id, i) => fake.state.pages.push({ id: `row${i}`, parent: { type: 'data_source_id', data_source_id: 'ds1' }, raw: {}, properties: { 'Library ID': { title: [{ plain_text: id }] } } }));
  const file = join(dir, 'brief.json');
  const save = async (patch, name = file) => { await writeFile(name, JSON.stringify(concept(patch))); return cli('briefs-save', 'harudoku', name); };
  const cli = async (...args) => { try { return { ok: true, out: (await run('node', [ci, ...args], { env: { ...process.env, CREATIVE_INTEL_CONFIG: config } })).stdout }; } catch (e) { return { ok: false, err: e.stderr }; } };
  const proposed = await cli('patterns-propose', 'harudoku');
  if (!proposed.ok) throw Error(proposed.err);
  const card = fake.state.pages.find(p => p.raw?.Action && plainOf(p.raw.Action.rich_text) === ACTIONS.patterns);
  card.id = 'pcard'; card.properties.Status = { select: { name: patternsApproved ? 'Approved' : 'Pending' } }; card.last_edited_by = { id: 'u-vl' };
  return { fake, dir, project, file, cli, save };
}
// What `ci status <id> Running --confirm <snapshot>` leaves on a card.
export const approve = (fake, step) => { const row = fake.state.pages.find(p => p.id === step); const get = key => plainOf(row.properties[key].rich_text); row.raw.Status = row.properties.Status = { select: { name: 'Running' } }; row.properties.Result = { rich_text: [{ plain_text: `confirmed-notion ${snapshot({ action: get('Action'), settings: get('Settings') })}` }] }; };
export const cards = (fake, action) => fake.state.pages.filter(p => p.parent.database_id === 'nsdb' && p.id !== 'pcard' && plainOf(p.raw.Action?.rich_text) === action);
export const briefRow = fake => fake.state.pages.find(p => p.parent.data_source_id && p.parent.data_source_id !== 'ds1');
export const status = fake => briefRow(fake).raw.Status.select.name;

