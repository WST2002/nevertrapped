# Implementation Plan: UI Polish Pass

## Overview

Language: TypeScript (plus Node `.mjs` for scripts). Each task keeps the existing tests and journeys green. Where a visible label changes, the component and every test that asserts the old label are updated in the same task, keeping each assertion an exact-string check. Shared pieces (`packages/ui-theme`, the Build_Step) come first, then per-app CSS, then behaviour, then the visual test, then the final rebuild and report.

## Tasks

- [x] 1. Create the shared theme package
  - [x] 1.1 Scaffold `packages/ui-theme` and wire it into the apps
    - Create `packages/ui-theme/package.json`, `src/tokens.css` (six Palette_Tokens plus `--highlight-bg`, light values and a `prefers-color-scheme: dark` block), `src/text.ts` (`HOW_IT_WORKS_LINE`), `src/contrast.ts` (re-export scan-core `contrastRatio` and `parseColor`)
    - Add the package to the root `package.json` workspaces and add it as a dependency of both apps
    - No app source changes yet, so no existing test changes
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.9, 1.10, 9.3_

  - [x]* 1.2 Write property test for token contrast
    - **Property 3: Highlighted item and group meet their required contrast and shape cue in both colour modes**
    - Compute every named pair from the token values in light and dark mode and fail below 7:1
    - Include example checks that both colour blocks define all six tokens
    - **Validates: Requirements 3.2, 3.3, 3.6, 3.7, 3.8, 3.9, 8.6**

- [x] 2. Fix the ghost-user check to build first
  - [x] 2.1 Add the shared Build_Step and use it in the journey gate
    - Create `scripts/lib/runBuildStep.mjs`
    - Change `scripts/journey-gate.mjs` to import it instead of building inline; keep its current console output and exit codes
    - Run `scripts/test/journey-gate.test.ts` to confirm it still passes
    - _Requirements: 13.1_

  - [x] 2.2 Make `scripts/hooks/ghost-user-check.mjs` build before journeys
    - Import `runBuildStep`, run it before `npm run journeys`, and wait for it to finish
    - On build failure: block with the build output as the reason, exit non-zero, run no journey
    - On build success: run the journeys and keep the current decision logic
    - Confirm `scripts/test/ghostUserCheck.test.ts` still passes (update the `npm` shim only if it must now handle `build`)
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_

  - [x] 2.3 Write property test for build ordering and failure short-circuit
    - **Property 12: Running the Ghost_User_Check always runs the Build_Step before any journey, and a failing Build_Step blocks every journey**
    - Extend `scripts/test/ghostUserCheck.test.ts` to generate a build exit code, using the existing `npm` shim (no browser)
    - Add an example test that both scripts import `scripts/lib/runBuildStep.mjs` and spawn `npm run build` no other way
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10**

- [x] 3. Apply the theme to both apps (CSS only)
  - [x] 3.1 Update Talk Board `theme.css`
    - Import `@nevertrapped/ui-theme/tokens.css`; keep every existing selector and custom property name (`--bg`, `--text`, `--item-bg`, `--outline`, and so on), only keeping or raising values
    - System font stack, 28px base, line height 1.3, no remote fonts
    - Tiles: min-height 72px, radius 16px, 2px border, padding at least 16px
    - Group highlight: 6px `accent` outline plus tint. Item highlight: `#FFD400` with black text in light mode, `highlight` token set in dark mode, `scale(1.04)` unless `prefers-reduced-motion: reduce`
    - Responsive phrase grid with columns that grow with width, no horizontal overflow, Home fits at 1440x900, framed sentence bar with wrapping text, fixed switch bar with matching bottom padding and a `.is-pressed` flash style
    - Run Talk Board tests (`layout.test.tsx` and others) to confirm they stay green
    - _Requirements: 1.5, 1.6, 1.8, 1.11, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 5.1, 5.4, 5.5, 6.1, 6.5, 6.6, 8.1, 8.4, 8.5, 8.6_

  - [x] 3.2 Update Family Phone `styles.css`
    - Same theme import and rules as 3.1, with a 32px base size, keeping every existing custom property name (`--caption-bg`, `--emergency-size`, and so on)
    - Fixed switch bar, bottom padding, `.is-pressed` flash, tall start switch area (at least 3 tiles high), no horizontal overflow at 360px and 390px
    - Run Family Phone tests (`styles.test.ts` and `properties/`) to confirm they stay green
    - _Requirements: 1.5, 1.7, 1.8, 1.11, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 6.1, 6.5, 6.6, 7.5, 7.8_

  - [x]* 3.3 Write property tests for shipped CSS
    - **Property 1: Tiles meet the minimum size, radius, border and padding** (both apps)
    - **Property 4: Scale emphasis follows the reduced-motion preference**
    - **Property 6: The phrase grid's column count is a non-decreasing function of viewport width**
    - **Property 9: Content never sits under the switch bar**
    - Add example tests for the font stack, no remote URLs, base sizes and line height
    - Put new files beside the existing tests; do not edit existing assertions
    - **Validates: Requirements 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 3.4, 3.5, 5.4, 5.5, 6.6, 7.5, 7.8**

- [x] 4. Group icons on Talk Board
  - [x] 4.1 Add icons to phrase groups and tiles
    - Add `icon` to `PhraseGroup` in `phrases.ts` (one emoji per group)
    - Pass the group icon through `App.tsx` and `ScanGroupView.tsx`; render `<span class="item-icon" aria-hidden="true">` inside the existing button, leaving `data-scan-id` and element types unchanged
    - Run Talk Board tests and confirm journey labels still match plain phrase text
    - _Requirements: 2.4, 2.5_

  - [x]* 4.2 Write property test for icons
    - **Property 2: Every phrase tile shows exactly its group's icon, marked decorative**
    - **Validates: Requirements 2.4, 2.5**

- [x] 5. Scroll the highlight into view
  - [x] 5.1 Talk Board: smooth scroll honouring reduced motion
    - In `apps/talk-board/src/App.tsx`, extend the existing `'highlight'` handler to `scrollIntoView({ block: 'nearest', behavior })`, using `'auto'` when `prefers-reduced-motion: reduce` and guarding a missing `matchMedia`
    - _Requirements: 4.1, 4.2, 4.4, 4.5_

  - [x] 5.2 Family Phone: add the same scroll behaviour
    - In `apps/family-phone/src/App.tsx`, add a new `engine.onEvent` subscription for `'highlight'` with the same call; leave the existing listeners alone
    - _Requirements: 4.1, 4.2, 4.4, 4.5_

  - [x]* 5.3 Write property test for scrolling
    - **Property 5: Highlight moves scroll the target into view, respecting motion preference, and never scroll on a bare key press**
    - **Validates: Requirements 4.1, 4.2, 4.4, 4.5**

- [x] 6. Key-aware switch bar and start labels
  - [x] 6.1 Talk Board `SwitchArea` and test updates
    - Add `switchKeyName`, `barLabel`, `startLabel` and the pressed flash in `SwitchArea.tsx`; keep the pointer handler identical to a key press
    - In the same task, update the old-label assertions (`"Tap here"`, `"Press SPACE to start"`) in `components`, `screens`, `settingsUi` and `wording` tests to the new exact strings, and add an Enter-key case; remove or loosen nothing
    - Keep `"Scanning is paused. Press to start again."` unchanged
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 7.3, 7.4_

  - [x] 6.2 Family Phone `SwitchArea` and test updates
    - Same changes in `SwitchArea.tsx`; update `app.test.tsx`, `switchArea.test.tsx` and any literal-label checks in `properties/` to the new exact strings; add Enter-key cases
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 7.3, 7.4_

  - [x]* 6.3 Write property tests for the switch bar
    - **Property 7: The switch bar is fixed, bottom-anchored, and labeled for the active switch key on every screen and dialog**
    - **Property 8: Activating the switch bar by pointer always runs the same handler as a switch-key press, and shows a pressed flash either way**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 7.3, 7.4**

- [ ] 7. Start screen, home line and sentence bar
  - [x] 7.1 Talk Board start screen, home line and sentence bar
    - Start screen: app name heading, one "who it is for" line, "Communication aid prototype"
    - Home: Sentence_Bar then Action_Row (Speak, Undo, Clear, Settings) then phrase grid, plus `HOW_IT_WORKS_LINE` from `ui-theme`
    - Keep `SENTENCE_PLACEHOLDER` as "Your sentence will show here"; make `text.ts` and `SentenceBar.tsx` share one copy if that is safe
    - Run Talk Board tests including the wording kit
    - _Requirements: 5.2, 5.3, 7.1, 7.2, 7.6, 7.7, 8.2, 8.3, 8.5, 9.1, 9.3, 9.4_

  - [x] 7.2 Family Phone start screen and home line
    - Same start screen content and `HOW_IT_WORKS_LINE` on Home; record in `design.md` if the wording reads poorly for three actions
    - Run Family Phone tests
    - _Requirements: 7.1, 7.2, 7.6, 7.7, 9.2, 9.3, 9.4_

  - [x]* 7.3 Write property tests for sentence and wording
    - **Property 10: Appending a phrase always extends the sentence by exactly that phrase, and long sentences wrap without hiding words**
    - **Property 11: No screen of either app ever shows a developer term or a prohibited claim**
    - Add example tests for Home DOM order, start screen content and the placeholder
    - **Validates: Requirements 5.2, 5.3, 7.1, 7.2, 7.6, 7.7, 8.2, 8.3, 8.4, 9.1, 9.2, 9.4**

- [x] 8. Titles and favicons
  - [x] 8.1 Set titles and inline SVG favicons
    - Edit both `index.html` files: titles containing "Talk Board" and "Family Phone", and different inline SVG data-URI favicons
    - Add a small example test that checks titles, that the favicons differ, and that no icon points to another host
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

- [ ] 9. Visual test
  - [x] 9.1 Create `packages/visual-check`
    - Playwright run that builds each app, serves `dist` with the preview server (reuse the journeys `serveDist` helper if suitable), and for each app at 390x844 and 1440x900 walks one full Scan_Cycle
    - After each step assert: highlighted box fully inside the viewport, no overlap with the switch bar, text/fill contrast at least 7:1 (record each measured ratio); also assert no horizontal scroll at 360, 390 and 1440 wide on Start and Home
    - Save screenshots to a git-ignored folder; if the server fails to start, print the reason and exit non-zero
    - Add the package to the root workspaces
    - _Requirements: 3.6, 4.3, 5.1, 5.5, 7.8, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11_

  - [x] 9.2 Add the root `test:visual` script and ignore rule
    - Add `test:visual` to the root `package.json`; leave `test` and the pre-commit gate unchanged
    - Add the screenshot folder to `.gitignore`
    - Add an example test that `test:visual` exists, is not part of `test`, and the folder is ignored
    - _Requirements: 11.1, 11.2, 11.10_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 11. Final rebuild, full run and report
  - [x] 11.1 Rebuild both apps and record build sizes
    - Run the workspace build so `apps/talk-board/dist` and `apps/family-phone/dist` reflect the new source
    - Measure and note the size of each `dist` folder (total and the main JS and CSS files)
    - _Requirements: 1.11, 12.1, 12.6_

  - [x] 11.2 Run all journeys and the root tests
    - Run `npm run journeys` and confirm every journey of both apps passes; confirm no journey file lost a step or expected state (`git diff` on `apps/*/journeys`)
    - Run `npm test` and confirm no existing test was removed, skipped or weakened (`git diff` on test files shows only label updates and additions)
    - Note the number of tests passed and journeys passed
    - _Requirements: 12.2, 12.3, 12.4, 12.5, 12.6_

  - [ ] 11.3 Run the visual test and write the final report
    - Run `npm run test:visual` and collect the measured contrast ratios (item highlight in light and dark, group outline, sentence bar)
    - Report in one place: tests passed, journeys passed, contrast ratios measured, and build size of each app
    - _Requirements: 3.9, 11.8, 12.6_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- After every task, the existing `npm test` and journeys must still pass; label changes always ship together with their test updates
- Property tests validate universal correctness properties; example tests cover fixed cases

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "3.1", "3.2"] },
    { "id": 2, "tasks": ["2.3", "3.3", "4.1", "5.2", "8.1"] },
    { "id": 3, "tasks": ["4.2", "5.1", "6.2"] },
    { "id": 4, "tasks": ["5.3", "6.1", "7.2"] },
    { "id": 5, "tasks": ["6.3", "7.1"] },
    { "id": 6, "tasks": ["7.3", "9.1"] },
    { "id": 7, "tasks": ["9.2"] },
    { "id": 8, "tasks": ["10"] },
    { "id": 9, "tasks": ["11.1"] },
    { "id": 10, "tasks": ["11.2"] },
    { "id": 11, "tasks": ["11.3"] }
  ]
}
```
