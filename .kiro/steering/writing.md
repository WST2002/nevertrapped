---
inclusion: always
---

# Writing for the UI

All user-facing text is written for the person pressing the switch, not for the
engineer who built it.

## Plain English
- Short sentences. One idea per line where possible.
- Everyday words. No jargon in the UI — never use "scan group", "ScanItem",
  "ScanRoot", or "invariant" in text the user sees.
- No developer or test vocabulary reaches the screen (e.g. "autopsy", "journey",
  "property-based"). Those are internal names only.
- Spell out what the button does, e.g. "Back to home", not "Exit ScanGroup".

## Readable size
- Large type and large tap/scan targets by default.
- Enough spacing that the highlight is unambiguous.

## Contrast and state
- High contrast between text, background, and the scan highlight.
- The highlighted item is obvious from across the room: thick, high-contrast
  outline. No state is conveyed by color alone.
- No hover-only actions. Everything reachable by the switch is reachable by
  sight.

## Tone
- Calm, direct, kind. Never clinical. Never alarming.
- Short verbs for actions: "Speak", "Call", "Back", "Home".

## What we never write in the UI
- No medical, legal, or certification claims (see `product.md`).
- No "AI" or "robot" language aimed at the user; the ghost user is a demo concept,
  not something the end user is told about.
