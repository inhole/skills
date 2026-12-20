# Third-party notices

No third-party text or code is copied into this skill. The projects below informed its approach; their licenses are noted for reference.

## Ideas referenced (no text copied)

| Project | License | What informed this skill |
|---|---|---|
| [anthropics/skills `frontend-design`](https://github.com/anthropics/skills/tree/main/skills/frontend-design) | Apache-2.0 | Plan first, review the plan against the brief, then build; checking against generic AI-default patterns, including the current clusters of generated designs (cream + serif + terracotta, black + one neon, eyebrow labels, monospace data labels) and asking whether a similar request would land in the same place; critiquing with screenshots |
| [oil-oil/oil-ui](https://github.com/oil-oil/oil-ui) | MIT | Direction cards in text before rendering; shared sample data; first screen only; side-by-side comparison |
| [Nutlope/variate](https://github.com/Nutlope/variate) | MIT | Several real variants of one screen; the one kept becomes the basis for the code |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | Apache-2.0 | Shaping a design before building and critiquing it afterwards |
| [garrytan/gstack `design-shotgun`](https://github.com/garrytan/gstack/tree/main/design-shotgun) | MIT | Confirming the direction before rendering; the swap-the-headline test for variants that are too alike; mixing variants by region; starting from the existing screen; wayfinding (where the screen sits) |
| [anthropics/knowledge-work-plugins `design-handoff`](https://github.com/anthropics/knowledge-work-plugins/tree/main/design/skills/design-handoff) | Apache-2.0 | Handoff sections for interaction states, accessibility (focus order, keyboard, announcements) and content limits, each with its reason |
| [google-labs-code/design.md](https://github.com/google-labs-code/design.md) | Apache-2.0 | Reading a repository's `DESIGN.md` as a token source; catching broken token references |
| [anthropics/skills `skill-creator`](https://github.com/anthropics/skills/tree/main/skills/skill-creator) | Apache-2.0 | Evals that run the same prompts on the new skill and an old snapshot and compare assertion counts |
| [Moddingflow/better-design](https://github.com/Moddingflow/better-design) | MIT | Marking sample data on elements and in the handoff instead of a banner; not stating facts nobody gave; blind grouping of screenshots to see whether variants are really different; stating an eval's own limits |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | MIT | Trap briefs that tempt invented facts; machine checks next to a visual judge |
| [oitan/design-html-shotgun](https://github.com/oitan/design-html-shotgun) | MIT | Keeping earlier variant files instead of overwriting them |
| [oil-oil/draw-ui](https://github.com/oil-oil/draw-ui) | MIT (stated in its README) | Comparing a build with the mockup only at the same viewport width; listing what the mockup did not verify; not reporting a match percentage |
| [figma/mcp-server-guide](https://github.com/figma/mcp-server-guide) | not stated | Treating the mockup capture as the visual target after building, noting out-of-scope mismatches without fixing them, tokens over the mockup when they conflict (idea only) |
| FigmaEval, UICrit, MLLM-as-UI-Judge (papers) | — | Judge items split into concrete yes/no criteria and checked against known answers first |
| [W3C Design Tokens Format Module 2025.10](https://www.designtokens.org/tr/2025.10/) | W3C Community Final Specification Agreement (Community Group Final Report) | Token format used in the handoff (`$type`, `$value`, `$description`) |

## Optional assets (not bundled)

- [Lucide](https://github.com/lucide-icons/lucide) icons (ISC): a few SVGs may be inlined into a mockup when the project has no icon set. Keep the ISC notice if the mockup is shared outside the team.
- [Pretendard](https://github.com/orioncactus/pretendard) font (SIL OFL 1.1): used only when already installed on the machine; not downloaded or embedded.
- Capture and contrast use the `ui-ux-polish` skill's scripts and ego-browser (Ego Lite), installed separately.
