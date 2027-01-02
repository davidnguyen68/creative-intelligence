> Shared team workflow only. Local chat approval does not authorize shared writes.

# Collect (phase 2)

After the shortlist is approved, run `bin/ci propose-collect <app> [--studio "Name" ...] [--video N] [--image N] [--text N] [--source meta|tiktok|google ...] [--tiktok-industry Games|Apps] [--tiktok-region US] [--tiktok-period 7|30|180] [--tiktok-max N] [--tiktok-keep all|matched]`. The UA Manager reviews the named sources, studios, per-format limits, install floor, shortlist fingerprint and video analysis settings in Notion. Defaults are 20 per format, and 0 skips a format. An old collect proposal must be proposed and approved again. Read the step, show its snapshot, and move it to Running only after the named approver approves it in Notion. Keep it Running through analysis.

The same six rules apply locally and to team Meta and Google picks:

1. **Apps:** feature match and at least the approved Google Play install floor, default 100,000; unread installs never pass and there is no update cutoff. This finds proven, comparable games.
2. **Running:** active Meta ads and Google ads shown within seven days. This shows current advertising.
3. **Formats:** video, image + text (one picture or carousel), and text only, counted separately. One format cannot crowd out the others.
4. **Distinct:** group Meta copies, file hashes, normalized text, or Google YouTube and archived picture identities; retain the longest-running copy with its count. No app or studio collection cap lets different creatives fill the places.
5. **Order:** rank within each format by days running, then copies. These signals show persistence, not performance or results.
6. **Keep:** up to the approved limit per format, 20 by default, so the reviewer can narrow or widen each format independently.

`bin/ci collect <app> <collect-step-id>` reads the approved studios with logged-out Chrome and records `projects/<app>/ads.json`. Meta searches each studio and app name, retaining active ads with a matching Play or approved App Store link. It reads all approved formats within the source's normal page and time limits. It verifies downloaded files and reports failed saves; failures take no place. A wall or captcha stops that source without a sign-in or retry, while other sources can continue.

Google Ads Transparency Center is optional. It looks up an exact advertiser name, not a verified app, and reads the first page for each approved format. Results are unverified advertiser-level links, not downloadable files; a YouTube or archived picture link is retained where available. No match does not prove the advertiser has no ads. Meta may return only part of its library to a logged-out browser. Neither source provides performance evidence.

TikTok Creative Center Top Ads is a separate optional source, not the TikTok Ad Library. It has its own region, period, industry and maximum; it does not provide running dates, so it is not mixed into the ranked Meta and Google picks. The shared workflow does not collect the TikTok Ad Library. Skill 1's local research does, through TikTok's official API with the teammate's own key (see `SKILL.md`). Without a key, the teammate can search library.tiktok.com in their own browser, solve any CAPTCHA themselves, watch a handful of ads, and note each ad's link, advertiser and dates for the report. TikTok's terms restrict scraping even by hand, so do not copy whole result lists; keep this to a small manual review. The tool must never browse the Ad Library or solve/bypass a CAPTCHA. Creative Center can return category ads without a verified app match and may stop answering when logged out.

Run `bin/ci propose-store <app> <collect-step-id>` to show the selected IDs and exact batch fingerprint to the UA Manager. Read that step and obtain their separate Notion approval, then confirm its snapshot before Running. `bin/ci store <app> <collect-step-id> <batch-step-id>` verifies both named steps, their unchanged settings, the shortlist and exact batch before writing. Changed settings or batch require a fresh proposal. The collect step's approval alone is not permission to store.

Competitor ads gains Format, Ad text, Images and Images error. Meta images and video are attached through the team integration; a failed attachment is reported without replacing Notes or existing media. Existing rows and attachments remain on reruns. Notion first fetches an allowed media URL; if that fails, a bounded download and upload uses a temporary folder, which is deleted. Google results remain links, and Google videos without downloadable files are flagged. A failed board attachment needs review and a new proposal before substituting a different ad.

Only eligible videos enter analysis: by default the top 10 by days running and copies, at most three per studio. A run without eligible videos stores its non-video ads without trying to analyse them. Copy the approved `shortlist.json` and `ads.json` to the video-home computer before analysis. The named batch approval and collection step must both remain Running for `fetch`, `fetch-all` and `teardown-save`.

`bin/ci migrate-trial <app> <trial-database-id>` still checks the exact trial and verifies its rows and MP4s before moving that trial to the trash. Competitor material is for reference, not production footage. Campaigns and budgets are never changed by collection.
