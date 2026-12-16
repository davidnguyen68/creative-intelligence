// An iOS ad's store link carries an App Store id, so each Android package is looked up there too.
// Apple's public lookup needs no account; an app with no iOS version simply has no id.
export async function appleId(app, studio) {
  const get = async url => (await (await fetch(url)).json()).results ?? [];
  let hit = (await get(`https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(app.id)}&country=us`))[0];
  if (!hit) {
    const found = await get(`https://itunes.apple.com/search?term=${encodeURIComponent(app.title)}&entity=software&country=us&limit=10`);
    const first = studio.toLowerCase().split(/\s+/)[0];
    hit = found.find(r => r.trackName?.toLowerCase() === app.title.toLowerCase() && r.artistName?.toLowerCase().includes(first));
  }
  return hit?.trackId ? String(hit.trackId) : null;
}
