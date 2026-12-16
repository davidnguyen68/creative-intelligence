# Analyse

**Analyse.** Phase 3 runs only on the video home computer, using the `ad-teardown` skill, which wraps reav. The UA Manager approves the list of ads; the Video Lead approves the patterns.

1. `bin/ci teardown-propose <app>` posts one Next step card listing the ads ticked Send to analysis that can be read (an MP4 in Notion, or on a Google ad its public YouTube link, which reav downloads as it does for our own winners) and have no teardown yet (up to 20). The board's default tick is the 10 longest-running ads that can be read (days running, then copies), at most 3 from one studio; an ad with no readable video is never ticked. The step's depth is quick, with the top 3 ads by signal read at standard depth. The UA Manager approves or edits the list.
2. After approval and the confirmed move to Running, follow the `ad-teardown` skill for each listed ad: `bin/ci fetch-all` once (fetches and measures every listed ad in parallel and names ads that are the same creative, by length and cuts), reav's reading of each distinct ad, then `bin/ci teardown-save` (a duplicate: `--same-as <twin>`). Each teardown fills Hook, Visual style, Components, Pace, Text and voice, Sound, Call to action and Why it likely works on the ad's row and in `projects/<app>/teardowns/<ad key>.md`. **Text and voice** is "not transcribed" on Notion MP4s unless a speech recogniser was installed locally with the person's consent; the agent reads on-screen text from the shot sheets and never invents a transcript.

`ad-teardown` is experimental: only this skill, `creative-intel`, is published as working as expected, and the teardown is still being fine-tuned with the team.
3. Then `bin/ci patterns <app> <file>` writes the app's Patterns page, and `bin/ci patterns-propose <app>` posts the Next step card for the Video Lead (role `video_lead` in `approvers`) to approve or edit. Approval starts phase 4; it runs nothing here.

Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Ask for missing facts instead of guessing. Do not launch campaigns or move budgets merely because a workflow item is approved.
