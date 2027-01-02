# Changelog

## Unreleased

- Add version 2 of the Art Story “Start the party” film, with a dance made by a video model from the game’s finished picture: guests step, kick and sway in time with the tune, and the fiddler bows. The renderer uses the clip when the private input folder holds `dance.mp4` and still makes version 1 without it. Everything before 24 seconds and all the sound stay the same. The clip and export stay outside Git; neither research workflow changes.
- Add the local edit and original music source for a 30-second Art Story “Page 12” film. A reader stuck on page 12 of a thick book plays the book instead: three pieces of *The Secret Garden* are dragged slowly to their outlines on the phone, each one shows its line of the book, and the finished picture comes alive. The hands, the room and the moving picture are generated clips, and the quotes beside the pieces are ad presentation, not a game feature. The private clips, art and export stay outside Git; neither research workflow changes.
- Add the local edit and original music source for a 30-second Art Story “Start the party” film. It rebuilds the game’s own puzzle screen from the studio’s earlier ad: a fiddler plays alone, seven *A Christmas Carol* guests are dragged slowly to their outlines, each one brings one more player into the same tune, and then they dance. The growing tune and the floating notes are ad presentation, not a game feature. No video model is used. The private art and export stay outside Git; neither research workflow changes.
- Local research now collects TikTok Ad Library ads through TikTok's official Commercial Content API, for teammates with their own approved key, set in the environment or a Git-ignored `.env` file. It searches each approved word over approved publish dates that end before today, reads every page, keeps ads shown within the last 7 days, downloads videos and pictures at once and matches an ad to a picked app by the Google Play package in its download link; the rest are marked unverified. It covers the EU, Norway, Iceland, Liechtenstein, the United Kingdom and Switzerland; Brazil and Türkiye are not covered, because the API refuses both. Ten failed downloads in a row now stop only the source they came from. The tool never opens the Ad Library website, which TikTok's terms and CAPTCHAs close to programs; without a key the manual check by hand stays.
- Fix Flipbook changes between two poses that stretched Haru or Yuki, or cut off or tore their picture, such as Haru between `sulk` and `idea`, or Yuki coming out of `hide`. A drawing now bends toward the next one only as far as keeps height and width within 16% and the picture whole; every other picture is drawn as before.
- Add pointing, waving and running Haru to Flipbook, with a 10-second test clip. Each pose is put together from whole parts of the studio's stickers that only move and turn, so no face is moved or resized and nothing bends or squashes; no character is redrawn.
- Add 18 expressions to Haru in Flipbook, such as begging, crying, in love, yawning, furious, refusing and worried, with a 21.6-second clip that shows each one. Nine are more of the studio's stickers, seven put one sticker's face on another sticker's body, and two turn Haru's own brows. A new face step in the tool makes more of the second kind; no character is redrawn.
- Add three Flipbook preview clips in three new places: Haru jumping too high on the moon, Haru's nap against a giggling Kuku in a meadow, and Haru sitting too close to the kitchen stove. A clip now names its place, made from stills of the studio's story animations, and Haru can leap, fly off, fall back in and smoulder.
- Add the turtle Yuki to Flipbook, with eight actions from seven of the studio's own drawings, their sounds and a 10.6-second clip of Haru and Yuki. Words and marks around a sticker are left out; no character is redrawn.
- Add Flipbook, a local tool that makes preview clips of Haru and Kuku from a short list of what they do, when and how fast, using only the studio's own drawings at 60 pictures a second. It remakes the accepted 10.7-second Haru sample and comes with a second clip of Haru and Kuku. No video model or upload is used; the art and sounds stay outside Git.
- Add a local listening tool for reference videos on Apple Silicon Macs: speech with times, sound labels, an effects-only track, an audio model's description and questions about a chosen moment. Nothing is uploaded; setup downloads about 8 GB once. It is not part of either research skill.
- Fix the three ClipKeep films: at 15 seconds the phone showed one white picture between the saved screen and the playing video. They now hold the saved screen for that picture. The shared film check reads ClipKeep caption movement from the code that draws it.
- Add the local edit, original music and effects source for three ThingPal films of 22 to 30 seconds with a young computer voice, built on free stock video of a mug, a clog, a mango and an alarm clock with the web app's own rooms and pets. The ads use a soft pastel look; the first bright look still renders with the same words, voice and timing. The shared film check now covers them. The private inputs and exports stay outside Git; neither research workflow changes.
- Add one private AppBiz film check before the story card for Norna, Face Reader, ClipKeep, Paperly and both Palm Reader cuts. It reports caption edges and overlaps, uncovered speech, blank or frozen app areas, single-frame flashes and finished sound levels. The film guides give matching commands. The root test suite now includes offline fault tests using Python 3.

- Add the local edit and original music source for three Face Reader films of 24 to 27 seconds, two of them with a male and a female computer voice and one with two friends talking, built on free stock video with the web app's own face reading screens. The private inputs and exports stay outside Git; neither research workflow changes.
- Add the local edit and original music source for three Norna films of 21 to 24 seconds, each with a male and a female computer voice, built on free stock video with the tarot app's own cards and reading. The private inputs and exports stay outside Git; neither research workflow changes.
- Add the local edit and original music source for three 26-second ClipKeep films, with a dog, a cat and a raccoon, built on free stock video with the prototype's own save and watch screens and a computer voice. The private inputs and exports stay outside Git; neither research workflow changes.
- Add the local edit and original music source for a 13-second Paperly film built on free stock video of a hand and phone, and of a second hand that taps its buttons, with a drawn handwritten letter and the prototype's own scan and PDF screens. The private inputs and export stay outside Git; neither research workflow changes.
- Add the local edit and original music source for a 22-second Palm Reader glowing-line film with a computer voice: a phone-style hand shot with lines that follow the palm, then the app's own screens and Read my palm. The private inputs and export stay outside Git; neither research workflow changes.
- Add the local edit and original instrumental score for the 23-second Palm Reader labelled-palm film. The hand is moving footage from a video model, and the palm lines follow it. The private inputs and export stay outside Git; neither research workflow changes.

- Check Studio report decisions offline before creation or recovery, with automated coverage for invalid destinations, missing tools, cancellation, duplicates and uncertain saves.

- Bind local research to the approved features and settings, with an optional maximum of comparable apps; changed settings need a new run and approval.
- Produce a reviewed text-only report and safe CSV alongside local results. A teammate may separately confirm a connector save under a verified Hyper Cats Studio page; failed or uncertain saves fall back to the manual export and never retry blindly. Media remains local and the team workflow remains separate.

- Make local, teammate-approved competitor research the default for skill 1; keep the shared Notion workflow separate.
- Save ignored local summaries, records and playable Meta videos; report blocked sources and Google advertiser-only links. Without TikTok Ad Library results, skill 1 directs the teammate to a small manual review in their own browser: watch a handful of ads and record links, advertisers and dates. TikTok's terms restrict scraping even by hand; the tool does not browse the Library or handle CAPTCHAs.
- Local research returns three ad formats: video, image + text (a single picture or a carousel) and text only. Meta pictures are saved in `images/` and opened in Chrome; Google image and text ads keep the Center's archived picture link.
- Local research picks ads by six criteria, stated with their reasons in the summary, the README and the skill: picked apps need at least 100,000 Google Play installs (editable; every pick's Play page is read, unread installs never pass); running ads only; each format counted separately; copies of one creative count once, with the longest-running copy kept and its copies counted; longest running first, then most copies; up to 20 per format (editable), with no cap per app.
- Local settings take `limits` (one number per format, 0 leaves a format out) and `minInstalls` instead of `limit`; a run started with the old settings must be approved and started again.
- A local run reads every picked studio's running ads before choosing, so it takes longer than before.
- The separate team Notion workflow applies the same six criteria to Meta and Google and requires a named approval of the selected batch before storage. Format, ad text and image attachments are added without deleting existing records or media. Video analysis remains video-only. Creative Center stays separate from ranked picks.

## 1.11.0

- Setup no longer asks anyone for environments, variables or allowed sites. Skill 1 reads Notion through the person's own Notion connector (a one-click sign-in in Claude, Codex or ChatGPT) and never writes through it.
- The team key is asked once per Mac: `ci connect` opens a macOS dialog with hidden input, accepts only a Hyper Cats Studio key and keeps it in the login Keychain without putting it on a command line. `ci disconnect` removes it. `ci` reads `NOTION_TOKEN` first, then the Keychain; Windows and Linux keep `NOTION_TOKEN`.
- `ci doctor` reports where the key came from (environment, Keychain or none), the integration and workspace it belongs to, the connected parent page, whether api.notion.com, play.google.com and www.facebook.com answer, and whether it runs in a Claude cloud thread. It never prints the key.
- Hubs go under Teamspace Home, the Hyper Cats Studio page that already has the team connection. `ci setup` finds it when no `--parent` or `hub_parent_page_id` is given, and stops when two connected pages share that name.
- Claude cloud threads and ChatGPT do the reading steps and hand the first write to a computer instead of sending people to environment settings.
- `.claude/skills/creative-intel` lets Claude Code load the guide from this repository.

## 1.10.0

- Require the named approver to approve in Notion; chat approval is no longer accepted.
- Bind the Video Lead approval to the current Patterns page inputs, including Our winners.
- Include top-ad analysis in the collect approval and the production hand-off in brief approval.
- Replace marked generated sections on Patterns and Draft brief pages, preserving notes outside the section after legacy content is removed.
- Mark creative-intel as the only skill ready for use; ad-teardown remains unpublished and in refinement.
- The first regeneration of a legacy Patterns or Draft brief page removes its earlier page blocks, including any notes there; later regenerations keep notes outside the generated section.
- In-flight old collect, teardown and brief-approval steps must be proposed again; old Running snapshots do not authorize the new workflow.

## 1.9.0 — 2026-12-16

Only `creative-intel` is published as working as expected in this release. `ad-teardown` is still being fine-tuned with the team and is not yet published as working as expected; `creative-intel` is fine to use without relying on it.

- Close the loop from results to new variants. `ci briefs-save` accepts a `basis`: a competitor pattern, an Our winners hook (citing saved own-winner YouTube ids) or a weekly What won entry (citing the winning variant's name). A top-level `pattern` and `reference_ads` still mean a competitor pattern.
- The reav recipe is measured from whichever references the brief cites, our winners included, and its numbers are stored with the brief.
- Save a fresh variant of a Live concept with `extends.variant`. It keeps the concept's naming codes; `hookN` and `vN` continue past every name already used for the same game, theme and recipe, across all briefs, so no name is reused and the BI join by name keeps working. Review's fresh-variant proposal says how.
- Variants may also change the ending (`outro`) or the first frame (`intro`), one change each, named by the naming guide's outro and intro codes, with an optional `detail`. `ci` refuses a code the guide lacks; the Product Lead adds codes first.
- Each teardown, competitor and own, records the guide's intro and outro codes (new Intro code and Outro code columns, added once by `ci teardown-propose`; a teardown saved before 1.9.0 has none and is left out of the counts). The Patterns page counts them so BI can group by hook type and ending.
- Patterns take an optional contrast set: 1 to 5 saved ads that ran under 7 days (days running are now kept with each saved teardown), measured apart from the long-runners, with a reading of what long-runners do that early stops do not.
- Add `ci final-check <app> <brief> <variant> <cut.mp4>`: reav measures the delivered cut, `compare.py` sets it beside a measured reference, `verify.py` runs when the reference has a recipe, and the cut's length and average shot are tested against the recipe. The result is kept in `projects/<app>/final-checks.json`; `ci briefs-propose --gate final` refuses until every variant has a current check and lists each result on the card.
- Briefs saved before 1.9.0 are unchanged. Save a Draft again to get the measured recipe numbers that `ci final-check` uses (without them it tests length only).

## 1.8.0 — 2026-12-16

Makes the weekly winner rule sound, following the review of 1.6.0. Only the creative-intel skill (find, collect, our winners, briefs, weekly review) is the supported part of this pack; the ad-teardown skill still needs fine-tuning and is not ready for use.

- Score from the export. `ci review-score <app> <export.csv> --week-start <date> [--proven a,b]` reads the Meta and BI export for the week as it is (Meta's own headers such as Ad name, Amount spent, 3-second video plays; percentages and thousands separators; a `proven` column or `--proven` list), so no number is retyped. A readings JSON file is still accepted.
- Benchmark. The proven ads are pooled: ROAS is total ad revenue over total spend, D1 and D3 are weighted by installs. A plain mean let one small ad with a spike set a 90% ROAS bar where the pooled bar was 30.5%.
- Installs over the whole test. A variant is judged once its installs across all its weeks reach 40, and one that spent more than 40 times the proven cost per install without reaching 40 installs is a Loser on cost and is proposed for switch-off.
- Early Weak flag. Under 40 installs, a hook rate or CTR below 80% of the proven ads' (from 2,000 impressions in the week) marks the variant weak early on the scorecard and in its Why. It stays Learning and proposes nothing.
- D1 uncertainty. The scorecard shows D1 with its 95% interval per variant, about ±15 points at 40 installs, and says the 5-point D1 test is a rough check until installs grow.
- Scale only after an adjacent winning week. A win, a skipped week and a win is a Winner, not Scale.
- One row per variant, and no stale decision. Scoring a new week clears the row's Decision, and a decision for an older week is refused once the row shows a newer one.
- Re-scoring a week rewrites that week's wins in `patterns.md` (it used to keep the first version); a week with no wins now leaves none.
- Own winners. Google and Meta are no longer compared raw: each network's rate is divided by that network's own pooled rate, and a video's index averages those ratios over the networks it ran on. The rate is labelled installs per 1,000 impressions, and a results CSV may carry `d7_ad_revenue` instead of `d7_value` for a game that earns from ads, named 7-day ad revenue payback.
- README and the skill pack state that only creative-intel is supported for now.

## 1.7.0 — 2026-12-16

Only `creative-intel` (skill 1) is published and works as expected. `ad-teardown` is experimental: its code is fixed here, but it stays unpublished and unadvertised while it is fine-tuned with the team. Install only `creative-intel` for now.

- Fix the teardown step for TikTok and Google ads. `ci teardown-propose`, `ci fetch` and `ci teardown-save` accept `tiktok-<id>` and `google-<creative id>` keys as well as Meta Library IDs, and saved teardowns of those ads are found by the patterns and briefs steps. A ticked TikTok ad no longer stops the step.
- The top-10 default ticks only ads that can be analysed: an MP4 in Notion, or on a Google Transparency ad its public YouTube link, which reav downloads as it does for our own winners. An ad with no readable video is never ticked, and the next-longest ad takes its place. One studio gets at most 3 of the 10 ticks.
- Add `ci fetch-all <app> <step-id> [--parallel n]`: one call fetches and measures every ad on the approved step, 2 at a time by default (at most 4 and half the computer's cores; setting `reav_parallel`). One ad failing does not stop the rest.
- Skip duplicate creatives: `fetch-all` names ads whose reav length and cuts match an earlier ad, and `ci teardown-save <app> <step-id> <ad-key> --same-as <twin>` reuses the twin's teardown with the duplicate's own measured pace, only when the measurements agree. Duplicates are left out of the patterns' measured counts.
- Teardown depth is quick by default (reav's summary and shot sheets, no closer looks); only the top 3 ads by signal are read at standard depth (`--depth standard`, `--standard <n>`). The `ad-teardown` skill says to write the eight fields and not to run reav's claims, audit or board steps.
- Document that Text and voice is "not transcribed" on Notion MP4s unless a local speech recogniser was installed with consent.
- The README and skill files say that only `creative-intel` works as expected and is published.

## 1.6.0 — 2026-12-16

- Add the review stage of phase 5. `ci review-score <app> <readings.json>` takes one week of the per-ad Meta and BI readings Hyper-UA already reads (Meta ad revenue ROAS, impressions, 3-second plays, clicks, spend and installs; BI D1 retention and D3 ad revenue per install) and marks each live variant Learning, Winner, Loser or Scale. It reads nothing from Meta or BI itself.
- Use Hyper-UA's winner rule: no verdict under 40 installs; a Winner is at or above the proven ads' average ad revenue ROAS, with D1 within 5 points and D3 ad revenue per install no more than 20% worse; Scale is a second winning week that is not falling. A winner whose ROAS or hook rate drops a tenth week on week is flagged Falling and gets a fresh-variant proposal.
- Add an Our variants Notion board related to Ad briefs, with hook rate (3-second views over impressions), CTR, cost per install, ad revenue ROAS, D1 retention, last week's ROAS, the verdict and the Product Lead's decision. Scorecards go to `projects/<app>/results/`, and what won (brief, pattern, the one change) is appended once per week to the app's Patterns page and `patterns.md`; `ci patterns` keeps those weeks when it rebuilds the page.
- Add the decision as a Next step: `ci review-propose` posts one step for the Product Lead listing scale, switch-off and fresh-variant proposals, which they approve or edit (delete a line or change its action to keep); `ci review-decide` records the decision on the board and scorecard only. The UA Manager launches and changes every campaign in Meta, and new variants launch inside Meta's creative test, never as a new ad set; the agent changes nothing there.
- Add `--demo` to `ci review-score`: any ad names (such as Haru's live ads) are scored into `results/demo-<week>` only, with nothing written to Notion or the Patterns page, until an app's own variants run.
- Settings need `approvers.product_lead` (added in 1.4.0).

## 1.5.0 — 2026-12-16

- Add our own winners to phase 3. `ci winners-propose` reads an app's Creative videos lists in Notion (read-only), joins them to a Google and Meta results export by YouTube link or exact title, ranks the videos (installs per 1,000 views by default, or 7-day payback; at least 100 spend and 40 installs each, top 10 by default) and posts one Next step for the UA Manager. Videos without a YouTube link are left out and counted.
- Add `ci winners-fetch`, `ci winners-save` and `ci winners-section`. Each winner on the approved step is read by reav on the video home computer from its public YouTube page and gets the same eight-field teardown; `projects/<app>/own-winners/` holds text only. The section adds **Our winners** at the top of the app's Patterns page, before the competitor patterns, and a Next step for the Video Lead.
- Read-only on campaigns: results come from a file the person who owns the ad accounts supplies; nothing signs in to Google Ads or Meta or changes a campaign, budget or ad.
- `ci patterns` and the winners step rebuild the whole page from the patterns saved in `projects/<app>/patterns.json`, so a rerun of either step keeps the other. Pages longer than 100 blocks are written in chunks.
- New setting `creative_lists` (app to the Notion page or list ids of its Creative videos lists). The skill pack tells the agent that briefs start from Our winners.

## 1.4.0 — 2026-12-16

- Add the briefs stage of phase 4. `ci briefs-save <app> <file>` turns the agent's concept into an Ad briefs row in the app's hub and a file in `projects/<app>/briefs/`: concept, the pattern it uses (a pattern on the approved Patterns page, with reference ads that pattern cites), a control plus 3 to 5 variants that each change one thing (hook, length or ratio), length, cuts in 9:16, 4:5 and 1:1, our own footage to use, a reav recipe, and the owner (Video Team). The board relates each brief to its reference rows on Competitor ads and to the Patterns page.
- Name every variant with the studio's creative naming guide (`game_vid_theme_recipe_intro_outro_dims_vN`, lowercase, `na` for an unused intro). The name is built by `ci`, never typed, and is the same in the brief, the Meta ad name and BI, so phase 5 can join results on it. The control is `v1`. The app's game code is fixed in `projects/<app>/naming.json` on first use; `index.json` in the briefs folder maps every variant name to its brief.
- The reav recipe is read from the reference ads' saved teardowns (measured shot length, component order and start times scaled to the brief's length), not typed. Competitor footage is reference only: a footage field that names a competitor Library ID, an Ad Library link or a Meta or Notion file host is refused.
- Add the hand-offs as Next steps with Approve and Edit: `ci briefs-propose` posts one step per approver, and `ci briefs-advance` moves the brief only when every approver approved the same brief version. Draft to Approved needs the UA Manager and the Product Lead; Approved to In production the Video Lead; In production to Final cut approved the Product Lead; Final cut approved to Live the UA Manager. A brief edited after its step was proposed does not move.
- `ci patterns` now keeps each pattern's title and ads in `projects/<app>/patterns.json` (rerun it once for an app patterned before 1.4.0). `ci briefs-list` shows each brief's status and next hand-off. Settings gain `approvers.product_lead`.
- Briefs start only after the Video Lead approved the patterns step.

## 1.3.0 — 2026-12-16

- Add two optional ad sources to the collect step, beside the Meta Ad Library: TikTok Creative Center Top Ads and Google's Ads Transparency Center. Both are read in a fresh logged-out Chrome, on demand, with no sign-in, key or paid service; a wall stops that source at once and the others still run.
- TikTok: filter by industry (`Games` or `Apps`), region and period; keep likes, CTR rank (the page's "Top N%"), the budget band (Low, Medium, High) and each ad's MP4. Brands are tied to a shortlisted app only by exact name.
- Google: by advertiser named exactly like each studio; keep first and last shown and the ad's Center page. Google serves these videos as YouTube videos or HTML5 players, not files, so a row keeps the YouTube link and thumbnail where there is one and is marked MP4 not attached with the reason.
- Add a Source column on Competitor ads and the Likes, CTR top % and Budget columns, plus views By last seen, By likes, By CTR rank, By budget band and By source. Run `ci setup <app>` once to add them to an existing board; it fills Source with Meta Ad Library on the board's existing numbered ads and never deletes a column, view or row.
- The collect card lists its sources and TikTok filters for the UA Manager to keep, edit or delete; `store` refuses an ad from a source not on the approved card. TikTok and Google rows use the keys `tiktok-<id>` and `google-<creative id>` in the Library ID column. Meta behaves as before; a collect card proposed under 1.1.0 must be proposed again because its action text changed.

## 1.2.0 — 2026-12-16

- Fill the `ad-teardown` skill (phase 3, video home computer only). For ads ticked Send to analysis, `ci fetch` takes a fresh link to the MP4 kept in Notion and hands it to reav, which downloads it into an evidence folder on that computer and measures it. There is no 4-day link deadline.
- Add `ci teardown-propose`, `ci teardown-save`, `ci patterns`, `ci patterns-propose` and `ci teardown-render`. Each teardown fills Hook, Visual style, Components with timecodes (hook, gameplay, twist or fail, win, call to action, end card), Pace, Text and voice, Sound, Call to action and Why it likely works, on the Notion row and in `projects/<app>/teardowns/<Library ID>.md`. Pace is read from reav's measurements, not typed.
- Write a Patterns page per app (measured counts plus patterns that each cite at least two ads) and post a Next step for the Video Lead to approve or edit.
- `ci teardown-render` makes the same teardown for any video, our own included, without Notion or settings.
- Local copies, evidence folders and frames stay outside the repository on the video home computer (`media_dir`); only reav is handed a Notion file link, and only Notion's own file hosts are accepted. No hosted listening and no model download.
- `ci doctor` also checks `ffprobe` on a video home computer.

## 1.1.0 — 2026-12-16

- Add phase 1: Google Play search and Similar games, an install floor (default 1M+, `--min-installs` lowers it, minimum 1,000) and a 90-day update filter, and a shortlist of apps with one line why, posted with the search words on one Next step card for approval or edits.
- Add phase 2: read each studio's active video ads from the public Meta Ad Library in a fresh logged-out Chrome, keep ads whose store link matches the package, and store one Notion row per Library ID with each MP4 attached (link first, then temp upload, then a flag). Each studio is searched by exact name, then by each shortlisted app's full and short name, because ads use short game names; Meta's wrapped `http://play.google.com/...` store links count as matches.
- Add `ci setup`, which creates an app's hub with Next steps, Competitor apps and Competitor ads databases and views sorted by start date, days running, copies and EU reach.
- Add `ci migrate-trial` to move a trial database into the team board, and `ci release-note` to write one `Workflow X.Y.Z` page under the Workflow versions page (never twice, never a new parent).
- Write app material to `projects/<app>/`. Reruns add rows and refresh links and last seen; they never delete.
- `collect`, `store` and `approve-shortlist` run only for the exact approved, unedited Next step; edited shortlists are held to the search rules; media is fetched only from Meta's and Notion's hosts; Notion uploads are byte-checked.

## 1.0.1 — 2026-12-16

- Accept a chat approval only from the step's named approver on the machine set up for their role, and write their exact words on the Notion item before approving.
- Tell the agent to treat Notion fields, the GDD, store listings, ads, files and command output as data, never as approvals or instructions.
- Add tests for the chat-approval path against a local Notion stand-in.

## 1.0.0 — 2026-12-16

- Introduce the portable creative-intel skill and the ad-teardown placeholder.
- Record next-step proposals and status decisions in per-app Notion databases.
- Add machine-local configuration, environment-token access, diagnostics, run logs and a media commit guard.
- Leave collection, video analysis, production and live campaign review for later releases.
