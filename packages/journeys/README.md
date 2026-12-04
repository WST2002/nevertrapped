# @nevertrapped/journeys

The journey verifier for NeverTrapped, a communication aid prototype. It is a
switch-only robot user. It opens your built app in headless Chromium and does
the app's real tasks using only the switch key. If it gets stuck, it writes an
autopsy that says where and why, built only from what it saw during the run.

This is a test tool for developers. It is not a medical device and makes no
medical, legal or certification claim.

## Run it

```
npm run journeys                      # every app under apps/ that has a journeys folder
npm run journeys -- --app talk-board  # one app
npm run journeys -- --apps-dir packages/journeys/test/fixtures   # another folder of apps
npm run journeys -- --help
```

- The runner builds nothing. Build each app first so `apps/<app>/dist` exists.
  The runner serves that folder with `vite preview`.
- Exit code: `0` when every journey passes, `1` when any journey fails or a
  journey file is invalid.
- Each journey's result is printed, with the autopsy text for a failure.
- `.journeys/report.json` holds the latest run: start and end time, every
  journey, every step and every autopsy as JSON. It is replaced on each run.
- `.journeys/last-pass` holds the git commit of the last run where every
  journey of every app passed. A run limited with `--app` or `--apps-dir`
  never changes it. `.journeys/` is git-ignored.

## Journey format

A journey is a JSON file at `apps/<app>/journeys/<name>.json`. Files run in
file name order.

```json
{
  "name": "Say: I am thirsty",
  "app": "talk-board",
  "maxPresses": 12,
  "steps": [
    { "select": "Needs" },
    { "select": "I am thirsty" },
    { "select": "Speak" },
    { "expect": { "spoken": "I am thirsty" } },
    { "expect": { "text": "I am thirsty" } },
    { "expect": { "testId": "sentence" } }
  ]
}
```

- `name`: a non-empty string.
- `app`: must equal the app folder name.
- `maxPresses`: whole number above 0. It counts every switch press in the
  journey, including the first press that starts scanning.
- `steps`: a non-empty list. Each step has exactly one key:
  - `select`: a scan item id (`group/item` or just `item`) or its visible
    label (spaces at the ends and letter case are ignored). The runner waits
    until the item's group is highlighted and presses, then waits for the item
    and presses, then waits for the engine to report the activation.
  - `expect`: exactly one of `text` (visible text on the page), `testId` (a
    visible element with that `data-testid`) or `spoken` (the text the app
    last spoke). The value must show within 3 seconds.

## Page hook contract

The runner reads the engine through `window.__neverTrapped`. Install it once,
after starting the engine:

```ts
import { ScanEngine } from '@nevertrapped/scan-core';
import { installNeverTrappedHook } from '@nevertrapped/journeys/page-hook';

const engine = new ScanEngine();
engine.setTree(tree);
engine.start();
installNeverTrappedHook(engine, { getLastSpoken: () => lastSpokenText });
```

The hook exposes `getTree`, `getState`, `getFocusId`, `getEvents`,
`setScanSpeed`, `getConfig` and `isDialogOpen`, plus `getLastSpoken` when you
pass it. Without `getLastSpoken`, every `spoken` expectation fails. Tag each
control with `data-scan-id="<item id>"` so the runner can find it on the page.

The runner sets the scan speed to 600 ms, sends only Space keydown and keyup
(held for 80 ms, always released), and never clicks, focuses or types.

## Failure reasons

Every failed `select` step gets exactly one reason and one fixed repair hint.
The first matching rule wins:

| Order | When | Reason |
|---|---|---|
| 1 | The target is not on the current screen, and the screen has no way home | `focus lost / no route back` |
| 2 | The target is not in any scan group of the current screen | `not in any scan group` |
| 3 | The target is in a group but hidden or disabled | `hidden or disabled` |
| 4 | The current screen has no way home | `focus lost / no route back` |
| 5 | The next press would go over `maxPresses` | `press budget exceeded` |
| 6 | The highlight stopped before it reached a usable target | `focus lost / no route back` |

Repair hints:

- **not in any scan group**: Add this control to a ScanGroup as a ScanItem so the highlight can reach it.
- **hidden or disabled**: Show and enable this control before the journey needs it, or change the journey if it should stay off.
- **focus lost / no route back**: Give this screen a Home item in its first group, or open it with openDialog so its Back item returns to where the user was.
- **press budget exceeded**: Move this control earlier in the scan order, or split the screen so it takes fewer presses.

A screen has a way home when it is the home screen the journey started on,
when it is a dialog opened with `openDialog`, or when its first group has a
usable Home item.

## Unmanaged dialogs

At the start of a journey and after every passed step, the runner looks for a
visible modal dialog: an element matching `[role="dialog"][aria-modal="true"]`,
`[role="alertdialog"]` or `dialog[open]`. When one is showing and the engine
has no dialog open (`isDialogOpen()` is false), the dialog was not opened with
`openDialog`, so it has no Back item that closes it. A switch user who opened
it by mistake cannot say no or go back, even if the task can still be finished
inside it. The step fails as a trap with the reason `focus lost / no route back`
(the first step, when the dialog is there at the start). Hidden dialogs and a
`role="dialog"` without `aria-modal="true"` are ignored.

The autopsy says: "A dialog is on screen that the scan engine does not manage,
so it has no Back item that closes it." It names the dialog (its `aria-label`,
else its `aria-labelledby` text, else its first heading) and gives this hint in
place of the reason's own hint: Open the dialog with engine.openDialog(...) so
it gets a Back item that closes it and returns focus.

## The autopsy

On a failure the autopsy lists the journey, app, step, what happened and the
dialog's name (for an unmanaged dialog), screen, last highlighted group and
item, the target, the reason, presses used and the press
budget, the hint, and the files changed since the last passing run (tracked
changes from `git diff --name-only` plus new untracked files). Each fact is on
its own labeled line; a value with a quote or a line break is shown as a JSON
string. Facts that were not seen are left out.

## Tests

```
npm test --workspace packages/journeys -- --run
```

The tests build small fixture pages in `test/fixtures` (a clean page, a trap
dialog, a control outside every group, a press budget that is too low, a
hidden target, a paused start, a page that speaks, and dialogs the engine does
and does not manage) and run the real runner and CLI against them.