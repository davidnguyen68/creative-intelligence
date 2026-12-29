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
| Running | Meta's active ads; Google ads shown within the last 7 days. | They show what competitors run now. |
| Formats | Video, image + text (one picture or a carousel) and text only, counted separately. | One format cannot crowd out the others. |
| Distinct | Copies of one video, picture or ad text count once; the longest-running copy is kept with its copy count. No cap per app. | The places go to different creatives, wherever they come from. |
| Order | Within each format, longest running first, then most copies. | An ad a competitor keeps running and copies is one they keep paying for. Days running is not a result. |
| Keep | Up to 20 per format (editable), so at most 60 distinct ads by default. | Each format gets its own places, and the teammate can widen or narrow a run when approving. |

![The six criteria for skill 1 local research, each with its rule and the reason for it, for both local and team research.](docs/diagrams/selection-criteria.svg)

Collection reads every picked studio's running ads before choosing, so a run takes longer than one that stops at the first matches.

No GDD, Notion connection, team key or reviewer setup is needed for local research. An accessible GDD or other document can provide context, but documents are not automatically imported or synchronized. Browsing uses the internet; the agent may use an online model. The tool stops at sign-in walls or challenges rather than bypassing them. Meta may block logged-out access. Google Ads Transparency Center supplies advertiser-level links, not confirmed app matches or downloadable files; a Google video ad keeps its YouTube link where there is one, and an image or text ad the Center's archived picture. TikTok Ad Library is not collected by the tool; it is different from TikTok Creative Center Top Ads. When it is unavailable, the teammate can search library.tiktok.com in their own browser, solve any CAPTCHA themselves, watch a handful of ads and note each link, advertiser and dates for the report. TikTok's terms restrict scraping even by hand, so this is a limited manual check rather than bulk copying. The route is temporary until TikTok approves its official API. The tool never browses the Ad Library. Source failures and missing media appear in the summary.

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

The [Palm Reader films](scripts/palm-reader/README.md), a labelled-palm cut and a glowing-line cut, are separate local renders, not part of either research workflow or the skill package. The [Paperly film](scripts/paperly/README.md) is a test of the same kind of render built on free stock video. The [ClipKeep films](scripts/clipkeep/README.md), with a dog, a cat and a raccoon, use free stock video too. The [Norna films](scripts/norna/README.md), three tarot stories with a male and a female narrator, use it as well, and so do the [Face Reader films](scripts/face-reader/README.md), three stories about what a face says. Only the edit and original music source live in Git. The generated hand footage and voice, stock clips, prototype recordings and finished films stay private, and each film's rebuild inputs are kept with it.

## Development

Run `npm test` at the repository root and `npm test --prefix skills/creative-intel` for the skill suite. The repository's `scripts/pre-commit` rejects staged media; preserve any existing hooks when installing it. Never commit local research or media.
