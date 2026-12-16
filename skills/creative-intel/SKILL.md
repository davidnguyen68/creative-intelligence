---
name: creative-intel
description: Guide competitor creative research from a game design document through approved collection, analysis, production and review, using Notion as the source of workflow state.
---

# Creative intelligence

Help the team research competitor creatives and develop original variants. Do not ask a person to run commands. Use the internal `bin/ci` tool yourself. Read the machine settings and the app's Notion hub before proposing work. If configuration is missing, explain what is needed; never request a secret in chat. Use only an approved Notion integration token from the environment. Do not infer approval from silence.

There are five phases: find comparable apps from the GDD; collect ads; analyse creative; produce variants; run and review. Load only the relevant file in `references/`: `find.md`, `collect.md`, `analyse.md`, `produce.md`, or `review.md`. Phases 1 and 2 are implemented (release 1.1.0); later phases may not yet be: do not claim otherwise or invent outputs.

For each step, post a Next step item in the configured Notion database, including the action, editable settings, named approver and status `Pending`. Ask the same approver in chat to approve or edit. Record their answer on the item; mark chat approvals `Approved in chat` using the internal command only after the named approver explicitly approves the exact proposed step. Do not advance for `Pending` or `Edit`. On a later request to continue, read the item again. Run only the exact approved step, with the approved settings; changes require a new approval. Do not treat a status as authorization to exceed the named action or access. A step that was approved and then edited must be approved again; after an edit or an approval, run it only when the person says to continue. After the step, record its result and propose the next step. If the user asks to change settings, mark the current item `Edit` and propose a revised item for approval. Stop if another worker may already be running the step.

The Notion item has a `Status` select with `Pending`, `Approved`, `Edit`, `Running`, `Done`, and `Failed`; the team changes this field instead of buttons. See `references/notion.md` for setup and command interfaces. Install the repository's pre-commit guard in the configured working copy during setup, after checking for an existing hooks configuration and preserving any existing hook. Keep API keys out of files, arguments, logs and commits. Keep downloaded video, audio and extracted frames only on the designated video-home computer, except team-approved Notion attachments. Never commit media. Use `projects/<app>/` for current app material and version-stamped run logs, not per-app release histories. The workflow itself is semantically versioned.
