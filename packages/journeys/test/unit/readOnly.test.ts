import { describe, expect, it } from 'vitest';
import { createDriver } from '../../src/runner/driver';
import { eventsSinceJs, findOnPageJs, HAS_HOOK_JS, MODAL_DIALOG_JS, PAGE_STATE_JS, READ_VIEW_JS, setScanSpeedJs } from '../../src/runner/pageScripts';

const scripts = [READ_VIEW_JS, HAS_HOOK_JS, PAGE_STATE_JS, MODAL_DIALOG_JS, eventsSinceJs(3), findOnPageJs('Help'), setScanSpeedJs(600)];

describe('the runner only reads the page', () => {
  it('in-page scripts never click, focus, type, dispatch or change the DOM', () => {
    const forbidden = [/\.click\(/, /\.focus\(/, /dispatchEvent/, /\.value\s*=/, /innerHTML/, /setAttribute/, /\.remove\(/, /\.append/, /insertBefore/, /\.press\(/, /textContent\s*=/];
    for (const s of scripts) for (const f of forbidden) expect(s).not.toMatch(f);
  });

  it('a query with quotes is passed as data, not code', () => {
    const s = findOnPageJs('"); alert(1); ("');
    expect(s).toContain(JSON.stringify('"); alert(1); ("'));
  });

  it('the driver uses only evaluate and the keyboard', async () => {
    const used: string[] = [];
    const trap = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === 'keyboard') return { down: async () => void used.push('down'), up: async () => void used.push('up') };
          throw new Error(`page.${String(prop)} must not be used`);
        },
      },
    );
    const d = createDriver({
      evaluate: async () => {
        used.push('evaluate');
        return null;
      },
      page: trap as never,
      clock: { wait: async () => {}, now: () => 0 },
      counter: { used: 0, budget: 5 },
    });
    await d.read();
    await d.pageState();
    await d.lookup('x');
    await d.eventsSince(0);
    await d.modalDialog();
    await d.press();
    expect(used).toEqual(['evaluate', 'evaluate', 'evaluate', 'evaluate', 'evaluate', 'down', 'up']);
  });
});