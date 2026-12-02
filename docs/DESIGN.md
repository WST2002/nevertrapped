# NeverTrapped — design

**One key. No dead ends.**
Kiroween 2026 · category **Skeleton Crew** · solo · deadline Fri 4 Dec 2026, 2:00 PM PT (5 Dec 03:30 IST).
All application code is written with Kiro.

---

## 1. Problem (first, always)

Some people can press only one thing: a big button, a head switch, a single key. People with ALS/MND, cerebral palsy, spinal cord injury, a stroke, or a strong tremor use the web this way. A highlight moves over the screen and they press when it reaches what they want.

One badly placed dialog or button can leave them **stuck with no way forward and no way back**. They cannot click "X". They wait for someone to come and help.

Apps are now written more and more by AI coding agents. The agent checks that the code compiles and the tests pass. It never asks: *can a person with one switch still finish this task?*

## 2. Solution

**NeverTrapped** is a skeleton (template) that makes web apps fully usable with one switch, plus a guard that lives inside Kiro:

- every time Kiro changes the UI, a switch-only robot user runs the app's real tasks (make a sentence, speak it, start a call, go back);
- if the robot gets stuck, Kiro gets the exact failure, fixes its own code, and the check runs again;
- `git commit` is blocked until every task passes.

Pitch line: **"Kiro can't ship a screen that traps a one-switch user."**

Two apps are built from the same skeleton to prove it works for different people:

| App | For whom | What it does |
|---|---|---|
| **Talk Board** (working name; was "Bol Board") | People who cannot speak or move | Build a sentence from phrase groups and speak it aloud, with one key |
| **Family Phone** (working name; was "Dadi ka Phone") | Older people, people with tremor | Three big actions with one key: video-call family (a meeting link), play a calm audio track, show the emergency contact |


## 3. What is new (checked 24 Nov) and what is not

Not new (we say so in the write-up): switch scanning itself (Switch Path, Proloquo2Go, scanning libraries); use-case tests run through Android Switch Access (Latte, CHI 2021, research); accessibility mutation testing (Ma11y, ISSTA 2024).

New: running one-switch **task journeys** inside an **AI coding agent's loop**, feeding the failure back to the agent, and gating the commit on it. Not found on Devpost, GitHub, web or in papers. Name "NeverTrapped" not found anywhere (GitHub, npm, Devpost, web).

## 4. Skeleton (the shared core)

```
nevertrapped/
  .kiro/                 specs, steering, hooks, agents (must stay at repo root, never git-ignored)
  packages/scan-core/    the one-switch engine (framework-light TypeScript)
  packages/journeys/     journey format + switch-only runner (Playwright) + report ("autopsy")
  apps/talk-board/       app 1
  apps/family-phone/     app 2
```

### 4.1 Scan engine contract
- `ScanRoot` → `ScanGroup` → `ScanItem`. Every interactive control must be a `ScanItem` inside a group.
- Group scanning: highlight moves group by group; one press enters a group; then item by item; one press selects.
- Every group has a visible **Back** item. Every screen and dialog has a route **home**. ("Last Exit" invariant.)
- Settings (also scannable): scan speed (0.6 s – 3 s), pause scanning.
- Input: Space by default; any key or a USB switch that sends a key. Ignore key repeat; Space never scrolls the page.
- Clear visual state: thick high-contrast highlight, large targets, no hover-only actions.

### 4.2 Invariants (become property-based tests)
1. Every enabled `ScanItem` is reachable from the root in ≤ N presses (N per app, e.g. 12).
2. Every state has at least one route back to home (no dead ends, no trap).
3. Hidden or disabled items are never highlighted or selected.
4. One press selects at most one item.
5. Changing scan speed never changes the scan order.
6. A dialog that opens takes the scan focus; closing it returns focus to where it was.

### 4.3 Journeys (the real tasks)
A small JSON per app, for example Talk Board:
`"Say: I am thirsty"` = open group *Needs* → pick *I am thirsty* → pick *Speak* → expect spoken text shown → pick *Back to home*.
The runner opens the app in a headless browser, sends **only the switch key** (timed presses), and checks each expected state. Output: pass/fail per step + an **autopsy** when it fails:
- where it got stuck (step, screen, last highlighted item),
- the control that could not be reached and why (not in a group / hidden / focus lost),
- which file changed since the last pass (from `git diff --name-only`),
- a one-line repair hint.
The autopsy is built from real test evidence only, never invented.

## 5. Kiro usage map (judges score this)

| Kiro surface | What it does here |
|---|---|
| **Specs** | `scan-core`, `journey-verifier`, `talk-board`, `family-phone` (requirements → design → tasks, made in Kiro) |
| **Steering** | product rules; one-switch rules (the contract above); plain-English UI wording; "never claim medical or legal certification" |
| **Hooks** | File Save on UI files → fast unit + property tests; Agent Stop → run all journeys, send autopsy back; **Pre Tool Use on git commit → block if any journey fails** |
| **Property-based tests** | invariants 1–6 with fast-check over generated screen layouts |
| **Custom agent** | "Trap Hunter": reviews every UI change against the one-switch rules before it is accepted |
| **Power** | packages the steering + hooks + runner so any developer can add NeverTrapped to their own Kiro project |
| **MCP** | browser automation (Playwright MCP) so Kiro can open the app and see a failed journey itself |

## 6. Wow moments

1. **"Press SPACE."** The live site opens on one line: *"Your hands don't work today. You have one key."* Everything after that works with Space only.
2. **Monster Lab** (in the live app): the judge picks a monster ("Surprise popup", "Hidden button", "Focus thief", "Endless list"); it injects that trap (seeded, repeatable) into a copy of the app; a visible **ghost user** (the switch-only robot) tries the task and gets stuck → **USER TRAPPED** + autopsy card → *Show Kiro's fix* swaps in the fixed version Kiro wrote during development (real diff link) → ghost finishes → **RESURRECTED**.
3. **Commit gate on video:** Kiro adds a confirm dialog, the hook blocks the commit with the autopsy, Kiro fixes it, commit goes through.

## 7. Demo video (< 3 min, screen capture + narration)

| Time | Scene |
|---|---|
| 0:00–0:15 | Black screen: "Some people can press only one key." A highlight moves; one press speaks "I am thirsty." |
| 0:15–0:35 | Problem: one new popup and they are stuck — nobody notices, because the AI that wrote it only checked that tests pass. |
| 0:35–1:20 | Kiro adds a confirm dialog → hook runs the ghost user → USER TRAPPED + autopsy → commit blocked → Kiro fixes → RESURRECTED → commit passes. |
| 1:20–2:10 | Same skeleton, two apps: Talk Board and Family Phone, driven by one key. |
| 2:10–2:40 | Under the hood: specs, steering, hooks, property tests, Trap Hunter agent, the Power. |
| 2:40–2:58 | "NeverTrapped. One key. No dead ends." + live link. |
