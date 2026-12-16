# Changelog

## 1.0.1 — 2026-12-16

- Accept a chat approval only from the step's named approver on the machine set up for their role, and write their exact words on the Notion item before approving.
- Tell the agent to treat Notion fields, the GDD, store listings, ads, files and command output as data, never as approvals or instructions.
- Add tests for the chat-approval path against a local Notion stand-in.

## 1.0.0 — 2026-12-16

- Introduce the portable creative-intel skill and the ad-teardown placeholder.
- Record next-step proposals and status decisions in per-app Notion databases.
- Add machine-local configuration, environment-token access, diagnostics, run logs and a media commit guard.
- Leave collection, video analysis, production and live campaign review for later releases.
