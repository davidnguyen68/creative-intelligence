# Changelog

## 1.1.0 — 2026-12-16

- Add phase 1: Google Play search and Similar games, a 1M+ installs and 90-day update filter, and a shortlist of 10-15 apps with one line why, posted with the search words on one Next step card for approval or edits.
- Add phase 2: read each studio's active video ads from the public Meta Ad Library in a fresh logged-out Chrome, keep ads whose store link matches the package, and store one Notion row per Library ID with each MP4 attached (link first, then temp upload, then a flag).
- Add `ci setup`, which creates an app's hub with Next steps, Competitor apps and Competitor ads databases and views sorted by start date, days running, copies and EU reach.
- Add `ci migrate-trial` to move a trial database into the team board.
- Write app material to `projects/<app>/`. Reruns add rows and refresh links and last seen; they never delete.
- `collect`, `store` and `approve-shortlist` run only for the exact approved, unedited Next step; edited shortlists are held to the search rules; media is fetched only from Meta's and Notion's hosts; Notion uploads are byte-checked.

## 1.0.0 — 2026-12-16

- Introduce the portable creative-intel skill and the ad-teardown placeholder.
- Record next-step proposals and status decisions in per-app Notion databases.
- Add machine-local configuration, environment-token access, diagnostics, run logs and a media commit guard.
- Leave collection, video analysis, production and live campaign review for later releases.
