# Requirements Document

## Introduction

**Family_Phone** is a communication aid prototype for older people and people with tremor who can press only one switch. The app lives at `apps/family-phone/` (Vite + React + TypeScript, package `@nevertrapped/family-phone`) and is built on `@nevertrapped/scan-core`. A highlight moves over the screen on a timer, and the user presses once when the highlight reaches what they want.

The app offers three actions: start a video call with a family member, play calm music, and show an emergency contact. A Settings_Screen lets a family member store a Contact_Name, Phone_Number, Call_Link, Scan_Speed, Switch_Key and pause option.

Family_Phone has no login, no server, and builds to a static site. Settings live in `localStorage`. The app has no dependency on `apps/talk-board`. The app makes no medical, legal, or certification claims. The emergency contact screen shows a stored number only; Family_Phone does not call emergency services itself.

Every screen and dialog includes a Switch_Area, a wide bar at the bottom of the viewport, so that touch and mouse users can press the switch and are never stuck.

## Glossary

- **Family_Phone**: The app at `apps/family-phone/`, package `@nevertrapped/family-phone`.
- **Scan_Engine**: The one-switch scanning engine from `@nevertrapped/scan-core`.
- **Scan_Group**: A group of Scan_Items; the highlight moves group by group, and a press enters a group.
- **Scan_Item**: A single interactive control inside a Scan_Group; a press activates the control.
- **Back_Item**: The Scan_Engine-owned last item of every Scan_Group that returns to group-level scanning.
- **Switch_Key**: The keyboard key that acts as the switch, either Space or Enter; the default is Space.
- **Switch_Area**: A wide bar at the bottom of the viewport on every screen and dialog; a tap or click on the bar acts as a press. The Switch_Area is not a Scan_Item and is not inside any Scan_Group.
- **Press_Handler**: The single function that handles every press, whether from the Switch_Key or the Switch_Area.
- **Start_Screen**: The first screen, which shows "Press SPACE to start".
- **Home_Screen**: The screen with the main choices: Video call family, Calm music, Emergency contact, and Settings.
- **Call_Dialog**: The dialog opened by the Video call item, which asks whether to call or tells the user that no call link exists.
- **Call_Screen**: The screen shown after Call now, with the text "Opening video call with <Contact_Name>...".
- **Music_Screen**: The screen that plays Calm_Music and shows "Music playing".
- **Calm_Music**: A soft steady chord of a few gentle sine tones, generated with the Web Audio API, fading in over 1 second and fading out over 1 second, using no audio files.
- **Emergency_Screen**: The screen that shows the Contact_Name and Phone_Number.
- **Settings_Screen**: The scannable screen where a family member edits stored settings.
- **Settings_Store**: The module that saves and loads settings in `localStorage`.
- **Contact_Name**: The name of the family contact; the default is "Family".
- **Phone_Number**: The stored emergency phone number; the default is empty.
- **Call_Link**: The stored video call web address; the default is empty.
- **Scan_Speed**: The highlight dwell time per target, from 0.6 to 3.0 seconds.
- **Page_Hook**: The object `window.__neverTrapped`, installed through `installNeverTrappedHook`.
- **App_Event_Log**: The ordered list of app events exposed through the Page_Hook.
- **Route_Home**: A path from the current screen or dialog back to the Home_Screen.
- **Journey_Runner**: The `@nevertrapped/journeys` package that runs journey files with `npm run journeys`.
- **Press_Limit**: The `maxPresses` value of a journey, which is the most presses that journey may use.

## Requirements

### Requirement 1: Project Setup

**User Story:** As a developer, I want Family_Phone to be a self-contained static app on scan-core, so that I can build and host the app without a server.

#### Acceptance Criteria

1. THE Family_Phone SHALL exist as the package `@nevertrapped/family-phone` at `apps/family-phone/` and SHALL use `@nevertrapped/scan-core` for scanning.
2. THE Family_Phone SHALL contain no import of, and no dependency on, `apps/talk-board`.
3. WHEN the command `npm run build --workspace apps/family-phone` runs, THE Family_Phone SHALL produce a static `dist` folder that needs no server code.
4. THE Family_Phone SHALL make no network request, except opening the Call_Link in a new browser tab.

### Requirement 2: Start Screen and Switch Input

**User Story:** As a one-switch user, I want to start the app with one press, so that I reach the Home_Screen without help.

#### Acceptance Criteria

1. WHEN the app loads, THE Family_Phone SHALL show the Start_Screen with the text "Press SPACE to start".
2. WHEN the Switch_Key is pressed on the Start_Screen, THE Family_Phone SHALL show the Home_Screen.
3. WHILE the Switch_Key is held down, THE Press_Handler SHALL count only the first keydown and ignore key repeat.
4. WHEN the Space key is pressed, THE Family_Phone SHALL prevent the browser from scrolling the page.
5. WHERE the user has chosen Enter as the Switch_Key in the Settings_Screen, THE Family_Phone SHALL accept Enter as the Switch_Key.
6. THE Family_Phone SHALL show the Switch_Area on every screen and dialog: the Start_Screen, Home_Screen, Call_Dialog, Call_Screen, Music_Screen, Emergency_Screen, and Settings_Screen.
7. THE Switch_Area SHALL be a wide bar at the bottom of the viewport with a height of at least 20 percent of the viewport height.
8. THE Family_Phone SHALL keep the Switch_Area outside the scan items, so that the Switch_Area is not a Scan_Item and is not inside any Scan_Group.
9. WHEN the user taps or clicks the Switch_Area, THE Family_Phone SHALL pass the press to the same Press_Handler that handles the Switch_Key.

### Requirement 3: Home Screen and Scan Order

**User Story:** As a one-switch user, I want a short, predictable Home_Screen, so that I can reach each choice with few presses.

#### Acceptance Criteria

1. THE Home_Screen SHALL present the scan order: Video call family, Calm music, Emergency contact, and then Settings as its own small Scan_Group at the end.
2. THE Scan_Engine SHALL include a Back_Item in every Scan_Group of the Home_Screen.
3. WHILE scanning is paused, THE Scan_Engine SHALL keep the highlight still.
4. WHEN the first press occurs after a pause, from the Switch_Key or the Switch_Area, THE Family_Phone SHALL resume scanning and select no item.
5. WHEN a second press occurs after scanning has resumed, THE Family_Phone SHALL select the highlighted item as normal.

### Requirement 4: Video Call

**User Story:** As an older person, I want to start a video call to my family with a few presses, so that I can talk to them.

#### Acceptance Criteria

1. WHEN the user selects the Video call family item, THE Family_Phone SHALL open the Call_Dialog and move scan focus into the Call_Dialog.
2. WHERE a Call_Link is stored, THE Call_Dialog SHALL show the question "Call <Contact_Name> now?" with the items "Call now" and "Back".
3. WHEN the user selects "Call now", THE Family_Phone SHALL open the Call_Link with `window.open` in a new browser tab (for a meet.jit.si link, with the link settings that skip the pre-join page and set the display name "Family Phone"; every other link unchanged) and show the Call_Screen with the text "Opening video call with <Contact_Name>..." and a Back item.
3a. THE Settings_Screen SHALL show, under the Call_Link field, the hint "Use a link that joins straight away. <Contact_Name> opens the same link first and signs in, so the call can start." (with no Contact_Name, "The other person" in its place).
4. IF no Call_Link is stored, THEN THE Call_Dialog SHALL show the text "No call link yet. Ask your family to add one in Settings." with only the Back item.
5. WHEN the user selects Back in the Call_Dialog or the Call_Screen, THE Family_Phone SHALL return to the Home_Screen.
6. WHEN the Call_Dialog closes, THE Scan_Engine SHALL return scan focus to the Video call family item.

### Requirement 5: Calm Music

**User Story:** As an older person, I want to play calm music and stop it easily, so that I can relax.

#### Acceptance Criteria

1. WHEN the user selects the Calm music item, THE Family_Phone SHALL show the Music_Screen and start Calm_Music.
2. WHILE Calm_Music plays, THE Music_Screen SHALL show the text "Music playing" and the items Stop first and Back second.
3. WHEN the user selects Stop, THE Family_Phone SHALL stop all sound.
3a. WHEN the user selects Stop, THE Music_Screen SHALL show the text "Music stopped" and turn the Stop item into a Play item in the same place; WHEN the user selects Play, THE Family_Phone SHALL start Calm_Music again and show "Music playing" with the Stop item.
4. WHEN the user leaves the Music_Screen by any route, THE Family_Phone SHALL stop all sound.
5. IF the Web Audio API is unavailable, THEN THE Music_Screen SHALL show the text "Sound is not available on this device." with a Back item.
6. THE Family_Phone SHALL generate Calm_Music without audio files, and the build output SHALL contain no audio files.

### Requirement 6: Emergency Contact

**User Story:** As an older person, I want to see my emergency contact in large text, so that I or a helper can call the number.

#### Acceptance Criteria

1. WHEN the user selects the Emergency contact item, THE Family_Phone SHALL show the Emergency_Screen with the Contact_Name and Phone_Number in text of at least 64 px.
2. WHERE a Phone_Number is stored, THE Emergency_Screen SHALL offer a `tel:` link for the Phone_Number as a Scan_Item.
2a. WHEN the user selects the `tel:` link, THE Emergency_Screen SHALL show the text "Opening your phone app to call <Contact_Name>..." so that a device without a phone app still gives feedback; the link and the Home item SHALL use the same text size.
3. IF no Phone_Number is stored, THEN THE Emergency_Screen SHALL show the text "No phone number yet. Ask your family to add one in Settings."
4. WHEN the user selects Back on the Emergency_Screen, THE Family_Phone SHALL return to the Home_Screen.
5. THE Family_Phone SHALL place calls to emergency services only through the device's own handling of the `tel:` link and SHALL not dial emergency services itself.

### Requirement 7: Settings

**User Story:** As a family member, I want to store the contact details and scanning options, so that the app suits the person using the app.

#### Acceptance Criteria

1. THE Settings_Screen SHALL be scannable with the Scan_Engine.
2. THE Settings_Screen SHALL provide fields for Contact_Name, Phone_Number, and Call_Link.
3. THE Settings_Screen SHALL provide Scan_Speed from 0.6 to 3.0 seconds, Switch_Key choice of Space or Enter, and a pause option as Scan_Items.
4. THE Scan_Engine SHALL scan only the Save item and the Back item as items for the text fields, and SHALL leave the text fields themselves out of the scan.
5. WHEN the user selects Save, THE Settings_Store SHALL write all settings to `localStorage`.
6. WHEN the app loads, THE Settings_Store SHALL read the settings from `localStorage`.
7. IF a setting is missing or unreadable in `localStorage`, THEN THE Settings_Store SHALL use the default value for that setting.
8. IF a stored Scan_Speed lies outside 0.6 to 3.0 seconds, THEN THE Settings_Store SHALL clamp the Scan_Speed to the nearest limit.
9. WHEN the Scan_Speed changes, THE Scan_Engine SHALL keep the same scan order.

### Requirement 8: No Dead Ends

**User Story:** As a one-switch user, I want a way out of every screen, so that I am never trapped.

#### Acceptance Criteria

1. THE Family_Phone SHALL provide a Route_Home from every screen and dialog.
2. THE Scan_Engine SHALL include a Back_Item in every Scan_Group.
3. THE Family_Phone SHALL make every enabled Scan_Item reachable within the Press_Limit.
4. WHILE a Scan_Item is hidden or disabled, THE Scan_Engine SHALL leave the Scan_Item unhighlighted and unselectable.
5. WHEN one press occurs, THE Family_Phone SHALL select at most one Scan_Item.
6. THE Family_Phone SHALL let touch and mouse users proceed through the Switch_Area on every screen and dialog.

### Requirement 9: Look and Wording

**User Story:** As an older person or a person with tremor, I want large, clear, plain screens, so that I can read and use the app easily.

#### Acceptance Criteria

1. THE Family_Phone SHALL show all text at 32 px or larger.
2. THE Family_Phone SHALL use high-contrast colours and a thick highlight outline on the focused Scan_Item.
3. THE Family_Phone SHALL show no horizontal scroll bar at any viewport width from 360 px to 1920 px.
4. THE Family_Phone SHALL use plain English in short sentences.
5. WHERE the app describes itself, THE Family_Phone SHALL use the words "communication aid prototype" and SHALL make no medical, legal, or certification claim.
6. THE Family_Phone SHALL offer every action without a hover-only control.
7. THE Switch_Area SHALL leave all screen content visible, so that the Switch_Area hides no content.
8. THE Switch_Area SHALL keep working at every viewport width from 360 px to 1920 px.

### Requirement 10: Page Hook and Events

**User Story:** As a tester, I want the app to expose its events, so that journeys can check what the user sees.

#### Acceptance Criteria

1. WHEN the app starts, THE Family_Phone SHALL install the Page_Hook `window.__neverTrapped` with `installNeverTrappedHook`.
2. WHEN the Call_Dialog opens, THE Family_Phone SHALL record an App_Event_Log event containing the Call_Dialog text.
3. WHEN the Call_Screen shows, THE Family_Phone SHALL record an App_Event_Log event containing the Call_Screen text.
4. WHEN the Music_Screen shows "Music playing", THE Family_Phone SHALL record an App_Event_Log event containing "Music playing".
5. WHEN the Emergency_Screen shows, THE Family_Phone SHALL record an App_Event_Log event containing the Emergency_Screen text.
6. THE Family_Phone SHALL expose the App_Event_Log through the Page_Hook so that a journey step `{ "expect": { "text": ... } }` passes for each recorded text.

### Requirement 11: Journeys

**User Story:** As a maintainer, I want automated journeys for the main tasks, so that the tasks stay possible with few presses.

#### Acceptance Criteria

1. THE Family_Phone SHALL provide journey files in `apps/family-phone/journeys/` named "Start a video call", "Play and stop calm music", and "Show emergency contact and go home".
2. WHEN the command `npm run journeys -- --app family-phone` runs, THE Journey_Runner SHALL pass each of the three journeys within that journey's Press_Limit.
3. THE Family_Phone SHALL keep every existing journey unweakened, unskipped, and undeleted.

### Requirement 12: Automated Tests

**User Story:** As a maintainer, I want automated tests for the key behavior, so that changes do not break the app.

#### Acceptance Criteria

1. THE Family_Phone SHALL include Vitest and Testing Library tests for the Call_Dialog with a Call_Link and without a Call_Link.
2. THE Family_Phone SHALL include tests showing that Calm_Music starts, that Stop stops all sound, and that leaving the Music_Screen stops all sound.
3. THE Family_Phone SHALL include a test showing that settings persist across a reload.
4. THE Family_Phone SHALL include a test showing that the Switch_Area exists on every screen and dialog and has styling for a height of at least 20 percent of the viewport.
5. THE Family_Phone SHALL include a test showing that a tap on the Switch_Area triggers the same Press_Handler as the Switch_Key.
6. THE Family_Phone SHALL include a test showing that after a pause the first press only resumes scanning and selects nothing, and that the second press selects as normal.
7. WHEN the root test command runs, THE Family_Phone test suite SHALL pass.
8. THE Family_Phone SHALL keep every existing test unweakened, unskipped, and undeleted.

### Requirement 13: Final Report

**User Story:** As a maintainer, I want a final verification report, so that I know the result of the work.

#### Acceptance Criteria

1. WHEN the work is complete, THE Family_Phone project SHALL run the root tests, the build, and the family-phone journeys.
2. WHEN the three runs finish, THE Family_Phone project SHALL report the test count, the build result, and the number of journeys passed.
