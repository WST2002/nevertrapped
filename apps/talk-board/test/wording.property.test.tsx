/**
 * Property tests for wording, network use and scan order.
 * Each run drives the real app with fake timers, so the counts are modest.
 */
import { render } from '@testing-library/react';
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { App } from '../src/App';
import { PHRASE_GROUPS, slugify } from '../src/data/phrases';
import { goHome, selectByScanning } from './helpers';
import {
  CLAIM_TERMS,
  DEVELOPER_TERMS,
  collectScreenTexts,
  currentProbe,
  scanOrderAt,
  setupWordingLifecycle,
  stubNetwork,
} from './wordingKit';

setupWordingLifecycle();
const probe = { engine: () => currentProbe().engine() };

describe('wording and network properties', () => {
  // Feature: talk-board, Property 16: No developer or test vocabulary ever appears in rendered UI text
  // **Validates: Requirements 8.12, 8.13**
  it('Property 16: no banned word appears in any text of any screen', () => {
    const texts = Object.values(collectScreenTexts());
    const phrases = PHRASE_GROUPS.flatMap((g) => [g.label, ...g.phrases]);
    fc.assert(
      fc.property(
        fc.constantFrom(...texts, ...phrases),
        fc.constantFrom(...DEVELOPER_TERMS, ...CLAIM_TERMS),
        (text, term) => !term.test(text),
      ),
      { numRuns: 200 },
    );
  });

  // Feature: talk-board, Property 17: No sentence or phrase data is ever sent over the network
  // **Validates: Requirements 9.5**
  it('Property 17: choosing phrases and speaking never uses the network', () => {
    const net = stubNetwork();
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    const choices = PHRASE_GROUPS.flatMap((g) => g.phrases.map((text) => ({ group: g.id, id: slugify(text) })));
    fc.assert(
      fc.property(fc.constantFrom(...choices), fc.boolean(), (c, speak) => {
        selectByScanning(engine, c.group, c.id);
        if (speak) selectByScanning(engine, 'actions', 'speak');
        else selectByScanning(engine, 'actions', 'clear');
        return (
          net.fetchStub.mock.calls.length === 0 &&
          net.beacon.mock.calls.length === 0 &&
          net.xhr.mock.calls.length === 0 &&
          net.ws.mock.calls.length === 0 &&
          net.es.mock.calls.length === 0
        );
      }),
      { numRuns: 25 },
    );
  });

  // Feature: talk-board, Property 19: Scan order is identical across every supported scan speed
  // **Validates: Requirements 5.14**
  it('Property 19: scan order is the same at every speed step', () => {
    const base = scanOrderAt(1000);
    const cache = new Map<number, unknown>();
    const at = (ms: number) => {
      if (!cache.has(ms)) cache.set(ms, scanOrderAt(ms));
      return cache.get(ms);
    };
    const speeds = Array.from({ length: 13 }, (_, i) => 600 + i * 200);
    fc.assert(
      fc.property(fc.constantFrom(...speeds), (ms) => {
        expect(at(ms)).toEqual(base);
      }),
      { numRuns: 100 },
    );
  });
});
