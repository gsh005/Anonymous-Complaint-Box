# UI audit against UI UX Pro Max

Source: `nextlevelbuilder/ui-ux-pro-max-skill` (`.claude/skills/ui-ux-pro-max`), Dec 2026.
I read SKILL.md, `references/quick-reference.md` (all 10 rule categories) and `references/pro-rules.md`,
and ran the search tool for the design system, UX rules, the `react`/`shadcn` stacks and React performance.

## What the skill produced for this repo

`design-system/campus-complaint-box/` was generated with `--design-system --persist --tokens css --motion 3`:

- `MASTER.md`: global rules (palette, type, spacing, shadows, component specs, anti-patterns, checklist)
- `pages/committee.md`: page override (`--page committee --density 7`): dense data view, up to 1400 px wide
- `tokens.css` / `tokens.json`: W3C design tokens; `preview.html`: rendered preview of the system

Before editing a page, read `pages/<page>.md` if it exists, otherwise MASTER.md (the skill's
Master + Overrides rule). Where this app departs from MASTER on purpose:

| MASTER says | App does | Why |
|---|---|---|
| Google Fonts `@import` | `@fontsource` packages, self-hosted | Spec rule 5: no third-party requests |
| Pattern “Hero + Testimonials + CTA” | Skill's **Real-Time / Operations Landing** (`--domain landing`): hero, live status (with update time and stale state), metrics, how it works, help | Testimonials need names and photos, which contradicts anonymity |
| Light mode unrecommended | Dark only | Matches the style's mode support. A light theme is the next step if needed (`dark-mode-pairing`) |

## Audit method

1. **axe-core 4** (WCAG 2.0/2.1/2.2 A+AA + best practice) on all 9 pages at 1440 px and 390 px.
2. Manual pass over quick-reference §1–§9 with keyboard and screen-reader semantics in mind.
3. Both are now automated in `tests/web/test_web.py` (`test_axe_no_serious_violations` × 18 and
   `test_keyboard_dialog_and_route_focus`), so they run with `pytest`.

## Findings and fixes

| # | Rule (skill id) | Finding | Fix |
|---|---|---|---|
| 1 | §1 `aria-labels` (axe `link-name`) | Logo link had no name on mobile (text hidden) | `aria-label="Campus Complaint Box, home"` |
| 2 | §1 axe `aria-progressbar-name` | Form progress bar unnamed | `aria-label="Step n of 9"` |
| 3 | §1 `reduced-motion`, §7 `excessive-motion` | CSS media query did not stop JS (motion) animations; beams looped forever | `<MotionConfig reducedMotion="user">`; border beams play once and are not rendered under reduced motion |
| 4 | §1 `auto-rotation-controls` | Data-flow diagram animated indefinitely with no pause | Plays twice then stops; Pause / Play control; `role="img"` with a text description |
| 5 | §8 `dialog-focus`, §9 `modal-escape` | Trace drawer: no focus move, no Tab trap, no Escape, focus lost on close | `useDialogFocus` hook: focus in, trap, Escape, return focus; faster exit than enter (§7 `exit-faster-than-enter`) |
| 6 | §1 `web-target-size` | Copy-to-clipboard buttons were 14 px | 28 px target, plus a polite live “Copied” announcement |
| 7 | §9 `focus-on-route-change`, `deep-linking` | Focus stayed on the clicked link; every page had the same `<title>` | Focus moves to `<main>`, a live region announces the page, and each route sets `document.title` |
| 8 | §1 `heading-hierarchy` | Complaint cards had no headings; complaint page had no h1 | Card titles are h2; visually hidden h1 on the detail page; breadcrumb nav |
| 9 | ARIA semantics | Board filter used `role="tab"` with no tab panels | Toggle group with `aria-pressed` |
| 10 | §8 `error-placement`, `aria-live-errors`, `focus-management` | Form errors only appeared at the top; inputs not marked invalid | `Field` component: inline error under the field with `aria-describedby` + `aria-invalid`, focus moves to the first invalid field; error notices take focus |
| 11 | §8 `error-clears-on-fix` | n/a before | Field errors clear as soon as the value becomes valid |
| 12 | §8 `password-toggle`, `autofill-support`, §1 `accessible-authentication` | No show/hide; wrong autocomplete hints | `PasswordInput` with toggle; `username` / `current-password` / `new-password`; paste never blocked |
| 13 | §8 (strength feedback) | Key-file password had no feedback | Strength meter shown as text and bar (§1 `color-not-only`) |
| 14 | §8 `field-grouping` | Choice grids were loose buttons | `role="group"` with the question as its name; choices can be un-selected again |
| 15 | §8 `unsaved-changes-guard`, `escape-routes` | Reload lost the draft (and locks the key) silently; no way to restart | `beforeunload` guard only when the draft has changes; “Start over” with confirmation |
| 16 | §8 `focus-management` (multi-step) | Focus stayed on “Next” after the question changed | Focus moves to the new question's heading |
| 17 | §8 `confirmation-dialogs`, `destructive-emphasis` | Upheld / Not upheld (final, written to the public chain) had no confirmation | `ConfirmDialog` (`role="alertdialog"`, portal, focus on Cancel); destructive tone for “Not upheld” |
| 18 | §3 `bundle-splitting` | One 513 KB entry bundle | Route-level `React.lazy` + skeleton fallback; entry 439 KB (most of it React + motion), pages 4–20 KB each |
| 19 | §3 `progressive-loading`, `content-jumping` | Pyodide (~14 MB) loaded only on first use; blank states while loading | Engine warms up in `requestIdleCallback`; footer status (idle / preparing / ready); skeletons on board, complaint and route loads; notice on the key-making step |
| 20 | §2 `tap-delay`, `touch-target-size`, `disabled-states` | | `touch-action: manipulation`; menu, logo and header controls ≥44 px; disabled shows `cursor-not-allowed` at 50 % opacity |
| 21 | §1 `focus-not-obscured` | Sticky header could cover focused anchors | `scroll-padding-top: 5.5rem` |
| 22 | §6 `number-tabular` | Counters jumped width | `tabular-nums` on counts, priorities and dates |
| 23 | §9 `nav-hierarchy` / layout | Nav labels wrapped at 1024–1440 px | Full nav from 1280 px, menu (with language switch) below; `whitespace-nowrap` |
| 24 | Committee override (`pages/committee.md`) | Same 1152 px layout as public pages | 1400 px layout; status distribution bar + labelled counts that double as filters and text alternative (§10 `chart-type`, `legend-visible`, `data-table`); priority as `role="meter"` |
| 25 | Landing pattern | Static stats only | Live chain status with update time, stale warning after 60 s, and refresh (Real-Time pattern) |
| 26 | §6 `letter-spacing` | Tracking broke Kannada/Devanagari conjuncts | No tracking for non-English; self-hosted Noto Sans Kannada / Devanagari |

## Results

- axe: 0 serious or critical violations on all 9 pages at 1440 px and 390 px. No horizontal scroll at either width.
- Keyboard: dialog trap, Escape and focus return, and route focus are all covered by tests.
- Network: still only same-origin + desk requests; the page's own CSP blocked the first attempt to inject
  axe as an inline script (a useful confirmation of rule 5).

## Not done (candidates for next round)

- Light theme (`dark-mode-pairing`), with its own contrast pass.
- Keeping the guided-form step in the URL (`back-behavior`, `state-preservation`), so the browser Back button moves between questions.
- Native-speaker review of the kn/hi strings.
