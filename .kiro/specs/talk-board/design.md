# Design Document

## Overview

Talk Board (`@nevertrapped/talk-board`) is a static Vite + React + TypeScript
app under `apps/talk-board`. It lets a one-switch user build a sentence from
four phrase groups and speak it aloud. It is driven entirely by
`@nevertrapped/scan-core` for scanning and exposes `window.__neverTrapped`
(via `@nevertrapped/journeys/page-hook`) so the switch-only journey runner can
check it.

The app has no server, no login and no database. `npm run build` writes a
static site to `apps/talk-board/dist`, served in production from any static
host and served in testing by `vite preview` (via `packages/journeys`'
`serveDist`).

Everything in this design follows the scan engine contract and the six
invariants in `one-switch-rules.md`, and all UI text follows `writing.md`
(plain English, no developer or test vocabulary, no medical/legal/
certification claims — see `product.md`).

## Architecture

### Package layout

```
apps/talk-board/
  package.json            name: "@nevertrapped/talk-board", private, type: module
  vite.config.ts          base: './' (Requirement 9.6), react plugin
  tsconfig.json            extends ../../tsconfig.base.json
  index.html               #root mount point, <script type="module" src="/src/main.tsx">
  journeys/                journey JSON files (Requirement 11)
    say-i-am-thirsty.json
    say-i-need-help.json
    change-scan-speed-and-return-home.json
    build-and-clear-a-sentence.json
    undo-the-last-phrase.json
  src/
    main.tsx               createRoot, mounts <App/>
    App.tsx                owns AppState, wires ScanEngine, installs the page hook
    theme.css               CSS custom properties: light/dark palettes, sizes
    data/
      phrases.ts           the four Phrase_Group constants, in fixed order
    state/
      sentenceStore.ts      pure functions on the phrase list: append, undo, clear, format (Requirement 3)
      settingsStore.ts      load/save/validate Scan_Speed + Switch_Key (Requirement 6)
    speech/
      speechService.ts      wraps window.speechSynthesis; voice readiness, voiceschanged, English voice pick
    screens/
      StartScreen.tsx        "Press SPACE to start" in the 50% Switch_Area (Requirement 1)
      HomeScreen.tsx          phrase groups, Sentence_Bar, Caption, actions (Requirement 2–4)
      SettingsScreen.tsx      speed, switch key, pause (Requirement 5)
    components/
      ScanGroupView.tsx       renders one ScanGroup's items + registers with the tree spec
      SentenceBar.tsx          data-testid="sentence"
      Caption.tsx              data-testid="caption"
      SwitchArea.tsx           the Switch_Area tap target, rendered on every screen
      ScreenShell.tsx          Content_Area (scrolls vertically) above the Switch_Area
  test/
    sentenceStore.test.ts
    switchArea.test.tsx       one test per screen (Start, Home, Settings)
    undo.test.tsx
    resume.test.tsx           Resume_Press behaviour on the real engine
    settingsStore.test.ts
    speechService.test.ts
    scanSpeed.test.ts
    backHome.test.ts
    theme.test.ts
    hook.test.ts
    ...
```

This matches `tech.md`: new apps go under `apps/` and are wired through the
root `package.json` workspaces (`"workspaces": ["packages/*", "apps/*"]`), so
no root config change beyond adding the package is required.

### Vite configuration

```ts
// apps/talk-board/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // Requirement 9.6: relative asset paths, works from any folder
  plugins: [react()],
  build: {
    outDir: 'dist', // Requirement 9.3; matches serveDist's { build: { outDir: 'dist' } }
  },
});
```

`base: './'` is what makes the built `dist/index.html` reference `./assets/…`
instead of `/assets/…`, so the same build works when served from a sub-path
on a static host and from `vite preview` in the journey runner.

## Components and Interfaces

### React integration with ScanEngine

`ScanEngine` (from `@nevertrapped/scan-core`) is framework-light: it reads a
`ScanTreeSpec` of real DOM elements, moves the Highlight, and calls
`element.click()` on activation. Talk Board integrates it with one small
hook that owns the engine's lifecycle and rebuilds its tree whenever the
rendered controls change:

```tsx
// src/App.tsx (sketch)
function useScanEngine() {
  const engineRef = useRef<ScanEngine | null>(null);
  if (!engineRef.current) {
    const { scanSpeedMs, switchKey } = loadSettings();
    // budget: 12 is the Press_Budget. scan-core's maxReachCost counts group
    // advances, item advances and presses, and setTree throws
    // BudgetExceededError above it (the previous screen then stays installed).
    engineRef.current = new ScanEngine({ scanSpeedMs, switchKey, budget: 12 });
  }
  return engineRef.current;
}

export function App() {
  const engine = useScanEngine();
  const [screen, setScreen] = useState<'start' | 'home' | 'settings'>('start');
  const [phrases, setPhrases] = useState<string[]>([]);
  const sentence = formatSentence(phrases);
  const [caption, setCaption] = useState<{ text: string; soundNote: boolean } | null>(null);
  const lastSpokenRef = useRef('');

  // Refs to the real elements for the current screen are collected by each
  // screen's ScanGroupView children, then handed to engine.setTree() in a
  // layout effect that runs after every render that can change the tree
  // (screen change, phrase list change, caption change, speech availability).
  useLayoutEffect(() => {
    engine.setTree(buildSpecFor(screen, { sentence, caption, ...refs }));
  }, [screen, sentence, caption, refsVersion]);

  useEffect(() => {
    engine.start(); // starts Paused (Requirement 1.2); installs key listener once
    installNeverTrappedHook(engine, { getLastSpoken: () => lastSpokenRef.current || '' });
    return () => engine.destroy();
  }, [engine]);
  // ...
}
```

Key points, taken directly from `engine.ts` and `tree.ts`:

- `engine.setTree(spec)` is transactional (`buildScanTree` validates the whole
  candidate before installing it); if a rebuild throws, the previous screen
  stays scannable — this is how Requirement 7.9 is satisfied for free, without
  Talk Board writing its own fallback.
- Every `ScanTreeSpec` group needs `{ id, element, items: [{ id, element,
  kind? }] }`. `kind: 'home'` on the first group's Home control is what
  satisfies `HomeMissingError` (Requirement 7.2). `kind` defaults to
  `'action'`; `back` and `pause` are engine-owned and never supplied by Talk
  Board.
- `engine.start()` is called once; it starts in `Paused` state and attaches
  the `PressHandler` (Requirement 1.2). Re-renders call `setTree`, not
  `start`/`destroy`.
- The Switch_Area tap (Requirement 1.4) calls `engine.press()` directly — the
  same method the attached `PressHandler` calls on an accepted key press
  (`onPress: () => this.press()` in scan-core's `index.ts`) — so a tap and a
  keypress are indistinguishable to the engine. The key debounce (250 ms) lives
  in `PressHandler`, so it applies to keys only; one tap is one `press()` call.
- Speed and key changes (Requirement 5.6, 5.10) call `engine.setScanSpeed(ms)`
  and reconstruct the `PressHandler`'s key is actually fixed by passing
  `switchKey` through `ScanEngineOptions` at construction; since `scan-core`'s
  `ScanEngine` wires its `PressHandler` once in `start()`, Talk Board recreates
  the engine (`new ScanEngine({ scanSpeedMs, switchKey, budget: 12 })`, carrying over the current tree
  spec and screen) when the user changes Switch_Key, immediately calling
  `setTree` + `start` on the replacement and destroying the old instance. This
  keeps `input.ts`'s "only the first configured key is read" contract intact
  without reaching into engine internals.

### Screens and scan trees

Each screen produces one `ScanTreeSpec`. Groups and items use stable local
ids; the stable id the engine assigns is `group/item` (Requirement 10.3),
e.g. `needs/i-am-thirsty`, `actions/speak`, `settings/slower`.

### Start_Screen (`screenId: 'start'`, `isHome: true`)

One group `start` containing one item `begin` (a normal-size button labeled
"Start"). The Switch_Area on this screen is the 50 percent area (Requirement
1.5) with the text "Press SPACE to start". It is not in the tree. Because this
screen is home, it needs no Home item.

Navigation to Home follows what scan-core does with the first press (see
"What scan-core guarantees" below): `engine.press()` on a Paused engine only
resumes, so the app does not wait for a second press. `App.tsx` subscribes to
`engine.onEvent` and, when it sees a `resume` event while `screen === 'start'`,
calls `setScreen('home')`. The screen-change layout effect then runs `setTree`
for Home followed by `engine.resume()` in the same tick. The journey runner's
initial press, a keypress, and a Switch_Area tap all take this one path
(Requirement 1.3, 1.4). `begin` stays as a scannable fallback that calls the
same `setScreen('home')`.

Because `setTree` always leaves the engine Paused, every screen change (Start
to Home, Home to Settings, Settings to Home) calls `engine.resume()` right
after `setTree`, in the same tick, so scanning continues on the new screen.
The only time scanning stays paused is after the user selects "Pause
scanning" or the engine's own Pause item.

### Switch_Area on every screen (Requirement 1.4, 1.8–1.13)

Every screen is rendered inside one `ScreenShell`:

```tsx
<div className="shell">                       {/* CSS grid: 1fr, then the Switch_Area row */}
  <main className="content">{/* Scan_Groups, Sentence_Bar, Caption, text */}</main>
  <SwitchArea variant={screen === 'start' ? 'start' : 'bar'} onPress={() => engine.press()} />
</div>
```

```css
.shell { display: grid; grid-template-rows: minmax(0, 1fr) var(--switch-area-height); height: 100dvh; max-width: 100%; }
.shell[data-screen='start'] { --switch-area-height: 50dvh; }   /* Requirement 1.5 */
:root { --switch-area-height: 22dvh; }                          /* Requirement 1.9, at least 20 percent */
.content { overflow-y: auto; overflow-x: hidden; }             /* Requirement 1.11, 1.12 */
.switch-area { width: 100%; min-height: var(--switch-area-height); }
```

- `SwitchArea` is a plain `div` with `data-testid="switch-area"`, no `tabIndex`
  and no `data-scan-id`. It is never passed to `setTree`, so it is not a
  Scan_Item, is never highlighted and never takes keyboard focus from the
  engine (Requirement 1.10).
- It listens to `onPointerDown` only (mouse, touch and pen all raise it), calls
  `preventDefault()` so the browser's follow-up `click` is not a second press,
  and calls `engine.press()` once. One tap is one press (Requirement 1.4).
- Text: on Start, "Press SPACE to start"; on Home and Settings, "Tap here". Both
  are 28 px or larger with 7:1 contrast and a 6 px visible border, so the bar
  is not conveyed by colour alone.
- The Content_Area scrolls vertically only. When the highlight moves, a
  `highlight` event listener calls `scrollIntoView({ block: 'nearest' })` on the
  highlighted element (group element at group level, item element at item
  level), which keeps the target fully visible (Requirement 1.13). Space never
  scrolls because `PressHandler` calls `preventDefault()` on the switch key.
- At 360 px and 1920 px width nothing overflows horizontally, because the bar is
  `width: 100%` and `html, body, #root` clip `overflow-x` (Requirement 8.9, 8.10).
  At a short viewport (for example 360 px tall) the bar is 22 percent and the
  Content_Area keeps the rest and scrolls, so every control stays reachable.

### What scan-core guarantees (read from `packages/scan-core/src`)

These facts come from `engine.ts`, `input.ts`, `index.ts` and `tree.ts`, and
from the existing scan-core tests (`p8-event-log.test.ts`, `engine.flow.test.ts`).
Talk Board relies on them and does not re-implement them.

1. **A press while Paused only resumes.** `press()` with `state === 'Paused'`
   calls `resume()` and returns. It never enters a group or activates an item,
   and it emits exactly one `resume` event (`p8-event-log` asserts
   "stateBefore Paused, stateAfter not Paused" and a single `resume`).
2. **Resume keeps the current focus.** `resume()` does not move the highlight.
   It sets `ScanningItems` if an item has focus, else `ScanningGroups`, and
   schedules the next advance.
3. **`setTree` gives a known position.** `setTree` always calls
   `focusFirstGroup()` (first non-skipped group, group level) and sets the state
   to `Paused`. So pausing through `setTree` and resuming later always restarts
   on the first group of that screen.
4. **`engine.pause()` does nothing inside a click handler.** `pause()` returns
   unless the state is `ScanningGroups` or `ScanningItems`, and the engine sets
   `PostActivate` before it calls `element.click()`. The earlier design that
   called `engine.pause()` from the "Pause scanning" handler would therefore
   not pause. Talk Board pauses by calling `setTree` with the same Settings
   spec (point 3) and not calling `resume()`.
5. **The engine's own Pause item resumes in place.** Pressing that item leaves
   focus on `<firstGroup>/__pause` (item level) with state `Paused`, so a
   Resume_Press continues scanning the first group's items from the Pause item.
   Its next neighbour is that group's Back item, so there is no trap.
6. **Presses during `PostActivate` are ignored.** After an activation the
   engine waits `postSelectDelayMs` (default: the scan speed), then goes back
   to group level on the same group, unless a click handler replaced the tree.
7. **Keys are debounced, taps are not.** The 250 ms debounce and the held-key
   rule live in `PressHandler`. `engine.press()` called from the Switch_Area
   has no debounce.
8. **Reach cost.** `reachCost = groupIndex + itemIndex + 3`, over eligible items
   including each group's Back item and the first group's Pause item; the
   build throws `BudgetExceededError` when the maximum is above `budget: 12`.
9. **The journey runner** presses once itself when the page loads Paused, and
   counts every press, including that one and any press the engine ignores.

Each of these is covered by a Talk Board test (`test/resume.test.tsx`, using a
real `ScanEngine` with scan-core's fake scheduler and real DOM elements): a
Resume_Press on every screen selects nothing and emits only `resume`; after
the "Pause scanning" handler the engine is `Paused` with focus on the first
group, and the next press leaves it scanning on that group; after the engine's
Pause item the next press resumes on `…/__pause`.

### Where the highlight goes after each action (Requirement 3.3, 3.14, 3.15, 5.15, 7.10)

| What the user does | Tree change | Highlight lands on | Scanning |
|---|---|---|---|
| First press on Start (key or tap) | `setTree(home)` + `resume()` | Home, `needs` group, group level | running |
| Choose a phrase | `setTree(home)` + `resume()` | `needs` group, group level | running, no visible pause |
| Clear | `setTree(home)` + `resume()` | `needs` group, group level | running |
| Undo | none | `actions` group, group level, after the post-select delay | running |
| Speak | none | `actions` group, group level, after the post-select delay | running |
| Settings | `setTree(settings)` + `resume()` | `nav` group, group level | running |
| Home (on Settings) | `setTree(home)` + `resume()` | `needs` group, group level | running |
| Back (any group) | none | group level, on the group that holds that Back item | running |
| Slower, Faster | none | `nav` group, group level, after the post-select delay | running |
| Space, Enter (key choice) | engine replaced, `setTree(settings)` + `resume()` | `nav` group, group level | running |
| Pause scanning now | `setTree(settings)`, no `resume()` | `nav` group, group level | paused until the next press |
| Resume_Press after Pause scanning now | none | `nav` group, group level | running |
| Engine Pause item, then Resume_Press | none | the same Pause item, item level | running |

The rule behind the table is simple. Choosing a phrase, Clear and every screen
change start again from the first group of the screen. Actions that leave the
screen unchanged (Undo, Speak, Slower, Faster) leave the highlight at group
level on the group that was just used, so a repeated Undo or Speak is quick.

### Home_Screen (`screenId: 'home'`, `isHome: true`)

Five groups, in this fixed order (Requirement 2.7):

1. `needs` — 6 items: "I am thirsty", "I am hungry", "I need the toilet",
   "I am in pain", "I am cold", "I am hot"
2. `feelings` — 5 items: "happy", "tired", "scared", "bored", "thank you"
3. `people` — 5 items: "Mum", "Dad", "nurse", "doctor", "my friend"
4. `quick-replies` — 5 items: "Yes", "No", "Wait", "I need help", "Please
   repeat"
5. `actions` — 4 items, in this order: `speak` ("Speak"), `undo` ("Undo"),
   `clear` ("Clear"), `settings` ("Settings")

The phrase text and order live in one place, `src/data/phrases.ts`:

```ts
export interface PhraseGroup { id: string; label: string; phrases: string[] }

export const PHRASE_GROUPS: PhraseGroup[] = [
  { id: 'needs', label: 'Needs', phrases: ['I am thirsty', 'I am hungry', 'I need the toilet', 'I am in pain', 'I am cold', 'I am hot'] },
  { id: 'feelings', label: 'Feelings', phrases: ['happy', 'tired', 'scared', 'bored', 'thank you'] },
  { id: 'people', label: 'People', phrases: ['Mum', 'Dad', 'nurse', 'doctor', 'my friend'] },
  { id: 'quick-replies', label: 'Quick replies', phrases: ['Yes', 'No', 'Wait', 'I need help', 'Please repeat'] },
];
```

Each phrase's local item id is a slug of its text (`'I am thirsty'` →
`i-am-thirsty`), kept stable across renders so `data-scan-id` doesn't change
and the journey runner (which resolves `select` steps by stable id, local id,
or visible label — see `resolveTarget.ts`) can always find it by its label.

Selecting a phrase calls `onSelectPhrase(text)`, which updates the sentence
(Requirement 3.1–3.2) and must also return the Highlight to the first
Scan_Group (Requirement 3.3). `scan-core`'s public API has no "jump to group
N" method: `setTree` always resets focus to the first eligible group (its
`focusFirstGroup()` call), while `rebuild` preserves the current focus. Talk
Board therefore rebuilds the Home_Screen's `ScanTreeSpec` through `setTree`
(not `rebuild`) on every phrase selection, which moves the Highlight back to
`needs`. `setTree` always leaves the engine in the `Paused` state; to avoid
that pause being visible, the same handler calls `engine.resume()`
immediately afterward, in the same synchronous tick. The net effect is one
continuous scan that lands back on the first group with no visible pause,
covered by Property 3 below.

The **Sentence_Bar** (`data-testid="sentence"`) shows the Sentence, or the
placeholder "Your sentence will show here" while empty (Requirement 3.5). The
**Caption** (`data-testid="caption"`) is an always-rendered `<p>` under the
actions group — never a dialog — so it never takes the scan focus away from
the Home_Screen's groups (Requirement 7.8); it is empty (not rendered as
visible text) until the first Speak.

`speak`, `undo`, `clear` and `settings` are plain items in the `actions` group;
none is ever hidden or disabled (Requirement 3.6, 3.13, 4.9), so `actions` is
never a skipped group. "Undo" sits next to "Speak" and "Clear".

**Undo.** `onUndo` calls `undoPhrase(phrases)`, which returns the list without
its last phrase, or the same list when it is empty. It does not touch the
Caption or `lastSpoken` (Requirement 3.11, 3.12). On an empty list the handler
calls nothing that sets state, so nothing re-renders, no error is raised and
the Caption stays as it was. It does not call `setTree`, so the highlight
follows the "Where the highlight goes" table (actions group, group level).
**Clear** (`onClear`) empties the phrase list and the Caption and then rebuilds
with `setTree` + `resume()`, so the highlight returns to `needs` (Requirement
3.14).

**Reach cost on Home (Press_Budget 12).** scan-core counts `groupIndex +
itemIndex + 3`, with each group's Back item as its last item and the first
group's engine Pause item before Back:

| Group (index) | Last items and cost |
|---|---|
| `needs` (0) | 6 phrases, Pause, Back → Back at item 7: 0 + 7 + 3 = 10 |
| `feelings` (1) | Back at item 5: 1 + 5 + 3 = 9 |
| `people` (2) | Back at item 5: 2 + 5 + 3 = 10 |
| `quick-replies` (3) | Back at item 5: 3 + 5 + 3 = 11 |
| `actions` (4) | Speak 7, Undo 8, Clear 9, Settings 10, Back at item 4: 4 + 4 + 3 = 11 |

The worst case on Home is 11 and is at most 12. The new "Undo" item raised the
`actions` Back item from 10 to 11 and Settings from 9 to 10, and did not raise
the maximum. Settings screen worst case: `nav` (Home, Slower, Faster, Pause,
Back) 7, `switch-key` 6, `pause-group` 6. Start worst case: 5.

### Settings_Screen (`screenId: 'settings'`, `isHome: false`)

First group `nav` has the engine-required Home item (`kind: 'home'`, labeled
"Home") plus "Slower" and "Faster". A second group `switch-key` has "Space"
and "Enter". A third group `pause-group` has "Pause scanning now" (named apart from the engine's own "Pause scanning" step). Every group
gets its Back item automatically from the engine; Back returns to
group-level scanning on the Settings_Screen (Requirement 7.3, engine-owned);
Home returns `screen` state to `'home'` (Requirement 7.4).

The current speed is shown as text, e.g. "1.0 seconds" (one decimal place,
Requirement 5.3), computed with `formatSeconds(ms) = (ms / 1000).toFixed(1) +
' seconds'`. The current Switch_Key choice is marked with a visible "(current
choice)" suffix in its label text, never by color alone (Requirement 5.9,
8.8). Boundary messages ("This is the slowest/fastest speed") render as a
line under the speed text, cleared on the next change.

Pausing (Requirement 5.12) cannot call `engine.pause()`: that call is ignored
inside a click handler because the engine is in `PostActivate` (see "What
scan-core guarantees", point 4). The "Pause scanning" handler instead sets
`pausedByUser = true` and calls `engine.setTree(settingsSpec)` without a
following `resume()`. `setTree` leaves the engine `Paused` with the highlight
on the first group, `nav`. `engine.ts`'s `press()` then consumes the next press
as a Resume_Press and only resumes (Requirement 5.13), restarting on `nav`
(Requirement 5.15). Talk Board needs no resume handler: a `resume` event
listener only clears `pausedByUser` so the text "Scanning is paused. Press to
start again." disappears. The text is shown while `pausedByUser` is true, so
the Start_Screen's own initial Paused state, which has no such message, is not
confused with it. The Switch_Area on Settings is also a press, so a tap resumes
too.

Everything else on the Settings_Screen (Slower, Faster, key choices) leaves the
tree as it is; the highlight returns to `nav` at group level after the
post-select delay, or restarts on `nav` after a key change (see the table).

### Speech service

```ts
// speech/speechService.ts
export const VOICE_WAIT_MS = 1500;             // Requirement 4.6, Voice_Wait
export type VoiceState = 'unknown' | 'ready' | 'none';

/** First voice whose lang starts with "en" (any case, "en", "en-GB", "en_US"); else undefined = browser default. */
export function pickVoice(voices: readonly { lang: string }[]): { lang: string } | undefined {
  return voices.find((v) => v.lang.toLowerCase().startsWith('en'));
}

export interface SpeechService {
  /** Speaks now, queues until voices are known, or calls onNoVoice. Never throws. */
  speak(text: string, onNoVoice: () => void): void;
  dispose(): void;
}

export function createSpeechService(opts: {
  synth?: SpeechSynthesis | undefined;
  setTimeout?: typeof setTimeout;
  clearTimeout?: typeof clearTimeout;
  waitMs?: number;
} = {}): SpeechService { /* see behaviour below */ }
```

**Voices load asynchronously, so an empty first list is not "no voice".** The
service keeps a `VoiceState`:

- On creation (at app load): no `speechSynthesis`, or no `speak` function →
  `none`. Otherwise read `getVoices()`: a non-empty list → `ready`; an empty
  list → `unknown`. In the `unknown` case it listens for `voiceschanged` and
  starts one timer of `VOICE_WAIT_MS` (1.5 s).
- On `voiceschanged`: read `getVoices()` again. Non-empty → `ready`; still empty
  → `none` (Voice_Wait over). This handler stays registered, so voices that
  arrive after `none` turn the state back to `ready` for the next Speak
  (Requirement 4.15).
- When the 1.5 s timer fires while still `unknown`: read `getVoices()` once more
  (some browsers fill the list without an event). Non-empty → `ready`; empty →
  `none`.
- `speak(text, onNoVoice)`:
  - `ready`: `synth.cancel()`, build one `SpeechSynthesisUtterance(text)`, set
    `utterance.voice = pickVoice(synth.getVoices())` when one exists, call
    `synth.speak`. A thrown error calls `onNoVoice()` (Requirement 4.8).
  - `none`: call `onNoVoice()` at once.
  - `unknown`: keep only the newest `{ text, onNoVoice }` as pending. When the
    state becomes `ready` the pending text is spoken as above; when it becomes
    `none` the pending `onNoVoice()` is called (Requirement 4.14).

Talk Board's `onSpeak` handler:

1. If the phrase list is empty: set caption to "Choose a phrase first", speak
   nothing, leave `lastSpoken` unchanged (Requirement 3.7).
2. Else set caption to `{ text: sentence, soundNote: false }` at ≥40px and set
   `lastSpoken = sentence` straight away (Requirement 4.2, 4.3, 4.7, 4.14), then
   call `speech.speak(sentence, onNoVoice)`. `onNoVoice` sets
   `soundNote: true` on the caption, but only if that Speak is still the latest
   one (a counter token is compared, so a late callback after Clear or another
   Speak is ignored). This gives the Sound_Note "Sound is not available on this
   device." only when the API is missing, the voice list is still empty when the
   Voice_Wait ends, or speaking throws (Requirement 4.6, 4.8), and the engine
   is never paused.

Unit tests use a fake `speechSynthesis` and Vitest fake timers for both
asynchronous paths: **voices arrive late** (empty at load, `voiceschanged` at
800 ms with a `en-GB` voice and a `fr-FR` voice; Speak at 0 ms → spoken after
800 ms with the `en-GB` voice, no Sound_Note) and **voices never arrive** (empty
list, no event; Speak at 0 ms → no utterance, Sound_Note after 1.5 s, Last_Spoken
already set; a Speak after that shows the Sound_Note at once). They also cover
a first empty list followed by an event with an empty list (→ `none`), and
voices arriving after `none` (the next Speak speaks).

The Scan_Engine is never paused or stopped by speech (Requirement 4.4): the
engine's own timer (`GenerationTimer` in `engine.ts`) is wholly independent
of `speechSynthesis`, so this holds without Talk Board doing anything extra.

### Page hook

```tsx
// src/App.tsx, inside the setup effect
useEffect(() => {
  engine.start();
  installNeverTrappedHook(engine, {
    getLastSpoken: () => lastSpokenRef.current,
  });
}, [engine]);
```

This matches `packages/journeys/src/pageHook.ts` exactly:
`installNeverTrappedHook(engine, options, win?)` binds `getTree`, `getState`,
`getFocusId`, `getEvents`, `setScanSpeed`, `getConfig`, `isDialogOpen` to the
given engine and attaches `getLastSpoken` only when supplied — so
`window.__neverTrapped.getLastSpoken` is always present for Talk Board
(Requirement 10.2), and returns `''` before any phrase is spoken
(Requirement 10.7, since `lastSpokenRef.current` starts as `''`).

Because Talk Board calls `installNeverTrappedHook` once, right after the one
`engine.start()` call, and never constructs a second `ScanEngine` except on a
Switch_Key change (which is the one case where the *old* engine really should
stop being the one `window.__neverTrapped` points at), `App.tsx`'s
Switch_Key-change path re-calls `installNeverTrappedHook(newEngine, ...)`
immediately after swapping engines, so `window.__neverTrapped` always points
at the currently live engine (Requirement 10.6 holds across ordinary screen
navigation, where the engine instance never changes, and is explicitly
re-established across the one case where it does).

Every rendered `ScanItem` element gets `data-scan-id={stableId}` where
`stableId` is exactly the `group/item` form the spec's `group.id`/`item.id`
pair produces once passed through `tree.ts`'s `stableId()` (Requirement
10.3); Talk Board constructs this attribute value itself, from the same
`groupId`/`itemId` strings it also passes into the `ScanTreeSpec`, so the two
can never drift apart. The visible label text (the button's own text content)
is also exposed as the element's accessible name by simply not overriding it
with a conflicting `aria-label` (Requirement 10.4) — journeys resolve `select`
steps by stable id, local id, or label via `resolveTarget.ts`, so either
lookup path finds the same element.

## Data Models

### State

```ts
// state/sentenceStore.ts — pure, no DOM, no engine
// The app state keeps the chosen phrases as a list. The Sentence is derived
// from the list, so Undo never has to guess where a phrase ends.
export function appendPhrase(phrases: readonly string[], phrase: string): string[] {
  return [...phrases, phrase];
}
export function undoPhrase(phrases: readonly string[]): string[] {
  return phrases.slice(0, -1); // empty list stays empty
}
export function clearSentence(): string[] {
  return [];
}
export function formatSentence(phrases: readonly string[]): string {
  return phrases.join(' '); // '' for an empty list
}
```

```ts
// state/settingsStore.ts
export interface Settings { scanSpeedMs: number; switchKey: ' ' | 'Enter' }
export const DEFAULT_SETTINGS: Settings = { scanSpeedMs: 1000, switchKey: ' ' };
export const SPEED_STEP_MS = 200;
export const MIN_SPEED_MS = 600;
export const MAX_SPEED_MS = 3000;
const STORAGE_KEY = 'nevertrapped.talk-board.settings.v1';

export function clampSpeedToStep(ms: number): number {
  const stepped = Math.round(ms / SPEED_STEP_MS) * SPEED_STEP_MS;
  return Math.min(MAX_SPEED_MS, Math.max(MIN_SPEED_MS, stepped));
}

export function loadSettings(storage: Pick<Storage, 'getItem'> = localStorage): Settings {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    const speed = typeof parsed.scanSpeedMs === 'number' && Number.isFinite(parsed.scanSpeedMs)
      ? clampSpeedToStep(parsed.scanSpeedMs)
      : DEFAULT_SETTINGS.scanSpeedMs;
    const key = parsed.switchKey === ' ' || parsed.switchKey === 'Enter'
      ? parsed.switchKey
      : DEFAULT_SETTINGS.switchKey;
    return { scanSpeedMs: speed, switchKey: key };
  } catch {
    return DEFAULT_SETTINGS; // Requirement 6.6: unreadable storage keeps the visit working
  }
}

export function saveSettings(settings: Settings, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings)); // never a pause value (Requirement 6.7)
  } catch {
    /* keep working for the current visit */
  }
}
```

Only `scanSpeedMs` and `switchKey` are ever written; there is no pause key in
`Settings`, so Requirement 6.7 ("the Settings_Store SHALL hold no pause
value") holds by construction, not by filtering.

`AppState` (React state in `App.tsx`) holds: `screen`, `phrases` (string[];
the Sentence is `formatSentence(phrases)`), `caption` (`{ text, soundNote }` |
null), `settings` (`Settings`),
`pausedByUser` (boolean), and `lastSpoken` (string, mirrored into a ref for
the page hook's synchronous `getLastSpoken`).

### Settings store persistence wiring

On every confirmed change to `scanSpeedMs` or `switchKey`, `App.tsx` calls
`saveSettings(nextSettings)` (Requirement 6.1) and applies the value to the
live engine: `engine.setScanSpeed(ms)` for speed (Requirement 5.6), and the
engine-recreation step described above for `switchKey` (Requirement 5.10). On
load, `loadSettings()` runs once before the first `ScanEngine` is
constructed, so the very first engine already has the restored
`scanSpeedMs`/`switchKey` (Requirement 6.2, 6.3). The engine still always
starts `Paused` regardless of any restored value (Requirement 6.7) because
`ScanEngine.start()` unconditionally sets `state = 'Paused'` — there is no
"restore pause" path to wire up, by construction.

### Theming CSS

`theme.css` defines CSS custom properties consumed by every component, split
into light and dark blocks selected with `prefers-color-scheme` (Requirement
8.6, 8.7):

```css
:root {
  --font-size-base: 28px;      /* Requirement 8.1 */
  --caption-font-size: 44px;   /* Requirement 4.2, ≥ 40px */
  --item-min-size: 64px;       /* Requirement 8.2 */
  --highlight-outline: 6px;    /* matches scan-core's a11y.ts OUTLINE_PX */
}

@media (prefers-color-scheme: light) {
  :root {
    --color-bg: #ffffff;
    --color-text: #0b0b0c;     /* ≥ 7:1 on --color-bg (Requirement 8.3) */
    --color-highlight-bg: #0b3d91; /* ≥ 3:1 against --color-bg (Requirement 8.5) */
  }
}

@media (prefers-color-scheme: dark) {
  :root {
    --color-bg: #0b0b0c;
    --color-text: #ffffff;
    --color-highlight-bg: #8ab4ff;
  }
}

html, body, #root { max-width: 100%; overflow-x: hidden; } /* Requirement 8.9, 8.10 */
button, [data-scan-id] { min-width: var(--item-min-size); min-height: var(--item-min-size); }
```

Talk Board does not draw its own highlight: `scan-core`'s `A11yManager`
(`a11y.ts`) owns the overlay, picks black or white for the outline via
`pickOutlineColor`/`contrastRatio` against the item's effective background,
and guarantees ≥6px outline width and ≥3:1 contrast against the surrounding
background by construction (`MIN_OUTLINE_PX`/`MIN_CONTRAST` exported from
`a11y.ts`). Talk Board's job is only to keep `--color-bg`/`--color-text` at
≥7:1 for its own text (Requirement 8.3), which doesn't interact with the
engine's outline logic.

No CSS rule in `theme.css` uses `:hover` to reveal or enable a control
(Requirement 8.11); all controls are visible and enabled in the normal
layout flow.

## Journeys

Five journey files under `apps/talk-board/journeys/`, matching the format in
`packages/journeys/README.md` and validated by `journeySchema.ts`:

```json
// journeys/say-i-am-thirsty.json
{
  "name": "Say I am thirsty",
  "app": "talk-board",
  "maxPresses": 12,
  "steps": [
    { "select": "I am thirsty" },
    { "select": "Speak" },
    { "expect": { "spoken": "I am thirsty" } }
  ]
}
```

```json
// journeys/say-i-need-help.json
{
  "name": "Say I need help",
  "app": "talk-board",
  "maxPresses": 12,
  "steps": [
    { "select": "I need help" },
    { "select": "Speak" },
    { "expect": { "spoken": "I need help" } }
  ]
}
```

```json
// journeys/change-scan-speed-and-return-home.json
{
  "name": "Change scan speed and return home",
  "app": "talk-board",
  "maxPresses": 12,
  "steps": [
    { "select": "Settings" },
    { "select": "Slower" },
    { "expect": { "text": "1.2 seconds" } },
    { "select": "Home" },
    { "expect": { "testId": "sentence" } }
  ]
}
```

```json
// journeys/build-and-clear-a-sentence.json
{
  "name": "Build and clear a sentence",
  "app": "talk-board",
  "maxPresses": 12,
  "steps": [
    { "select": "I am thirsty" },
    { "select": "I am hungry" },
    { "expect": { "text": "I am thirsty I am hungry" } },
    { "select": "Clear" },
    { "expect": { "text": "Your sentence will show here" } }
  ]
}
```

```json
// journeys/undo-the-last-phrase.json
{
  "name": "Undo the last phrase",
  "app": "talk-board",
  "maxPresses": 12,
  "steps": [
    { "select": "I am thirsty" },
    { "select": "I am hungry" },
    { "select": "Undo" },
    { "select": "Speak" },
    { "expect": { "spoken": "I am thirsty" } }
  ]
}
```

Each `maxPresses: 12` matches the Press_Budget (Requirement 11.4, 11.10); `app`
is `"talk-board"` in every file (Requirement 11.5). The runner's `select` steps
match only Scan_Items, by stable id, local id after the group prefix, or label
(`resolveTarget.ts`). A group name such as "Needs" is not an item, so the first
two journeys no longer start with a `select` of the group; the runner enters
the right group itself. Items resolve by their visible labels ("I am
thirsty", "Undo", "Speak") without needing stable ids.

**Press count per journey** (the runner counts only presses; waiting for the
highlight costs time, not presses). Costs: the start press 1; a phrase or action
in a group 2 (one press enters the group, one activates the item, when the
target's group is highlighted at group level); no step needs "Back" because
every activation returns to group level (phrases and Clear: `needs`; Undo,
Speak, Slower, Home: same group).

| Journey | Presses | Total | Within 12 |
|---|---|---|---|
| Say I am thirsty | start 1 + I am thirsty 2 + Speak 2 | 5 | yes |
| Say I need help | start 1 + I need help 2 + Speak 2 | 5 | yes |
| Change scan speed and return home | start 1 + Settings 2 + Slower 2 + Home 2 | 7 | yes |
| Build and clear a sentence | start 1 + I am thirsty 2 + I am hungry 2 + Clear 2 | 7 | yes |
| Undo the last phrase | start 1 + I am thirsty 2 + I am hungry 2 + Undo 2 + Speak 2 | 9 | yes |

All five fit in 12 with room to spare, so `maxPresses: 12` stays the Press_Budget
for every journey and no journey needs a higher value. The two new journeys
use "I am thirsty" and "I am hungry", the first two items of the first group,
so the extra scan wait is short. The "Build and clear" journey also expects the
joined text "I am thirsty I am hungry" before it selects Clear, so the final
placeholder check cannot pass by accident. The start press is the runner's own
Resume_Press: it only resumes (point 1 above) and the `resume` event moves the
app from Start to Home.
`npm run journeys -- --app talk-board` (root script, delegating to
`packages/journeys/src/cli/index.ts`) builds against `apps/talk-board/dist`
via `vite preview` (Requirement 11.6); the last journey ends on the
Home_Screen, confirmed by the visible `sentence` test id reappearing
(Requirement 11.7 — Settings_Screen has no element with that test id, so its
presence after selecting Home is itself evidence of the navigation).

## Root workspace wiring

No changes to the root `package.json` are required beyond the package
existing under `apps/`:

```json
{
  "name": "nevertrapped",
  "private": true,
  "workspaces": ["packages/*", "apps/*"],
  "scripts": {
    "test": "npm test --workspaces --if-present -- --run",
    "journeys": "tsx packages/journeys/src/cli/index.ts"
  }
}
```

`apps/talk-board/package.json`:

```json
{
  "name": "@nevertrapped/talk-board",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest"
  },
  "dependencies": {
    "@nevertrapped/scan-core": "*",
    "@nevertrapped/journeys": "*",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.0",
    "vite": "^5.4.0",
    "vitest": "^2.1.0",
    "@testing-library/react": "^16.0.0",
    "@testing-library/jest-dom": "^6.5.0",
    "jsdom": "^25.0.0",
    "fast-check": "^3.23.0",
    "typescript": "^5.6.0"
  }
}
```

Adding this package makes `npm test` (root) and `npm run journeys` (root)
pick it up automatically: `npm test --workspaces --if-present` runs
`apps/talk-board`'s own `test` script alongside `scan-core`'s and
`journeys`'s (Requirement 12.6, 12.7 — the existing workspaces are untouched,
so their tests keep passing independent of anything Talk Board does); the
journeys CLI discovers `apps/talk-board/journeys/` the same way it discovers
any other app's journeys folder (`selectApps.ts` + its `--apps-dir`
scanning), needing no special-casing for Talk Board.

## Error handling

| Failure | Where caught | Behavior |
|---|---|---|
| `localStorage.getItem`/`setItem` throws or is unavailable | `settingsStore.ts` `try/catch` | Falls back to in-memory defaults/current values; the visit keeps working (Requirement 6.6) |
| Stored settings JSON is malformed or has the wrong shape | `loadSettings` `try/catch` + per-field validation | Whole parse failure → defaults; a single bad field → default for that field only, good fields kept (Requirement 6.4, 6.5) |
| `window.speechSynthesis` missing, or `.speak()`/construction throws | `speechService.speak` | Returns `{ ok: false }`; Caption still shows the Sentence plus the Sound_Note, `lastSpoken` is still recorded, engine keeps scanning (Requirement 4.6–4.8) |
| `engine.setTree(spec)` throws (should not happen with static screen data, but defensively) | `buildScanTree` itself keeps the previous tree installed; Talk Board's `setTree` call site is wrapped in `try { … } catch { /* keep current screen */ }` | Previous screen remains scannable, no app crash (Requirement 7.9) |
| User double-activates Speak while already speaking | `speechService.speak` calls `synth.cancel()` before `synth.speak()` every time | Old utterance is cancelled, new one starts from the beginning (Requirement 4.5) |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Appending a phrase grows the sentence correctly

For any starting phrase list (including empty) and any Phrase text from the
four Phrase_Groups, `formatSentence(appendPhrase(list, phrase))` equals
`phrase` when the list was empty, or `formatSentence(list) + ' ' + phrase`
otherwise, and the Sentence_Bar always renders exactly that value.

**Validates: Requirements 3.1, 3.2**

### Property 2: Clearing always empties the sentence and the caption

For any Sentence and Caption state reached by any sequence of phrase
selections and Speak actions, selecting the Clear_Action results in the
Sentence being `''` and the Caption being empty, and the Sentence_Bar then
shows the placeholder "Your sentence will show here".

**Validates: Requirements 3.4, 3.5**

### Property 3: Selecting a phrase always returns the Highlight to the first group

For any Home_Screen state (any Sentence, any Caption, any currently
highlighted group or item) and any Phrase selected from any Phrase_Group, the
Scan_Engine's focus immediately after the selection settles on the first
Scan_Group of the Home_Screen (`needs`), and scanning continues without
visibly pausing.

**Validates: Requirements 2.7, 2.8, 3.3**

### Property 4: Speak never changes the sentence shown in the bar

For any non-empty Sentence and any number of times the Speak_Action is
selected in a row, the text shown in the Sentence_Bar after each Speak is
identical to the text shown immediately before it, and remains so until
Clear is selected.

**Validates: Requirements 3.8, 4.10**

### Property 5: Speaking a non-empty sentence records it and shows it, with or without a voice

For any non-empty Sentence, selecting Speak_Action results in exactly that
Sentence becoming Last_Spoken; when a voice is available, the Speech_Service
receives that Sentence as one utterance and the Caption shows it at the
configured Caption size; when no voice is available or the Speech_Service
raises an error, the Caption shows that Sentence together with the
Sound_Note, and the Scan_Engine's state is unaffected (still scanning if it
was scanning before).

**Validates: Requirements 4.1, 4.2, 4.3, 4.6, 4.7, 4.8**

### Property 6: The displayed scan speed always matches the stored value, in the fixed format

For any Scan_Speed value reachable by repeated Slower/Faster presses from the
default (i.e. any multiple of 0.2 s in [0.6, 3.0]), the Settings_Screen shows
that value formatted to exactly one decimal place followed by " seconds".

**Validates: Requirements 5.3**

### Property 7: Slower and Faster move by one step and clamp at the bounds

For any starting Scan_Speed in [0.6, 3.0] (step 0.2), selecting "Slower"
results in `min(start + 0.2, 3.0)`, showing "This is the slowest speed" only
when the result stays at 3.0 because the start was already 3.0; selecting
"Faster" results in `max(start - 0.2, 0.6)`, showing "This is the fastest
speed" only when the result stays at 0.6 because the start was already 0.6.
In every case the Scan_Engine's configured scan speed and the displayed
value both equal the result.

**Validates: Requirements 5.4, 5.5, 5.6, 5.7, 5.8**

### Property 8: Choosing a Switch_Key makes it the only accepted key

For any of the two Switch_Key choices ("Space", "Enter"), after selecting it,
a press of that key is accepted by the Scan_Engine and a press of the other
choice's key is not.

**Validates: Requirements 5.10**

### Property 9: Changing scan speed or switch key round-trips through the Settings_Store

For any sequence of Scan_Speed and Switch_Key changes, after each change the
Settings_Store holds exactly that new value, and loading Talk Board fresh
with that stored value applies the same Scan_Speed and Switch_Key to a new
Scan_Engine.

**Validates: Requirements 6.1, 6.2**

### Property 10: Loading with an out-of-range or invalid stored value falls back correctly, and never restores a pause

For any value written directly into the Settings_Store under the Scan_Speed
key — including numbers outside [0.6, 3.0], non-multiples of 0.2, and
non-numeric values — loading Talk Board applies the nearest valid multiple of
0.2 in [0.6, 3.0] (or the 1.0 s default for non-numeric values). For any value
written under the Switch_Key key that is not "Space" or "Enter", loading Talk
Board applies the default Switch_Key ("Space"). In every case the
Scan_Engine starts Paused and the Settings_Store ends up holding no pause
value.

**Validates: Requirements 6.3, 6.4, 6.5, 6.7**

### Property 11: Every Scan_Item on every Talk Board screen is reachable within the press budget

For any screen Talk Board can show (Start_Screen, Home_Screen,
Settings_Screen) and any enabled Scan_Item on it, scan-core's `reachCost`
(group advances plus item advances plus the resume, enter and activate
presses, `groupIndex + itemIndex + 3`) is no more than 12, including the
Undo_Action (the worst case on Home is 11, at the Back item of `quick-replies`
and of `actions`), so `maxReachCost` of every screen's tree is at
most the Press_Budget, and every Scan_Group
on that screen has a visible Back_Item that returns to group-level scanning
on the same screen.

**Validates: Requirements 2.8, 7.1, 7.5**

### Property 12: Every non-home screen has a reachable Home item that returns to the Home_Screen

For any Talk Board screen other than the Start_Screen and the Home_Screen
(both are built with `isHome: true`), its first Scan_Group
contains an eligible Home_Item, and selecting it always results in the
Home_Screen being shown.

**Validates: Requirements 7.2, 7.4**

### Property 13: Every rendered Scan_Item meets the minimum size and carries a correct stable id

For any Scan_Item rendered on any Talk Board screen, its element's computed
width and height are each at least 64 px, and its `data-scan-id` attribute
equals exactly `${groupId}/${itemId}` for the group and item that placed it
in the Scan_Tree, with its visible label text equal to its accessible name.

**Validates: Requirements 8.2, 10.3, 10.4**

### Property 14: Theme text and highlight colors meet the required contrast in both palettes

For either operating-system theme (light or dark), every text/background
color pair used by Talk Board's own styling has a contrast ratio of at least
7:1, and the Scan_Engine's chosen highlight outline color has a contrast
ratio of at least 3:1 against the background behind the highlighted element.

**Validates: Requirements 8.3, 8.5, 8.6, 8.7**

### Property 15: No screen scrolls horizontally at the supported viewport widths

For any Talk Board screen and any viewport width in [360, 1920] px, the
screen's content does not produce horizontal scrolling.

**Validates: Requirements 8.9, 8.10**

### Property 16: No developer or test vocabulary ever appears in rendered UI text

For any string Talk Board renders as visible text on any screen, it does not
contain any of the banned developer/test terms ("scan group", "ScanItem",
"ScanRoot", "invariant", "autopsy", "journey", "property-based").

**Validates: Requirements 8.12**

### Property 17: No sentence or phrase data is ever sent over the network

For any sequence of Phrase selections and Speak actions, including any
Sentence content, Talk Board makes no network request (fetch, XHR, or
WebSocket) carrying that content or otherwise.

**Validates: Requirements 9.5**

### Property 18: The page hook always reflects the live engine and the current Last_Spoken

For any sequence of screen navigations and Speak actions (including before
any phrase is spoken), `window.__neverTrapped.getFocusId()`,
`window.__neverTrapped.getTree()` and `window.__neverTrapped.getState()`
describe the currently active Scan_Engine instance, and
`window.__neverTrapped.getLastSpoken()` returns `''` until the first
successful or no-voice Speak and equals the most recently spoken Sentence
after that.

**Validates: Requirements 10.2, 10.6, 10.7**

### Property 19: Scan order is identical across every supported scan speed

For any Talk Board screen and any two Scan_Speed values in [0.6, 3.0], the
sequence of group ids and, within each group, item ids visited while
scanning that screen is identical regardless of which of the two speeds is
active.

**Validates: Requirements 5.14**

### Property 20: Undo removes only the last phrase and undoes an append

For any list of phrases and any Phrase, `undoPhrase(appendPhrase(list, phrase))`
equals `list`; and for any non-empty list, `undoPhrase(list)` equals `list`
without its last element, so `formatSentence` of the result is the Sentence
with only the last Phrase removed. Applying `undoPhrase` `n` times to a list of
length `n` gives the empty list, and the Sentence_Bar then shows the
placeholder.

**Validates: Requirements 3.9, 3.10**

### Property 21: Undo on an empty sentence changes nothing

For any Caption state and any `lastSpoken` value, selecting the Undo_Action while
the phrase list is empty leaves the phrase list empty, the Caption, `lastSpoken`
and the rendered Sentence_Bar text unchanged, and raises no error. For any
non-empty phrase list, selecting Undo leaves the Caption and `lastSpoken`
unchanged.

**Validates: Requirements 3.11, 3.12**

### Property 22: The chosen voice is English whenever one exists

For any list of voices, `pickVoice` returns a voice whose `lang`, lower-cased,
starts with "en" if the list holds at least one such voice, and returns the
first of them; otherwise it returns `undefined`. For any non-empty list that
the Speech_Service reads, whether at load or after `voiceschanged`, the state
is `ready`, never `none`.

**Validates: Requirements 4.11, 4.12, 4.13**

### Property 23: A Resume_Press selects nothing and restarts at a known position

For any Talk Board screen tree, after `setTree` and with the engine Paused, a
press produces exactly one `resume` event, no `activate` event and no `click` on
any element, and leaves the engine scanning at group level on the first
scannable group of that screen. For any tree and any number of presses while
the engine is Paused, the first press is the only one that resumes.

**Validates: Requirements 1.3, 5.13, 5.15, 7.10**

### Property 24: Each action leaves the highlight where the design says

For any Home_Screen state (any phrase list and Caption) and any starting
highlight, after the engine has finished the selection: choosing a Phrase or
the Clear_Action leaves the highlight on the `needs` group at group level and the
engine scanning; choosing the Undo_Action or the Speak_Action leaves the highlight on
the `actions` group at group level and the engine scanning.

**Validates: Requirements 3.3, 3.14, 3.15**

## Testing Strategy

**Unit tests** (Vitest + Testing Library), one file per pure module, cover
specific examples and edge cases that are not meaningfully generalized by a
property:

- Start_Screen shows "Press SPACE to start" and starts Paused; pressing on it
  shows the Home_Screen (Requirement 1.1–1.3).
- Switch_Area, one test per screen (Start, Home, Settings): it is rendered, it
  is not in the scan tree and has no `data-scan-id`, one `pointerdown` makes
  exactly one `engine.press()` call (and the follow-up click makes none), the
  same press moves the engine the same way a Space key press does, and the
  bar's CSS gives it at least 20 percent of the viewport height (50 percent on
  Start) with full width; the Content_Area is vertically scrollable and has no
  horizontal overflow at 360 px and 1920 px (Requirement 1.4, 1.5, 1.8–1.13,
  12.8).
- Undo: one undo removes only the last phrase; repeated undo walks back to the
  empty placeholder; undo on an empty Sentence does nothing (no error, Caption
  and Last_Spoken as before); Undo stays visible and selectable while empty
  (Requirement 3.9–3.13, 12.9).
- Speech voices: voices arriving late, voices never arriving, an empty event
  list, voices arriving after the wait (Requirement 4.6, 4.11–4.15, 12.10).
- Resume_Press on the real engine: first press only resumes, the highlight
  restarts on the first group, after "Pause scanning" and after the engine's
  Pause item (Requirement 5.13, 5.15, 12.11).
- Fixed phrase lists and order render exactly as specified, per group
  (Requirement 2.1–2.4, 2.6).
- Empty-sentence Speak shows "Choose a phrase first" and speaks nothing
  (Requirement 3.7); Speak_Action stays visible/selectable while empty
  (Requirement 3.6).
- Re-pressing Speak while speech is in progress cancels and restarts speech
  (Requirement 4.5); Speak_Action stays visible and enabled regardless of
  voice availability (Requirement 4.9).
- Settings_Screen shows the Slower/Faster/Pause scanning items and the
  Switch_Key choices with the current choice marked by text
  (Requirement 5.2, 5.9, 5.11); selecting "Pause scanning" shows "Scanning is
  paused. Press to start again." and a press resumes it (Requirement 5.12,
  5.13).
- Empty Settings_Store yields Scan_Speed 1.0 s and Switch_Key Space
  (Requirement 6.3); unreadable/unwritable `localStorage` keeps the app
  working for the visit (Requirement 6.6).
- Caption is rendered as plain text, never via `openDialog` (Requirement 7.8).
- The about line reads "communication aid prototype" and contains no
  medical/legal/certification claim text (Requirement 8.13, 8.14).
- `window.__neverTrapped` exists immediately after `engine.start()` with a
  `getLastSpoken` function attached (Requirement 10.1, 10.2); Sentence_Bar and
  Caption carry `data-testid="sentence"` / `"caption"` (Requirement 10.5).
- All five journey files parse under `journeySchema.ts`'s `validateJourney`,
  each with `app: "talk-board"` and `maxPresses <= 12` (Requirement 11.1,
  11.2, 11.3, 11.4, 11.5, 11.8, 11.9, 11.10).

**Property tests** (Vitest + fast-check, ≥100 runs each), implementing
Properties 1–24 above over generated sentences, phrase sequences, speed
values, stored settings content, viewport widths, and screen/navigation
sequences. Each test is tagged:

**Feature: talk-board, Property {n}: {property text}**

**Integration/end-to-end tests**:

- `npm run journeys -- --app talk-board` against a real `apps/talk-board/dist`
  build, asserting all five journeys pass within their `maxPresses`
  (Requirement 11.6, 11.7). This is run by the pre-commit Kiro hook described
  in `docs/DESIGN.md` §5, not by Vitest.
- `npm test` at the repo root continues to pass for `scan-core` and
  `journeys` unchanged after Talk Board is added (Requirement 12.7); this is
  verified by running the root test script, not by a Talk-Board-specific
  test file.
