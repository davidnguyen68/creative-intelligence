// Writes collected ads to the Competitor ads database, one row per Library ID, and attaches each MP4.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, text, plain, queryAll, attachFromUrl, uploadFile, fileProperty } from './notion.mjs';
import { topForAnalysis } from './ads.mjs';

const link = (content, url) => url ? [{ text: { content: content.slice(0, 1900), link: { url } } }] : text(content);
const date = value => ({ date: value ? { start: value } : null });

// Notion fetches the MP4 from its link first. If it refuses, the file goes through this machine's temp
// folder and is uploaded; the local copy is deleted whatever the outcome.
export async function attachVideo(ad, { fetchVideo = defaultFetch } = {}) {
  const filename = `${ad.libraryId}.mp4`;
  try { return { id: await attachFromUrl(ad.videoUrl, filename, 'video/mp4') }; }
  catch (linkError) {
    const dir = await mkdtemp(join(tmpdir(), 'ci-video-'));
    try {
      const path = join(dir, filename);
      await writeFile(path, await fetchVideo(ad.videoUrl));
      return { id: await uploadFile(path, filename, 'video/mp4') };
    } catch (uploadError) {
      return { error: `Notion refused the link (${linkError.message}); upload failed (${uploadError.message})`.slice(0, 1800) };
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
}

async function defaultFetch(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(`video link answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function attachPoster(ad) {
  if (!ad.posterUrl) return null;
  try { return await attachFromUrl(ad.posterUrl, `${ad.libraryId}.jpg`, 'image/jpeg'); } catch { return null; }
}

function refreshed(ad, today) {
  return {
    'Ad Library link': { url: ad.adLibraryLink }, 'Video link': { url: ad.videoUrl },
    'Last seen': date(today), 'Days running': { number: ad.daysRunning }, Copies: { number: ad.copies },
    Platforms: { multi_select: (ad.platforms ?? []).map(name => ({ name })) },
    Status: { select: { name: 'Active' } },
    ...(ad.euReach != null ? { 'EU reach': { number: ad.euReach } } : {})
  };
}

// Reruns never delete: a row whose ad has left the Library keeps its row and its old Last seen date.
export async function storeAds({ ads, dataSourceId, appRows = new Map(), today = new Date().toISOString().slice(0, 10), log = () => {}, fetchVideo }) {
  const existing = new Map((await queryAll(dataSourceId)).map(page => [plain(page.properties['Library ID']), {
    id: page.id, flagged: page.properties['MP4 not attached']?.checkbox === true, hasVideo: (page.properties.Video?.files ?? []).length > 0,
    daysRunning: page.properties['Days running']?.number ?? null, copies: page.properties.Copies?.number ?? 1,
    send: page.properties['Send to analysis']?.checkbox === true
  }]));
  // Ranking covers old and new ads together, but only new rows get the tick: people's edits are theirs.
  const pool = [...existing].map(([libraryId, r]) => ({ libraryId, daysRunning: r.daysRunning, copies: r.copies }));
  for (const ad of ads) if (!existing.has(ad.libraryId)) pool.push(ad);
  const top = topForAnalysis(pool, 10);
  const result = { added: 0, refreshed: 0, attached: 0, flagged: 0 };
  for (const ad of ads) {
    const row = existing.get(ad.libraryId);
    if (row) {
      const properties = refreshed(ad, today);
      if (!row.hasVideo) {
        const video = await attachVideo(ad, { fetchVideo });
        if (video.id) { properties.Video = fileProperty(video.id, `${ad.libraryId}.mp4`); properties['MP4 not attached'] = { checkbox: false }; properties.Notes = { rich_text: [] }; result.attached++; }
        else { properties['MP4 not attached'] = { checkbox: true }; properties.Notes = { rich_text: text(video.error) }; result.flagged++; }
      }
      await api(`pages/${row.id}`, 'PATCH', { properties });
      result.refreshed++;
      log(`${ad.libraryId}: refreshed`);
      continue;
    }
    const video = await attachVideo(ad, { fetchVideo });
    const poster = await attachPoster(ad);
    const appRow = appRows.get(ad.packageName);
    const properties = {
      ...refreshed(ad, today),
      'Library ID': { title: text(ad.libraryId) }, Studio: { rich_text: text(ad.studio) }, Package: { rich_text: text(ad.packageName) },
      'Start date': date(ad.started), Page: { rich_text: link(ad.pageName ?? '', ad.pageUrl) }, Headline: { rich_text: text(ad.headline) },
      Length: { rich_text: text(ad.duration) }, 'On video home': { checkbox: false }, 'Send to analysis': { checkbox: top.has(ad.libraryId) },
      'MP4 not attached': { checkbox: !video.id }, Notes: { rich_text: text(video.error ?? '') },
      ...(appRow ? { 'Competitor app': { relation: [{ id: appRow }] } } : {}),
      ...(video.id ? { Video: fileProperty(video.id, `${ad.libraryId}.mp4`) } : {}),
      ...(poster ? { Poster: fileProperty(poster, `${ad.libraryId}.jpg`) } : {})
    };
    await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    result.added++; video.id ? result.attached++ : result.flagged++;
    log(`${ad.libraryId}: row added${video.id ? ' with MP4' : ' WITHOUT MP4'}`);
  }
  return result;
}
