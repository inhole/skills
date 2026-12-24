# Screen step: capture and measure

The browser is ego-browser (Ego Lite). `capture.mjs` writes an ego script and runs it with `ego-browser nodejs`: it opens a task space, fixes the width with CDP device metrics (device scale 1), measures with `measure.js`, takes full-page screenshots and closes the space. No Playwright.

## Run

```bash
node <skill>/scripts/capture.mjs <url> --out <dir> \
  [--viewports 1440x900,390x844] \
  [--setup setup.mjs]            # pick a tab, open a dialog, log in: export default async (page, { url, viewport }) => {}
  [--before-goto hook.mjs]       # same shape, runs before the first load (init scripts that stub data)
  [--hide-fixed]                 # hide fixed/sticky elements in the screenshot only (they repeat or land mid-page)
  [--viewport-only]              # shoot the visible window only (an open dialog: the full-page shot of a scroll-locked page draws the fixed header again lower down)
  [--css "nextjs-portal{display:none}"]  # hide dev overlays, cookie banners
  [--marks findings.json]        # second pass: resolve each finding's `selector` to a box for the report
  [--wait 800]
  [--settle-ms 1500]             # extra wait for JS animations (chart entry) before measuring and shooting
  [--tabs 40]                    # keyboard walk: Tab presses on each desktop width (0 = off)
  [--reflow]                     # add 320x640 (WCAG 1.4.10); on the first desktop width a text-only 200% pass (1.4.4) and a text-spacing pass (1.4.12)
  [--fail <url part>[=mode]]     # repeatable: load once more with that GET request answered by the browser: 500 (default), empty (200 []),
                                 # another status, or a JSON body (200), e.g. --fail /api/orders=500 --fail '/api/orders={"items":[]}'
```

Use `--reflow` in every review whose page people read or fill in (most of them); it adds one capture and two measuring passes. On a screen that loads its main data with a request, add `--fail <that request>=500 --fail <that request>=empty` (find the URL in `network` of a first run or in the code): two more page loads on the first desktop width, with `fail-<n>-w<width>.png` shots.

**Failure injection (`--fail`)**: CDP `Fetch` pauses only the requests whose URL contains the given part (`*` wildcards allowed) and answers them in the browser; nothing reaches the server. Only GET and HEAD are answered; writes go through untouched, so a form submit is never faked. Each `--fail` is a separate page load (with `--setup` run again). If no request matched (service worker, server-rendered data, data inline in the HTML, a wrong URL part), the state never appeared: the entry has `intercepts: 0`, no issues, and is listed in `unchecked`; write it under Not checked (triage.md), never as passed. An API that wraps lists (`{"items":[]}`) needs that JSON as the mode for an empty list. For worst-case data (usability.md §4) use a `--before-goto` stub that answers the request with long values. The keyboard walk runs on desktop widths (over 480, not the `--reflow` ones): it starts at the top of the page and presses Tab until focus leaves the page, comes back to the first element, loops, or reaches `--tabs`.

Each output line starts with `png 1440x900 doc 1440x2200 vp 1440 scale 1`: image pixels, document size in CSS px, layout width and devicePixelRatio. Device scale is fixed at 1, so image px = CSS px. A `note:` line follows when `vp` differs from the requested width (no `<meta name="viewport">`, so phone widths lay out at 980). Per-site zoom in the Ego profile is cancelled for the capture and noted (`browser zoom 90% ... cancelled`; `metrics.json` keeps it as `browserZoom`); if it could not be, capture exits 4: ask the user to open the site in that Ego profile, press ⌘0 (100%) and run again. A cancelled zoom rounds the width up: 1024 at 80% is really laid out and drawn 1025 wide and `min-width` rules apply; to shoot the `max-width` side of a breakpoint (1023, 767) ask one px less (`1022x768`, `766x1024`) and confirm with `matchMedia` in `--setup`.

Pages see `prefers-reduced-motion: reduce` and CSS animations are frozen. Charts that animate in JS (recharts and the like) can still be caught half drawn: if a chart looks empty or partial on the screenshot, run again with `--settle-ms 1500`.

Run it from the project root so the optional `axe-core` resolves from the project. `UI_UX_POLISH_EGO` overrides the `ego-browser` command. Exit code 3 prints `{"skipped":true,"reason":…}` (ego-browser missing, not running, or needs an update): tell the user the screen step was skipped and why, then continue with code-only review. Install or upgrade Ego Lite only with the user's approval (see the ego-browser skill).

Hooks get an **ego-browser Page**, not a Playwright page: `goto`, `click`, `fill`, `press`, `waitForSelector`, `waitForURL`, `evaluate`, `cdp` (run `ego-browser skill` for the list). No `locator()`, `getByRole()` or `route()`. Stub data with an init script: `page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'window.fetch = …' })`, or with the app's own fixtures.

Logged-in pages: ego uses the user's default Ego Lite profile, so a session the user already has works as is. If the session lives in another profile, pass `--profile <id or name>` (or set `UI_UX_POLISH_EGO_PROFILE`); a wrong value exits 1 with `{"error":"profile not found","profiles":[...]}` listing the choices. If no profile has the session, ask the user to log in in Ego Lite rather than putting credentials in `--setup`.

Without `--setup`, a move to another path or `#/` route on the same origin (an old URL that sends 307 to its new one) is followed: the page it lands on is measured, a `note: … moved to …` line is printed and the viewport in `metrics.json` gets `finalUrl` and `redirectedFrom`. Review the landed URL and say in the report that the asked URL moved. A move that lands on a login page (a path with login, signin, auth or sso, or a password field) or on another origin (SSO) stops with `{"error":"redirected","url","finalUrl","shot"}` and exit 1 instead of measuring the login page: log in in that Ego profile, pass `--setup`, or `--allow-redirect` when the move is expected.

An app shell (sidebar fixed, only `main` with `overflow-y: auto` scrolls) has a document one window tall; the full-page shot grows the window by what that inner box hides and records it in `innerScroll` (`selector`, `hidden`, `windowHeight`, `stillHidden`). `stillHidden` above 0 (a note line too) means the box kept a fixed height and the shot still misses that much: scroll it with `--setup` and shoot again.

A dialog or drawer opened by `--setup` locks page scroll; the full-page shot then draws the fixed header a second time one window lower. Shoot that state with `--viewport-only` (and a window tall enough for the dialog). A page that answers 4xx/5xx stops with `{"error":"document status <n>"}` and exit 1: the URL or the server is wrong (often another server already on that port), nothing was measured.

If `--setup` throws (a selector times out), the script prints one line `{"error":"setup failed","finalUrl","message","shot"}` and exits 1. Open `setup-error-w<width>.png`: a login page or empty shell at `finalUrl` means the session is missing.

**By hand in ego-browser** (a state the script cannot reach, a quick look): the measurements live in `scripts/measure.js`, one function with no imports. Read the file and run `page.evaluate('(' + source + ')()')` (pass `[{ id, selector }]` for marks); it returns the fields below except `console`, `network`, `axe`, `focus`, `textSpacing`, `names`, `chromeIssues`, `failure` and `unchecked` (`cls` is null: only `capture.mjs` records shifts from the first paint). For a keyboard walk by hand, run it with `([], 'focus-base')` once, press Tab (`page.press('Tab')`) and run `([], 'focus')` after each press, then `([], 'focus-end')`; `scripts/focus.mjs` turns the list into the `focus` items. Set the width first with `page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })`. For the full page do not use `page.screenshot({ fullPage: true })` under emulation (it times out in Ego Lite, or repeats the first screen at 390): use CDP `Page.captureScreenshot` with `captureBeyondViewport: true` and a document-size `clip`, as `capture.mjs` does, and take it once more if it times out (browser-capture-tips §3).

Only point it at local or staging URLs the user gave. The script only reads; `--setup` runs whatever you write, so keep it to navigation and clicks that change no data.

## What metrics.json holds (per viewport)

| Key | Meaning | How to read it |
|---|---|---|
| `contrast` | Text groups below 4.5:1 (3:1 for large), grouped by fg/bg/size/weight, with samples and boxes | Background comes from DOM ancestors. Text over images, gradients or absolutely positioned layers may be wrong: confirm on the screenshot |
| `contrastUnknown` | Text over a background image/gradient | Check by eye on the screenshot |
| `targets` | Interactive elements under 24×24 | Spacing exception is not computed: check neighbours before reporting |
| `targetsAdvisory` | Count of 24–44px targets on ≤480px viewports | Advice only |
| `overflow.page` / `offenders` | Page scrolls sideways; outermost elements past the right edge | Usually a fixed width, long unbroken string or negative margin |
| `clipped` | `ellipsis`, `line-clamp`, `scroll-x`, `clipped-x/y`, `text-overflows-box` | For `scroll-x`, `scrollbarHidden` and `cutChildren` (items cut at an edge at first paint) show a missing scroll cue |
| `ariaDisabled` | Buttons/links with `aria-disabled="true"` (skipped by the contrast check) | They stay clickable: check they do not look disabled while still acting, or look enabled while doing nothing |
| `brokenImages` | `<img>` that failed to load | |
| `align` | Alignment over 2 px: `caption-table` (`dx` caption vs header text, `gap`), `badge-text` (`dy` centre of a badge or icon vs the text beside it), `choices-grid` (`dx` first horizontal option vs the nearest grid column above), `helper-indent` (`dx` spread of helper-line indents across options) | Confirm on the screenshot and fix in the shared layout (design-quality.md §2.2). Sr-only skip links are left out of `targets` unless focused |
| `rowActions` | Rows with `cursor: pointer` that also hold a button or link (`rows`, `actions` names) | Candidate for D2: does the button do the same as clicking the row? Compare the handlers in code |
| `console`, `network` | Errors/warnings, page errors, failed requests, HTTP ≥400 | Separate app errors from dev-server noise (HMR, extensions) |
| `aborted` | Requests the page cancelled (`net::ERR_ABORTED`), kept out of `network` | Usually noise (React StrictMode double fetch in dev, navigation). Report only if a needed resource never loads |
| `formFields` | `placeholder-only` (hint is the only visible label), `label-not-linked` (text above or before the field, not tied to it), `no-label`, `required-unmarked` (required, but without the mark the form's other required fields have), `auth-autocomplete-off`, `paste-blocked` (inline `onpaste` only; handlers added in JS are found in code) | checklist.md §12. A lone search box is exempt. `label-not-linked` looks fine on the screenshot: it is a screen reader defect (1.3.1, 4.1.2) |
| `pointerOnly` | Elements with `cursor: pointer` that are not focusable and hold nothing focusable (a `div` with `onclick`) | Mouse-only (WCAG 2.1.1). Confirm the click handler in code; a decorative pointer cursor is a false positive |
| `focus` | Keyboard walk on desktop widths: `steps`, `reached` (`end`, `wrapped`, `trap`, `limit`, `none`), `sequence` (names in Tab order) and `items`: `no-indicator` (nothing about it or its parent looks different when focused), `obscured` (`covered` ≥ 0.5 by a fixed or sticky bar, WCAG 2.4.11), `order` (jumps back up in the same column, 2.4.3), `positive-tabindex`, `trap` (`loop`, 2.1.2) | Read `sequence` against the screen: it is the order a keyboard user meets. `none` with controls on the page means Tab never reached the page (focus stuck in browser UI): walk by hand. Focus inside an iframe is not judged |
| `cls` | Layout shift while loading: `score` (largest session window), `shifts`, `sources` (elements that moved most) | Over 0.1 is a candidate (web.dev "needs improvement"); the sources are often the moved content, not the cause: find what was inserted above them |
| `textZoom` | With `--reflow`, first desktop width only: root font size set to 200% (text only, layout width unchanged, as browser text-size settings do); `clipped` items that appear only then, `pageOverflow`, and `fixedPx` (count and samples of visible text set in px, which this pass cannot enlarge) | Fixed widths and heights around rem/em text; px text does not grow with the user's setting: use rem |
| `textSpacing` | With `--reflow`, first desktop width only: `clipped` items that appear only with WCAG 1.4.12 spacing (line 1.5, letter 0.12em, word 0.16em, paragraph 2em), `pageOverflow` | Fixed heights and widths around text; fix with `min-height` or let it wrap |
| `axe` | axe-core WCAG A/AA violations if `axe-core` resolves, else a skip note | Treat as candidates like everything else |
| `names` | From the browser's accessibility tree, without axe: `unnamed` (button, link, image or check control with an empty accessible name; `html` shows the element) and `same-name` (two or more buttons with one name, or links with one name and different `href`; `name`, `count`, `selectors`) | `unnamed` is usually an icon-only button or a linked image without alt: add `aria-label` or visible text. `same-name` in table rows ("보기" × 20) needs the row in the name (`aria-label="기초 문법 보기"`) or `aria-describedby` |
| `chromeIssues` | Chrome's own Issues panel (`code`, `type`, `count`): form fields without labels or ids, bad `autocomplete` values, cookie and mixed-content problems | Leads, not findings: find the element in code |
| `failure` | Only with `--fail`, on the first desktop width: per spec `pattern`, `mode`, `intercepts` (requests answered), `urls`, `error` (the request was caught but `--setup`, the look or the shot failed: listed in `unchecked`, printed as `CHECK FAILED`), `shot`, `retry` (`selector`, `text`, `requestsAfter`) and `issues`: `generic-error` (the message is only "an error occurred"), `internal-error` (stack, SQL state, exception name on screen), `silent-failure` (nothing says it failed), `empty-silent` (an empty list with no line saying so), `retry-no-request` (the retry button sent no new request) | Open the `fail-*` shot with each. `intercepts: 0` = not checked (see `unchecked`) |
| `unchecked` | Checks that could not run on this width: `axe` (not installed), `names` (no accessibility tree), `fail` (no request matched, with `pattern` and `reason`), `keyboard walk` (Tab never reached the page) | Copy each into the report's Not checked list (triage.md Output 7). An empty `unchecked` does not mean every state was seen: states you did not ask for are not listed |
| `marks` | `box` (first visible match) and `boxes` (all, up to 20) for `--marks` selectors | Feed to `report.mjs --metrics` |

## Look at every screenshot

Open each `w<width>.png` and read it top to bottom. Measurements miss visual breakage: merged CSS rules that distort icons, overlapping text, misaligned rows, wrong-looking states, content that is technically visible but makes no sense. Note each oddity with the region, then find the cause in code.

**App shells with an inner scroll area** (sidebar + scrolling `main`, `height: 100vh`): the full-page shot grows the window for these by itself (`innerScroll` above). Only when `stillHidden` is above 0, or there is no `innerScroll` and the shot still cuts an inner area, take it again: let it overflow (`--css "main{overflow:visible!important;height:auto!important}"`), or `scrollIntoView` the part you need in `--setup`, or capture with a tall viewport (`--viewports 1440x4000,390x4000`). Measurements of a tall viewport are still valid; only `targetsAdvisory` depends on width.

**Element shots must not be cut**: `scrollIntoView` the element before taking a clip of it; if it is taller than the window, enlarge the window height or take the full page. An `artifact` render that warns `잘린 캡처 의심` (cut) or `빈 캡처 의심` (empty) means the shot caught space outside the page: take it again (unless that area really is blank).

Full-page screenshots are long; if the image is too tall to read in one view, capture again with a smaller `--viewports` height and scroll in `--setup`, or crop with any image tool. Content inside iframes is neither measured nor reliably drawn past the first screen: open the iframe URL as its own target.
