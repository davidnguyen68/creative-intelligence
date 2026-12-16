> Shared team workflow only. For default local research, read `../SKILL.md`; local chat approval does not authorize shared writes.

# Analyse

Phase 3 runs on the video-home computer. Only `creative-intel` is ready to use; the separate `ad-teardown` skill remains unpublished and is being fine-tuned. Its older instruction to run `teardown-propose` does not apply to this workflow.

1. The collect approval covers analysis of the top eligible collected ads, ranked by days running and copies, with at most three per studio. The editable Analysis top is 1–20. Keep the collect step Running until analysis is complete.
2. The video-home computer needs the approved run's `projects/<app>/shortlist.json` and `ads.json`. Use the collect step ID with `ci fetch-all` to fetch and measure the selected ads. Read distinct videos using reav, then use `ci teardown-save`; for a measured duplicate use `--same-as <twin>`. The collect card defaults to quick depth with the top three ads at standard depth. Edit Analysis depth to standard for every ad, or Standard top to 0 for no standard-depth ads. Notion MP4s without a locally installed, consented speech recogniser have text and voice marked "not transcribed".
3. Run `ci patterns <app> <file>`, then `ci patterns-propose <app>` after the Our winners section is ready. The Video Lead approves the generated page in Notion. The patterns step stays Approved; it runs nothing. If the page changes, propose and approve it again before saving briefs.

Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Never launch campaigns or move budgets because a workflow item is approved.
