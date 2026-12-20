# Easy to see, easy to learn

A screen can pass every measurement and still be hard to use. UI is how it looks (S); UX is how well people get the task done (L, the task walk, D1–D6). This file holds the two judgement axes every mode reports per screen (§1, §3), the task walk that tests them (§2), six defect types that must be checked on every review (§4) and how the axes cover Nielsen's ten heuristics (§5).

## 1. Criteria

**Easy to see (S)**: someone seeing the screen for the first time knows at once what is where.

- **S1 Hierarchy**: the most important thing on the screen (title, main number, main button) is the first thing the eye lands on (design-quality.md §2.1).
- **S2 Grouping**: related things sit close; the same kind of thing has the same spacing and alignment (§2.2).
- **S3 Reading**: text reads without effort: contrast, size, line length (checklist.md measured values).
- **S4 Nothing broken**: no overflow, clipping, overlap or broken image (`metrics.json` and screenshots).

**Easy to learn (L)**: a first-time user finishes the task without help, and is faster the second time.

- **L1 Consistency**: the same job has the same name, place and look as on the app's other screens (save button position; not "Delete" here and "Remove" there). Compare with one similar screen of the same app; if none is found, write "L1 not checked".
- **L2 Names**: buttons, menus and titles say what they do: verb + object ("Issue coupon"). No vague words ("OK", "Process"), internal terms or abbreviations. The user can predict the result before clicking.
- **L3 Next step**: on arrival one thing to do is visible; after finishing, the next step (back to list, do another) is visible. An empty screen says what fills it, and a first-time user gets the one hint they need (what this screen is for, where to start).
- **L4 Mistakes**: invalid input is prevented up front (limits, formats and required marks shown, choices instead of free text); irreversible actions ask first or offer undo. The submit button stays enabled until the request starts: pressing it shows what is missing, while a button greyed out until every field is valid gives no reason (web-interface-guidelines.md Forms, design-quality.md §2.6). Error messages say what, why and how to fix, and keep the input.
- **L5 Information structure**: the user finds the screen and the thing they want from the menu or the previous screen without knowing the URL; the current place is visible (title, selected menu, breadcrumb), and the way back is obvious.
- **L6 Feedback**: every action shows what happened: working (busy state, button disabled while saving), success (message or visible change), failure (message with the next step). A click with no visible change is a defect.
- **L7 Steps**: the task takes close to the minimum operations; no step that only repeats information, re-asks for known values or makes the user copy something from one screen to another. For a register or create task, count the steps a first-time user takes to finish and every **back-track**: a round trip to another screen to look something up or set it up first, or input lost (error, cancel, reload) that must be typed again.
- **L8 Control**: the user can get out of what they started: cancel or close on every dialog and step, back to the previous step of a multi-step flow with the input kept, undo (or a confirm) after an action with effect, Esc closes overlays. A step with no way back or out is a defect (Nielsen H3).
- **L9 Pick, do not recall**: the screen shows the options instead of making the user remember them: choose from a list or search, not type a code or ID copied from another screen; recent and frequent values offered; what was chosen stays visible on the next step (H6).
- **L10 Efficiency for regulars**: screens used every day by operators let them act on many rows at once (select all, bulk actions), keep filters and sort between visits, and keep the frequent action one click away; Enter submits a form, keyboard works without the mouse (H7). Judge only for screens used repeatedly; a once-a-year screen passes.
- **L11 Help**: when a screen needs explanation, help sits where the question arises (a line under the field, a link next to the term), and the way to reach a person (contact, help centre) is in the same place on every screen (H10, WCAG 3.2.6).

## 2. Task walk

Do this when a URL is available, **before reading the code**, as a first-time user would.

1. One sentence for the task: "<role> finishes <what>" (an operator refunds one order). If the user gives none, take the job of the screen's primary button and write it in the report.
2. Start conditions: start URL, account role, data state, width (1440 by default, 390 when phones matter).
3. Start from the app's first screen or menu, not a deep link, unless the task really starts there (tests L5). Do the task in ego-browser. Screenshot every step (`page.screenshot`) and count operations: clicks, fields filled, selections, scrolls made to search.
4. After each action, note whether working, success or failure was visible (L6), and whether there was a way back or out (L8). Record every hesitation: **blocked** (cannot continue alone), **confused** (wrong click, or more than ~2 s searching), **confusing word** (word → expected meaning → what it did).
5. Wrong-input test on forms: submit once with one field wrong (bad e-mail, empty required field) and check that the error says what and how, the other values stay, and focus goes to the wrong field (L4, checklist §12). Local or staging only.
   Korean input (IME) once, on a search box or the first text field: type a Korean word and press Enter while the last syllable is still composing. Enter must act once (not search or submit twice, not submit half a word), and a field that formats or validates on every key must not break the syllable apart (ㅎㅏㄴ instead of 한). In code: an Enter handler without `event.isComposing` (or `keyCode 229`) is the cause (checklist §12).
6. Keyboard pass (desktop): repeat the main step with the keyboard only (Tab, Shift+Tab, Enter, Space, Esc). `metrics.json` `focus` gives the Tab order of the first screen; here check what it cannot: menus and dialogs opened from the keyboard, focus after a dialog closes, Enter submitting the form. A step the keyboard cannot do is blocked (WCAG 2.1.1).
7. Mistake test: pick one action that looks irreversible and check for a confirm or undo. Change data only in local or staging test data, never production; if you would rather not change it, stop at the confirm dialog. **Before pressing, read the code** for that button (its handler: a confirm dialog, `window.confirm`, an undo toast). If it has none, do not press it: judge from the code (`file:line`) and record the missing confirm itself as a finding (L4). Pressing a button you expected to stop at a dialog runs it at once.
8. Afterwards count the minimum operations (someone who knows the path) and compare with the actual count. For a register or create task also count the steps to finish (screens, sections or wizard steps) and the back-tracks (L7); for each back-track write where it happened and why. Many steps or any back-track: propose how to cut them (fill known values, create the missing item inline, keep input after an error, merge steps).
9. Each blocked or confused point becomes a candidate with source `walk`; triage confirms it with the cause in code (`file:line`).

10. State pass: load the screen once with its main data request failed and once empty (`capture.mjs --fail <request>=500 --fail <request>=empty`, screen-step.md), and once with the worst realistic data (§4 Worst data). Check what the user sees: what went wrong and what to do next, a retry that really asks again, an empty list that says it is empty and what fills it (L3, L6, H9). If `--fail` caught no request (`unchecked` in metrics.json), that state was **not checked**: write it under Not checked, never as passed.

Record:

```
Task: <role> finishes <what>
Start: <URL> · role <…> · data <…> · width <1440>
Result: done / not done (at step n) · operations <actual> (minimum <n>) · blocked <n> · confused <n>
Register/create task: steps <n> (minimum <n>) · back-tracks <n>: <step: where and why> · how to cut <…>

| Step | Screen | Did | Ops | Hesitation (blocked / confused) | Shot |
|---|---|---|---|---|---|
| 1 | Order list | find "Refund" | 3 | confused: hidden in row menu ⋯ | walk-01.png |

Confusing words: | Word | Expected | What it did | Where |
Mistake test: <action> → confirm yes/no, undo yes/no (shot, or file:line when not pressed)
Wrong input: <field> → message <…> · values kept yes/no · focus to field yes/no
Keyboard: done / blocked at step n · focus visible yes/no · Esc closes yes/no
```

## 3. Verdict per screen

Each axis, then overall:

- **Bad**: any item on that axis blocks the task or invites a wrong click (walk "blocked", an irreversible mistake possible, a D5 status that contradicts the data), or the axis has a High finding.
- **OK**: the task finishes but with hesitation (walk "confused", one item partly failing), or the axis has a Medium finding.
- **Good**: every item passes; only Low findings.
- **Overall** = the worse of the two. Each verdict cites at least one screenshot (file and region) and one line of reason. A verdict without a screenshot is "on hold".

The verdict summarises the screen; severity rates one finding. The verdict follows from the findings and the walk by the rules above; do not rate it separately. A D finding counts under the S or L item it maps to in §4.

## 4. Must-check defect types D1–D6

These are defects people fixed by hand after earlier UI passes. Measurements catch them poorly, so check **all six on every screen in every mode**, and give the result in the report's D-check line (triage.md Output). Every finding carries a `Type`: one of D1–D6, or `—`.

| # | Type | Find (code / screen) | Fix | Severity | Maps to |
|---|---|---|---|---|---|
| D1 | **Cut off**: amounts, numbers or text cut at a cell edge | Zoom into the 1440 and 390 shots: does a number end at the cell border? `metrics.json` `clipped`, overflow. Code: fixed-width number cell + `white-space: nowrap` + `overflow: hidden`, ellipsis with no way to see the full value. Re-test with a long value (9,999,999,999) | Short units (12.3억, 3,400만 / 12.3B, 3.4M) with the full value in `title`, tooltip or detail; wrap; ellipsis + a way to see the full value. Never cut an amount | Amount or key number unreadable with no full-value path: High; otherwise Medium | S4. Same root as checklist §3 truncation; adds: short units before ellipsis for numbers, the long-value test |
| D2 | **Not needed**: columns or fields nobody uses for the task, duplicates | For each column and field answer in one line: "what decision on this screen uses it?" No answer, the same or empty value in every row, or the same fact as another column (a badge column repeating the status column, internal IDs): candidate. A button or link in a row that does the same as clicking the row (row opens the detail, a "View" button opens the same detail): candidate (`metrics.json` `rowActions` lists clickable rows that hold a button; compare the two handlers in code) | Remove, move to detail, merge. Removing is *large* (ask first) | Medium when it pushes primary information off screen or misleads; else Low. If you cannot know the business use, triage verdict `partial` + "owner to confirm" | S1, S2 (noise flattens hierarchy). New: no measurement or older rule |
| D3 | **Order**: the order people expect | Lists, tables, options, tabs, column order. Generations, rounds, steps: 1, 2, 3 ascending (string sort gives 1, 10, 2: test with more than 10 items). Metric columns in the domain's usual order (views → likes → comments). Default sort fits the screen's purpose (latest first for activity). Code: `sort()` or `localeCompare` without `{ numeric: true }`, API order used as is | Numeric compare (`localeCompare(b, undefined, { numeric: true })`), explicit default sort, reorder columns. Changing a sort is *large* | Medium; High when the order changes the result (a rank, "first" label) | L1 (same order as other screens and convention), L3. New |
| D4 | **Image position**: thumbnail pushed to one side or badly cropped | Zoom into the shot: is the image centred in its box, are faces or the subject cut? Code: `object-fit`/`object-position`, a fixed `width` with no `aspect-ratio`, default `background-position` | `object-fit: cover` + `object-position: center` (or top centre for people), `aspect-ratio` on the box; test with portrait and landscape sources | Medium; Low when slight | S2, S4. Different from design-quality §2.6 missing image. New |
| D5 | **Status text is false or confusing** | Compare each status badge and empty-value text with the data: "not counted" while another place on this or another screen shows the value; a "Paid" badge on a clawback (negative, cancelled) row. Does the same fact have different words on different screens (list vs detail)? Code: a status→label map with a missing value falling through to a default label; "no value" and 0 sharing one label | Label each state truthfully ("Recovered"), add the missing map values, one label per fact (shared constant) | False: High (wrong decisions, money). Confusing or worded differently across screens: Medium | L2, L1. A false status is worse than a vague name: the L verdict is Bad |
| D6 | **Number format consistency**: units, precision, date format | Within the screen and related screens: currency unit (원 vs 만원), thousands separators, decimal places, dates (`2026-12-13` vs `12/13` vs `26.12.13`), percent precision. Code: ad-hoc `toLocaleString`, `toFixed`, date formatting per screen, no shared formatter | One shared formatter; keep the project's existing format | Medium when it can be misread (mixed units); else Low | L1, S3. Widens checklist §11 "consistent units and precision" to whole tables and across screens |

D1 and D4 are about seeing (S), D3, D5 and D6 about learning (L), D2 sits with S1 and S2. Where a D type overlaps an older rule (D1 with checklist truncation, D6 with chart number formatting), raise **one** finding: `Type` is the D number, `Rule` the older rule.

A D candidate needs evidence like any other (triage.md): for D2 and D5 the data that shows it (rows with the same value, the other screen with the value), for D3 the order seen and the code that sorts. Read data only; do not change it to test.

### Worst data

The data on screen during a review is usually short and tidy; production data is not. For D1, D5 and S4, load the screen once more with realistic worst values, put in where the data enters (a `--before-goto` stub that answers the list request in the browser and changes nothing on the server, or the app's own fixtures or seed in local or staging), not by editing text in the DOM (the next render brings the old text back, and nonsense values prove nothing):

- amounts and counts: the largest the schema allows (12,345,678,900), negative (a clawback), 0, null or missing
- names and titles: the longest real one (a company name with its legal form and branch), one unbroken word, mixed Korean and Latin
- lists: 0 rows, 1 row, exactly one page, one page + 1, many (1,000)
- every status value in one list (so each badge and label is seen), an unknown status
- empty select boxes, the same name twice (two people called 김민수)

Numbers, amounts and dates are never cut (D1): short units or wrap. A field with no length limit is a finding only when a long value actually breaks or cuts the screen (type a 500-character title and look where it goes); no limit alone is not a defect. If the screen cannot be stubbed (server-rendered data, no fixtures), say so under Not checked; making the DOM text three times longer is only a fallback for layout, not proof.

## 5. Nielsen's ten heuristics

The axes and checks above cover [Nielsen's 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/). When a finding fits a heuristic better than an L item, write the heuristic in `Rule` (`H3`); the `Type` column stays D1–D6 or `—`.

| Heuristic | Covered by |
|---|---|
| H1 Visibility of system status | L6 Feedback, L5 (current place), D5 status text |
| H2 Match between system and the real world | L2 Names, D6 number formats, D3 order people expect |
| H3 User control and freedom | **L8 Control** |
| H4 Consistency and standards | L1 Consistency, design-quality.md §1 (design system) |
| H5 Error prevention | L4 Mistakes (prevention half), checklist.md §12 Forms |
| H6 Recognition rather than recall | **L9 Pick, do not recall**, L3 Next step |
| H7 Flexibility and efficiency of use | L7 Steps, **L10 Efficiency for regulars** |
| H8 Aesthetic and minimalist design | S1 Hierarchy, S2 Grouping, D2 not needed |
| H9 Help users recognise, diagnose and recover from errors | L4 Mistakes (messages and recovery), wrong-input test (§2) |
| H10 Help and documentation | **L11 Help**, L3 (first-use hint) |
