# Requirements Document

## Introduction

Talk Board is a communication aid prototype for people who can press only one switch. The user builds a sentence from groups of ready-made phrases and has the device say it aloud. A highlight moves over the screen, and one press picks what is highlighted.

Talk Board is the first app built on the NeverTrapped skeleton. It lives in `apps/talk-board` as the package `@nevertrapped/talk-board`, uses Vite, React and TypeScript, and is driven by `@nevertrapped/scan-core`. It is checked by the switch-only journey runner in `@nevertrapped/journeys`. It is a static site with no login, no server and no database.

Talk Board is not a medical device, therapy or treatment, and makes no medical, legal or certification claim.

## Glossary

- **Talk_Board**: The web app in `apps/talk-board`.
- **Scan_Engine**: The one-switch engine from `@nevertrapped/scan-core`. It moves the highlight and turns presses into selections.
- **Switch**: The single input. It is the Switch_Key, or a tap on the Switch_Area.
- **Switch_Key**: The keyboard key that counts as a press. Space or Enter. The default is Space.
- **Switch_Area**: The large on-screen area, shown on every screen, that counts as one press of the Switch when tapped or clicked. It is not a Scan_Item and is never highlighted.
- **Content_Area**: The part of each screen above the Switch_Area. It holds the Scan_Groups and text, and scrolls vertically when its content is taller than the space.
- **Resume_Press**: A press of the Switch that arrives while the Scan_Engine is Paused. The Scan_Engine uses it only to resume scanning.
- **Scan_Group**: A set of controls that the highlight enters as one block.
- **Scan_Item**: One control inside a Scan_Group.
- **Back_Item**: The visible "Back" item that every Scan_Group has.
- **Home_Item**: The "Home" item that gives a screen a route to the Home screen.
- **Start_Screen**: The first screen. It shows "Press SPACE to start".
- **Home_Screen**: The main screen. It holds the phrase groups, the Sentence_Bar and the actions.
- **Settings_Screen**: The screen where the user changes scan speed, Switch_Key and pause.
- **Phrase_Group**: One of Needs, Feelings, People and Quick replies.
- **Phrase**: A ready-made piece of text inside a Phrase_Group. Its text is what is added to the Sentence. Its tile shows the Tile_Label.
- **Tile_Label**: The label on a Phrase tile: the Phrase text with a capital first letter, for example "Happy" for the Phrase "happy". It is also the tile's accessible name.
- **Sentence_Bar**: The large area that shows the Phrases chosen so far, in the order chosen.
- **Sentence**: The text in the Sentence_Bar. It is the chosen Phrases joined in order with one space between them.
- **Speak_Action**, **Undo_Action**, **Clear_Action**, **Settings_Action**: The Scan_Items named "Speak", "Undo", "Clear" and "Settings" on the Home_Screen.
- **Caption**: The on-screen text that shows the spoken Sentence after the Speak_Action, and short messages such as "Choose a phrase first". While the spoken Sentence is still the Sentence in the Sentence_Bar, the Sentence_Bar itself shows it as spoken, so the words are not drawn twice.
- **Sound_Note**: The calm message "Sound is not available on this device." shown in the Caption area when no speech voice exists after the Voice_Wait.
- **Voice_Wait**: The time the Speech_Service has to report voices before Talk_Board decides there is none. It ends at the first `voiceschanged` event that still leaves an empty list, or 1.5 s after Talk_Board loads, whichever comes first.
- **Speech_Service**: The browser `speechSynthesis` API.
- **Scan_Speed**: The time the highlight stays on each target, from 0.6 s to 3.0 s in steps of 0.2 s.
- **Settings_Store**: The `localStorage` record that keeps Scan_Speed and Switch_Key.
- **Page_Hook**: The `window.__neverTrapped` object that the journey runner reads.
- **Last_Spoken**: The most recent text passed to the Speech_Service, or the Sentence recorded when no voice is available.
- **Press_Budget**: The most effort allowed to reach any enabled Scan_Item from the start of a screen, counted as scan-core counts it: highlight advances plus presses. For Talk_Board it is 12. The Scan_Engine is created with `budget: 12`.
- **Journey**: A JSON file in `apps/talk-board/journeys/` that the journey runner plays using only the Switch.

## Requirements

### Requirement 1: Start screen

**User Story:** As a switch user, I want a simple first screen that starts scanning when I press, so that I begin only when I am ready.

#### Acceptance Criteria

1. WHEN Talk_Board loads, THE Talk_Board SHALL show the Start_Screen with the text "Press SPACE to start".
2. WHEN Talk_Board loads, THE Scan_Engine SHALL start in the Paused state.
3. WHEN the Switch is pressed on the Start_Screen while the Scan_Engine is Paused, THE Scan_Engine SHALL use that press to resume scanning, and THE Talk_Board SHALL show the Home_Screen with the highlight on its first Scan_Group.
4. WHEN the user taps or clicks the Switch_Area, THE Talk_Board SHALL treat the tap or click as exactly one press of the Switch, handled by the same press handler as the Switch_Key, with the same debounce, so two taps, or a key press and a tap, closer together than the debounce count as one press.
5. THE Talk_Board SHALL make the Switch_Area on the Start_Screen fill at least 50 percent of the viewport height and the full viewport width.
6. WHEN the Space key is pressed on any screen, THE Talk_Board SHALL prevent the page from scrolling.
7. WHILE a key is held down and repeats, THE Talk_Board SHALL count the hold as one press.
8. THE Talk_Board SHALL show a Switch_Area on the Start_Screen, the Home_Screen and the Settings_Screen.
9. THE Talk_Board SHALL draw the Switch_Area on the Home_Screen and the Settings_Screen as a bar along the bottom edge of the viewport, the full viewport width wide and at least 20 percent of the viewport height tall.
10. THE Talk_Board SHALL keep the Switch_Area outside every Scan_Group, so that the Switch_Area is never a Scan_Item and never highlighted.
11. THE Talk_Board SHALL place every Scan_Item and every text of a screen in the Content_Area, so that the Switch_Area never covers any of them.
12. WHEN the Content_Area is taller than the space above the Switch_Area, THE Talk_Board SHALL let the Content_Area scroll vertically and keep the Switch_Area visible.
13. WHEN the highlight moves to a target that is outside the visible part of the Content_Area, THE Talk_Board SHALL scroll the Content_Area at once, without smooth motion, until that target and its whole highlight outline are fully visible.
14. THE Start_Screen SHALL show the line "A highlight moves by itself. Press when it is on what you want."

### Requirement 2: Home screen layout

**User Story:** As a switch user, I want my phrases in clear groups with a sentence area and actions, so that I can find what I want in few presses.

#### Acceptance Criteria

1. THE Home_Screen SHALL show the Phrase_Group "Needs" with the Phrases "I am thirsty", "I am hungry", "I need the toilet", "I am in pain", "I am cold" and "I am hot", in that order.
2. THE Home_Screen SHALL show the Phrase_Group "Feelings" with the Phrases "happy", "tired", "scared", "bored" and "thank you", in that order, on tiles labelled "Happy", "Tired", "Scared", "Bored" and "Thank you".
3. THE Home_Screen SHALL show the Phrase_Group "People" with the Phrases "Mum", "Dad", "nurse", "doctor" and "my friend", in that order, on tiles labelled "Mum", "Dad", "Nurse", "Doctor" and "My friend".
4. THE Home_Screen SHALL show the Phrase_Group "Quick replies" with the Phrases "Yes", "No", "Wait", "I need help" and "Please repeat", in that order.
5. THE Home_Screen SHALL show the Sentence_Bar.
6. THE Home_Screen SHALL show a Scan_Group of actions that holds the Speak_Action, the Undo_Action, the Clear_Action and the Settings_Action, in that order.
7. THE Talk_Board SHALL scan the Scan_Groups on the Home_Screen in this order: Needs, Feelings, People, Quick replies, actions.
8. THE Talk_Board SHALL place every Phrase, the Speak_Action, the Undo_Action, the Clear_Action and the Settings_Action in a Scan_Group as a Scan_Item.
9. THE Talk_Board SHALL show every Phrase tile with its Tile_Label.

### Requirement 3: Building a sentence

**User Story:** As a switch user, I want each phrase I choose to be added to my sentence, so that I can say more than one thing at once.

#### Acceptance Criteria

1. WHEN the user selects a Phrase, THE Talk_Board SHALL append the Phrase text to the end of the Sentence.
2. WHEN the user selects a Phrase, THE Talk_Board SHALL show the updated Sentence in the Sentence_Bar.
3. WHEN the user selects a Phrase, THE Talk_Board SHALL return the highlight to the first Scan_Group of the Home_Screen.
4. WHEN the user selects the Clear_Action, THE Talk_Board SHALL empty the Sentence and clear the Caption.
5. WHILE the Sentence is empty, THE Sentence_Bar SHALL show the text "Your sentence will show here".
6. WHILE the Sentence is empty, THE Speak_Action SHALL stay visible and selectable.
7. IF the user selects the Speak_Action while the Sentence is empty, THEN THE Talk_Board SHALL show the Caption "Choose a phrase first" for about 3 seconds, then clear it, and speak nothing.
8. THE Talk_Board SHALL keep the Sentence in the Sentence_Bar after the Speak_Action until the user selects the Clear_Action or the Undo_Action.
9. WHEN the user selects the Undo_Action while the Sentence holds at least one Phrase, THE Talk_Board SHALL remove only the last Phrase from the Sentence and show the updated Sentence in the Sentence_Bar.
10. WHEN the user selects the Undo_Action again, THE Talk_Board SHALL remove one more Phrase each time, last first, until the Sentence is empty.
11. IF the user selects the Undo_Action while the Sentence is empty, THEN THE Talk_Board SHALL leave the Sentence, the Caption and Last_Spoken as they are and show no error.
12. WHEN the user selects the Undo_Action, THE Talk_Board SHALL leave the Caption and Last_Spoken as they are.
13. WHILE the Sentence is empty, THE Undo_Action SHALL stay visible and selectable.
14. WHEN the user selects the Clear_Action, THE Talk_Board SHALL return the highlight to the first Scan_Group of the Home_Screen.
15. WHEN the user selects the Speak_Action or the Undo_Action, THE Talk_Board SHALL keep the highlight on the actions Scan_Group at group level once the selection has finished.

### Requirement 4: Speaking

**User Story:** As a switch user, I want the whole sentence spoken aloud and shown large, so that the people with me can hear and read it.

#### Acceptance Criteria

1. WHEN the user selects the Speak_Action while the Sentence is not empty, THE Talk_Board SHALL pass the whole Sentence to the Speech_Service as one utterance.
2. WHEN the user selects the Speak_Action while the Sentence is not empty, THE Talk_Board SHALL show the spoken Sentence once, in the Sentence_Bar marked as spoken by a background and a speaker sign, in text of at least 40 px on screens wider than 1000 px and at least 36 px on narrower screens, and keep the Sentence in the Caption for screen readers.
3. WHEN the user selects the Speak_Action while the Sentence is not empty, THE Talk_Board SHALL record the Sentence as Last_Spoken.
4. WHILE the Speech_Service is speaking, THE Scan_Engine SHALL keep scanning.
5. WHEN the user selects the Speak_Action while the Speech_Service is already speaking, THE Talk_Board SHALL cancel the current speech and speak the Sentence again from the start.
6. IF the Speech_Service is missing, or still reports no voice when the Voice_Wait ends, THEN THE Talk_Board SHALL show the Sentence in the Caption together with the Sound_Note.
7. IF the Speech_Service is missing, or still reports no voice when the Voice_Wait ends, THEN THE Talk_Board SHALL record the Sentence as Last_Spoken.
8. IF the Speech_Service raises an error while speaking, THEN THE Talk_Board SHALL keep the Caption visible, show the Sound_Note and keep scanning.
9. THE Talk_Board SHALL keep the Speak_Action visible and enabled whether or not a voice is available.
10. THE Talk_Board SHALL keep the spoken Sentence on screen until the user selects the Clear_Action or selects the Speak_Action again: in the Sentence_Bar while the Sentence is unchanged, and in the Caption once the Sentence changes.
11. WHILE the Voice_Wait has not ended and the Speech_Service has reported no voice so far, THE Talk_Board SHALL treat the voice list as not yet known and not as "no voice".
12. WHEN the Speech_Service fires `voiceschanged`, THE Talk_Board SHALL read the voice list again.
13. WHERE the voice list holds a voice whose language starts with "en", THE Talk_Board SHALL speak with the first such voice.
14. WHEN the user selects the Speak_Action while the voice list is not yet known, THE Talk_Board SHALL show the Sentence in the Caption at once, record it as Last_Spoken, and speak it as soon as a voice is reported.
15. IF a voice is reported only after the Voice_Wait has ended, THEN THE Talk_Board SHALL use that voice for the next Speak_Action.

### Requirement 5: Settings

**User Story:** As a switch user or helper, I want to change how fast the highlight moves, which key I use and whether scanning pauses, so that Talk Board fits my body and my day.

#### Acceptance Criteria

1. THE Home_Screen SHALL reach the Settings_Screen through the Settings_Action.
2. THE Settings_Screen SHALL show a "Slower" Scan_Item and a "Faster" Scan_Item for Scan_Speed.
3. THE Settings_Screen SHALL show the current Scan_Speed in seconds with one decimal place, for example "1.0 seconds".
4. WHEN the user selects "Slower", THE Talk_Board SHALL increase Scan_Speed by 0.2 s, up to a maximum of 3.0 s.
5. WHEN the user selects "Faster", THE Talk_Board SHALL decrease Scan_Speed by 0.2 s, down to a minimum of 0.6 s.
6. WHEN Scan_Speed changes, THE Talk_Board SHALL apply the new value to the Scan_Engine and update the value shown.
7. IF Scan_Speed is already 3.0 s and the user selects "Slower", THEN THE Talk_Board SHALL keep Scan_Speed at 3.0 s and show the text "This is the slowest speed".
8. IF Scan_Speed is already 0.6 s and the user selects "Faster", THEN THE Talk_Board SHALL keep Scan_Speed at 0.6 s and show the text "This is the fastest speed".
9. THE Settings_Screen SHALL offer the Switch_Key choices "Space" and "Enter", with the current choice marked by text and not by color alone.
10. WHEN the user selects a Switch_Key choice, THE Talk_Board SHALL make that key the only keyboard key that counts as a press.
11. THE Settings_Screen SHALL show a "Pause scanning now" Scan_Item. (Its name differs from the engine's own "Pause scanning" step inside each group.)
12. WHEN the user selects "Pause scanning now", THE Talk_Board SHALL pause scanning and show the text "Scanning is paused. Press to start again."
13. WHEN the Switch is pressed while the Scan_Engine is Paused, THE Scan_Engine SHALL use that Resume_Press only to resume scanning and select no Scan_Item.
14. THE Scan_Engine SHALL scan the items of every screen in the same order at every Scan_Speed.
15. WHEN scanning resumes after the user selected "Pause scanning now", THE Scan_Engine SHALL start the highlight on the first Scan_Group of the Settings_Screen.

### Requirement 6: Saving settings

**User Story:** As a helper, I want settings to stay after the page closes, so that the user does not have to set them up again.

#### Acceptance Criteria

1. WHEN Scan_Speed or Switch_Key changes, THE Talk_Board SHALL write the new value to the Settings_Store.
2. WHEN Talk_Board loads, THE Talk_Board SHALL read Scan_Speed and Switch_Key from the Settings_Store and apply them to the Scan_Engine.
3. WHEN Talk_Board loads with an empty Settings_Store, THE Talk_Board SHALL use Scan_Speed 1.0 s and Switch_Key Space.
4. IF the Settings_Store holds a Scan_Speed outside 0.6 s to 3.0 s, THEN THE Talk_Board SHALL use the nearest value from 0.6 s to 3.0 s that is a multiple of 0.2 s.
5. IF the Settings_Store holds a value that is not a number or not a known Switch_Key, THEN THE Talk_Board SHALL use the default for that setting.
6. IF `localStorage` cannot be read or written, THEN THE Talk_Board SHALL keep working with the settings for the current visit.
7. WHEN Talk_Board loads, THE Scan_Engine SHALL start Paused regardless of any earlier pause choice, and THE Settings_Store SHALL hold no pause value.

### Requirement 7: No dead ends

**User Story:** As a switch user, I want a way back and a way home from every place, so that I am never stuck.

#### Acceptance Criteria

1. THE Talk_Board SHALL give every Scan_Group a visible Back_Item.
2. THE Talk_Board SHALL give every screen except the Start_Screen and the Home_Screen a Home_Item in its first Scan_Group.
3. WHEN the user selects a Back_Item, THE Scan_Engine SHALL return the highlight to the list of Scan_Groups on the same screen.
4. WHEN the user selects a Home_Item, THE Talk_Board SHALL show the Home_Screen.
5. THE Talk_Board SHALL make every enabled Scan_Item on every screen reachable within the Press_Budget.
6. THE Talk_Board SHALL keep hidden and disabled controls out of the scan, so they are never highlighted or selected.
7. WHEN the user selects a Scan_Item, THE Scan_Engine SHALL select no more than one Scan_Item per press.
8. THE Talk_Board SHALL show the Caption without opening a dialog, so scanning stays on the Home_Screen.
9. IF the Scan_Engine reports a scan tree error, THEN THE Talk_Board SHALL keep the previous screen scannable and keep the Home_Item reachable.
10. WHEN a screen is shown, THE Scan_Engine SHALL start the highlight on the first Scan_Group of that screen and keep scanning.

### Requirement 8: Look and readability

**User Story:** As a user with low vision, a tremor or a tired eye, I want large text and a highlight that I can see from across the room, so that I always know where I am.

#### Acceptance Criteria

1. THE Talk_Board SHALL show all text at a computed size of at least 28 px.
2. THE Talk_Board SHALL give every Scan_Item a width and height of at least 64 px, which is above the 44 px minimum of the Scan_Engine.
3. THE Talk_Board SHALL show text with a contrast ratio of at least 7:1 against its background.
4. THE Talk_Board SHALL draw the highlight as an outline at least 6 px thick.
5. THE Talk_Board SHALL keep a contrast ratio of at least 3:1 between the highlight and the background around it.
6. WHILE the operating system asks for a light theme, THE Talk_Board SHALL meet criteria 3 and 5 using a light palette.
7. WHILE the operating system asks for a dark theme, THE Talk_Board SHALL meet criteria 3 and 5 using a dark palette.
8. THE Talk_Board SHALL show the selected Switch_Key choice and the highlight by outline and text, not by color alone.
9. THE Talk_Board SHALL lay out every screen, including its Switch_Area, without horizontal scrolling at a viewport width of 360 px.
10. THE Talk_Board SHALL lay out every screen, including its Switch_Area, without horizontal scrolling at a viewport width of 1920 px.
11. THE Talk_Board SHALL make every control reachable and visible without hover.
12. THE Talk_Board SHALL use short plain-English labels and show no developer terms such as "scan group", "ScanItem", "ScanRoot", "invariant", "journey" or "autopsy".
13. THE Talk_Board SHALL show no text that claims medical, legal or certification value.
14. WHERE the Talk_Board shows an about line, THE Talk_Board SHALL call itself a "communication aid prototype".
15. WHILE the viewport is wider than 1000 px, THE Talk_Board SHALL keep room for one Caption line under the Sentence_Bar, so the Scan_Groups below never move when a Caption appears or clears.
16. WHILE the viewport is 1000 px wide or less, THE Talk_Board SHALL show the Caption at the base text size.
17. THE Talk_Board SHALL lay out the Phrase tiles of each Phrase_Group as an even grid, with the icon above the Tile_Label, and SHALL show each Tile_Label on at most two lines at viewport widths of 390 px, 768 px and 1440 px.

### Requirement 9: Static app and packaging

**User Story:** As a developer, I want Talk Board to build as a plain static site in the monorepo, so that it is easy to host and to test.

#### Acceptance Criteria

1. THE Talk_Board SHALL be a workspace package named `@nevertrapped/talk-board` in `apps/talk-board`, built with Vite, React and TypeScript.
2. THE Talk_Board SHALL depend on `@nevertrapped/scan-core` for all scanning.
3. WHEN `npm run build` runs in the package, THE Talk_Board SHALL write a static site to `apps/talk-board/dist`.
4. THE Talk_Board SHALL run without a login, a server or a database.
5. THE Talk_Board SHALL send no user text over the network.
6. THE Talk_Board SHALL use relative asset paths so the static site works from any folder on a static host.

### Requirement 10: Journey page hook

**User Story:** As a developer, I want the page to expose what the journey runner needs, so that the robot user can check real tasks.

#### Acceptance Criteria

1. WHEN the Scan_Engine has started, THE Talk_Board SHALL install `window.__neverTrapped` using `installNeverTrappedHook` from `@nevertrapped/journeys/page-hook`.
2. THE Talk_Board SHALL pass a `getLastSpoken` function to `installNeverTrappedHook` that returns Last_Spoken.
3. THE Talk_Board SHALL set `data-scan-id` on every Scan_Item element to the item's id in the form `group/item`.
4. THE Talk_Board SHALL use the visible label of each Scan_Item as its accessible name, so that a Journey can select it by label.
5. THE Talk_Board SHALL give the Sentence_Bar the `data-testid` value "sentence" and the Caption the `data-testid` value "caption".
6. WHEN the Scan_Engine rebuilds the tree for a new screen, THE Talk_Board SHALL keep `window.__neverTrapped` pointing at the same Scan_Engine.
7. IF no phrase has been spoken, THEN THE Page_Hook SHALL return an empty Last_Spoken.

### Requirement 11: Journeys

**User Story:** As a developer, I want ready-made journeys for the main tasks, so that every change to Talk Board is checked as a one-switch user would use it.

#### Acceptance Criteria

1. THE Talk_Board SHALL include a Journey named "Say I am thirsty" in `apps/talk-board/journeys/` that selects "I am thirsty" and "Speak", and expects the spoken text "I am thirsty".
2. THE Talk_Board SHALL include a Journey named "Say I need help" that selects "I need help" and "Speak", and expects the spoken text "I need help".
3. THE Talk_Board SHALL include a Journey named "Change scan speed and return home" that selects "Settings" and "Slower", expects the text "1.2 seconds", and then selects the Home_Item and expects the Home_Screen.
4. THE Talk_Board SHALL set `maxPresses` in each Journey to no more than the Press_Budget.
5. THE Talk_Board SHALL set `app` to "talk-board" in every Journey.
6. WHEN `npm run journeys -- --app talk-board` runs against a fresh build, THE Talk_Board SHALL pass every Journey within its `maxPresses`.
7. WHEN the Journey for scan speed ends, THE Talk_Board SHALL show the Home_Screen.
8. THE Talk_Board SHALL include a Journey named "Build and clear a sentence" that selects "I am thirsty", "I am hungry" and "Clear", and expects the Sentence_Bar to show the placeholder "Your sentence will show here".
9. THE Talk_Board SHALL include a Journey named "Undo the last phrase" that selects "I am thirsty", "I am hungry", "Undo" and "Speak", and expects the spoken text "I am thirsty".
10. THE Talk_Board SHALL keep each of the five Journeys within 12 presses, counting the first press that starts scanning.

### Requirement 12: Automated tests

**User Story:** As a developer, I want fast tests for the main behaviors, so that a change that breaks Talk Board is caught before commit.

#### Acceptance Criteria

1. THE Talk_Board SHALL include Vitest tests with Testing Library that cover sentence building, including appending in order, Clear, and the empty-sentence caption.
2. THE Talk_Board SHALL include Vitest tests that cover settings persistence, including saving, loading, defaults, out-of-range values and unreadable storage.
3. THE Talk_Board SHALL include Vitest tests that cover speech, including a normal voice, no voice, a speech error, a repeated Speak and Last_Spoken.
4. THE Talk_Board SHALL include a test that checks the Scan_Speed steps and limits.
5. THE Talk_Board SHALL include a test that checks every Scan_Group on every screen has a Back_Item and every screen except the Start_Screen and the Home_Screen has a Home_Item.
6. WHEN `npm test --run` runs in the package, THE Talk_Board SHALL pass every test.
7. WHEN the Talk_Board is added, THE Talk_Board SHALL leave the existing `scan-core` and `journeys` tests passing.
8. THE Talk_Board SHALL include one unit test per screen (Start_Screen, Home_Screen, Settings_Screen) that checks the Switch_Area is shown, is not a Scan_Item, and counts a tap as exactly one press.
9. THE Talk_Board SHALL include unit tests for the Undo_Action that cover one undo, repeated undo down to empty, and undo on an empty Sentence.
10. THE Talk_Board SHALL include unit tests for speech voices that cover voices arriving late through `voiceschanged` and voices that never arrive.
11. THE Talk_Board SHALL include a test that checks a Resume_Press selects no Scan_Item and that the highlight restarts on the first Scan_Group.
