# Requirements Document

## Introduction

The journey-verifier is the switch-only robot user of NeverTrapped, a communication aid prototype. It lives in `packages/journeys`. It reads journey files written for each app, serves the already-built app, opens it in headless Chromium, and performs each journey using only the switch key (Space keydown and keyup with real timing). It never clicks the page. For every step it reports pass or fail. When a step fails, it writes an autopsy that contains only facts gathered during the run, plus one repair hint taken from a fixed table. The verifier is run with `npm run journeys`. It returns exit code 1 on any failure, so a commit gate can block on it.

The verifier builds nothing. It relies on the public API of scan-core (the engine, its event log, `setScanSpeed`, `getTree`, `getState`, `getFocusId`) through a page hook named `window.__neverTrapped`, which each app and test fixture exposes. scan-core is finished and is not changed by this feature unless a small new export is truly needed, in which case a test is added.

Assumptions made for this specification:
- The page hook `window.__neverTrapped` exposes the engine instance of the running page. The verifier needs the event log, the current tree, the engine state, and `setScanSpeed`.
- The fixed test scan speed is 600 ms, the fastest speed scan-core allows, so runs are short and repeatable.
- Journey files are found at `apps/<app>/journeys/*.json`. The app is served from `apps/<app>/dist` by `vite preview`.
- A step's `select` value names a scan item by its id or by its visible label. Labels are matched after trimming and ignoring letter case.
- Reaching an item means reaching its group first, then the item inside it.
- The press budget `maxPresses` counts every switch press made during one journey.

## Glossary

- **Journey_Verifier**: The package `packages/journeys` as a whole, including the Journey_Loader, Runner, Autopsy_Builder, Reporter, and CLI.
- **Journey**: A JSON file in `apps/<app>/journeys/*.json` with the fields `name`, `app`, `maxPresses`, and `steps`.
- **Step**: One entry of a Journey. It is either a Select_Step or an Expect_Step.
- **Select_Step**: A Step of the form `{ "select": "<scan item id or label>" }`.
- **Expect_Step**: A Step of the form `{ "expect": { ... } }` with exactly one of `text`, `testId`, or `spoken`.
- **Journey_Loader**: The part of the Journey_Verifier that finds, reads, and validates Journey files.
- **Runner**: The part of the Journey_Verifier that serves the app, opens the browser, and performs the Steps.
- **Switch_Key**: The key the scan engine listens to, Space by default.
- **Page_Hook**: The object `window.__neverTrapped` exposed by the page. It gives the Runner access to the scan engine's event log, scan tree, state, and `setScanSpeed`.
- **Event_Log**: The ordered list of scan events returned by the engine's `getEvents()`. Each event has `seq`, `t`, `type`, and `targetId`.
- **Test_Scan_Speed**: The fixed scan speed of 600 ms that the Runner sets before each Journey.
- **Press_Budget**: The value `maxPresses` of a Journey.
- **Presses_Used**: The number of Switch_Key presses the Runner has made so far in the current Journey.
- **Target**: The scan item named by a Select_Step.
- **Autopsy**: The failure record for one failed Journey, written as JSON and as readable text.
- **Failure_Reason**: One of exactly four values: `not in any scan group`, `hidden or disabled`, `focus lost / no route back`, `press budget exceeded`.
- **Repair_Hint_Table**: The fixed table that maps each Failure_Reason to one repair hint sentence.
- **Last_Pass_File**: The file `.journeys/last-pass`, which stores the git commit hash of the last run where every Journey passed.
- **Report_File**: The file `.journeys/report.json`, which stores the result of the latest run.
- **CLI**: The command `npm run journeys`, with the optional argument `--app <name>`.
- **Fixture**: A small test page, built for the verifier's own tests, that exposes the Page_Hook and contains a known trap or no trap.

## Requirements

### Requirement 1: Journey files

**User Story:** As a developer, I want each app to describe its real tasks as JSON journeys, so that the robot user knows what a person must be able to do.

#### Acceptance Criteria

1. WHEN the CLI starts, THE Journey_Loader SHALL read every file matching `apps/<app>/journeys/*.json` for each selected app.
2. THE Journey_Loader SHALL accept a Journey only when it has a non-empty string `name`, a string `app`, an integer `maxPresses` greater than 0, and a non-empty array `steps`.
3. THE Journey_Loader SHALL accept a Step only when it is an object with exactly one key, either `select` with a non-empty string value or `expect` with exactly one of `text`, `testId`, or `spoken` holding a non-empty string value.
4. IF a Journey file is not valid JSON or fails validation, THEN THE Journey_Loader SHALL report the file path and the first invalid field, and THE CLI SHALL exit with code 1 without opening a browser.
5. IF the `app` field of a Journey differs from the name of the app folder that contains the file, THEN THE Journey_Loader SHALL report the mismatch as a validation failure.
6. IF a selected app has no Journey files, THEN THE CLI SHALL report that no journeys were found for that app and exit with code 1.

### Requirement 2: Serving the built app

**User Story:** As a developer, I want the robot to test the app I really built, so that a pass means the shipped screens work.

#### Acceptance Criteria

1. WHEN a Journey run starts, THE Runner SHALL serve the folder `apps/<app>/dist` with `vite preview`.
2. IF the folder `apps/<app>/dist` does not exist, THEN THE Runner SHALL report that the app is not built, name the folder, and mark every Journey of that app as failed.
3. THE Runner SHALL open the served app in headless Chromium.
4. THE Runner SHALL leave the app's source and build output unchanged.
5. WHEN the Runner finishes the Journeys of an app, THE Runner SHALL close the browser and stop the preview server.
6. IF the page does not expose the Page_Hook within 10 seconds of loading, THEN THE Runner SHALL mark the Journey as failed with the message that the page hook was not found.

### Requirement 3: Switch-only input

**User Story:** As a switch user, I want the robot to behave exactly as I do, so that a pass proves I can finish the task with one key.

#### Acceptance Criteria

1. WHEN a Journey starts, THE Runner SHALL set the scan speed to the Test_Scan_Speed through the Page_Hook.
2. THE Runner SHALL perform each press as a Switch_Key keydown followed by a keyup after a hold of 80 ms.
3. THE Runner SHALL send keyboard events for the Switch_Key only, with no other key and no pointer event.
4. THE Runner SHALL leave the DOM unclicked, with no call to `click()`, `dispatchEvent` on page elements, or direct element activation.
5. WHEN the Runner makes a press, THE Runner SHALL increase Presses_Used by 1.
6. WHEN a Journey starts, THE Runner SHALL load the app in a fresh browser page.
7. WHEN the engine is Paused at the start of a Journey, THE Runner SHALL send one press to resume scanning and count that press in Presses_Used.

### Requirement 4: Selecting and expecting

**User Story:** As a developer, I want the robot to press at the right moment, so that it picks what the person would pick.

#### Acceptance Criteria

1. WHEN the Runner performs a Select_Step, THE Runner SHALL resolve the Target by matching the step value against the id and the visible label of the scan items in the current tree.
2. WHEN the Target is found in a scan group, THE Runner SHALL wait until the Event_Log reports a `highlight` event whose `targetId` is the id of that group, and then press the Switch_Key once.
3. WHEN the Runner has pressed to enter the Target's group, THE Runner SHALL wait until the Event_Log reports a `highlight` event whose `targetId` is the id of the Target, and then press the Switch_Key once.
4. WHEN the Target is already highlighted at the start of a Select_Step, THE Runner SHALL press the Switch_Key once without waiting for another highlight of the same Target.
5. WHEN the Runner has pressed to select the Target, THE Runner SHALL wait until the Event_Log reports an `activate` event whose `targetId` is the id of the Target before the Step passes.
6. WHEN the Runner performs an Expect_Step, THE Runner SHALL pass the Step only if the page shows the expected value, matching `text` against visible text, `testId` against an element with that `data-testid` that is visible, and `spoken` against the text last passed to the app's speech output.
7. IF an Expect_Step value is not shown within 3 seconds, THEN THE Runner SHALL mark the Step as failed.
8. WHEN a Step passes, THE Runner SHALL record the Step as passed and continue with the next Step.
9. WHEN a Step fails, THE Runner SHALL record the Step as failed, skip the remaining Steps of that Journey, and mark them as not run.

### Requirement 5: Failure reasons

**User Story:** As a developer, I want to know exactly why the robot could not reach a control, so that I can fix the screen.

#### Acceptance Criteria

1. IF the Target of a Select_Step is not found in any scan group of the current tree and no control with that id or label exists outside the tree, THEN THE Runner SHALL mark the Step as failed with the Failure_Reason `not in any scan group`.
2. IF the Target of a Select_Step is found in the page but not in any scan group of the current tree, THEN THE Runner SHALL mark the Step as failed with the Failure_Reason `not in any scan group`.
3. IF the Target of a Select_Step exists in the page but is hidden or disabled, THEN THE Runner SHALL mark the Step as failed with the Failure_Reason `hidden or disabled`.
4. IF the Target's group or the Target is no longer reachable because the scan focus is inside a screen or dialog with no item that leads back to home, THEN THE Runner SHALL mark the Step as failed with the Failure_Reason `focus lost / no route back`.
5. IF Presses_Used would exceed the Press_Budget, THEN THE Runner SHALL stop before making that press and mark the Step as failed with the Failure_Reason `press budget exceeded`.
6. IF the Event_Log shows no new `highlight` event for 3 times the Test_Scan_Speed while the engine is not Paused, THEN THE Runner SHALL decide the Failure_Reason from the current tree using the order in criteria 1 to 4.
7. THE Runner SHALL choose exactly one Failure_Reason for each failed Select_Step.

### Requirement 6: Autopsy

**User Story:** As a developer, I want a failure report made only of real evidence, so that I can trust it and act on it.

#### Acceptance Criteria

1. WHEN a Select_Step or Expect_Step fails, THE Autopsy_Builder SHALL write an Autopsy containing the Journey name, the app name, the Step index, and the Step content.
2. THE Autopsy_Builder SHALL include in the Autopsy the screen id from the current tree, the id of the last highlighted group, and the id of the last highlighted item, each read from the Event_Log and the Page_Hook.
3. WHEN the failed Step is a Select_Step, THE Autopsy_Builder SHALL include the Target, the Failure_Reason, Presses_Used, and the Press_Budget.
4. THE Autopsy_Builder SHALL include in the Autopsy the list of files returned by `git diff --name-only` against the commit stored in the Last_Pass_File.
5. IF the Last_Pass_File does not exist, THEN THE Autopsy_Builder SHALL state in the Autopsy that no earlier passing run is recorded and list no changed files.
6. IF the commit stored in the Last_Pass_File is not found by git, THEN THE Autopsy_Builder SHALL state that the earlier passing run cannot be compared and list no changed files.
7. THE Autopsy_Builder SHALL include exactly one repair hint chosen from the Repair_Hint_Table by the Failure_Reason.
8. WHEN the failed Step is an Expect_Step, THE Autopsy_Builder SHALL include the expected value and the kind (`text`, `testId`, or `spoken`) and SHALL omit the Failure_Reason and the repair hint.
9. THE Autopsy_Builder SHALL write each Autopsy as JSON and as readable text, and both forms SHALL hold the same facts.
10. THE Repair_Hint_Table SHALL contain one fixed sentence for each of the four Failure_Reasons and no other entries.
11. THE Autopsy_Builder SHALL leave out any field whose value was not observed during the run.

### Requirement 7: Command line

**User Story:** As a developer, I want one command that checks every app, so that I can run it by hand and from a hook.

#### Acceptance Criteria

1. WHEN the user runs `npm run journeys`, THE CLI SHALL run every Journey of every app folder under `apps/` that contains a `journeys` folder.
2. WHEN the user runs `npm run journeys -- --app <name>`, THE CLI SHALL run only the Journeys of the app named `<name>`.
3. IF the app named by `--app` does not exist under `apps/`, THEN THE CLI SHALL print the name and the list of known apps and exit with code 1.
4. WHEN a Journey finishes, THE CLI SHALL print its name, a pass or fail mark for each Step, and Presses_Used against the Press_Budget.
5. WHEN a Journey fails, THE CLI SHALL print the readable text of its Autopsy.
6. IF any Journey fails, THEN THE CLI SHALL exit with code 1.
7. WHEN every Journey passes, THE CLI SHALL exit with code 0.
8. THE CLI SHALL run the Journeys of one app one after another in file name order.

### Requirement 8: Report and last pass

**User Story:** As a developer, I want a saved report and a record of the last good commit, so that tools and the next failure can use them.

#### Acceptance Criteria

1. WHEN a run ends, THE Reporter SHALL write the Report_File with the start time, the end time, the result of every Journey, the result of every Step, and every Autopsy in its JSON form.
2. WHEN a run ends, THE Reporter SHALL replace the previous Report_File.
3. WHEN every selected Journey passes and the run covered every app, THE Reporter SHALL write the current git commit hash to the Last_Pass_File.
4. IF any Journey fails, THEN THE Reporter SHALL leave the Last_Pass_File unchanged.
5. WHEN the run was limited with `--app`, THE Reporter SHALL leave the Last_Pass_File unchanged.
6. IF the working folder is not a git repository or has no commit, THEN THE Reporter SHALL skip writing the Last_Pass_File and print a short note.
7. IF the folder `.journeys` does not exist, THEN THE Reporter SHALL create it before writing.

### Requirement 9: Tests and fixtures

**User Story:** As a maintainer, I want the verifier proven on known good and known bad pages, so that I can trust its verdicts.

#### Acceptance Criteria

1. THE Journey_Verifier SHALL include a Fixture in which a dialog has no item that leads back, and a Journey on that Fixture SHALL fail with the Failure_Reason `focus lost / no route back`.
2. THE Journey_Verifier SHALL include a Fixture with a control outside any scan group, and a Journey on that Fixture SHALL fail with the Failure_Reason `not in any scan group`.
3. THE Journey_Verifier SHALL include an untouched Fixture, and a Journey on that Fixture SHALL pass every Step with Presses_Used not above the Press_Budget.
4. THE Journey_Verifier SHALL include a test with a Fixture whose Target needs more presses than the Press_Budget, and the Journey SHALL fail with the Failure_Reason `press budget exceeded`.
5. THE Journey_Verifier SHALL include a test with a Fixture whose Target is hidden, and the Journey SHALL fail with the Failure_Reason `hidden or disabled`.
6. THE Journey_Verifier SHALL include unit tests for Journey validation, Repair_Hint_Table coverage, and Autopsy text and JSON content.
7. WHERE scan-core gains a new export for this feature, THE Journey_Verifier SHALL include a scan-core test for that export.
8. THE Journey_Verifier SHALL run all of its tests with `npm test --workspace packages/journeys -- --run`.

### Requirement 10: Package wiring

**User Story:** As a maintainer, I want the verifier wired into the repo in the usual way, so that others can add it to their apps.

#### Acceptance Criteria

1. THE Journey_Verifier SHALL be an npm workspace package at `packages/journeys`, written in TypeScript.
2. THE root `package.json` SHALL define the script `journeys` that starts the CLI.
3. THE Journey_Verifier SHALL use Playwright for the browser and Vitest for tests.
4. THE Journey_Verifier SHALL need no server, login, or database beyond the local preview server.
5. WHEN a developer reads the package README, THE README SHALL explain the Journey format, the Page_Hook contract, the four Failure_Reasons, and the CLI options.
6. THE Journey_Verifier SHALL add no UI text that reaches an end user, and it SHALL keep its output free of medical, legal, or certification claims.
