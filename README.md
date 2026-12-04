# NeverTrapped

**One key. No dead ends.**

## The problem

Some people can press only one thing: a big button, a head switch, a single key. People living with ALS, cerebral palsy, a spinal cord injury, a stroke or a strong tremor may use the web this way. A highlight moves across the screen, and they press when it reaches what they want.

One badly placed popup is enough to strand them. They cannot reach "X". There is no way forward and no way back, so they wait until someone comes to help.

More and more interfaces are now written by coding agents. The agent checks that the code compiles and the tests pass. Passing tests do not show that a person with one switch can still finish the task.

## The solution

NeverTrapped is a skeleton for building one-switch web apps, plus a guard that runs inside Kiro. The one-switch rules become a check that runs on every commit, not a checklist read at the end.

- **scan-core**: a one-switch scanning engine in plain TypeScript. The highlight moves group by group, then item by item. Every group gets a Back item. Every screen that is not the home screen must have a Home item in its first group, or the engine refuses to load it. Dialogs take the scan focus and give it back when they close. Space never scrolls the page, key repeat is ignored, and hidden or disabled controls are never highlighted.
- **Switch-only journeys**: a ghost user that opens the built app in a real headless browser and does real tasks, such as "Say I am thirsty", using nothing but the switch key. It waits for the highlight like a person does, then presses. Each journey has a press budget. After every step it also checks that any modal dialog on screen was opened through the engine, so it has a Back item; a dialog the engine does not manage fails the journey, even when the task could still be finished inside it.
- **The trap autopsy**: when the ghost user gets stuck, it reports the screen, the control it could not reach, the reason, the presses it used against the budget, a repair hint, and the files changed since the last passing run. Nothing is guessed: the failure comes from the run, the changed files come from git, and the hint is a fixed one for each kind of failure.
- **The guard in Kiro**: Kiro hooks run the journeys when the agent finishes its turn and before every `git commit`. A change that breaks any switch-only journey is blocked, and the autopsy goes back to Kiro with one instruction: fix the app, and do not weaken, skip or delete any journey or test.

Built on the same skeleton:

| App | For | Try it |
|---|---|---|
| Talk Board | People who cannot speak: build a sentence by scanning phrase groups, then speak it aloud with one switch | https://nevertrapped-talk-board.vercel.app |
| Family Phone | People who find small buttons hard to use: video-call family, play calm music, show the emergency contact | https://nevertrapped-family-phone.vercel.app |
| Monster Lab | Developers: release a monster into the app, watch the ghost user get trapped, read the autopsy, load the fix | https://nevertrapped-monster-lab.vercel.app |

These apps are prototypes of communication aids. They are not medical devices.

## Try it in 30 seconds

1. Open [Talk Board](https://nevertrapped-talk-board.vercel.app).
2. Press **Space** (or tap the big area at the bottom of the screen) to start.
3. When the highlight reaches **Needs**, press. When it reaches **I am thirsty**, press.
4. When the highlight reaches **Actions**, press. When it reaches **Speak**, press. The board says "I am thirsty".

## How Kiro was used

- **Specs** for every part (`.kiro/specs`): scan-core, the journey verifier, Talk Board, Family Phone, Monster Lab, the UI polish pass, and the hooks with the Trap Hunter agent. Each has requirements in EARS form, a design and a task list.
- **Steering** (`.kiro/steering`): the one-switch rules as hard rules, the product, the tech stack, and plain-English writing for every screen.
- **Agent hooks** (`.kiro/hooks`):
  - *Run tests on save*: runs the tests of the package that owns the saved file.
  - *Ghost user check on agent stop*: runs the journeys when the agent's changes touch `apps/` or `packages/`, and hands any autopsy back to the agent.
  - *Journey gate before commit*: builds the apps and runs every journey before a `git commit`. A failure blocks the commit.
- **Custom agent** (`.kiro/agents/trap-hunter.md`): Trap Hunter, a read-only reviewer. It checks the current diff against the one-switch rules and reports each violation as `file:line`. It cannot write files or run any command except `git diff` and `git status`.
- **Property-based tests** with fast-check for the engine rules: every item is reachable, no dead ends, hidden or disabled items are never selected, one press is one action, speed never changes the order, and dialogs return focus.

Details on each hook: [docs/HOOKS.md](docs/HOOKS.md).

## Run it locally

Needs Node.js 20 or newer.

```bash
npm ci
npm test                                    # unit and property tests
npx playwright install chromium             # once, for the ghost user
npm run build --workspaces --if-present     # build the apps
npm run journeys                            # the ghost user on every app
npm run hooks:install                       # optional: journey gate before every git commit
```

## Numbers

- **1,083 tests** in 178 test files, unit and property-based, all passing (`npm test`):

  | Part | Test files | Tests |
  |---|---|---|
  | scan-core | 21 | 213 |
  | journeys (ghost user and autopsy) | 39 | 267 |
  | Talk Board | 31 | 233 |
  | Family Phone | 37 | 151 |
  | Monster Lab | 40 | 156 |
  | Visual check | 1 | 5 |
  | Hook scripts | 9 | 58 |

- **9 switch-only journeys**, all passing (`npm run journeys`). Every journey has a budget of 12 presses, counting the first press that starts scanning:

  | App | Journey | Presses |
  |---|---|---|
  | Talk Board | Say I am thirsty | 5 of 12 |
  | Talk Board | Say I need help | 5 of 12 |
  | Talk Board | Undo the last phrase | 9 of 12 |
  | Talk Board | Build and clear a sentence | 7 of 12 |
  | Talk Board | Change scan speed and return home | 7 of 12 |
  | Family Phone | Start a video call | 5 of 12 |
  | Family Phone | Play and stop calm music | 11 of 12 |
  | Family Phone | Show emergency contact and go home | 5 of 12 |
  | Monster Lab | Run the control and see ESCAPED | 5 of 12 |

## License

MIT. See [LICENSE](LICENSE).

Made by **Wageesha Tripathi** · [LinkedIn](https://www.linkedin.com/in/wst2002/) · [Email](mailto:tripathiwageesha2002@gmail.com) · [GitHub](https://github.com/WST2002)
