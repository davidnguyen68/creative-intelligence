# Creative intelligence

Find comparable apps and public ads locally with skill 1. The teammate approves the app, search terms, sources and download limit; the agent does the research on their computer. Nothing is sent to Notion automatically. Review the local findings and paste what you choose into Notion yourself.

## Start local research

1. Clone this repository and open the clone in a local agent. You need Node 22 or newer, npm, Chrome and Git. The agent installs the locked dependency if needed.
2. Ask **Claude Code**: `/creative-intel Find ads for [app]`, or **Codex**: `$creative-intel Find ads for [app]`. With another local agent, ask it to read `skills/creative-intel/SKILL.md` and find ads for your app.
3. Describe the app's distinguishing features. Check and approve the proposed search words, sources and download limit in chat. The default is at most 20 matching videos total.
4. Review `research-local/<app>/<run>/SUMMARY.md`, the JSON records and any playable videos. This folder is ignored by Git. Paste selected findings into Notion yourself if you want to share them.

No GDD, Notion connection, team key or reviewer setup is needed for local research. An accessible GDD or other document can provide context, but documents are not automatically imported or synchronized. Browsing uses the internet; the agent may use an online model. The tool stops at sign-in walls or challenges rather than bypassing them. Meta may block logged-out access. Google Ads Transparency Center supplies advertiser-level links, not confirmed app matches or downloadable MP4s. TikTok Ad Library is not yet implemented; it is different from TikTok Creative Center Top Ads. Source failures and missing media appear in the summary.

## Separate shared workflow

The existing Notion-based team workflow, its approvals and its setup remain available when explicitly requested. See [the shared team guide](docs/team-workflow.md) and [the team skill instructions](skills/creative-intel/references/team-workflow.md). Local approval does not authorize shared writes. The shared workflow retains its own workspace and approval rules. No campaign or budget action is automated.

Only `creative-intel` is published as ready. `ad-teardown` remains unpublished and is being fine-tuned; it is not needed for local research.

## Workflow diagrams

Skill 1 defaults to local-first research; an app name is enough to begin, and an accessible GDD or specification can add context. The separate team workflow uses Notion for shared records and named approvals.

![Default local-first research with optional GDD/doc input, alongside the separate team workflow with shared Notion approvals.](docs/diagrams/workflow.svg)

Local findings stay in `research-local/<app>/<run>/`, outside Git. In team workflows, Notion is the shared board and holds competitor MP4 attachments; reav analysis downloads local working copies only on the designated video-home computer, and local media stays outside the repository.

![Optional GDD/doc input and local findings are separate from shared Notion records and human campaign controls.](docs/diagrams/system-boundaries.svg)

The local-first run and team Notion run have different inputs and approval boundaries.

![Local-first research from app name and optional GDD/doc input, alongside the separate Notion approval sequence.](docs/diagrams/run-sequence.svg)

## Development

Run `npm test` at the repository root and `npm test --prefix skills/creative-intel` for the skill suite. The repository's `scripts/pre-commit` rejects staged media; preserve any existing hooks when installing it. Never commit local research or media.
