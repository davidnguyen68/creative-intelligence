// Writes collected ads to the Competitor ads database, one row per Library ID, and attaches each MP4 and poster.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, text, plain, queryAll, attachFromUrl, uploadFile, fileProperty, hostedMedia } from './notion.mjs';
import { topForAnalysis, videoSource } from './ads.mjs';
import { SOURCE_NAMES } from './ads.mjs';
import { assertMediaUrl, assertAdKey, sourceOfKey, mediaHostsFor, download } from './media.mjs';

const link = (content, url) => url ? [{ text: { content: content.slice(0, 1900), link: { url } } }] : text(content);
const date = value => ({ date: value ? { start: value } : null });

// Notion fetches the file from its link first. If it refuses, the file goes through a private temp folder under a
// fixed name and is uploaded; the folder is deleted whatever the outcome.
export async function attachMedia({ url, filename, contentType, hosts, fetchFile = download }) {
  let linkError;
  try { return { id: await attachFromUrl(assertMediaUrl(url, hosts), filename, contentType) }; } catch (error) { linkError = error; }
  const dir = await mkdtemp(join(tmpdir(), 'ci-media-'));
  try {
    const path = join(dir, 'file.bin');
    await fetchFile(url, path, hosts);
    return { id: await uploadFile(path, filename, contentType) };
  } catch (uploadError) {
    return { error: `Notion refused the link (${linkError.message}); upload failed (${uploadError.message})`.slice(0, 1800) };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

// Google's Transparency Center serves a video ad as a YouTube video or an HTML5 player, never as a file, so there is
// nothing to attach and no point asking Notion or a download to try.
const NO_FILE = 'Google shows this ad as a YouTube video or HTML5 player, not a file; open the video link or the ad page';
const attachVideo = (ad, fetchFile) => sourceOfKey(ad.libraryId) === 'google'
  ? { error: NO_FILE, noFile: true }
  : attachMedia({ url: ad.videoUrl, filename: `${ad.libraryId}.mp4`, contentType: 'video/mp4', hosts: mediaHostsFor(sourceOfKey(ad.libraryId)), fetchFile });
const attachPoster = (ad, fetchFile) => ad.posterUrl ? attachMedia({ url: ad.posterUrl, filename: `${ad.libraryId}.jpg`, contentType: 'image/jpeg', hosts: mediaHostsFor(sourceOfKey(ad.libraryId)), fetchFile }) : { error: 'no poster link' };

const optionalNumber = n => ({ number: Number.isFinite(n) ? n : null });
const formatName = ad => ({ video: 'Video', image: 'Image + text', text: 'Text only' }[ad.format ?? 'video']);

async function attachImages(ad, fetchFile) {
  if (sourceOfKey(ad.libraryId) !== 'meta' || ad.format !== 'image') return {};
  if (!Array.isArray(ad.imageUrls) || !ad.imageUrls.length || ad.imageUrls.length > 10) return { error: 'No valid image list' };
  const files = [];
  for (const [index, url] of ad.imageUrls.entries()) {
    let ext;
    try { ext = new URL(url).pathname.match(/\.(jpe?g|png|webp|gif)$/i)?.[1]?.toLowerCase() ?? 'jpg'; } catch { return { error: 'Invalid image URL' }; }
    const filename = `${ad.libraryId}-${index + 1}.${ext}`;
    const contentType = ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' })[ext];
    const result = await attachMedia({ url, filename, contentType, hosts: mediaHostsFor('meta'), fetchFile });
    if (!result.id) return { error: result.error };
    files.push({ type: 'file_upload', file_upload: { id: result.id }, name: filename });
  }
  return { files };
}

// A source writes only the columns it has signals for: TikTok's likes, CTR rank and budget band, Meta's copies and EU reach,
// Google's first and last shown dates (Start date and Last seen).
function refreshed(ad, observed) {
  const source = sourceOfKey(ad.libraryId);
  return {
    Source: { select: { name: SOURCE_NAMES[source] } },
    'Ad Library link': { url: ad.adLibraryLink }, 'Video link': { url: ad.videoUrl ?? null },
    'Last seen': date(ad.lastShown ?? observed), 'Days running': optionalNumber(ad.daysRunning),
    Platforms: { multi_select: (ad.platforms ?? []).map(name => ({ name })) },
    Status: { select: { name: 'Active' } }, Format: { select: { name: formatName(ad) } },
    ...(typeof ad.adText === 'string' ? { 'Ad text': { rich_text: text(ad.adText) } } : {}),
    ...(source === 'meta' ? { Copies: optionalNumber(ad.copies) } : {}),
    ...(ad.euReach != null ? { 'EU reach': { number: ad.euReach } } : {}),
    ...(source === 'tiktok' ? { Likes: optionalNumber(ad.likes), 'CTR top %': optionalNumber(ad.ctrTopPercent), Budget: { select: ad.budget ? { name: ad.budget } : null } } : {})
  };
}

// Run once, after the board holds the refreshed pilot set: the ten longest-running ads that reav can read are ticked for analysis,
// at most three per studio.
// The caller records that it ran, so later runs never undo the team's choices, including ticking none.
export async function initSelection(dataSourceId) {
  const rows = (await queryAll(dataSourceId)).map(p => {
    const libraryId = plain(p.properties['Library ID']);
    return {
      pageId: p.id, libraryId, studio: plain(p.properties.Studio), daysRunning: p.properties['Days running']?.number ?? null, copies: p.properties.Copies?.number ?? 1,
      analysable: (!p.properties.Format?.select?.name || p.properties.Format.select.name === 'Video') && Boolean(videoSource({ libraryId, mp4: hostedMedia(p.properties.Video, 'mp4'), videoLink: p.properties['Video link']?.url }))
    };
  });
  const top = topForAnalysis(rows, 10);
  for (const r of rows.filter(r => top.has(r.libraryId))) await api(`pages/${r.pageId}`, 'PATCH', { properties: { 'Send to analysis': { checkbox: true } } });
  return top.size;
}

// The board's own description carries shared facts, so any machine or rerun sees them: collected ads are stored, the trial's
// ads have arrived (only on a board set up to wait for them) and the top-10 default has been applied. Later choices, including ticking none, are never undone.
const MARKS = { awaitingTrial: 'Awaiting trial ads.', trial: 'Trial ads moved in.', stored: 'Collected ads stored.', selection: 'Top-10 default applied.' };
const boardText = async databaseId => ((await api(`databases/${databaseId}`)).description ?? []).map(t => t.plain_text).join('');
export async function markBoard(databaseId, fact) {
  const now = await boardText(databaseId);
  if (!now.includes(MARKS[fact])) await api(`databases/${databaseId}`, 'PATCH', { description: text(`${now ? `${now} ` : ''}${MARKS[fact]}`) });
}
// Runs only once the board is complete: collected ads stored and, on a board waiting for trial ads, those moved in; and only once.
export async function initSelectionOnce({ databaseId, dataSourceId }) {
  const marks = await boardText(databaseId);
  const waitingForTrial = marks.includes(MARKS.awaitingTrial) && !marks.includes(MARKS.trial);
  if (!marks.includes(MARKS.stored) || waitingForTrial || marks.includes(MARKS.selection)) return null;
  const ticked = await initSelection(dataSourceId);
  if (!ticked) return null;
  await markBoard(databaseId, 'selection');
  return ticked;
}

// Reruns never delete: a row whose ad has left the Library keeps its row and its old Last seen date.
// `observed` is the day the ads were read, not the day they are stored, and never moves Last seen backwards.
export async function storeAds({ ads, dataSourceId, appRows = new Map(), observed = new Date().toISOString().slice(0, 10), log = () => {}, fetchFile }) {
  const unique = new Map();
  for (const ad of ads) { assertAdKey(ad.libraryId); if (!unique.has(ad.libraryId)) unique.set(ad.libraryId, ad); }
  const existing = new Map((await queryAll(dataSourceId)).map(page => [plain(page.properties['Library ID']), {
    id: page.id, hasVideo: hostedMedia(page.properties.Video, 'mp4'), hasPoster: hostedMedia(page.properties.Poster, 'jpg'), hasImages: Boolean(page.properties.Images?.files?.length),
    lastSeen: page.properties['Last seen']?.date?.start ?? null, daysRunning: page.properties['Days running']?.number ?? null, copies: page.properties.Copies?.number ?? 1
  }]));
  const result = { added: 0, refreshed: 0, stale: 0, attached: 0, flagged: 0, noFile: 0, postersMissing: 0 };
  for (const ad of unique.values()) {
    const row = existing.get(ad.libraryId);
    if (row) {
      if (row.lastSeen && row.lastSeen > observed) { result.stale++; log(`${ad.libraryId}: newer data already stored, skipped`); continue; }
      const properties = refreshed(ad, observed);
      properties['Last seen'] = date([row.lastSeen, ad.lastShown ?? observed].filter(Boolean).sort().at(-1));
      if ((ad.format ?? 'video') === 'video' && !row.hasVideo) {
        const video = await attachVideo(ad, fetchFile);
        if (video.id) { properties.Video = fileProperty(video.id, `${ad.libraryId}.mp4`); properties['MP4 not attached'] = { checkbox: false }; properties['MP4 error'] = { rich_text: [] }; result.attached++; }
        else { properties['MP4 not attached'] = { checkbox: true }; properties['MP4 error'] = { rich_text: text(video.error) }; video.noFile ? result.noFile++ : result.flagged++; }
      }
      if ((ad.format ?? 'video') === 'video' && !row.hasPoster) {
        const poster = await attachPoster(ad, fetchFile);
        if (poster.id) properties.Poster = fileProperty(poster.id, `${ad.libraryId}.jpg`); else result.postersMissing++;
      }
      if (ad.format === 'image' && !row.hasImages && sourceOfKey(ad.libraryId) === 'meta') {
        const images = await attachImages(ad, fetchFile);
        if (images.files) { properties.Images = { files: images.files }; properties['Images error'] = { rich_text: [] }; }
        else { properties['Images error'] = { rich_text: text(images.error) }; result.flagged++; }
      }
      await api(`pages/${row.id}`, 'PATCH', { properties });
      result.refreshed++;
      log(`${ad.libraryId}: refreshed`);
      continue;
    }
    const isVideo = (ad.format ?? 'video') === 'video';
    const video = isVideo ? await attachVideo(ad, fetchFile) : {};
    const poster = isVideo ? await attachPoster(ad, fetchFile) : {};
    const images = await attachImages(ad, fetchFile);
    if (isVideo && !poster.id) result.postersMissing++;
    if (images.error) result.flagged++;
    const appRow = appRows.get(ad.packageName);
    const properties = {
      ...refreshed(ad, observed),
      'Library ID': { title: text(ad.libraryId) }, Studio: { rich_text: text(ad.studio) }, Package: { rich_text: text(ad.packageName) },
      'Start date': date(ad.started), Page: { rich_text: link(ad.pageName ?? '', ad.pageUrl) }, Headline: { rich_text: text(ad.headline) },
      Length: { rich_text: text(ad.duration) }, 'On video home': { checkbox: false }, 'Send to analysis': { checkbox: false },
      'MP4 not attached': { checkbox: isVideo && !video.id }, 'MP4 error': { rich_text: text(video.error ?? '') },
      ...(images.files ? { Images: { files: images.files } } : {}), ...(images.error ? { 'Images error': { rich_text: text(images.error) } } : {}),
      ...(appRow ? { 'Competitor app': { relation: [{ id: appRow }] } } : {}),
      ...(video.id ? { Video: fileProperty(video.id, `${ad.libraryId}.mp4`) } : {}),
      ...(poster.id ? { Poster: fileProperty(poster.id, `${ad.libraryId}.jpg`) } : {})
    };
    const page = await api('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    existing.set(ad.libraryId, { id: page.id });
    result.added++; if (isVideo) video.id ? result.attached++ : video.noFile ? result.noFile++ : result.flagged++;
    log(`${ad.libraryId}: row added${video.id ? ' with MP4' : ' WITHOUT MP4'}`);
  }
  return result;
}
