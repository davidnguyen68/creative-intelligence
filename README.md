# Creative intelligence

A portable Agent Skills pack for a five-phase creative research workflow. `creative-intel` guides the workflow and `ad-teardown` is a placeholder for the later video-home implementation. Later releases add the collector, teardown, briefs and review. Nothing in this release launches campaigns or downloads videos.

Install both skills with `npx skills add <owner>/<repo> -g` in a supported agent. Ask the agent to set up and run creative intelligence; people do not need to type workflow commands. The agent reads `skills/creative-intel/references/notion.md` for configuration and the `ci` interface. The selected run trigger is on request: no scheduler is installed. The agent can create a database on each app hub after the hub is shared with a team integration and the team approves the write. Supply the Notion integration token as `NOTION_TOKEN` in the environment, and keep it outside this repository.

Use Node 22 or newer. Configure the guard in each working copy by setting Git's `core.hooksPath` to the absolute path of this repository's `scripts` directory. The `pre-commit` hook rejects staged video, audio and image files by extension or content type. Git hooks are local and can be bypassed; use an additional server-side policy if the repository is hosted. Settings remain outside the repository, app working material goes in `projects/<app>/`, and media belongs on the designated video-home computer or an explicitly approved Notion attachment.

The workflow uses semantic versions and `CHANGELOG.md`; release tags apply to the whole pack, not individual apps. A release also needs a Notion Workflow versions entry. This first release is a foundation, not a completed collector or analysis system.
