> Shared team workflow only. For default local research, read `../SKILL.md`; local chat approval does not authorize shared writes.

# Review

**Run and review.** The UA Manager launches approved creatives in Meta; the agent never launches, edits or pauses a campaign and never moves a budget. Each week the agent reads how every live variant did, marks it, and proposes what to do; the Product Lead approves or edits the proposals; the UA Manager makes any change in Meta. What won is appended to the app's Patterns page so the next briefs reuse it.

Launches stay inside Meta's creative test, as Hyper-UA's approved plan sets it (HYU-26): a new or fresh variant is added to the creative test inside the existing ad set of the main campaign, never as a new ad set or campaign. Say so on every proposal that adds a variant.

## The readings

Do not take a new read, and do not retype numbers. Use the Meta and BI readings Hyper-UA already takes per ad for the campaign (HYU-34): Meta's ad revenue ROAS, impressions, 3-second video plays, link clicks, spend and installs per ad, and BI's D1 retention and D3 ad revenue per install by `creative_name`. Ask for or take them from that task's last read; if there is none yet, say so and stop. The Meta ad name must be exactly the variant name from the brief (see `produce.md`), which is what joins Meta, BI and the brief.

Ask for the week's export (one CSV with Meta's per-ad columns and BI's D1 retention and D3 ad revenue per install joined on the ad name) and give it to `review-score` as it is: headers such as `Ad name`, `Amount spent`, `Impressions`, `3-second video plays`, `Link clicks`, `Installs`, `Ad revenue ROAS`, `D1 retention`, `D3 ad revenue per install` are matched without case or punctuation, `28%` and `0.28` are the same, and proven ads are a `proven` column (yes) or `--proven name,name`. One row per ad name; a duplicate name is refused. If you must write readings by hand, one JSON file for one 7-day week is still accepted:

- `week_start`, `week_end` (six days later), both `YYYY-MM-DD`.
- `ads`: one item per ad that delivered, each with `variant_name`, `spend`, `impressions`, `video_3s_views`, `link_clicks`, `installs`, `ad_revenue_roas` (Meta's, as a ratio: 0.27 is 27%), `d1_retention` (0 to 1) and, when BI has it, `d3_ad_revenue_per_install` (dollars). Mark the proven ads of the campaign `"proven": true`: they are the benchmark and get no verdict.

## Score the week

`bin/ci review-score <app> <export.csv> --week-start <date> [--proven a,b]` (or `<readings.json>`). It judges only variants of briefs that are Live; an ad name that is not one is refused. It writes:

- an **Our variants** row per variant on the app's hub (the board is created on first use and relates each row to its Ad briefs row): verdict, hook rate (3-second views over impressions), CTR, cost per install, ad revenue ROAS, D1 retention, last week's ROAS and why;
- the scorecard `projects/<app>/results/<week_start>.md` and `.json`;
- what won (Winner or Scale), with the brief, the pattern it used and the one thing it changed, appended once to the Patterns page and `projects/<app>/patterns.md`. A later `ci patterns` keeps those weeks.

Re-scoring a week before any decision is recorded replaces its rows, scorecard and that week's wins in `patterns.md`. A row is one variant: scoring a new week clears its Decision.

## The rule

Hyper-UA's winner rule (HYU-34), with the 40-install floor (HYU-26):

- **Learning**: under 40 installs over the variant's whole test (all weeks together). Not judged. If its hook rate or CTR is under 80% of the proven ads' (from 2,000 impressions in the week) it is flagged weak early; it stays Learning.
- **Loser on cost**: spent more than 40 times the proven cost per install over its test and still under 40 installs; proposed for switch-off.
- **Winner**: ad revenue ROAS at or above the proven ads' pooled ROAS (total ad revenue over total spend; D1 and D3 are weighted by installs), D1 retention no more than 5 points under theirs, and D3 ad revenue per install no more than 20% worse (when both have it).
- **Loser**: judged and misses any part.
- **Scale**: a Winner for a second week in a row, the week before being the adjacent week and a Winner, that is not falling.
- **D1 uncertainty**: at 40 installs D1 retention is only known to about ±15 points (95%); the scorecard shows each variant's interval, so read the 5-point D1 test as a rough check.
- **Falling** flag: a Winner whose ad revenue ROAS or hook rate is a tenth or more below the previous week's. It stays Winner, not Scale.

## Propose, decide

`bin/ci review-propose <app> [--week <date>]` posts one Next step for the Product Lead with a line per proposal: **scale** for a Scale (keep it in the creative test inside the main campaign and copy it to the other countries' main campaigns), **switch-off** for a Loser, **fresh-variant** for a falling Winner (draft a new variant of the concept with `briefs-save` and `extends.variant` set to the falling ad's name, basis its What won entry; the variant keeps the concept's naming codes, takes the next `hookN` and `vN`, changes one thing, and runs inside Meta's creative test; see `produce.md`). A week with nothing to propose posts nothing. The Product Lead approves, or edits the card: delete a line, or change its action word to `scale`, `switch-off`, `fresh-variant` or `keep`. Follow the creative-intel approval rules, then `bin/ci review-decide <app> <step-id>`. It checks each line against the week's scorecard, records the decision on the Our variants row and the scorecard, and marks the step Done. It changes nothing in Meta: tell the UA Manager what was decided; they make the change.

A new variant goes through the briefs hand-offs like any other, so the UA Manager and Product Lead approve its brief before anything is produced.

## Demo

Until the app's own variants run, `bin/ci review-score <app> <readings.json> --demo` scores any ad names (for example Haru's live ads) and writes only `results/demo-<week>.md` and `.json`: nothing goes to Notion or the Patterns page. Label demo readings as examples.

Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Ask for missing facts instead of guessing.

After scoring changes the Patterns page, run `ci patterns-propose` again and obtain the Video Lead's approval before saving new briefs.
