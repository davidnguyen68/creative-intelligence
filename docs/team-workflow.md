# Shared Notion workflow

> This guide describes the explicitly requested team workflow, not the default local research flow. Start local research from the [README](../README.md), which also lists how local research picks its ads and why. Its chat approval does not authorize shared writes.

Creative intelligence turns an app or game's design documents into a reviewed workflow for learning from competitor ads and testing original creative variants. The `creative-intel` skill coordinates work through approval steps in Notion; it runs only when requested.

> **Status of the skills.** Only `creative-intel` (find, collect, briefs, review and the learning loop) is published and works as expected. `ad-teardown` (reav video analysis) is still being fine-tuned with the team; it is in this repository but not yet published as working as expected, and `creative-intel` is fine to use without relying on it.

The goal is not to copy competitor ads or automate campaign decisions. It is to learn which creative choices appear effective, turn those patterns into testable briefs, and use measured results to improve the next round. Every phase has a named owner and approver. An approval applies only to the proposed action and settings; editing a proposal requires approval again.

## Start or continue skill 1

The assistant asks for one missing answer at a time, explains where to find it, validates it and waits. For a new app it first asks for the app name, then its existing GDD if needed. Say “help” for the current step, “stop” to stop, or “continue [app]” to resume. It skips verified information and checks the existing hub before proposing any shared write.

- **Claude with GitHub:** connect or otherwise make this repository accessible, then ask: “Read this repo and run skill 1 for me step by step.” A repository link alone does not provide access to local tools or Notion. Opened as a project in Claude Code, `.claude/skills/creative-intel` loads the guide; ask “/creative-intel Continue [app].”
- **ChatGPT:** where Skills is available, upload a skill 1 package under Skills → Add → Upload from your computer and select `@creative-intel`: “@creative-intel Start research for [app].” Build the clean upload from this checkout with `scripts/package-creative-intel.sh /absolute/path/creative-intel.zip`. If Skills is unavailable, use the GitHub request above with a repository the client can read. Availability and menus depend on your account.
- **Local Codex:** open this checkout as the project; `.agents/skills/creative-intel` points to the same source. Use `/skills` to find it, then ask: “$creative-intel Continue [app].” Installing in ChatGPT does not install it in Codex.

**What setup asks of you.** Nothing about environments, variables or allowed sites. The steps are:

1. **Connect Notion once in your assistant.** This is a one-click sign-in: claude.ai **Customize › Connectors › Notion**; in Codex the agent runs the commands, you sign in, then start a new Codex session and say “$creative-intel Continue [app]”; in ChatGPT, Notion in its connector library. The assistant reads through it: your GDD, Teamspace Home, the app hub and the team's names.
2. **Paste the team key once per Mac, at the first write.** The agent runs `bin/ci connect`, which opens a macOS dialog with hidden input. It accepts only a Hyper Cats Studio key and keeps it in the login Keychain. A connection manager copies the key from the [Notion Developer portal](https://app.notion.com/developers/connections) (the Hyper Cats Studio integration, Configuration, Show and Copy) and sends it to a teammate in a Slack direct message. The teammate pastes it only into the dialog, and the manager deletes the message afterwards. Never paste the key in chat, a file or a shell profile.
3. **Nothing else for Notion pages.** The parent page is **Teamspace Home** in Hyper Cats Studio. The team connection is already added there, so every hub, database and page skill 1 creates under it inherits access. Nobody adds a connection per page, and the assistant does not ask for a parent page.

Claude cloud threads and ChatGPT do the reading steps, then hand the first write to a computer. The assistant gives a copyable `/creative-intel Continue [app]` for Claude Code or `$creative-intel Continue [app]` for Codex; paste it on your Mac and the work continues there. Windows and Linux runners keep `NOTION_TOKEN` in the runner's protected environment. The assistant checks actual runtime capabilities: workflow commands need Node 22 or newer and the skill's locked dependencies, which the agent installs where permitted. It verifies Hyper Cats Studio and the destination, identifies each reviewer separately, and asks before shared changes. Approvals for workflow steps remain in Notion.

## Skill readiness

Only skill 1, `creative-intel`, is ready to use as expected. Skill 2, `ad-teardown`, is unpublished and still being fine-tuned with the project owner; do not present it as ready.

## The overall flow

The workflow moves from product context to approved creative tests, then uses measured results to guide the next round. Each hand-off waits for its named approver.

![Five phases from app brief through approved testing and weekly learning, with approval gates between phases.](diagrams/team-workflow.svg)

Each app has a current-material folder, `projects/<app>/`; the workflow itself has release tags and a changelog. Notion is the shared workflow board. The repository stores text and logic, not video. Notion keeps competitor MP4 attachments; reav analysis downloads local working copies only on the designated video-home computer, and local media stays outside the repository.

This view shows what the workflow reads, where shared records live, and which actions remain with people. Video is analysed on the designated computer; only text findings return to the workflow, and campaign changes stay manual.

![Inputs, Notion records, local video analysis and manual campaign decisions, with repository text outputs.](diagrams/team-system-boundaries.svg)

The separation is intentional: public collection and Notion keep the team’s shared reference; video analysis stays on the video-home machine; a supplied results export avoids signing into an ad account; and campaign changes remain a human decision.

## The five phases, step by step

### 1. Find comparable apps

**Owner:** agent. **Approver:** UA Manager.

1. The agent reads the app's existing GDD/specifications; there is no duplicate app-brief step.
2. It searches Google Play for similar apps and games, requiring the approved install floor (100,000 by default), with no update cutoff. Unread installs never pass, and the floor is editable.
3. It proposes a shortlist with the app/game name, publisher or studio, package name, and a reason for inclusion.
4. The UA Manager approves or edits the shortlist in a Notion Next step. Only the approved, unedited shortlist proceeds.

**Why:** the GDD already explains the product. Comparable products provide a focused set of advertisers rather than an unbounded search, while package names help distinguish similarly named apps and match store links.

### 2. Collect public ads

**Owner:** collector on a machine with the configured browser. **Approver:** UA Manager.

1. The agent proposes the sources, studios, install floor and limits per format for the UA Manager to approve.
2. Meta returns active video, image + text and text ads with a matching app store link. Google returns recently shown ads for an exact advertiser, as unverified advertiser-level links. Creative Center Top Ads is optional and separate from ranked picks; This shared workflow does not collect the TikTok Ad Library; skill 1's [local research](../skills/creative-intel/SKILL.md#tiktok-ad-library) does, through TikTok's official API with a teammate's own key. Without a key, a teammate can search library.tiktok.com in their own browser, solve any CAPTCHA themselves, watch a handful of ads and record each link, advertiser and dates for the report. TikTok's terms restrict scraping even by hand, so this is a small manual review, not bulk copying; the tool never browses the Library.
3. Within each format, the agent folds duplicate creatives, keeps the longest-running copy with its copy count, ranks by days running then copies, and keeps up to the approved limit (20 by default). There is no per-app or per-studio collection cap.
4. The UA Manager separately approves the exact selected batch before storage and video analysis. Existing collect cards need a new proposal.
5. The integration adds Format, Ad text and image attachments to Competitor ads without deleting existing rows, notes or media. Failed attachments are reported; Google remains link-only.

The six rules and reasons are shared with local research: feature match and the editable 100,000-install floor find proven comparable apps; active Meta and recent Google ads show current creative; separate formats avoid crowding; deduplication gives places to distinct creatives; days then copies show persistence, not performance; editable limits let reviewers set the scope.
**Why:** public libraries reveal active creative without entering an ad account. TikTok's terms restrict scraping without approval, including scraping by hand, so a tool reads the TikTok Ad Library only through the official API, and the manual route without a key is limited to a handful of ads watched and recorded by a teammate. Keeping source and library identifiers makes records traceable; separating unavailable media from an attached video avoids implying that every source provides a downloadable file.

### 3. Analyse competitor ads and our own winners

**Owner:** agent; video work runs only on the designated video-home computer. **Approver:** Video Lead for patterns (UA Manager approves the collection/winner input step).

1. The collection and exact-batch approvals set the top eligible videos to analyse (default 10, at most 3 per studio), ranked by days running and copies. The workflow uses the MP4 held in Notion; a Google ad with a YouTube link is read from that public link. Board ticks mirror this selection; changing a tick does not change the approved selection.
2. On the video-home machine, `creative-intel` uses `ci fetch-all` with both approved step IDs to pass selected videos to reav. reav downloads and measures them locally, identifies duplicates, and keeps local copies, frames and evidence outside the repository.
3. The agent records eight fields: hook, visual style, components with timecodes, pace, text and voice, sound, call to action, and why it likely works. It saves text to the Notion row and `projects/<app>/teardowns/`.
4. For our own winners, the UA Manager supplies a Google/Meta results export. The agent reads configured Creative videos lists, joins by YouTube link or exact title, ranks candidates (default installs per 1,000 impressions, each network against its own average; at least 100 spend and 40 installs; top 10), and proposes the candidates for approval. No ad account is accessed.
5. Approved own winners with public YouTube links receive the same reav teardown. Text is saved under `projects/<app>/own-winners/`.
6. Once enough competitor teardowns exist, the agent builds measured patterns citing at least two ads. It places **Our winners** before competitor patterns and proposes the combined Patterns page to the Video Lead for approval.

**Why:** timecoded component breakdowns make observations actionable instead of relying on vague taste. Our own winners are placed first because their performance is evidence from our products; competitor work remains a source of hypotheses, not proof that a tactic will work for us.

### 4. Draft briefs and variants

**Owner:** agent drafts; Video Team makes the videos. **Approvers:** UA Manager and Product Lead for the brief, Product Lead for final cut, UA Manager for launch hand-off.

1. After the Video Lead approves patterns, the agent drafts a concept grounded in a cited basis: a competitor pattern, one of our winners' hooks, or a weekly What won entry, with reference ads or videos whose teardowns measure the recipe.
2. Each brief contains a control and 3–5 variants. Each variant changes one thing (hook, length, ratio, ending or first frame), names the required cuts (9:16, 4:5 and 1:1), identifies our own footage, and includes a reav recipe derived from measured references.
3. A studio naming guide generates one stable variant name used in the brief, Meta and BI, so later results can be joined.
4. The UA Manager and Product Lead approve the brief and its hand-off to production; the Product Lead approves the final cut; the UA Manager approves the Live hand-off.
5. The Video Team creates original videos. Competitor footage is reference only and cannot be specified as production footage.
6. Before the final-cut approval, `ci final-check` runs reav's compare (and verify, when the reference has a recipe) on each delivered cut and tests it against the recipe; the result goes on the Product Lead's card.
7. A falling winner gets a fresh variant saved under the same naming codes with the next `hookN` and `vN`, so BI results still join by name.

**Why:** a control plus one-change variants makes a test interpretable. A shared name connects the creative to its results. Explicit approvals ensure a brief, production and final cut are reviewed by the people accountable for each decision.

### 5. Run and review

**Owner:** UA Manager launches and changes campaigns; agent reads supplied results and proposes decisions. **Approver:** Product Lead for the weekly recommendation.

1. The UA Manager launches approved variants in Meta's creative test and supplies weekly Meta/BI readings. The agent does not sign into either account.
2. `ci review-score` calculates hook rate, CTR, cost per install, ad revenue ROAS and D1 retention, applies the studio's winner rule, and writes a scorecard under `projects/<app>/results/` and to the related Our variants Notion board.
3. No verdict is assigned below 40 installs. A Winner must meet or exceed proven ads' average ad-revenue ROAS, keep D1 within five points, and keep D3 ad revenue per install no more than 20% worse. Scale requires a second winning week without a decline. A 10% week-over-week ROAS or hook-rate drop in the tenth week is flagged as falling and prompts a fresh-variant proposal.
4. The agent posts one Next step for the Product Lead to approve or edit proposed scale, switch-off or replacement actions. The UA Manager makes any approved campaign change in Meta.
5. The agent appends the week's learning to the Patterns page so the next brief can use it.

**Why:** minimum install volume prevents premature verdicts; repeated winning evidence is required before scaling. Separating a recommendation from execution keeps campaign and budget control with the UA Manager and Product Lead.

## How a run works

The approved trigger is on request: open any supported agent app and ask it to set up or continue an app's workflow. The agent reads the app hub and machine settings, proposes the next action as a Notion Next step, waits for the named approver, performs only the approved action, records the result, and proposes the next step. No one needs to type workflow commands. The `ci` interface is for the agent's fixed operations and diagnostics.

A run follows five steps; the agent acts only after the named approver approves the exact proposal.

![Five-step run: request, read current state, propose, wait for approval, execute and record the result.](diagrams/team-run-sequence.svg)

An approval is not permission to access unrelated systems, change credentials or exceed the listed action. If a step is edited after approval, it must be approved again. The pack never launches, edits or pauses a campaign and never moves a budget.

## Install and set up

Use Node.js 22 or newer and a supported Agent Skills client. Install the repository's skills for the agent you use:

```sh
npx skills add <owner>/<repo> --skill creative-intel -g
```

The repository also contains the unpublished, in-refinement `ad-teardown`; install only `creative-intel`. Ask the agent to set up and run creative intelligence; the agent reads the skill instructions and performs the workflow operations. Do not paste a Notion token into chat or commit it.

Configuration is machine-local at `~/.config/creative-intel/settings.json`; app workspaces and media settings stay outside the repository. Hubs live under **Teamspace Home**, the **Hyper Cats Studio** page that already has the team connection; `ci setup` finds it without a parent page ID. The Notion key comes from `NOTION_TOKEN` or, on a Mac, from the Keychain item `ci connect` saves; never put it in settings, command arguments or repository files. Configure the machine's role, whether it is the video home, workspace, named approver IDs, time limit and app database IDs. `ci doctor` checks prerequisites and reports where the key came from, its workspace, the connected parent page, which sites answer and whether it runs in a Claude cloud thread. A video-home machine also needs reav, ffmpeg and ffprobe; the reav skill requires local access to video. See [`skills/creative-intel/references/notion.md`](../skills/creative-intel/references/notion.md) and the phase references in [`skills/creative-intel/references/`](../skills/creative-intel/references/) for exact settings and commands.

The fixed-operation interface is `bin/ci` (within the installed skill): diagnostics, Notion setup and phase-specific propose/read/save operations. The agent uses it; named team members approve in Notion. The on-request trigger does not install a scheduler.

To run the repository's deterministic local gate, use Node 22 or newer:

```sh
npm test
```

The tests use a local Notion stand-in and do not need a token or network. In each working copy, configure the pre-commit media guard with Git `core.hooksPath` pointing to this repository's `scripts` directory, after checking and preserving existing hooks. It rejects staged video, audio and image files by extension or content type; hooks are local and should be supplemented with server-side policy when hosted.

## Releases and boundaries

The skill pack is versioned as a whole with semantic versions and `CHANGELOG.md`; tags are not per-app histories. Each app has one current-material folder, `projects/<app>/`, and run logs record the workflow version used. A release also has a row under the team's existing Notion Workflow versions page.

| Release | What it added |
| --- | --- |
| 1.0.0 | Portable skills, per-app Notion next-step state, machine-local configuration, diagnostics, run logs and media commit guard. |
| 1.0.1 | Named-approver chat validation and protections against treating source material as instructions or approval. |
| 1.1.0 | Google Play shortlist, Meta collection, Notion app hub and attached MP4s. |
| 1.2.0 | reav teardown, eight analysis fields, measured patterns and video-home handling. |
| 1.3.0 | Optional TikTok and Google sources with source-specific signals and views. |
| 1.4.0 | Approved creative briefs, controls and one-change variants, stable cross-system names and hand-offs. |
| 1.5.0 | Our own winners, ranked from supplied results and placed before competitor patterns. |
| 1.6.0 | Weekly scoring, install threshold, winner/scale rules and Product Lead recommendations. |
| 1.7.0 | Teardown accepts TikTok and Google ads, ticks only ads that can be read (at most 3 per studio), fetches the whole step in one parallel command, skips duplicate creatives and defaults to quick depth. `ad-teardown` stays experimental. |
| 1.8.0 | Sound winner rule: scoring from the Meta and BI export, spend-weighted benchmark, installs over the whole test, early Weak flag, D1 uncertainty, adjacent-week Scale, network-normalised own-winner ranking. |
| 1.10.0 | Notion-only approvals, content-bound Patterns approval, combined hand-offs and preserved team notes. |
| 1.9.0 | Closes the loop from results to new variants: briefs on our winners or weekly wins, fresh variants of live concepts, ending and first-frame variants, intro and outro codes, a contrast set, and a final-cut check with reav. |
| 1.11.0 | Simpler setup: Notion connector for reading, the team key once per Mac in the Keychain, an honest `ci doctor`, cloud threads hand writes to a computer, and hubs under the connected Teamspace Home. |

**Not included:** automatic campaign launches or edits, account sign-in to Meta/Google/BI, a scheduled agent run, or video stored in Git. The team supplies result exports/readings and makes campaign changes itself. These limits protect account access and keep approval and budget decisions with their owners.
