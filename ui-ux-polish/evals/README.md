# evals: does the skill catch what it should?

Seven small static screens in `fixtures/` carry planted defects; `expected.json` lists them. Six screens have defects and `clean.html` has none, so anything reported there is a false positive. Run the evals before and after every change to the skill. A change may merge only if recall stays the same or goes up and `clean.html` stays at 0.

The fixtures use only `_base.css` and inline code, with no network and no dependencies. Their ids are neutral on purpose: a reviewer reading the HTML must not learn the answer from a name. Do not show `expected.json` or this file to a reviewer in the agent layer.

## Machine layer: `capture.mjs` alone (minutes, every PR that touches `scripts/`)

```bash
node scripts/eval-score.mjs                     # this version: serves fixtures/, runs capture.mjs --reflow on each, scores
node scripts/eval-score.mjs --scripts <old>/ui-ux-polish/scripts   # the same with an older copy of the scripts
node scripts/eval-score.mjs --metrics <dir>     # rescore captures kept with --out <dir>, no browser
```

Only items with a `metric` are scored here. An item counts as caught when, at any width, the named `metrics.json` list holds an item whose selector contains the expected `selector` (and whose `kind` matches, when one is given). The run exits 1 when an item is missed or `clean.html` reports anything, and exits 3 when ego-browser is not reachable.

To compare with the version on `main`:

```bash
mkdir -p /tmp/uiux-old && git archive origin/main ui-ux-polish/scripts | tar -x -C /tmp/uiux-old
node scripts/eval-score.mjs --scripts /tmp/uiux-old/ui-ux-polish/scripts
```

## Agent layer: a full review (slow, for changes to SKILL.md or references/)

The agent layer scores every item, including those that need judgement: D3 order, D4 thumbnails, D5 status words, D6 formats, L2, L4 and L7–L9. It compares two versions of the skill on the same prompts, following [skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator)'s with-skill and old-skill runs.

1. Snapshot both versions: the new one is this folder; the old one is `git archive origin/main ui-ux-polish | tar -x -C /tmp/uiux-old`.
2. Serve the screens with `node scripts/eval-score.mjs --serve 8765`, which serves `http://127.0.0.1:8765/<fixture>`.
3. For each version and each fixture, start a fresh agent that has only that version of the skill installed. Give it no access to `evals/expected.json` or this README, and send this prompt:

   > Use the ui-ux-polish skill in review mode on http://127.0.0.1:8765/<fixture>. The task on this screen: <`task` from expected.json>. The code is the single file `<skill>/evals/fixtures/<fixture>` (plus `_base.css`). Do the task walk, the code review and the screen step (`capture.mjs --reflow`), verify each candidate, and save the result as findings.json (report.mjs format: `findings[]` with `id`, `severity`, `type`, `verdict`, `location`, `problem`, `rule`, `fix`). Give every finding a `selector`: the CSS selector of the element it is about (`#id` when the element has one). Do not change any file. Save it to `<out>/<version>/<fixture without .html>.json`.

4. Score each version with `node scripts/eval-score.mjs --findings <out>/new` and `node scripts/eval-score.mjs --findings <out>/old`.

How a finding is matched:
- A finding catches an expected item when its `selector`, `location`, `problem`, `rule` or `type` contains the item's `selector`, or one of the item's `agentMatch` words. One finding can only be used for one item.
- `verdict: false-positive` findings are ignored.
- On `clean.html`, every other finding is a false positive.
- On the other screens, a finding that matches no planted item is listed as "not planted". Check it by hand: it may be real.

Report the table in the PR, with these rows: recall (caught/total, new vs old), false positives on `clean.html`, and the missed items by id. The merge bar is new recall ≥ old recall and 0 false positives. Runs differ from one try to the next, so when the two versions are within two items, run each fixture twice and compare the totals.

## When a missed defect comes in (skill feedback)

1. Reproduce it first. Add the smallest screen or element that shows it to a fixture (or a new fixture) and an item to `expected.json`. Give it a `metric` if `capture.mjs` should measure it. Use neutral ids and no company or personal data.
2. Run the eval. It must miss the new item now. If it already catches it, the feedback was about something else: look again.
3. Change the skill (references, scripts).
4. Run the eval again. It must catch the new item, with nothing lost elsewhere and `clean.html` still at 0. Put the before and after scores in the PR.

## Results

| Date | Version | Machine layer | Agent layer |
|---|---|---|---|
| 2026-12-20 | `main` c9e9c7c (before this set) | 8/20, clean 0 | not run |
| 2026-12-20 | keyboard walk, forms, reflow, CLS, text spacing | 20/20, clean 0 | not run (separate worker) |
