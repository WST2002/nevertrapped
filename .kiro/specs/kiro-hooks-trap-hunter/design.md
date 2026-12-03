# Design Document

## Overview

This feature adds a small set of automation files on top of the existing npm-workspaces monorepo (`packages/journeys` today; `apps/*` may or may not exist). It has three parts that share one enforcement path:

1. **Kiro v1 hooks** (`.kiro/hooks/*.json`) that run tests on save, run journeys when the agent stops, and gate `git commit` tool calls.
2. **A shared Journey_Gate script** (`scripts/journey-gate.mjs`) invoked by both the Kiro `PreToolUse` hook and a real git `pre-commit` hook, so the same build→journeys check runs regardless of whether the commit is made by the agent or by hand.
3. **A read-only Trap_Hunter custom agent** (`.kiro/agents/trap-hunter.*`) that reviews `git diff HEAD` against `.kiro/steering/one-switch-rules.md`.

All pieces are plain Node.js (the repo already uses `tsx`/ESM) and POSIX-sh for the git hook, so they run with no new runtime dependency. Nothing here reads or writes `apps/`; every path check is a glob test that simply yields "no match" when `apps/` is absent.

### Verified platform facts (Kiro v1 hooks / custom agents)

These were confirmed against the current Kiro docs before designing the hook files:

- Hook files live at `.kiro/hooks/<id>.json`, schema `{"version":"v1","hooks":[{...}]}`. Each hook has `name`, `trigger` (PascalCase), optional `matcher`, `action: {type: "command"|"agent", command|prompt}`, optional `timeout` (seconds, default 60), optional `enabled`.
- A `command` action receives **JSON on STDIN**: `{"hook_event_name": ..., "cwd": ..., "session_id": ..., ...}`. `PreToolUse`/`PostToolUse` add `tool_name` and `tool_input`. File-trigger hooks add the saved/created/deleted file path on the event payload and the IDE additionally exposes it as an environment variable; the design reads it from STDIN JSON to stay correct on every surface, falling back to `$FILE_PATHS`/`$FILE_PATH` env vars when present.
- `PostFileSave` matcher is a regex tested against the file path.
- `PreToolUse` matcher is a tool selector (`shell`, `execute_bash`, a regex, etc.) tested against `tool_name`; `tool_input` carries the actual shell command string (e.g. `tool_input.command`).
- Exit codes for a command action: `0` → stdout added to context (and for `PreToolUse`, this *allows* the call); `2` → on `PreToolUse` this *denies* the call and stderr is returned to the agent; any other code is treated as a hook failure (stderr shown as a warning) and, for `PreToolUse`, the AWS Kiro hooks page documents fail-closed behavior, but to stay within the documented cross-surface contract this design always exits exactly `0` or `2` from the gate hook, never an arbitrary non-zero code.
- `Stop` triggers when the agent finishes a turn; it receives no tool context, only the standard `hook_event_name/cwd/session_id` fields plus (per the public schema) nothing about changed files — so the Ghost_User_Hook's "files changed under apps/**/packages/**" check is done by shelling out to `git diff --name-only HEAD` itself rather than relying on hook payload fields that do not exist for `Stop`.
- A `Stop` command hook may print `{"decision":"block","reason":"..."}` to stdout with exit `0` to send the reason back to the agent as a new message and keep the turn going; this is how the Ghost_User_Hook delivers the Autopsy and fix instructions back to the agent (Requirement 2.4/2.5) without needing exit code 2 (which is not a gating code for `Stop`).
- Custom agent configs live at `.kiro/agents/<name>.json` or `.kiro/agents/<name>.md` (YAML front matter + prompt body). Read-only access is expressed with `"tools": ["read", "@git/git_diff"]`-style selectors (no `write`, `fs_write`, or `shell` entries) plus, for defense in depth, `"permissions": {"rules": [{"capability": "fs_write", "match": ["**"], "effect": "deny"}, {"capability": "shell", "match": ["*"], "effect": "deny"}]}`.

## Architecture

```
.kiro/
  hooks/
    run-tests-on-save.json      (PostFileSave -> scripts/hooks/run-tests-on-save.mjs)
    ghost-user-check.json       (Stop         -> scripts/hooks/ghost-user-check.mjs)
    journey-gate.json           (PreToolUse   -> scripts/hooks/journey-gate-hook.mjs)
  agents/
    trap-hunter.md              (read-only custom agent)
.githooks/
  pre-commit                    (POSIX sh -> node scripts/journey-gate.mjs)
scripts/
  journey-gate.mjs               (shared gate: build --workspaces --if-present, then journeys)
  hooks/
    run-tests-on-save.mjs        (reads STDIN, resolves owning package, runs its tests)
    ghost-user-check.mjs         (git diff --name-only HEAD, runs journeys, emits block decision)
    journey-gate-hook.mjs        (reads STDIN tool_input.command, detects git commit, runs the gate, maps exit code)
  lib/
    ownsPackage.mjs              (pure: filePath -> packageDir | null)
    matchesWatchedPath.mjs       (pure: filePath -> boolean, used by run-tests-on-save and ghost-user-check)
    isGitCommitCommand.mjs       (pure: shellCommandString -> boolean)
docs/
  HOOKS.md
package.json                     (adds "hooks:install" script)
vitest.config.ts                  (root config so `npm test` at root runs scripts/test/** without touching apps/)
scripts/test/
  journey-gate.test.ts            (Gate_Test: real child process, Requirement 6)
  ownsPackage.test.ts              (property test, Requirement 1)
  matchesWatchedPath.test.ts       (property test, Requirements 1, 2)
  isGitCommitCommand.test.ts       (property test, Requirement 3)
  journeyGateHook.test.ts          (property test, Requirement 3.4; stubs the gate)
  preCommit.test.ts                (property test, Requirement 5.2; real child process)
```

Why pure helper modules: Requirements 1–3 each contain a decision that must behave correctly across many inputs (file paths, shell command strings). Pulling the decision out of the hook script into a small pure `.mjs` module lets the property tests call the function directly (fast, no process spawn) while the hook script itself stays a thin adapter that reads STDIN, calls the pure function, and prints/exits. The Gate_Test and the pre-commit test still exercise real child processes end-to-end, per Requirement 6.

## Components and Interfaces

### 1. `scripts/lib/matchesWatchedPath.mjs`

```js
// For any path string, returns true iff it is under apps/** or packages/*/src/**.
export function matchesWatchedPath(relativePath) { /* glob test, forward-slash normalized */ }
```

Used by `run-tests-on-save.mjs` (Requirement 1.2/1.5) and by `ghost-user-check.mjs`'s "did anything under apps/**/packages/** change" check (Requirement 2.2/2.3), via a second exported predicate for the broader `apps/**` / `packages/**` (no `/src/`) scope:

```js
// For any path string, returns true iff it is under apps/** or packages/** (any depth).
export function matchesAgentScopePath(relativePath) { /* glob test */ }
```

### 2. `scripts/lib/ownsPackage.mjs`

```js
// For any path string under packages/<name>/src/**, returns "<name>".
// For any path not under packages/*/src/**, returns null.
export function ownsPackage(relativePath) { /* path parsing, no fs access */ }
```

### 3. `scripts/hooks/run-tests-on-save.mjs` (Test_Hook action)

Reads the STDIN JSON event, extracts the saved file path (`tool_input.file_path`, or the file-trigger payload's path field, or `$FILE_PATHS`/`$FILE_PATH` as fallback), normalizes to a repo-relative POSIX path, and:

1. If `matchesWatchedPath(path)` is false → exit 0, no command run (Requirement 1.5).
2. Else, `const pkg = ownsPackage(path)`. If `pkg` is non-null, run `npm test --workspace packages/${pkg} -- --run` via `child_process.spawnSync` with `stdio: 'inherit'` so Vitest's own property-test counterexample output (fast-check) reaches the agent verbatim (Requirement 1.4, which depends on Vitest/fast-check's own reporting — not re-implemented here). If the path is under `apps/**`, run `npm test --workspace apps/${appName} -- --run` using the same package-name resolution scoped to `apps/`.
3. Exit with the child process's exit code.

### 4. `scripts/hooks/ghost-user-check.mjs` (Ghost_User_Hook action)

1. Run `git diff --name-only HEAD` (falls back to `git status --porcelain` for untracked files) to get the changed-paths list.
2. If no changed path satisfies `matchesAgentScopePath`, exit 0 with no further command (Requirement 2.3).
3. Else run `npm run journeys`, capturing stdout/stderr.
4. If it exits 0 → exit 0 (stdout, if any, is added to context).
5. If it exits non-zero → print `{"decision":"block","reason": "<Autopsy output>\n\nFix the app code so this journey passes. Keep every journey and test unweakened, unskipped, and undeleted."}` to stdout and exit 0, so the `Stop` hook's documented `decision: "block"` contract sends that reason back to the agent as a new message (Requirement 2.4/2.5).

### 5. `scripts/lib/isGitCommitCommand.mjs`

```js
// For any shell command string, returns true iff it would invoke `git commit`
// (allowing leading path/alias, flags before the subcommand, and chaining with
// &&, ;, |, or newlines).
export function isGitCommitCommand(commandString) { /* tokenizes on shell separators, inspects each segment */ }
```

### 6. `scripts/hooks/journey-gate-hook.mjs` (Journey_Gate_Hook action)

1. Read STDIN JSON; get `tool_input.command` (the shell command text for `execute_bash`/`execute_pwsh`).
2. If `!isGitCommitCommand(command)` → exit 0 (allow, Requirement 3.3).
3. Else run `node scripts/journey-gate.mjs` with `stdio: 'inherit'` (so the Autopsy prints directly) and mirror its exit code: gate exit `0` → hook exit `0`; gate exit non-zero → hook exits `2` (Requirement 3.4), which the `PreToolUse` contract maps to "deny the tool call, stderr returned to the agent".

### 7. `scripts/journey-gate.mjs` (Journey_Gate)

```js
const build = spawnSync('npm', ['run', 'build', '--workspaces', '--if-present'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);          // Requirement 4.3
const journeys = spawnSync('npm', ['run', 'journeys'], { stdio: 'inherit' }); // Requirement 4.2
process.exit(journeys.status ?? 1);                                 // Requirement 4.4
```

`stdio: 'inherit'` means the Autopsy that `npm run journeys` prints (via the existing `@nevertrapped/journeys` CLI/reporter) is shown as-is; there is nothing further to format. Runs unchanged with no `apps/` workspace, since `--workspaces --if-present` and `npm run journeys` (which calls the journeys CLI directly) both already tolerate an empty `apps/*` glob (Requirement 4.5).

### 8. `.githooks/pre-commit`

```sh
#!/bin/sh
node "$(git rev-parse --show-toplevel)/scripts/journey-gate.mjs"
exit $?
```

### 9. Root `package.json` addition

```json
"scripts": {
  "hooks:install": "git config core.hooksPath .githooks"
}
```

### 10. `.kiro/agents/trap-hunter.md`

```markdown
---
name: trap-hunter
description: Read-only reviewer of UI diffs against one-switch-rules.md
tools: ["read", "@git"]
permissions:
  rules:
    - capability: fs_write
      match: ["**"]
      effect: deny
    - capability: shell
      match: ["*"]
      effect: deny
    - capability: mcp
      match: ["git/*"]
      effect: allow
resources:
  - file://.kiro/steering/one-switch-rules.md
---

You are Trap Hunter. You only read; you never write files or run shell commands.

1. Get the working diff with the `git` tool (`git diff HEAD`), restricted to UI-relevant files.
2. Compare each changed hunk against the rules in one-switch-rules.md.
3. For every violated rule, output: the rule name, the `file:line` location, and a one-line reason.
4. If the diff contains no violation, output exactly: `No traps found`.
```

If no `git` MCP server is configured in the workspace, the agent instead runs `git diff HEAD` by requesting it through the read-only `shell` capability gated to `git *` only... but Requirement 7.2 forbids any write tool and intentionally omits `shell` entirely, so the design instead declares `includeMcpJson: true` and documents in `docs/HOOKS.md` that the workspace must expose a read-only `git` MCP tool (or the agent falls back to reading `git diff HEAD` output pasted by the user). This keeps the agent's own config read-only with no `shell`/`write` tool, satisfying Requirement 7.2 unconditionally.

### 11. `docs/HOOKS.md`

One short section per hook/agent (what it does, when it fires, how to see it work — e.g. "save a file under `packages/journeys/src/`" or "ask the agent to run `git commit`") plus a section on `.githooks/pre-commit` and `npm run hooks:install`.

## Data Models

No persistent data model is introduced. The only structured data crossing a boundary is:

- **Hook event JSON** (STDIN, Kiro-defined): `{ hook_event_name, cwd, session_id, tool_name?, tool_input? }`.
- **Stop block decision** (stdout, Kiro-defined): `{ decision: "block", reason: string }`.
- **Journey_Gate exit code**: an integer, 0 for success, otherwise the first non-zero exit code encountered (build's or journeys').

## Error Handling

- Missing/unparseable STDIN JSON in any hook script → treat as "no match", exit 0 (fail open for `PostFileSave`/`Stop`; for `PreToolUse` this means allowing the tool call rather than wedging every shell command, since a parse failure should not be indistinguishable from a deliberate deny).
- `git diff --name-only HEAD` failing (e.g. not a git repo) in `ghost-user-check.mjs` → caught, treated as "no relevant changes", exit 0.
- `scripts/journey-gate.mjs` spawning `npm` failing to start (ENOENT) → caught, printed to stderr, exit 1 (non-zero, so both the `PreToolUse` hook and `pre-commit` correctly block/fail).
- The three hook JSON files and the agent file are static and validated once by the SMOKE tests in `scripts/test/`, not by the running hooks themselves.

## Testing Strategy

Unit/example tests (Vitest, single run each, no iteration count needed):
- Hook JSON files parse as `{"version":"v1", hooks: [{name, trigger, action}, ...]}` (Requirement 9.1).
- Trap_Hunter agent file declares no `write`/`fs_write`/`shell` capability (Requirement 7.2).
- `docs/HOOKS.md` contains a section for each of the four pieces (Requirement 8).
- Root `package.json` has `scripts["hooks:install"] === "git config core.hooksPath .githooks"` (Requirement 5.3).
- `hooks:install`, run against a temp git repo, sets `core.hooksPath` to `.githooks` (Requirement 5.4).
- `ghost-user-check.mjs`'s block-reason text contains both the Autopsy text and the "keep every journey and test unweakened, unskipped, and undeleted" instruction, given a canned non-zero journeys run (Requirement 2.4/2.5).

Property tests (fast-check, ≥100 iterations each, tagged per the format below), covering the properties derived from the prework in the next section.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Save-time dispatch decision matches the watched-path scope

For any repo-relative file path, `matchesWatchedPath(path)` is true if and only if the path lies under `apps/**` or `packages/*/src/**`, and `run-tests-on-save.mjs` runs a test command for that path if and only if `matchesWatchedPath(path)` is true.

**Validates: Requirements 1.2, 1.3, 1.5**

### Property 2: Owning-package resolution is correct for every path under a package's `src/`

For any package name and any relative path under `packages/<name>/src/**`, `ownsPackage(path)` returns `<name>`; for any path not under `packages/*/src/**`, `ownsPackage(path)` returns `null`.

**Validates: Requirements 1.3**

### Property 3: Stop-time run/skip decision matches the agent-scope membership of the changed-path set

For any finite set of changed file paths, the Ghost_User_Hook runs `npm run journeys` if and only if at least one path in the set matches `apps/**` or `packages/**`.

**Validates: Requirements 2.2, 2.3**

### Property 4: Git-commit detection matches the shell command's structure, independent of chaining and flags

For any shell command string built by chaining zero or more unrelated commands with `&&`, `;`, or `|` around a segment that does or does not invoke `git commit` (optionally preceded by flags or a path to `git`), `isGitCommitCommand(command)` returns true if and only if at least one segment invokes `git commit`.

**Validates: Requirements 3.2, 3.3**

### Property 5: The build step gates the journeys step

For any exit code returned by the build step, the Journey_Gate runs the journeys step if and only if the build's exit code is 0; when the build's exit code is non-zero, the Journey_Gate exits with that same code without running the journeys step.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 6: The Journey_Gate's final exit code always equals the journeys step's exit code

For any exit code returned by the journeys step (given a build step that exited 0), the Journey_Gate exits with that same exit code and has printed the journeys step's captured output.

**Validates: Requirements 4.4, 6.3, 6.4, 6.5**

### Property 7: The Journey_Gate_Hook's exit code is a deterministic function of the Journey_Gate's exit code

For any exit code returned by the Journey_Gate, the Journey_Gate_Hook exits 0 if that code is 0, and exits 2 (blocking the tool call) if that code is non-zero.

**Validates: Requirements 3.4**

### Property 8: The pre-commit git hook's exit code always equals the Journey_Gate's exit code

For any exit code returned by the Journey_Gate, `.githooks/pre-commit` exits with that same code.

**Validates: Requirements 5.1, 5.2**

### Testing Strategy Requirements

**Dual Testing Approach**: unit/example tests above cover static configuration shape, fixed-text output, and one-time setup commands; property tests cover every function whose output varies meaningfully with its input (paths, command strings, exit codes).

**Property Test Configuration**: each property test runs a minimum of 100 iterations and is tagged:

- **Feature: kiro-hooks-trap-hunter, Property 1: Save-time dispatch decision matches the watched-path scope**
- **Feature: kiro-hooks-trap-hunter, Property 2: Owning-package resolution is correct for every path under a package's `src/`**
- **Feature: kiro-hooks-trap-hunter, Property 3: Stop-time run/skip decision matches the agent-scope membership of the changed-path set**
- **Feature: kiro-hooks-trap-hunter, Property 4: Git-commit detection matches the shell command's structure, independent of chaining and flags**
- **Feature: kiro-hooks-trap-hunter, Property 5: The build step gates the journeys step**
- **Feature: kiro-hooks-trap-hunter, Property 6: The Journey_Gate's final exit code always equals the journeys step's exit code**
- **Feature: kiro-hooks-trap-hunter, Property 7: The Journey_Gate_Hook's exit code is a deterministic function of the Journey_Gate's exit code**
- **Feature: kiro-hooks-trap-hunter, Property 8: The pre-commit git hook's exit code always equals the Journey_Gate's exit code**

Properties 5, 6, 7, and 8 are implemented against real child processes (stubbed `npm`/gate scripts controlled by the generated exit codes), satisfying Requirement 6's "real child process, no mocks" constraint while still iterating 100+ generated exit codes per run.
