// An iOS ad's store link carries an App Store id, so each Android package is looked up by its bundle id.
// Apple's public lookup needs no account. A title or studio guess is never used: an app with no exact bundle
// match has no id here, and a person may add a verified one to the shortlist.
export async function appleId(app) {
  if (app.appleId) return String(app.appleId);
  const response = await fetch(`https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(app.id)}&country=us`);
  const hit = ((await response.json()).results ?? [])[0];
  return hit?.trackId ? String(hit.trackId) : null;
}
