# Creative intelligence

Find comparable apps and public ads locally with skill 1. The teammate approves the app, features, search terms, sources, a limit per ad format, an install floor and an optional comparable-app maximum; the agent does the research on their computer. A run returns video ads, image + text ads (a single picture or a carousel) and text-only ads. Nothing is sent to Notion automatically. After research, the teammate can use the manual export or separately confirm a text-only report under a verified Hyper Cats Studio page.

## Start local research

1. Clone this repository and open the clone in a local agent. You need Node 22 or newer, npm, Chrome and Git. The agent installs the locked dependency if needed.
2. Ask **Claude Code**: `/creative-intel Find ads for [app]`, or **Codex**: `$creative-intel Find ads for [app]`. With another local agent, ask it to read `skills/creative-intel/SKILL.md` and find ads for your app.
3. Describe the app's distinguishing features. Check and approve the proposed search words, sources, limits and install floor in chat. The defaults are up to 20 ads per format and apps with at least 100,000 Google Play installs. An optional positive maximum limits comparable apps, not ads per app; by default there is no fixed maximum. Change settings before approving; a changed scope or new run needs fresh approval.
4. Review `research-local/<app>/<run>/SUMMARY.md`, the JSON records, the playable videos in `videos/` and the pictures in `images/`. This folder is ignored by Git. `REPORT.md` and `ADS.csv` provide a text-only manual export. Media stays local.
5. Optionally ask the agent to save the report to Notion. Connect your own client to Hyper Cats Studio and provide a page link. The agent checks the connection and destination, previews every row and asks for a separate Save confirmation. If a check or save fails, use the manual export instead. The new report inherits the chosen page's visibility; it does not modify the team board.

## How skill 1 picks the ads

| Criterion | Rule in a local run | Why |
| --- | --- | --- |
| Apps | Picked apps that match the described features and have at least 100,000 Google Play installs (editable). Unread installs never pass; an optional maximum limits the number of comparable apps. | Ads come from proven, comparable games. |
| Running | Meta's active ads; Google and TikTok ads shown within the last 7 days. | They show what competitors run now. |
| Formats | Video, image + text (one picture or a carousel) and text only, counted separately. | One format cannot crowd out the others. |
| Distinct | Copies of one video, picture or ad text count once; the longest-running copy is kept with its copy count. No cap per app. | The places go to different creatives, wherever they come from. |
| Order | Within each format, longest running first, then most copies. | An ad a competitor keeps running and copies is one they keep paying for. Days running is not a result. |
| Keep | Up to 20 per format (editable), so at most 60 distinct ads by default. | Each format gets its own places, and the teammate can widen or narrow a run when approving. |

![The six criteria for skill 1 local research, each with its rule and the reason for it, for both local and team research.](docs/diagrams/selection-criteria.svg)

Collection reads every picked studio's running ads before choosing, so a run takes longer than one that stops at the first matches.

No GDD, Notion connection, team key or reviewer setup is needed for local research. An accessible GDD or other document can provide context, but documents are not automatically imported or synchronized. Browsing uses the internet; the agent may use an online model. The tool stops at sign-in walls or challenges rather than bypassing them. Meta may block logged-out access. Google Ads Transparency Center supplies advertiser-level links, not confirmed app matches or downloadable files; a Google video ad keeps its YouTube link where there is one, and an image or text ad the Center's archived picture. Source failures and missing media appear in the summary.

TikTok Ad Library ads come only through TikTok's official Commercial Content API, with each teammate's own key from their environment or a Git-ignored `.env` file, because TikTok's terms restrict scraping and its website shows CAPTCHAs. The API covers ads shown in the EU, Norway, Iceland, Liechtenstein, the United Kingdom and Switzerland, not Brazil or Türkiye. An ad counts for a picked app only when its download link names that app; the rest are unverified, as Google's are. [Getting a key](skills/creative-intel/SKILL.md#tiktok-ad-library) needs TikTok's approval. Without one, the teammate can search library.tiktok.com in their own browser, solve any CAPTCHA themselves, watch a handful of ads and note each link, advertiser and dates for the report. The tool never browses the Ad Library. The Ad Library is a different source from TikTok Creative Center Top Ads.

## Separate shared workflow

The existing Notion-based team workflow, its approvals and its setup remain available when explicitly requested. It applies the same six criteria to Meta and Google, with a separate named approval for the selected batch before storage. Video analysis remains limited to the top 10 eligible videos, at most 3 per studio by default. See [the shared team guide](docs/team-workflow.md) and [the team skill instructions](skills/creative-intel/references/team-workflow.md). Local approval does not authorize shared writes. The shared workflow retains its own workspace and approval rules. No campaign or budget action is automated.

Only `creative-intel` is published as ready. `ad-teardown` remains unpublished and is being fine-tuned; it is not needed for local research.

## Workflow diagrams

Skill 1 defaults to local-first research; an app name is enough to begin, and an accessible GDD or specification can add context. Each step of a local run applies one of the criteria above. The separate team workflow uses Notion for shared records and named approvals.

![Local research in seven steps, from the approved scope through the install floor and three ad formats to the summary, above the separate team workflow.](docs/diagrams/workflow.svg)

Local findings stay in `research-local/<app>/<run>/`, outside Git: videos, pictures, ad text, the summary and the manual export. A separately confirmed Studio report contains only the reviewed text and table; the media stays local. The agent uses an [offline decision check](skills/creative-intel/references/studio-report.md#offline-decision-check) to evaluate connector observations, not to connect or write. In team workflows, Notion is the shared board and holds approved competitor MP4 and picture attachments; reav analysis downloads local working copies only on the designated video-home computer, and local media stays outside the repository.

![Local research files and media stay on the teammate's computer; an optional confirmed text report can go to a chosen Studio page, separately from team records.](docs/diagrams/system-boundaries.svg)

The local-first run and team Notion run have different inputs and approval boundaries.

![Who does what in a local run, from the teammate's approval to the summary, alongside the separate Notion approval sequence.](docs/diagrams/run-sequence.svg)

## Private film source

The [Palm Reader films](scripts/palm-reader/README.md), a labelled-palm cut and a glowing-line cut, are separate local renders, not part of either research workflow or the skill package. The [Paperly film](scripts/paperly/README.md) is a test of the same kind of render built on free stock video. The [ClipKeep films](scripts/clipkeep/README.md), with a dog, a cat and a raccoon, use free stock video too. The [Norna films](scripts/norna/README.md), three tarot stories with a male and a female narrator, use it as well, and so do the [Face Reader films](scripts/face-reader/README.md), three stories about what a face says. The [ThingPal films](scripts/thingpal/README.md), three stories about ordinary things that come alive, turn stock objects into pets inside the app. The [Art Story “Start the party” film](scripts/art-story/start-the-party/README.md) rebuilds the puzzle game’s own screen from the studio’s earlier ad, and its tune gains a player with each guest dragged into the picture. The [Art Story “Page 12” film](scripts/art-story/page-12/README.md) shows the same kind of puzzle on the phone of a reader who is stuck in a thick book and plays *The Secret Garden* instead. Only the edit, original music source and local checks live in Git. The generated hand and dance footage and voice, stock clips, prototype recordings, game art and finished films stay private. Each film's rebuild inputs are kept with its private review copy, except ThingPal's input pack, which is not archived for the long term.

### Check each AppBiz film before the story card

1. Use the rebuild instructions above for the app. **Before showing the story card**, run [the local check](scripts/check_film.py) on each cut and voice you plan to show. Use the same input folder, story, voice and finished MP4 as the render. Each film guide gives the matching command. For example:

   ```sh
   python3 -B scripts/check_film.py norna "$INPUTS" "$OUTPUT/Norna-After-the-rain-female.mp4" --story rain --voice female
   ```

   Use the render environment, plus Pillow for transparent text layers and FFmpeg with `ffprobe` and the `ebur128` loudness filter. Nothing is uploaded or written to the film.
2. Go to each reported second or frame (counting from zero). **0** means no automatic flags, **1** means review the listed moments or sound level, **2** means the check could not finish. Check the inputs if the shape, frame rate or frame count differs. A proportional smaller copy at the same frame rate and length works. The program cannot identify a different voice or cut of the same length.
3. Fix confirmed faults and check the corrected export. Watch and listen to the whole film against the script, including all gestures and taps. The maker’s check does not replace the one informed AI review, David’s viewing and listening, or separate permission to publish.

| Check | What to review and why |
| --- | --- |
| Captions | The source’s moving text or label boxes leave the frame or intersect on the same frame. Even a one-frame handover can show two captions. A box includes the space within the label, so check the actual picture. |
| Speech | No part of a scripted line coincides with its own caption, spoken title, answer label or marked phone reading. For example, Face Reader’s “And then, it said this” and the following highlighted words are checked separately. This checks timing, not a transcription or recognition of letters in the MP4. |
| App | During app shots only, a crop inside the screen has almost no contrast, or barely changes for a second. This avoids counting movement outside the phone. A deliberate hold can be flagged; camera movement can hide a stalled app. |
| Flash | One picture differs sharply from both neighbours, which resemble each other. A lasting cut is not a flash. Both the whole picture and the app crop are checked. |
| Sound | Integrated loudness (perceived volume across the film, in LUFS) and true peak (highest reconstructed level, in dBTP) come from the finished audio. Review outside −16 to −12 LUFS around the renderers’ roughly −14 target, or a peak at or above 0 dBTP where sound can distort. |

The picture rules are local review thresholds, not platform specifications. [The check](scripts/check_film.py) reads every frame at 90 × 160 in shades of gray. On a 0–255 scale, it flags brightness spread (standard deviation) below 3, average pixel change from the start of a hold no greater than 0.65, and jumps over 30 on both sides of a frame when the neighbours differ by less than a third of the smaller jump. When changing a cut or adding an app, keep [the source mappings](scripts/film_sources.py) in step with its caption layout, spoken lines, marked passages and the times and areas where the phone is visible.

## Hearing reference videos

Before planning an ad from a reference or rival video, an agent that cannot take in sound can run [the local listening tool](scripts/listen/README.md) on an Apple Silicon Mac. It reports speech with times, music and sound effects, and answers questions about a chosen moment. Nothing is uploaded; one setup step downloads about 8 GB of models. It is separate from both research workflows, and its account of a soundtrack is not a person listening.

## Preview clips without a video model

[Flipbook](scripts/flipbook/README.md) makes short, lively clips of Haru, Kuku and the turtle Yuki on the Mac mini from a list of what they do, where, when and how fast. It moves the studio's own drawings part by part and redraws no character. Nothing is uploaded and nothing costs money; the art and sounds stay outside Git. It makes previews, not finished ads, and is separate from both research workflows.

## Development

With Node.js and Python 3 (and FFmpeg for the listening tool's video tests, which are skipped without it), install the skill's dependency with `npm ci --prefix skills/creative-intel`, then run `npm test` at the repository root and `npm test --prefix skills/creative-intel` for the skill suite. The repository's `scripts/pre-commit` rejects staged media; preserve any existing hooks when installing it. Never commit local research or media.
