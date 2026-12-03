# Requirements Document

## Introduction

This feature is a visual polish pass over the Talk Board and Family Phone apps. Both apps are communication aid prototypes that a person drives with one switch. The pass adds a shared theme (palette tokens, light and dark mode, system fonts, large rounded tiles, group icons), a strong scan highlight, smooth scrolling of the highlighted group and item into view, a fixed switch bar, a clearer start screen, a clearer sentence bar, a "How it works" line on Home, distinct page titles and inline favicons, and a Playwright visual test that checks every scan step. It also fixes the ghost-user-check hook script so that it builds the apps before running journeys.

No existing behaviour, test, or journey may be weakened. All one-switch rules (Back item in every group, route home from every screen, Space never scrolls the page, no hover-only actions) remain true. No text shown to the user makes a medical, legal, or certification claim.

## Glossary

- **Talk_Board**: The app in `apps/talk-board` that builds a sentence from phrase groups and speaks it.
- **Family_Phone**: The app in `apps/family-phone` with three big actions: video call, calm audio, emergency contact.
- **Apps**: Talk_Board and Family_Phone together.
- **UI_Theme_Package**: The shared workspace package at `packages/ui-theme` that holds the palette tokens, shared styles, and optional React primitives used by both Apps.
- **Palette_Tokens**: The six named colour tokens `background`, `surface`, `text`, `muted`, `accent`, and `highlight`, defined as CSS custom properties.
- **Tile**: A button drawn as a large rounded rectangle.
- **Group_Highlight**: The visible marking of the scan group the scan currently points at.
- **Item_Highlight**: The visible marking of the scan item the scan currently points at.
- **Contrast_Ratio**: The WCAG relative luminance contrast ratio between two colours.
- **Switch_Key**: The key configured to act as the switch. Space by default.
- **Switch_Key_Name**: The display name of the Switch_Key, for example "SPACE".
- **Switch_Bar**: The control area fixed at the bottom of every screen that a pointer user can tap to do the same thing as a Switch_Key press.
- **Start_Screen**: The first screen shown in each App.
- **Start_Switch_Area**: The large switch area on the Start_Screen.
- **Home**: The main screen of an App shown after the Start_Screen.
- **Sentence_Bar**: The Talk_Board region that shows the sentence being built.
- **Action_Row**: The Talk_Board row of the four actions Speak, Undo, Clear, and Settings.
- **Phrase_Group_Grid**: The responsive grid of phrase groups on Talk_Board Home.
- **How_It_Works_Line**: The sentence "A highlight moves by itself. Press once to pick a group, again to pick a word."
- **Scan_Cycle**: One full pass of the scan that visits every scan group and every scan item of the screen under test once.
- **Visual_Test**: The Playwright test, run by the root npm script `test:visual`, that serves each built App and checks it.
- **Preview_Server**: The `vite preview` server that serves the built `dist` of an App.
- **Mobile_Viewport**: A viewport of 390 by 844 pixels.
- **Desktop_Viewport**: A viewport of 1440 by 900 pixels.
- **Narrow_Phone_Viewport**: A viewport 360 pixels wide.
- **Commit_Gate**: The git pre-commit hook that blocks a commit until all journeys pass.
- **Journey_Runner**: The switch-only Playwright runner in `packages/journeys`.
- **Journey_Gate**: The script `scripts/journey-gate.mjs` that builds the Apps and runs the journeys for the Commit_Gate.
- **Ghost_User_Check**: The script `scripts/hooks/ghost-user-check.mjs` that runs journeys from a Kiro hook.
- **Build_Step**: The function, shared by Journey_Gate and Ghost_User_Check, that builds every App that has journeys.

## Requirements

### Requirement 1: Palette, colour modes, and fonts

**User Story:** As a person using one switch, I want a calm, readable look in light or dark mode, so that the apps are comfortable to see in any room.

#### Acceptance Criteria

1. THE UI_Theme_Package SHALL define the Palette_Tokens `background`, `surface`, `text`, `muted`, `accent`, and `highlight` as CSS custom properties.
2. THE UI_Theme_Package SHALL define one value set of the Palette_Tokens for light mode and one value set for dark mode.
3. WHEN the operating system reports `prefers-color-scheme: dark`, THE Apps SHALL use the dark mode values of the Palette_Tokens.
4. WHEN the operating system reports `prefers-color-scheme: light` or reports no preference, THE Apps SHALL use the light mode values of the Palette_Tokens.
5. THE Apps SHALL use a system UI font stack and SHALL NOT request any font from another host.
6. THE Talk_Board SHALL use a base font size of 28 pixels.
7. THE Family_Phone SHALL use a base font size of 32 pixels.
8. THE Apps SHALL use a line height of 1.3 for body text.
9. WHERE the UI_Theme_Package provides React primitives, THE Talk_Board and THE Family_Phone SHALL import them from `packages/ui-theme`.
10. THE UI_Theme_Package SHALL be wired through the root `package.json` workspaces.
11. WHEN the Apps are built, THE Apps SHALL include the UI_Theme_Package styles in the built `dist` output without a network request to another host.

### Requirement 2: Large rounded tiles and group icons

**User Story:** As a person with a tremor, I want large, clearly shaped buttons with pictures, so that I can tell them apart and read them from a distance.

#### Acceptance Criteria

1. THE Apps SHALL draw every button as a Tile with a minimum height of 72 pixels.
2. THE Apps SHALL draw every Tile with a corner radius of 16 pixels and a border 2 pixels thick.
3. THE Apps SHALL give every Tile padding of at least 16 pixels on each side.
4. THE Talk_Board SHALL show a leading emoji or inline SVG icon on every phrase Tile, with one icon per phrase group.
5. THE Talk_Board SHALL use only emoji or inline SVG for these icons and SHALL NOT load any image file for them.

### Requirement 3: Scan highlight

**User Story:** As a person with low vision or a tremor, I want a very clear highlight, so that I can see from across the room what my press will choose.

#### Acceptance Criteria

1. WHILE a scan group is highlighted, THE Apps SHALL draw the Group_Highlight as an outline of 6 pixels in the `accent` colour plus a tinted background on that group.
2. WHILE a scan item is highlighted in light mode, THE Apps SHALL draw the Item_Highlight with a fill of #FFD400 and black text.
3. WHILE a scan item is highlighted in dark mode, THE Apps SHALL draw the Item_Highlight with a bright fill and text colour taken from the `highlight` token set, with a Contrast_Ratio of at least 7:1 between them.
4. WHILE a scan item is highlighted and the operating system does not report `prefers-reduced-motion: reduce`, THE Apps SHALL apply `transform: scale(1.04)` to that item.
5. WHILE the operating system reports `prefers-reduced-motion: reduce`, THE Apps SHALL apply no scale transform to the highlighted item.
6. THE Apps SHALL give the Item_Highlight text against its fill a Contrast_Ratio of at least 7:1.
7. THE Apps SHALL give the Group_Highlight outline against the adjacent background a Contrast_Ratio of at least 7:1.
8. THE Apps SHALL show the highlighted state with a shape cue (outline or scale) in addition to colour.
9. THE UI_Theme_Package tests SHALL compute each Contrast_Ratio named in this requirement from the token values in light mode and in dark mode and SHALL fail when any ratio is below 7:1.

### Requirement 4: Scroll highlight into view

**User Story:** As a person using one switch, I want the highlighted group and item to stay on screen, so that I never press at something I cannot see.

#### Acceptance Criteria

1. WHEN the Group_Highlight moves to a new group, THE Apps SHALL scroll that group into view with `behavior: 'smooth'` and `block: 'nearest'`.
2. WHEN the Item_Highlight moves to a new item, THE Apps SHALL scroll that item into view with `behavior: 'smooth'` and `block: 'nearest'`.
3. THE Apps SHALL keep the highlighted group and the highlighted item inside the visible viewport and clear of the Switch_Bar at the Narrow_Phone_Viewport, the Mobile_Viewport, and the Desktop_Viewport.
4. WHEN the user presses the Switch_Key, THE Apps SHALL NOT scroll the page because of that key press.
5. WHILE the operating system reports `prefers-reduced-motion: reduce`, THE Apps SHALL scroll the highlighted element into view without animation.

### Requirement 5: Talk Board Home layout

**User Story:** As a Talk Board user on a desktop screen, I want everything on one screen, so that I never have to scroll to reach a phrase.

#### Acceptance Criteria

1. WHEN Talk_Board Home is shown at the Desktop_Viewport, THE Talk_Board SHALL fit the whole page with no vertical scroll.
2. THE Talk_Board SHALL place the Sentence_Bar and the Action_Row at the top of Home, with the Action_Row containing Speak, Undo, Clear, and Settings.
3. THE Talk_Board SHALL place the Phrase_Group_Grid below the Action_Row.
4. THE Phrase_Group_Grid SHALL change its number of columns with the viewport width.
5. WHEN Talk_Board Home is shown at the Narrow_Phone_Viewport or the Mobile_Viewport, THE Talk_Board SHALL show no horizontal scroll.

### Requirement 6: Switch bar

**User Story:** As a person who can press only one thing, I want a visible switch bar, so that I can see where to press and a helper can test the app with a pointer.

#### Acceptance Criteria

1. THE Switch_Bar SHALL be fixed at the bottom of the viewport on every screen and dialog of each App.
2. THE Switch_Bar SHALL show the label "Tap here or press SPACE" while the Switch_Key is Space.
3. WHERE the Switch_Key is not Space, THE Switch_Bar SHALL show the label "Tap here or press " followed by the Switch_Key_Name.
4. WHEN the Switch_Bar is activated by a pointer, THE Apps SHALL run the same handler as a Switch_Key press.
5. WHEN the user presses the Switch_Key or activates the Switch_Bar, THE Switch_Bar SHALL show a pressed flash.
6. THE Apps SHALL add bottom padding to the page equal to the height of the Switch_Bar, so that the Switch_Bar does not cover scanned content.
7. WHILE scanning is paused, THE Switch_Bar SHALL show the label "Scanning is paused. Press to start again."

### Requirement 7: Start screen

**User Story:** As a first-time user or helper, I want a clear start screen, so that I know what the app is for and what to press first.

#### Acceptance Criteria

1. THE Start_Screen of each App SHALL show the App name as a visible heading.
2. THE Start_Screen of each App SHALL show exactly one line of text saying who the App is for.
3. THE Start_Screen of each App SHALL show a Start_Switch_Area with the text "Press SPACE or tap here to start" while the Switch_Key is Space.
4. WHERE the Switch_Key is not Space, THE Start_Switch_Area SHALL show the text "Press " followed by the Switch_Key_Name followed by " or tap here to start".
5. THE Start_Switch_Area SHALL fill a large part of the Start_Screen and SHALL be at least as tall as 3 Tiles.
6. THE Start_Screen SHALL show the words "Communication aid prototype" in a visible place.
7. THE Start_Screen SHALL NOT contain any medical, legal, or certification claim.
8. WHEN the Start_Screen is shown at the Narrow_Phone_Viewport or the Mobile_Viewport, THE Start_Screen SHALL show no horizontal scroll.

### Requirement 8: Sentence bar

**User Story:** As a person building a sentence, I want a large, clearly framed sentence bar, so that I can see what will be spoken before I speak it.

#### Acceptance Criteria

1. THE Sentence_Bar SHALL be drawn with a visible frame and large type.
2. WHILE no phrase has been chosen, THE Sentence_Bar SHALL show the text "Your sentence will show here".
3. WHEN a phrase is added, THE Sentence_Bar SHALL show the new phrase at the end of the sentence.
4. WHEN the sentence is longer than the width of the Sentence_Bar, THE Sentence_Bar SHALL wrap the text onto more lines without hiding any words.
5. WHILE the Talk_Board is speaking the sentence, THE Talk_Board SHALL show the spoken caption in large type.
6. THE Sentence_Bar SHALL give its text a Contrast_Ratio of at least 7:1 against its background.

### Requirement 9: How it works line

**User Story:** As a first-time user, I want one short line that explains how it works, so that I can use the app without help.

#### Acceptance Criteria

1. THE Talk_Board SHALL show the How_It_Works_Line on Home.
2. THE Family_Phone SHALL show on Home the line "A highlight moves by itself. Press once when it reaches what you want." (`FAMILY_PHONE_HOW_IT_WORKS_LINE` in `ui-theme`). The user approved this wording; it replaces the shared How_It_Works_Line for Family_Phone because Home has three actions and no groups or words to pick.
3. THE Apps SHALL read the How_It_Works_Line from one shared source.
4. THE How_It_Works_Line SHALL NOT contain the terms "scan group", "ScanItem", "ScanRoot", "invariant", "autopsy", "journey", "AI", or "robot".

### Requirement 10: Titles and favicons

**User Story:** As a person with several browser tabs open, I want each app to have its own title and icon, so that I can find the right tab.

#### Acceptance Criteria

1. THE Talk_Board `index.html` SHALL set a page title that contains "Talk Board".
2. THE Family_Phone `index.html` SHALL set a page title that contains "Family Phone".
3. THE Talk_Board SHALL provide an inline SVG favicon, as a data URI or an SVG file in `dist`, that differs from the Family_Phone favicon.
4. THE Family_Phone SHALL provide an inline SVG favicon, as a data URI or an SVG file in `dist`, that differs from the Talk_Board favicon.
5. THE Apps SHALL load each favicon without a network request to another host.

### Requirement 11: Visual test

**User Story:** As a maintainer, I want a visual test that walks a full scan, so that a highlight that is hidden, covered, or hard to read is caught on a phone and on a desktop.

#### Acceptance Criteria

1. THE root `package.json` SHALL define the script `test:visual` that runs the Visual_Test.
2. THE root `test` script and THE Commit_Gate SHALL NOT run the Visual_Test.
3. WHEN the Visual_Test runs, THE Visual_Test SHALL build each App and serve the built `dist` with the Preview_Server.
4. WHEN the Visual_Test runs, THE Visual_Test SHALL test each App at the Mobile_Viewport and at the Desktop_Viewport.
5. WHEN the Visual_Test runs, THE Visual_Test SHALL walk one full Scan_Cycle on each App at each viewport.
6. AFTER each scan step of the Scan_Cycle, THE Visual_Test SHALL assert that the bounding box of the highlighted item is fully inside the viewport.
7. AFTER each scan step of the Scan_Cycle, THE Visual_Test SHALL assert that the bounding box of the highlighted item does not overlap the Switch_Bar.
8. AFTER each scan step of the Scan_Cycle, THE Visual_Test SHALL compute the Contrast_Ratio between the text colour and the computed background fill of the highlighted item and SHALL assert that the ratio is at least 7:1.
9. WHEN the Visual_Test runs, THE Visual_Test SHALL assert that each page has no horizontal scroll at each viewport.
10. WHEN the Visual_Test runs, THE Visual_Test SHALL save screenshots to a folder listed in `.gitignore`.
11. IF the Visual_Test cannot start the Preview_Server, THEN THE Visual_Test SHALL exit with a non-zero code and print the reason.

### Requirement 12: Rebuild, journeys, and report

**User Story:** As a maintainer, I want the polished apps checked by every existing journey and test, so that polish never breaks one-switch use.

#### Acceptance Criteria

1. WHEN the polish changes are complete, THE Apps SHALL be rebuilt so that each `dist` output reflects the new source.
2. WHEN the polish changes are complete, THE Journey_Runner SHALL run every journey of both Apps and each journey SHALL pass.
3. WHEN the polish changes are complete, THE root `test` script SHALL pass with no existing test or journey removed, skipped, or weakened.
4. THE existing journey files SHALL keep every step and every expected state they had before the polish changes.
5. THE existing property-based tests for the six one-switch invariants SHALL keep their generators and assertions.
6. WHEN the polish changes are complete, THE final report SHALL state the number of tests passed, the number of journeys passed, the Contrast_Ratio values measured by the Visual_Test, and the build size of each App.

### Requirement 13: Ghost-user check builds first

**User Story:** As a developer using the Kiro hook, I want the ghost-user check to build first, so that it never runs journeys against stale or missing `dist` output.

#### Acceptance Criteria

1. THE Journey_Gate and THE Ghost_User_Check SHALL use one shared Build_Step, imported from one module, and SHALL NOT duplicate the build logic.
2. WHEN the Ghost_User_Check starts, THE Ghost_User_Check SHALL run the Build_Step before it runs `npm run journeys`.
3. WHEN the Ghost_User_Check runs the Build_Step, THE Ghost_User_Check SHALL wait for the Build_Step to finish before it runs any journey.
4. IF the Build_Step fails, THEN THE Ghost_User_Check SHALL exit with a non-zero code and print the build error output.
5. IF the Build_Step fails, THEN THE Ghost_User_Check SHALL NOT run any journey.
6. WHEN the Build_Step succeeds, THE Ghost_User_Check SHALL run the journeys and SHALL exit with the exit code of the journey run.
7. THE repository SHALL include an automated test for the Ghost_User_Check that runs under the root `test:scripts` script.
8. WHEN the Ghost_User_Check test runs, THE test SHALL verify that the Build_Step runs before the journey step.
9. WHEN the Ghost_User_Check test runs, THE test SHALL verify that a failing Build_Step stops the run, runs no journey, and gives a non-zero exit code.
10. THE Ghost_User_Check test SHALL replace the real build and journey commands with test doubles so that the test needs no browser.
