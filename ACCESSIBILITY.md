# Accessibility: WCAG 2.2 AA checklist

This file records how BriefReady was checked against WCAG 2.2 level AA in Round 3 (17–18 Dec 2026), what each check found, and what was fixed.

## How it is checked

| Check | How | Where it runs |
|---|---|---|
| Automated WCAG 2.0/2.1/2.2 A + AA rules (axe-core) | `tests-e2e/a11y.spec.ts`. In **both the dark and the light theme**, it runs axe on every screen of the journey: the input screen, the review, the Brief, Checklist and Questions tabs, the reply box, v2 with "What changed", and the Scope check with results. Any violation fails the run. | `npm run test:e2e`, in CI on every push, on desktop (1280 px) and phone (Pixel 7) |
| Keyboard only | The same file. It picks a sample, analyses with Ctrl+Enter, checks that focus moves to the result heading, moves through the tabs with the arrow keys and Home/End, opens the reply box (focus goes into it) and closes it with Escape. | CI |
| Visible focus | The same file. It presses Tab through the whole review screen (more than 10 stops) and checks that every element looks different when focused. | CI |
| Contrast | axe's `color-contrast` rule on every screen above, including the highlights, the status badges and the orange-on-black buttons. | CI |
| Reflow (1.4.10) | `tests-e2e/journeys.spec.ts` checks that there is no sideways scroll on any tab, including the Scope check, at phone width, even with a 600-character unbroken line. | CI |
| Screen reader | **Not done with NVDA or VoiceOver** (see "Open items"). The semantics it would rely on are checked by axe and listed below. | n/a |

## Criteria

| Criterion | How BriefReady meets it | Checked by |
|---|---|---|
| 1.1.1 Non-text content | The icons are decorative (`aria-hidden` in `Icons.tsx`). Every status is also written as text. | axe |
| 1.3.1 Info and relationships | There are headings for each section and group, `role="tablist"`/`tab`/`tabpanel` with `aria-controls`, and every field has a `<label>`. The brief fields were fixed in Round 3: their accessible name used to include the field's own text, and they now use a proper `label`/`id` pair (commit "Playwright journeys…"). | axe + e2e |
| 1.4.1 Use of colour | Confirmed, Unclear, Missing and the scope kinds are always shown as **icon + text**, never by colour alone. Highlights in the original text are backed by the quote, which is printed in each row. | review |
| 1.4.3 Contrast (minimum) | Text contrast is at least 4.5:1, including inside highlights and badges. | axe `color-contrast` |
| 1.4.10 Reflow | There is no sideways scroll at 390 px on any tab. A phone overflow bug was fixed in Round 2 (`e1720ce`). | e2e |
| 1.4.11 Non-text contrast | Field borders, focus rings and badge rings are visible on the dark theme. | axe + focus test |
| 2.1.1 Keyboard | Everything can be done from the keyboard. Ctrl/Cmd+Enter analyses a request, sends a reply or checks a message. The tabs follow the ARIA tab pattern (arrows, Home, End). | e2e keyboard test |
| 2.1.2 No keyboard trap | Escape closes the reply box. The intro can be skipped with any key and never runs with reduced motion. | e2e |
| 2.3.3 Animation from interactions (AAA, met anyway) | The ink-blob theme transition and the moving grid are off with `prefers-reduced-motion`: the theme switches instantly. | e2e (reduced motion) + review |
| 2.2.2 Pause, stop, hide | The intro is shown once per session, skips on any key or click, and is never shown with `prefers-reduced-motion`. | review |
| 2.4.3 Focus order | DOM order matches the visual order. After an analysis, focus moves to the result heading. | e2e |
| 2.4.6 Headings and labels | All controls have descriptive names ("Paste client reply", "Check against the brief", "Copy message"). | axe |
| 2.4.7 / 2.4.11 Focus visible / not obscured | Every Tab stop shows a visible change, and there is no sticky element that covers the focus. | e2e focus test |
| 2.5.8 Target size (minimum) | Buttons and tabs are at least 24 × 24 px. | axe |
| 3.3.1 Error identification | Empty input, an empty reply, an empty scope message and server or network errors each show a message in `role="alert"`. | e2e |
| 3.3.2 Labels or instructions | Each text box has a label, a character counter and a short explanation (for example, what counts as In scope). | review |
| 4.1.2 Name, role, value | The theme toggle is a `role="switch"` named "Dark theme" with `aria-checked`. Tabs expose `aria-selected`, the version buttons `aria-pressed`, and the reply toggle `aria-expanded`/`aria-controls`. | axe |
| 4.1.3 Status messages | Progress ("Checking wording…", "Reading the request and the reply…") and notices use `role="status"`; errors use `role="alert"`. | axe + review |

## Open items

- **Screen-reader pass (NVDA + Chrome, or VoiceOver) not done.** There was no time to do it with a real screen reader in the Round 3 window. The structure it relies on (headings, labels, tab roles, status and alert regions) is checked by axe in CI, but how it actually sounds has not been heard. This is the first accessibility item on the roadmap.
- The original-text panel highlights the quote of the row you hover or focus. Screen readers get the same information from the quote printed in each row, not from the highlight.

There are no known automated AA failures. axe reports 0 violations on every screen, on desktop and phone.
