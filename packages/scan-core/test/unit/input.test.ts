import { afterEach, describe, expect, it } from 'vitest';
import { PressHandler, type PressHandlerOptions } from '../../src/input';
import { createFakeScheduler } from '../helpers/fakeScheduler';

const handlers: PressHandler[] = [];

function setup(opts: Partial<PressHandlerOptions> = {}) {
  const scheduler = createFakeScheduler();
  let presses = 0;
  const handler = new PressHandler({ onPress: () => void presses++, scheduler, ...opts });
  handlers.push(handler);
  handler.attach();
  return { scheduler, handler, count: () => presses };
}

function key(
  type: 'keydown' | 'keyup',
  k: string,
  opts: { repeat?: boolean; target?: EventTarget } = {},
): KeyboardEvent {
  const e = new KeyboardEvent(type, { key: k, repeat: opts.repeat ?? false, bubbles: true, cancelable: true });
  (opts.target ?? document).dispatchEvent(e);
  return e;
}

const created: HTMLElement[] = [];
function add<T extends HTMLElement>(el: T): T {
  document.body.appendChild(el);
  created.push(el);
  return el;
}

afterEach(() => {
  handlers.splice(0).forEach((h) => h.detach());
  created.splice(0).forEach((el) => el.remove());
});

describe('PressHandler debounce', () => {
  it.each([
    { gap: 249, accepted: 1 },
    { gap: 250, accepted: 2 },
    { gap: 251, accepted: 2 },
  ])('second press after $gap ms (limit 250) gives $accepted accepted', ({ gap, accepted }) => {
    const { scheduler, count } = setup({ debounceMs: 250 });
    key('keydown', ' ');
    key('keyup', ' ');
    scheduler.advanceBy(gap);
    key('keydown', ' ');
    expect(count()).toBe(accepted);
  });

  it('uses 250 ms when debounceMs is not given', () => {
    const { scheduler, count } = setup();
    key('keydown', ' ');
    key('keyup', ' ');
    scheduler.advanceBy(249);
    key('keydown', ' ');
    key('keyup', ' ');
    scheduler.advanceBy(1);
    key('keydown', ' ');
    expect(count()).toBe(2);
  });

  it('accepts every press when debounceMs is 0', () => {
    const { count } = setup({ debounceMs: 0 });
    for (let i = 0; i < 3; i++) {
      key('keydown', ' ');
      key('keyup', ' ');
    }
    expect(count()).toBe(3);
  });

  it('measures debounce from the last accepted press, not a rejected one', () => {
    const { scheduler, count } = setup({ debounceMs: 250 });
    key('keydown', ' ');
    key('keyup', ' ');
    scheduler.advanceBy(200);
    key('keydown', ' '); // rejected
    key('keyup', ' ');
    scheduler.advanceBy(50); // 250 since the accepted press
    key('keydown', ' ');
    expect(count()).toBe(2);
  });
});

describe('PressHandler repeat and hold', () => {
  it('ignores auto-repeat keydowns', () => {
    const { scheduler, count } = setup({ debounceMs: 0 });
    key('keydown', ' ');
    scheduler.advanceBy(500);
    key('keydown', ' ', { repeat: true });
    key('keydown', ' ', { repeat: true });
    expect(count()).toBe(1);
  });

  it('ignores a held key until keyup, even without the repeat flag', () => {
    const { scheduler, count } = setup({ debounceMs: 0 });
    key('keydown', ' ');
    scheduler.advanceBy(2000);
    key('keydown', ' ');
    expect(count()).toBe(1);
    key('keyup', ' ');
    key('keydown', ' ');
    expect(count()).toBe(2);
  });

  it('resets held state on window blur', () => {
    const { scheduler, count } = setup({ debounceMs: 0 });
    key('keydown', ' ');
    window.dispatchEvent(new Event('blur'));
    scheduler.advanceBy(10);
    key('keydown', ' ');
    expect(count()).toBe(2);
  });
});

describe('PressHandler keys', () => {
  it('accepts Space by default and ignores other keys', () => {
    const { count } = setup({ debounceMs: 0 });
    key('keydown', 'a');
    key('keydown', 'Enter');
    expect(count()).toBe(0);
    key('keydown', ' ');
    expect(count()).toBe(1);
  });

  it('accepts one extra key as well as Space', () => {
    const { count } = setup({ debounceMs: 0, extraSwitchKeys: ['Enter'] });
    key('keydown', ' ');
    key('keyup', ' ');
    key('keydown', 'Enter');
    key('keyup', 'Enter');
    expect(count()).toBe(2);
  });

  it('ignores a second extra key', () => {
    const { count } = setup({ debounceMs: 0, extraSwitchKeys: ['Enter', 'x'] });
    const e = key('keydown', 'x');
    expect(count()).toBe(0);
    expect(e.defaultPrevented).toBe(false);
    key('keydown', 'Enter');
    expect(count()).toBe(1);
  });

  it('honours a custom switch key instead of Space', () => {
    const { count } = setup({ debounceMs: 0, switchKey: 'F2' });
    key('keydown', ' ');
    expect(count()).toBe(0);
    key('keydown', 'F2');
    expect(count()).toBe(1);
  });
});

describe('PressHandler preventDefault', () => {
  it('prevents default on keydown and keyup of the switch key', () => {
    setup({ debounceMs: 0 });
    expect(key('keydown', ' ').defaultPrevented).toBe(true);
    expect(key('keyup', ' ').defaultPrevented).toBe(true);
  });

  it('prevents default on rejected presses too (repeat)', () => {
    setup({ debounceMs: 0 });
    key('keydown', ' ');
    expect(key('keydown', ' ', { repeat: true }).defaultPrevented).toBe(true);
  });

  it('does not prevent default for non-switch keys', () => {
    setup({ debounceMs: 0 });
    expect(key('keydown', 'a').defaultPrevented).toBe(false);
  });

  it.each([
    ['input', () => document.createElement('input')],
    ['textarea', () => document.createElement('textarea')],
    [
      'contenteditable',
      () => {
        const d = document.createElement('div');
        d.setAttribute('contenteditable', 'true');
        return d;
      },
    ],
  ])('does not prevent default inside %s', (_name, make) => {
    setup({ debounceMs: 0 });
    const el = add(make());
    expect(key('keydown', ' ', { target: el }).defaultPrevented).toBe(false);
    expect(key('keyup', ' ', { target: el }).defaultPrevented).toBe(false);
  });

  it('still prevents default on a button', () => {
    setup({ debounceMs: 0 });
    const btn = add(document.createElement('button'));
    expect(key('keydown', ' ', { target: btn }).defaultPrevented).toBe(true);
  });
});

describe('PressHandler and native buttons', () => {
  it('gives a focused native button exactly one click per accepted press', () => {
    const btn = add(document.createElement('button'));
    let clicks = 0;
    btn.addEventListener('click', () => void clicks++);
    const scheduler = createFakeScheduler();
    const handler = new PressHandler({ onPress: () => btn.click(), scheduler, debounceMs: 250 });
    handler.attach();
    handlers.push(handler);
    btn.focus();

    const down = key('keydown', ' ', { target: btn });
    const up = key('keyup', ' ', { target: btn });
    expect(clicks).toBe(1);
    // Default prevented, so the browser cannot add its own click on keyup.
    expect(down.defaultPrevented).toBe(true);
    expect(up.defaultPrevented).toBe(true);

    // A rejected press (inside debounce) gives no click.
    scheduler.advanceBy(100);
    key('keydown', ' ', { target: btn });
    key('keyup', ' ', { target: btn });
    expect(clicks).toBe(1);

    scheduler.advanceBy(200);
    key('keydown', ' ', { target: btn });
    key('keyup', ' ', { target: btn });
    expect(clicks).toBe(2);
  });
});

describe('PressHandler attach and detach', () => {
  it('removes its listeners on detach', () => {
    const { handler, count } = setup({ debounceMs: 0 });
    handler.detach();
    const e = key('keydown', ' ');
    key('keyup', ' ');
    window.dispatchEvent(new Event('blur'));
    expect(count()).toBe(0);
    expect(e.defaultPrevented).toBe(false);
  });

  it('can be attached again after detach, and attach twice does not double count', () => {
    const { handler, count } = setup({ debounceMs: 0 });
    handler.attach();
    key('keydown', ' ');
    expect(count()).toBe(1);
    key('keyup', ' ');
    handler.detach();
    handler.attach();
    key('keydown', ' ');
    expect(count()).toBe(2);
    handler.detach();
  });

  it('listens on a custom target only', () => {
    const root = add(document.createElement('div'));
    const { count } = setup({ debounceMs: 0, target: root });
    key('keydown', ' ');
    expect(count()).toBe(0);
    key('keydown', ' ', { target: root });
    expect(count()).toBe(1);
  });
});
