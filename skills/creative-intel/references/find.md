# Find (phase 1)

Read the app's GDD or spec directly; there is no separate brief. Pick 4-6 Google Play search words that a player would type for this game. Run `bin/ci find <app> --words "w1,w2,..."`: it searches Google Play and each seed app's Similar games in a fresh logged-out Chrome, then reads candidate pages for installs and last update within a budget of 80 page reads, split between search hits and Similar-only apps. Candidates the budget did not reach are listed as not examined; they are never assumed to qualify, so run the search again with other words if the shortlist needs them.

Keep apps with at least 1,000,000 installs and an update within the last 90 days (`qualifies` in the candidates file). Rank them against the GDD and choose 10-15, each with one line saying why it is comparable. Write the choice as `[{"id": "<package>", "why": "..."}]` in a private temporary file and run `bin/ci shortlist <app> <file>`. This saves `projects/<app>/shortlist.json` (not yet approved) and posts one Next step card holding the search words and the shortlist for the UA Manager.

On approval, run `bin/ci read <step-id>`, then `bin/ci status <step-id> Running --confirm <snapshot>` with the snapshot it shows (it covers the exact action and words the UA Manager approved). Then run `bin/ci approve-shortlist <app> <step-id>`: it re-reads the card, so edited words, edited reasons and deleted lines count, then fills Competitor apps. An app cannot be added by editing the card; run the search again with new words.

Only Google Play pages are read; no paid service and no sign-in.
