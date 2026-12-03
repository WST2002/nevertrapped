# Hooks

Short notes on the hooks and the agent in this repo. Each one says what it does, when it runs, and how to see it work.

## Run tests on save

File: `.kiro/hooks/run-tests-on-save.json`. Script: `scripts/hooks/run-tests-on-save.mjs`.

**What it does.** Runs `npm test --workspace <pkg> -- --run` for the package that owns the saved file. If a property test fails, it reports the failing counterexample.

**When it fires.** On every file save (`PostFileSave`). It acts only on files under `apps/**` or `packages/*/src/**`. Other files do nothing.

**How to see it work.** Save a file under `packages/journeys/src/`.

## Ghost user check on agent stop

File: `.kiro/hooks/ghost-user-check.json`. Script: `scripts/hooks/ghost-user-check.mjs`.

**What it does.** Runs `npm run journeys`. If a journey fails, the hook hands the autopsy back to the agent. It asks the agent to fix the app code, and not to weaken, skip or delete any journey or test.

**When it fires.** When the agent finishes its turn (`Stop`). It runs only if uncommitted changes touch `apps/**` or `packages/**`.

**How to see it work.** Have the agent change a file under `packages/` and finish its turn. Until apps land, journeys find no apps and pass.

## Journey gate before commit

File: `.kiro/hooks/journey-gate.json`. Script: `scripts/hooks/journey-gate-hook.mjs`.

**What it does.** Runs `node scripts/journey-gate.mjs`. That script builds with `npm run build --workspaces --if-present`, then runs `npm run journeys`. A non-zero exit blocks the commit and shows the autopsy.

**When it fires.** Before the agent's shell tool runs (`PreToolUse`). It acts only on commands that run `git commit`.

**How to see it work.** Ask the agent to commit.

## Plain git pre-commit hook

File: `.githooks/pre-commit`.

**What it does.** Runs the same gate as the journey gate hook, for commits made outside Kiro.

**When it fires.** On every `git commit` in a terminal, once installed. Install it once with `npm run hooks:install`, which runs `git config core.hooksPath .githooks`.

`git commit --no-verify` skips it. That is the standard git escape hatch.

**How to see it work.** Commit from a terminal.

## Trap Hunter agent

File: `.kiro/agents/trap-hunter.md`.

**What it does.** Read-only review. It checks `git diff HEAD` against `.kiro/steering/one-switch-rules.md`. It lists each violation as `file:line` with a one-line reason, or says "No traps found".

**When it runs.** Only when you ask for it.

**How to see it work.** Pick the Trap Hunter agent in Kiro chat and ask it to review the current changes.

## Tests for the hook scripts

Run `npm run test:scripts`.
