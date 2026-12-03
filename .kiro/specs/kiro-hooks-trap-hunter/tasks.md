# Implementation Plan: kiro-hooks-trap-hunter

## Overview

Implementation is in Node.js ESM (`.mjs`) for scripts, TypeScript for Vitest tests, POSIX sh for the git hook, and JSON/Markdown for Kiro hook and agent files. Pure decision helpers are built first, then the shared Journey_Gate, then the thin hook adapters, then the static Kiro files and docs. Nothing reads or requires `apps/`.

## Tasks

- [x] 1. Set up root test setup
  - [x] 1.1 Add root Vitest config and test script
    - Create `vitest.config.ts` at the repo root that includes only `scripts/test/**/*.test.ts`
    - Add a root `test` script (`vitest --run`) and `vitest` and `fast-check` devDependencies to the root `package.json` if not already present
    - Must not depend on `apps/` existing
    - _Requirements: 6.2, 9.3_

- [x] 2. Implement pure helper modules
  - [x] 2.1 Implement path helpers
    - Create `scripts/lib/matchesWatchedPath.mjs` exporting `matchesWatchedPath` (`apps/**` or `packages/*/src/**`) and `matchesAgentScopePath` (`apps/**` or `packages/**`), normalizing backslashes to forward slashes
    - Create `scripts/lib/ownsPackage.mjs` exporting `ownsPackage` (returns `<name>` for `packages/<name>/src/**`, otherwise `null`)
    - _Requirements: 1.2, 1.3, 1.5, 2.2, 2.3_

  - [x] 2.2 Write property test for watched-path scope
    - Create `scripts/test/matchesWatchedPath.test.ts`
    - **Property 1: Save-time dispatch decision matches the watched-path scope**
    - **Validates: Requirements 1.2, 1.3, 1.5**

  - [x] 2.3 Write property test for owning-package resolution
    - Create `scripts/test/ownsPackage.test.ts`
    - **Property 2: Owning-package resolution is correct for every path under a package's `src/`**
    - **Validates: Requirements 1.3**

  - [x] 2.4 Implement git commit detection
    - Create `scripts/lib/isGitCommitCommand.mjs` exporting `isGitCommitCommand`, splitting on `&&`, `;`, `|`, and newlines and accepting a path to `git` and flags before `commit`
    - _Requirements: 3.2, 3.3_

  - [x] 2.5 Write property test for git commit detection
    - Create `scripts/test/isGitCommitCommand.test.ts`
    - **Property 4: Git-commit detection matches the shell command's structure, independent of chaining and flags**
    - **Validates: Requirements 3.2, 3.3**

- [x] 3. Implement Journey_Gate and git pre-commit hook
  - [x] 3.1 Implement the Journey_Gate script
    - Create `scripts/journey-gate.mjs`: run `npm run build --workspaces --if-present`, exit with its code if non-zero, otherwise run `npm run journeys` and exit with its code
    - Use `stdio: 'inherit'` so the Autopsy prints as is; catch spawn errors, print to stderr, and exit 1
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

  - [x] 3.2 Write Gate_Test with a real child process
    - Create `scripts/test/journey-gate.test.ts` running `node scripts/journey-gate.mjs` as a real child process with a stub `npm` on `PATH` whose exit codes are controlled by generated values
    - **Property 5: The build step gates the journeys step**
    - **Property 6: The Journey_Gate's final exit code always equals the journeys step's exit code**
    - Include examples: build fails and journeys do not run, both succeed and exit 0, journeys exit with a given non-zero code
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 6.1, 6.3, 6.4, 6.5**

  - [x] 3.3 Add pre-commit hook and install script
    - Create `.githooks/pre-commit` (POSIX sh) running `node "$(git rev-parse --show-toplevel)/scripts/journey-gate.mjs"` and exiting with its code
    - Add `"hooks:install": "git config core.hooksPath .githooks"` to the root `package.json` scripts
    - Mark `.githooks/pre-commit` executable (`git update-index --chmod=+x` if tracked)
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x] 3.4 Write tests for pre-commit hook and install script
    - Create `scripts/test/preCommit.test.ts` running the real hook with a stub gate and generated exit codes
    - **Property 8: The pre-commit git hook's exit code always equals the Journey_Gate's exit code**
    - Add examples that `package.json` defines `hooks:install` exactly, and that running it in a temp git repo sets `core.hooksPath` to `.githooks`
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

- [x] 4. Implement Kiro hook action scripts
  - [x] 4.1 Implement the run-tests-on-save script
    - Create `scripts/hooks/run-tests-on-save.mjs`: read STDIN JSON (fall back to `$FILE_PATHS`/`$FILE_PATH`), normalize to a repo-relative path, exit 0 with no command when `matchesWatchedPath` is false
    - Run `npm test --workspace <pkg> -- --run` with `stdio: 'inherit'` for the owning package (`packages/<name>` via `ownsPackage`, or `apps/<name>` for app paths) and exit with its code
    - Treat unparseable STDIN as no match and exit 0
    - _Requirements: 1.3, 1.4, 1.5_

  - [x] 4.2 Implement the ghost-user-check script
    - Create `scripts/hooks/ghost-user-check.mjs`: list changed paths with `git diff --name-only HEAD` (plus `git status --porcelain` for untracked files); on git failure treat as no changes
    - Exit 0 without running anything unless a path satisfies `matchesAgentScopePath`; otherwise run `npm run journeys` capturing output
    - On failure, print `{"decision":"block","reason":"<Autopsy>\n\nFix the app code so this journey passes. Keep every journey and test unweakened, unskipped, and undeleted."}` to stdout and exit 0
    - _Requirements: 2.2, 2.3, 2.4, 2.5_

  - [x] 4.3 Write tests for ghost-user-check
    - Create `scripts/test/ghostUserCheck.test.ts` with a temp git repo and stub `npm`
    - **Property 3: Stop-time run/skip decision matches the agent-scope membership of the changed-path set**
    - Add an example that the block reason contains the Autopsy text and the unweakened, unskipped, undeleted instruction
    - **Validates: Requirements 2.2, 2.3, 2.4, 2.5**

  - [x] 4.4 Implement the journey-gate hook script
    - Create `scripts/hooks/journey-gate-hook.mjs`: read `tool_input.command` from STDIN JSON, exit 0 if `!isGitCommitCommand`
    - Otherwise run `node scripts/journey-gate.mjs` with `stdio: 'inherit'`; exit 0 when the gate exits 0 and exit 2 for any non-zero gate code
    - Treat unparseable STDIN as allow and exit 0
    - _Requirements: 3.2, 3.3, 3.4_

  - [x] 4.5 Write property test for the journey-gate hook
    - Create `scripts/test/journeyGateHook.test.ts` with a stub gate returning generated exit codes
    - **Property 7: The Journey_Gate_Hook's exit code is a deterministic function of the Journey_Gate's exit code**
    - **Validates: Requirements 3.4**

- [x] 5. Create Kiro hooks, agent, and docs
  - [x] 5.1 Create the three Kiro v1 hook files
    - `.kiro/hooks/run-tests-on-save.json`: trigger `PostFileSave`, matcher `^(apps/.*|packages/[^/]+/src/.*)$` (tolerant of backslashes), command action running `node scripts/hooks/run-tests-on-save.mjs`
    - `.kiro/hooks/ghost-user-check.json`: trigger `Stop`, command action running `node scripts/hooks/ghost-user-check.mjs`
    - `.kiro/hooks/journey-gate.json`: trigger `PreToolUse`, matcher on the shell tool (`execute_pwsh|execute_bash|shell`), command action running `node scripts/hooks/journey-gate-hook.mjs`
    - Each file is `{"version":"v1","hooks":[{name,trigger,matcher?,action}]}`
    - _Requirements: 1.1, 1.2, 2.1, 3.1, 9.1_

  - [x] 5.2 Create the Trap_Hunter custom agent
    - Create `.kiro/agents/trap-hunter.md` with read-only tools (no `write`, `fs_write`, or `shell`), deny rules for `fs_write` and `shell`, the `one-switch-rules.md` resource, and a prompt that outputs rule, `file:line`, and a one-line reason, or exactly `No traps found`
    - Ensure `.kiro/steering/one-switch-rules.md` exists; create a minimal one only if missing
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [x] 5.3 Write `docs/HOOKS.md`
    - One short section each for Test_Hook, Ghost_User_Hook, Journey_Gate_Hook, and Trap_Hunter, each stating how to see it work
    - Describe the `.githooks/pre-commit` hook and `npm run hooks:install`, and note the read-only git access Trap_Hunter needs
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

  - [x] 5.4 Write configuration verification tests
    - Create `scripts/test/config.test.ts`: each `.kiro/hooks/*.json` parses with `"version": "v1"` and a `hooks` array whose entries have `name`, `trigger`, and `action`; the expected triggers are used; the agent file lists no write, `fs_write`, or shell tool; `docs/HOOKS.md` has all four sections and mentions `hooks:install`
    - Assert nothing under test requires `apps/`
    - _Requirements: 1.1, 2.1, 3.1, 7.2, 8.2, 8.4, 9.1, 9.3_

- [x] 6. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Property tests validate universal correctness properties, each at 100+ iterations
- Gate, pre-commit, and ghost-user tests use real child processes with a stub `npm` on `PATH`, not mocks

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "2.4"] },
    { "id": 1, "tasks": ["2.2", "2.3", "2.5", "3.1", "4.1", "5.2", "5.3"] },
    { "id": 2, "tasks": ["3.2", "3.3", "4.2", "4.4"] },
    { "id": 3, "tasks": ["3.4", "4.3", "4.5", "5.1"] },
    { "id": 4, "tasks": ["5.4"] }
  ]
}
```
