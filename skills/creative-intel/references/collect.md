# Collect (phase 2)

Run only after the shortlist step is Done and a collect Next step is `Running`. Propose that step first, naming the UA Manager as approver.

`bin/ci collect <app> <step-id>` reads each shortlisted studio in the public Meta Ad Library with its own fresh, logged-out Chrome: all countries, active ads, video. It searches the exact studio name, then the app name for any app still unmatched, and keeps an ad only if its store link matches the app's Play package (or its App Store id). It never uses a Facebook sign-in, the Meta API or a paid service. On a login wall, checkpoint or captcha it stops at once and reports it; do not retry or sign in. Meta answers HTTP 403 yet still lists ads, so the page content decides. The result is `projects/<app>/ads.json`, with links only.

`bin/ci store <app> <step-id>` writes one row per Library ID to Competitor ads: Ad Library link, video link, poster, start date, last seen, days running, copies, platforms, EU reach when the ad details show it, Page, headline, status, On video home and Send to analysis (the top 10 by days running, then copies, ticked on new rows only; people's changes are kept). Notion keeps each MP4: it first fetches the video from its link; if refused, the file is downloaded to a temp folder, uploaded with the File Upload API (multi-part over 20 MiB) and deleted; if that also fails the row is flagged MP4 not attached. Reruns add new ads, refresh links, last seen and days running, and never delete a row.

`bin/ci migrate-trial <app> <trial-database-id>` moves a trial database's rows and MP4s into Competitor ads and moves the trial to the trash only when every file arrived.

Limits: logged out, Meta may list only about 15 ads on some searches; only running ads are shown; Meta gives no spend or impressions, and EU reach only for ads shown in the EU. Videos belong to the advertisers: references for the team only.
