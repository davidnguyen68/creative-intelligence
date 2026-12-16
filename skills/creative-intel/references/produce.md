> Shared team workflow only. For default local research, read `../SKILL.md`; local chat approval does not authorize shared writes.

# Produce

**Produce.** Draft multiple original variants, grounded in the analysis rather than copying competitor assets. Start from the app's Our winners section on its Patterns page (hooks that already worked for us) when it exists, then the competitor patterns; say which each variant draws on. The UA Manager and Product Lead approve briefs; the Video Team produces; the Product Lead approves final cuts. Nothing here launches a campaign or moves a budget.

Start only after the Video Lead approved the patterns step. `bin/ci briefs-save` refuses before that.

## Draft a brief

Read `projects/<app>/patterns.md`, the saved teardowns and the app's GDD. For each concept write one JSON file in a private temporary location:

- `title`, `idea` (what the viewer sees, in two or three sentences).
- `game_code`: the app's code from the studio's creative naming guide, two letters and `a` (Android) or `i` (iOS), such as `hsa`. A new game needs its code added to the guide; ask the Product Lead if you do not have it. It is fixed in `projects/<app>/naming.json` on first use.
- `theme`, `recipe`: lowercase codes of 2 to 12 letters or digits, no underscores. `intro` from `drama ugc asmr mini slide meme cont cute na`; `outro` from `wincta losecta urgcta dramcta bencta gall`.
- `basis`: what the brief builds on, one of
  - `{kind: "competitor", pattern, reference_ads}`: the exact title of a competitor pattern on the Patterns page and Library IDs from the ads it cites (a top-level `pattern` and `reference_ads` still mean this);
  - `{kind: "own_winners", hook, videos}`: the title of a hook in the Our winners section and the saved own-winner YouTube ids that hook cites;
  - `{kind: "weekly_win", week, variant}`: a What won entry, by the week's start date and the winning variant's name. The recipe is measured from the references of the brief that variant came from.
  Start from our own winners or wins before competitors' patterns, and say which each variant draws on.
- `footage`: which of our own footage to use. Never competitor footage; competitor ads are reference only, and `ci` refuses a footage field that names one.
- `base`: `hook` and `length_seconds` of the control cut (9:16).
- `variants`: 3 to 5 items, each `{change, value, why}` with `change` one of `hook` (value: the new hook), `length` (value: seconds), `ratio` (value: `4:5` or `1:1`, the framing the variant is composed for), `outro` (the ending: value is an outro code from the naming guide, which names the end card) or `intro` (the first frame: value is an intro code from the guide). An `intro` or `outro` variant may add `detail`, a sentence on what the new first frame or end card shows. One change per variant; every cut is still delivered in 9:16, 4:5 and 1:1. If the guide has no code for the ending or first frame you want, ask the Product Lead to add it before using it; `ci` refuses codes outside the guide.

Run `bin/ci briefs-save <app> <file>`. It builds the variant names, the reav recipe and the length and cuts fields, writes the Ad briefs row (Status `Draft`) and `projects/<app>/briefs/<title>.md`. Saving a Draft again updates it; an approved brief is never overwritten, so a changed idea is a new title.

The recipe's numbers (median average shot, shot count, component starts scaled to the brief's length) are measured on whichever references the brief cites, our own winners included, and are stored with the brief.

## A fresh variant of a Live concept

When review proposes a fresh variant for a winner that is falling, save a new brief with `extends: {variant: "<the ad's name>"}` and a `basis` (normally its `weekly_win`; leave `basis` out to inherit the extended brief's). Give `title`, `idea`, `footage` and 1 to 5 `variants`; leave `theme`, `recipe`, `intro`, `outro` and `base` out, because the new variants depart from that live cut and keep the concept's naming codes. The extended brief must be Live. The new brief is its own Draft and goes through the gates. `hookN` and `vN` numbers continue past every name already used for the same game, theme and recipe, across all briefs, so no name is reused and the BI join by name keeps working.

## Variant names

The name is the guide's filename without `.mp4`: `game_vid_theme_recipe_intro_outro_dims_vN`. `dims` is `hookN` for a hook variant, `4x5` or `1x1` for a ratio variant, then the length such as `15s`. The control is `v1`, variants follow. Tell the Video Team to name the file `<name>.mp4`, tell the UA Manager to give the Meta ad exactly that name, and BI joins results on it. Cut files for the other ratios keep the name and sit in a folder per ratio.

## Hand-offs

Each hand-off is a Next step with Approve and Edit. `bin/ci briefs-propose <app> [--gate approved|final|live] [--brief <id>]` posts one step per approver; `bin/ci briefs-advance <app> <gate> <step-id>...` moves the brief after every approver's step is Running (ids in approver order). Follow the creative-intel approval rules for each approver.

| Gate | From to | Approvers |
| --- | --- | --- |
| approved | Draft to In production, including the production hand-off | UA Manager and Product Lead |
| final | In production to Final cut approved | Product Lead |
| live | Final cut approved to Live | UA Manager |

Propose `final` when the Video Team delivers the cuts and `live` when the UA Manager has named the Meta ads after the variants.

## Final-cut check

Before the `final` gate, on the video home computer, run `bin/ci final-check <app> <brief title> <variant name> <cut.mp4>` for every variant of the brief (the brief must be In production). reav fetches and measures the cut into a new evidence folder, `compare.py` sets it beside the first cited reference that was measured on this computer, and `verify.py` runs when that reference has a reav `recipe.json`. `ci` also tests the cut's length (within 5% or 1 s) and its average shot length (within 30%) against the brief's recipe numbers. The result is kept in `projects/<app>/final-checks.json`, and `briefs-propose --gate final` refuses until every variant has a current check and lists each result on the Product Lead's card. A recorded fail is shown, not hidden; the Product Lead decides. A pass covers only what reav measured and the declared rules, never likeness, story, look or sound. `bin/ci briefs-list <app>` shows each brief and its next gate. Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Ask for missing facts instead of guessing.

After a weekly win or any Patterns-page change, run `ci patterns-propose <app>` and obtain a new Video Lead approval before saving briefs.
