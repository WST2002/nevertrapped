---
inclusion: always
---

# Tech stack and repo layout

## Languages and tools
- TypeScript everywhere.
- Vite + React for the two apps.
- `packages/scan-core` is a framework-light, pure-TS scan engine (no React
  dependency in its core types).
- Vitest + fast-check for unit and property-based tests.
- Playwright for the switch-only journey runner (headless browser, sends only
  the switch key as timed presses).

## Monorepo (npm workspaces)
```
nevertrapped/
  .kiro/                 specs, steering, hooks, agents (stays at repo root, never git-ignored)
  packages/scan-core/    the one-switch engine (framework-light TypeScript)
  packages/journeys/     journey format + switch-only runner (Playwright) + report ("autopsy")
  apps/talk-board/       app 1
  apps/family-phone/     app 2
```
- New packages or apps go under `packages/` or `apps/` and are wired through the
  root `package.json` workspaces.
- `.kiro/` stays at the repo root and is never git-ignored.

## Hosting
- Static hosting. No server, no login, no database.

## Testing posture
- Invariants in `one-switch-rules.md` are property-based tests using fast-check
  over generated screen layouts.
- The journey runner sends only the switch key and checks each expected state.
- A failure produces an autopsy: where it got stuck, the control that could not
  be reached and why, which file changed since the last pass, and a one-line
  repair hint. The autopsy is built from real test evidence only, never invented.
