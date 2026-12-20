# Third-party notices

## Copied content

| File | Source | Pinned commit | License |
|---|---|---|---|
| `references/web-interface-guidelines.md` | https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/command.md | `434b7f91364665f2f733b310ec54809bf8f37937` (SHA-256 of file `d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234`) | MIT, Copyright (c) 2025 Vercel Labs. Full text: `licenses/web-interface-guidelines-MIT.txt` |

The file is unmodified. To update: fetch the new `command.md` at a commit SHA, review the diff, and update the commit and SHA-256 above.

## Ideas referenced (no text copied)

| Project | License | What informed this skill |
|---|---|---|
| nextlevelbuilder/ui-ux-pro-max-skill | MIT | Contrast, touch-target and typography checks as a priority checklist |
| OneRedOak/claude-code-workflows (design-review) | MIT | "Live environment first" review with Playwright at desktop and mobile widths, triage levels, console check |
| anthropics/skills (frontend-design, webapp-testing) | Apache-2.0 | Avoiding generic design advice; Playwright script pattern |
| WCAG 2.2 (W3C) | W3C Document License | Thresholds: 1.4.3, 1.4.4, 1.4.10, 1.4.11, 1.4.12, 2.1.1, 2.4.3, 2.4.7, 2.4.11, 2.5.8, 3.3.7, 3.3.8; 1.3.5, 2.4.4, 2.4.6, 4.1.2 for names |
| Nielsen Norman Group: 10 usability heuristics, severity ratings | — | L8–L11 and the heuristics map (usability.md §5); frequency × impact × persistence (triage.md) |
| Baymard Institute: form usability articles | — | Labels above fields, no placeholder labels, inline validation timing (checklist.md §12) |
| web.dev: Cumulative Layout Shift | CC BY 4.0 | Session-window CLS and the 0.1 threshold (`cls`) |
| anthropics/skills (skill-creator) | Apache-2.0 | evals as fixed prompts run with the new and the old skill side by side |
| cuellarfr/design-skills, Mhrnqaruni/ai-agent-skill-ui-design-review | MIT | A separate keyboard layer in the audit; 320 px and 200% text widths |
| emilkowalski/skill (break-ui) | MIT | Realistic worst data put in at the data boundary, not the DOM; numbers are never cut (usability.md §4 Worst data) |
| mblode/agent-skills (ui-verification) | MIT | Failure injection on data requests and "a probe that could not run is unknown, not a pass" (`--fail`, `unchecked`); IME composition test |
| pbakaus/impeccable (critique, harden) | Apache-2.0 | Empty, failed and large-data states as a hardening pass; say what was scanned instead of calling an empty scan clean |
| ChromeDevTools/chrome-devtools-mcp (a11y-debugging) | BSD-3-Clause | Accessibility tree and Chrome's Issues as the source for names (`names`, `chromeIssues`) |
| WebAIM Million (2026) | — | Empty links and buttons as the most common detected errors after contrast (`names` `unnamed`) |

## Optional runtime dependencies (not bundled)

- ego-browser (Ego Lite) drives the browser; it is installed separately and not shipped here.
- axe-core (MPL-2.0), used only if the user's project already has it.
