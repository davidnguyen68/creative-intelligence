# Produce

**Produce.** Draft multiple original variants, grounded in the analysis rather than copying competitor assets. Start from the app's Our winners section on its Patterns page (hooks that already worked for us) when it exists, then the competitor patterns; say which each variant draws on. The UA Manager and Product Lead approve briefs; the Video Team produces; the Product Lead approves final cuts. Nothing here launches a campaign or moves a budget.

Start only after the Video Lead approved the patterns step. `bin/ci briefs-save` refuses before that.

## Draft a brief

Read `projects/<app>/patterns.md`, the saved teardowns and the app's GDD. For each concept write one JSON file in a private temporary location:

- `title`, `idea` (what the viewer sees, in two or three sentences).
- `game_code`: the app's code from the studio's creative naming guide, two letters and `a` (Android) or `i` (iOS), such as `hsa`. A new game needs its code added to the guide; ask the Product Lead if you do not have it. It is fixed in `projects/<app>/naming.json` on first use.
- `theme`, `recipe`: lowercase codes of 2 to 12 letters or digits, no underscores. `intro` from `drama ugc asmr mini slide meme cont cute na`; `outro` from `wincta losecta urgcta dramcta bencta gall`.
- `pattern`: the exact title of a pattern on the Patterns page; `reference_ads`: Library IDs from the ads that pattern cites.
- `footage`: which of our own footage to use. Never competitor footage; competitor ads are reference only, and `ci` refuses a footage field that names one.
- `base`: `hook` and `length_seconds` of the control cut (9:16).
- `variants`: 3 to 5 items, each `{change, value, why}` with `change` one of `hook` (value: the new hook), `length` (value: seconds) or `ratio` (value: `4:5` or `1:1`, the framing the variant is composed for). One change per variant; every cut is still delivered in 9:16, 4:5 and 1:1.

Run `bin/ci briefs-save <app> <file>`. It builds the variant names, the reav recipe and the length and cuts fields, writes the Ad briefs row (Status `Draft`) and `projects/<app>/briefs/<title>.md`. Saving a Draft again updates it; an approved brief is never overwritten, so a changed idea is a new title.

## Variant names

The name is the guide's filename without `.mp4`: `game_vid_theme_recipe_intro_outro_dims_vN`. `dims` is `hookN` for a hook variant, `4x5` or `1x1` for a ratio variant, then the length such as `15s`. The control is `v1`, variants follow. Tell the Video Team to name the file `<name>.mp4`, tell the UA Manager to give the Meta ad exactly that name, and BI joins results on it. Cut files for the other ratios keep the name and sit in a folder per ratio.

## Hand-offs

Each hand-off is a Next step with Approve and Edit. `bin/ci briefs-propose <app> [--gate approved|production|final|live] [--brief <id>]` posts one step per approver; `bin/ci briefs-advance <app> <gate> <step-id>...` moves the brief after every approver's step is Running (ids in approver order). Follow the creative-intel approval rules for each approver.

| Gate | From to | Approvers |
| --- | --- | --- |
| approved | Draft to Approved | UA Manager, Product Lead |
| production | Approved to In production | Video Lead |
| final | In production to Final cut approved | Product Lead |
| live | Final cut approved to Live | UA Manager |

Propose `final` when the Video Team delivers the cuts and `live` when the UA Manager has named the Meta ads after the variants. `bin/ci briefs-list <app>` shows each brief and its next gate. Each step must have an explicit owner, a named approver, inputs and outputs, a time limit and a proposed action. Ask for missing facts instead of guessing.
