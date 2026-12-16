# Analyse

**Analyse.** Phase 3 runs only on the video home computer, using the `ad-teardown` skill, which wraps reav. The UA Manager approves the list of ads; the Video Lead approves the patterns.

1. `bin/ci teardown-propose <app>` posts one Next step card listing the ads ticked Send to analysis that have an MP4 in Notion and no teardown yet (up to 20; the board's default is the top 10 by days running, then copies). The UA Manager approves or edits the list.
2. After approval and the confirmed move to Running, follow the `ad-teardown` skill for each listed ad: `bin/ci fetch`, reav's reading, `bin/ci teardown-save`. Each teardown fills Hook, Visual style, Components, Pace, Text and voice, Sound, Call to action and Why it likely works, plus the naming guide's intro and outro codes (the Intro code and Outro code columns, which BI can group by), on the ad's row and in `projects/<app>/teardowns/<Library ID>.md`.
3. Then `bin/ci patterns <app> <file>` (the patterns file may carry an optional `contrast: {ads, what}`: 1 to 5 saved ads that ran under 7 days, ticked for analysis like the others, and what the long-runners do that these did not; they are kept out of the pattern counts and shown in their own section) writes the app's Patterns page, and `bin/ci patterns-propose <app>` posts the Next step card for the Video Lead (role `video_lead` in `approvers`) to approve or edit. Approval starts phase 4; it runs nothing here.

Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Ask for missing facts instead of guessing. Do not launch campaigns or move budgets merely because a workflow item is approved.
