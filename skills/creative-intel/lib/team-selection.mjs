import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';
import { chooseAds } from './local-research.mjs';
import { AD_MEDIA_HOSTS, download } from './media.mjs';

// The team and local flows use the same ordering, creative keys, copy folding and failure accounting.
export async function selectTeamAds(ads, limits, keep = teamKeeper) {
  const pool = ads.map(ad => ({ ...ad, source: ad.source === 'google' ? 'Google' : 'Meta', videoLink: ad.videoUrl, imageLink: ad.imageUrl }));
  const selected = await chooseAds(pool, limits, keep);
  return { ...selected, ads: selected.ads.map(ad => ({ ...ad, source: ad.source === 'Google' ? 'google' : 'meta' })) };
}

async function teamKeeper(ad) {
  if (ad.source === 'Google') return { status: 'link only', reason: 'Advertiser match only; app match unverified.' };
  if (ad.format === 'text') return { status: 'saved' };
  const urls = ad.format === 'video' ? [ad.videoUrl] : ad.imageUrls;
  if (!urls?.length || urls.some(url => !url)) return { status: 'failed', reason: 'Media link missing' };
  const dir = await mkdtemp(join(tmpdir(), 'ci-creative-'));
  try {
    const hashes = []; const files = [];
    for (const [index, url] of urls.slice(0, 10).entries()) {
      const extension = ad.format === 'video' ? '.mp4' : (new URL(url).pathname.match(/\.(jpe?g|png|webp|gif)$/i)?.[0] ?? '.jpg');
      const file = join(dir, `${index}${extension}`);
      await download(url, file, AD_MEDIA_HOSTS);
      files.push(file);
      hashes.push(createHash('sha256').update(await readFile(file)).digest('hex'));
    }
    const browser = await launch();
    try {
      const page = await browser.newPage();
      for (const file of files) {
        await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 30000 });
        if (ad.format === 'video') {
          await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2, null, { timeout: 30000 });
          await page.locator('video').evaluate(async video => { video.muted = true; await video.play(); if (video.paused) throw Error('Video did not play'); });
        } else if (!await page.evaluate(() => document.querySelector('img')?.naturalWidth > 0)) throw Error('Picture did not open');
      }
    } finally { await browser.close(); }
    return { status: 'saved', hash: ad.format === 'video' ? hashes[0] : createHash('sha256').update(hashes.join('\n')).digest('hex') };
  } catch (error) {
    return { status: 'failed', reason: `Download failed: ${error.message.split('\n')[0]}` };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
