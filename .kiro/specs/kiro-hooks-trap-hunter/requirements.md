# Requirements Document

## Introduction

This feature adds automation guardrails to the repository: three Kiro hooks, a git pre-commit hook, a shared journey gate script, a read-only Trap Hunter custom agent, and documentation. The hooks run package tests on save, run the ghost user journeys when the agent stops, and block commits when journeys fail. No part of the feature depends on the `apps/` directory existing.

## Glossary

- **Hook_Set**: The three Kiro hook files stored in `.kiro/hooks` using Kiro v1 format.
- **Test_Hook**: The Kiro hook that runs package tests when a file is saved.
- **Ghost_User_Hook**: The Kiro hook that runs the journeys when the agent stops.
- **Journey_Gate_Hook**: The Kiro hook that runs the Journey_Gate before a git commit command.
- **Journey_Gate**: The script `scripts/journey-gate.mjs`, shared by the Journey_Gate_Hook and the Pre_Commit_Hook.
- **Pre_Commit_Hook**: The git hook file `.githooks/pre-commit`.
- **Install_Script**: The root npm script `hooks:install`.
- **Trap_Hunter**: The custom agent defined in `.kiro/agents` that reviews UI diffs.
- **Switch_Rules**: The steering file `.kiro/steering/one-switch-rules.md`.
- **Hooks_Doc**: The documentation file `docs/HOOKS.md`.
- **Gate_Test**: The Vitest test for the Journey_Gate that uses a real child process.
- **Working_Diff**: The output of `git diff HEAD`.
- **Trap**: A UI change that violates a rule in the Switch_Rules.
- **Autopsy**: The trap autopsy text printed by `npm run journeys` when a journey fails.
- **Owning_Package**: The workspace package whose directory contains the saved file.

## Requirements

### Requirement 1: Run Tests on Save

**User Story:** As a developer, I want the tests of the package I edit to run on save, so that I see regressions immediately.

#### Acceptance Criteria

1. THE Test_Hook SHALL be a file in `.kiro/hooks` that conforms to the Kiro v1 hook format and uses the PostFileSave trigger.
2. THE Test_Hook SHALL use a matcher that matches only paths under `apps/**` or `packages/*/src/**`.
3. WHEN a file matching the matcher is saved, THE Test_Hook SHALL run the unit and property tests of the Owning_Package only, using `npm test --workspace <pkg> -- --run`.
4. IF a property test fails, THEN THE Test_Hook SHALL report the failing property test together with its counterexample.
5. WHEN a file outside `apps/**` and `packages/*/src/**` is saved, THE Test_Hook SHALL run no command.

### Requirement 2: Ghost User Check on Agent Stop

**User Story:** As a developer, I want the journeys run when the agent finishes, so that agent changes do not strand users.

#### Acceptance Criteria

1. THE Ghost_User_Hook SHALL be a file in `.kiro/hooks` that conforms to the Kiro v1 hook format and uses the Stop trigger.
2. WHEN the agent stops after changing files under `apps/**` or `packages/**`, THE Ghost_User_Hook SHALL run `npm run journeys`.
3. WHEN the agent stops without having changed files under `apps/**` or `packages/**`, THE Ghost_User_Hook SHALL run no command.
4. IF `npm run journeys` fails, THEN THE Ghost_User_Hook SHALL give the printed Autopsy to the agent and ask the agent to fix the app code so that the journey passes.
5. IF `npm run journeys` fails, THEN THE Ghost_User_Hook SHALL instruct the agent to keep every journey and test unweakened, unskipped, and undeleted.

### Requirement 3: Journey Gate Before Commit

**User Story:** As a developer, I want journeys verified before the agent commits, so that broken user flows are not committed.

#### Acceptance Criteria

1. THE Journey_Gate_Hook SHALL be a file in `.kiro/hooks` that conforms to the Kiro v1 hook format and uses the PreToolUse trigger with a matcher on the shell command tool.
2. WHEN the shell command tool runs a command that runs `git commit`, THE Journey_Gate_Hook SHALL run the Journey_Gate.
3. WHEN the shell command tool runs a command that does not run `git commit`, THE Journey_Gate_Hook SHALL run no command and allow the tool call.
4. IF the Journey_Gate exits with a non-zero code, THEN THE Journey_Gate_Hook SHALL exit with code 2 to block the commit and show the Autopsy.

### Requirement 4: Journey Gate Script

**User Story:** As a developer, I want one gate script used by the Kiro hook and the git hook, so that both enforce the same check.

#### Acceptance Criteria

1. WHEN the Journey_Gate starts, THE Journey_Gate SHALL run `npm run build --workspaces --if-present`.
2. WHEN the build exits with code 0, THE Journey_Gate SHALL run `npm run journeys`.
3. IF the build exits with a non-zero code, THEN THE Journey_Gate SHALL skip the journeys and exit with that code.
4. WHEN `npm run journeys` exits, THE Journey_Gate SHALL print the Autopsy output and exit with the exit code of `npm run journeys`.
5. THE Journey_Gate SHALL run without requiring the `apps/` directory to exist.

### Requirement 5: Git Pre-Commit Hook and Install

**User Story:** As a developer, I want a pre-commit git hook, so that the gate also runs for commits made outside Kiro.

#### Acceptance Criteria

1. WHEN git runs the Pre_Commit_Hook, THE Pre_Commit_Hook SHALL run the Journey_Gate.
2. IF the Journey_Gate exits with a non-zero code, THEN THE Pre_Commit_Hook SHALL exit with a non-zero code.
3. THE root `package.json` SHALL define the Install_Script as `hooks:install`.
4. WHEN the Install_Script runs, THE Install_Script SHALL run `git config core.hooksPath .githooks`.

### Requirement 6: Gate Test With Real Process

**User Story:** As a maintainer, I want the gate tested with a real process, so that exit-code passthrough is proven.

#### Acceptance Criteria

1. THE Gate_Test SHALL be written with Vitest and execute the Journey_Gate as a real child process, without mocks.
2. THE Gate_Test SHALL be runnable through a root test setup that does not depend on `apps/`.
3. WHEN the build command fails, THE Gate_Test SHALL verify that the Journey_Gate exits non-zero and does not run the journeys.
4. WHEN the build and journeys commands succeed, THE Gate_Test SHALL verify that the Journey_Gate exits with code 0.
5. WHEN the journeys command exits with a given non-zero code, THE Gate_Test SHALL verify that the Journey_Gate exits with that same code.

### Requirement 7: Trap Hunter Agent

**User Story:** As a reviewer, I want a Trap Hunter agent, so that UI diffs are checked against our switch rules.

#### Acceptance Criteria

1. THE Trap_Hunter SHALL be defined as a custom agent file in `.kiro/agents`.
2. THE Trap_Hunter SHALL be granted read-only tools, with no file write tool.
3. WHEN invoked, THE Trap_Hunter SHALL review the Working_Diff of UI changes against the Switch_Rules.
4. WHEN the Trap_Hunter finds a violated rule, THE Trap_Hunter SHALL output the rule with the `file:line` location and a one-line reason.
5. WHEN the Working_Diff contains no Trap, THE Trap_Hunter SHALL output "No traps found".
6. THE Trap_Hunter SHALL run without requiring the `apps/` directory to exist.

### Requirement 8: Hooks Documentation

**User Story:** As a new contributor, I want short plain-English hook documentation, so that I can see the hooks work.

#### Acceptance Criteria

1. THE Hooks_Doc SHALL be located at `docs/HOOKS.md`.
2. THE Hooks_Doc SHALL contain one short section for each of the Test_Hook, the Ghost_User_Hook, the Journey_Gate_Hook, and the Trap_Hunter.
3. THE Hooks_Doc SHALL state in each section how to see the hook or agent work.
4. THE Hooks_Doc SHALL describe the Pre_Commit_Hook and the `hooks:install` command.

### Requirement 9: Hook File Verification

**User Story:** As a maintainer, I want the hook files verified, so that broken configuration is caught early.

#### Acceptance Criteria

1. WHEN verification runs, THE Hook_Set SHALL parse as valid JSON with `"version": "v1"` and a `hooks` array in which each hook contains `name`, `trigger`, and `action`.
2. WHEN verification runs, THE Gate_Test SHALL pass.
3. THE Hook_Set, THE Pre_Commit_Hook, THE Journey_Gate, and THE Trap_Hunter SHALL operate without the `apps/` directory existing.
