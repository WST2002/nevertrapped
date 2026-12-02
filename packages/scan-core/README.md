# @nevertrapped/scan-core

The one-switch scanning engine for NeverTrapped, a communication aid prototype.

A highlight moves over the screen. The person presses one key (Space by
default) when it reaches what they want. The engine moves group by group, then
item by item, and activates the chosen control with a single click.

scan-core is plain TypeScript. It has no UI-framework dependency, so it works
with React, other libraries, or no library at all.

## Use

```ts
import { ScanEngine } from '@nevertrapped/scan-core';

const engine = new ScanEngine({ scanSpeedMs: 1000 });
engine.setTree({
  screenId: 'home',
  isHome: true,
  groups: [
    { id: 'main', element: groupEl, items: [{ id: 'hello', element: helloButton }] },
  ],
});
engine.start();
// Later, when the screen goes away:
engine.destroy();
```

`start()` listens for the switch key, shows the highlight, moves keyboard
focus, and announces choices through a polite screen reader message.
`destroy()` removes all of it.

## Rules for the app

- **Minimum item size: 44 × 44 px.** Every ScanItem must be at least this big.
  The package exports `MIN_ITEM_SIZE` (44) so apps and tests can check it. The
  engine does not resize your controls.
- **Group size is up to the app.** A group can be any size. Only its items must
  meet the minimum.
- Every group gets a Back item from the engine. Every screen that is not the
  home screen must have a Home item in its first group.
- Every screen gets a Pause item in its first group.
- Hidden, disabled, inert, or detached controls are never highlighted or
  chosen.

## Scan speed

Scan speed is 600 ms to 3000 ms. Values outside that range are clamped. Change
it any time with `setScanSpeed(ms)`. Speed never changes the scan order.

## Tests

```
npm test --workspace packages/scan-core -- --run
```
