# Analyse

**Analyse.** Phase 3 runs only on the video home computer, using the `ad-teardown` skill, which wraps reav. The UA Manager approves the list of ads; the Video Lead approves the patterns.

1. The collect card approves analysis of the top eligible collected ads, ranked by days running and copies. Its editable Analysis top value is 1–20. Keep the collect step Running until analysis is complete.
2. On the video home computer, use the collect step ID with `bin/ci fetch` and `bin/ci teardown-save`. Only ads in the approved top selection with a Notion MP4 are accepted. Each teardown fills the eight fields on its ad row and in the local project.
3. `bin/ci patterns <app> <file>` writes the generated section of the Patterns page. After adding Our winners, `bin/ci patterns-propose <app>` posts one Video Lead approval for the entire generated page. A changed input requires a fresh approval before briefs can be saved.

Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Ask for missing facts instead of guessing. Do not launch campaigns or move budgets merely because a workflow item is approved.
