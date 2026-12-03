import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';

type Result = import('../../src/ghost/ghostUser').GhostRunResult;
let nextResult: Result;
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => Promise.resolve(nextResult) };
});

import { App } from '../../src/App';
import { MONSTERS } from '../../src/monsters';
import type { VariantKind } from '../../src/monsters/types';

/*
 * jsdom has no layout engine, so a rendered height cannot be measured here.
 * This test checks the stylesheet instead: every Scan_Item must match a rule
 * that sets min-height (after resolving CSS variables) to at least 64px, and
 * no rule that matches it may set height, min-height or max-height below 64px.
 * Inline styles on the items are checked the same way.
 */

const MIN_PX = 64;
const SRC = resolve(__dirname, '../../src');

interface Rule {
  selectors: string[];
  decls: Map<string, string>;
  /** Enclosing at-rule prelude, or '' for a top-level rule. */
  context: string;
}

function parseCss(text: string): Rule[] {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const walk = (src: string, context: string): void => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i);
      if (open < 0) break;
      const prelude = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === '{') depth++;
        else if (src[j] === '}') depth--;
        j++;
      }
      const body = src.slice(open + 1, j - 1);
      if (prelude.startsWith('@')) {
        walk(body, prelude);
      } else {
        const decls = new Map<string, string>();
        for (const part of body.split(';')) {
          const k = part.indexOf(':');
          if (k < 0) continue;
          decls.set(part.slice(0, k).trim().toLowerCase(), part.slice(k + 1).replace(/!important/i, '').trim());
        }
        rules.push({ selectors: prelude.split(',').map((s) => s.trim()), decls, context });
      }
      i = j;
    }
  };
  walk(css, '');
  return rules;
}

const rules = [...parseCss(readFileSync(resolve(SRC, 'theme.css'), 'utf8')), ...parseCss(readFileSync(resolve(SRC, 'cards.css'), 'utf8'))];

const vars = new Map<string, string>();
for (const r of rules) {
  if (r.selectors.includes(':root')) for (const [k, v] of r.decls) if (k.startsWith('--')) vars.set(k, v);
}

/** Resolves var() references. Returns pixels, 'auto'/'none' as null, or NaN when it cannot be resolved to px. */
function toPx(value: string): number | null {
  let v = value.trim();
  for (let n = 0; n < 10 && /var\(/.test(v); n++) {
    v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g, (_m, name: string) => vars.get(name) ?? 'unresolved');
  }
  if (v === 'auto' || v === 'none' || v === 'initial' || v === 'unset') return null;
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(v);
  return m ? Number(m[1]) : Number.NaN;
}

function matchingRules(el: Element): Rule[] {
  return rules.filter((r) =>
    r.selectors.some((s) => {
      if (s.includes('::') || s === ':root') return false;
      try {
        return el.matches(s);
      } catch {
        return false;
      }
    }),
  );
}

/** Returns a list of problems for one Scan_Item. Empty means it meets the minimum size. */
function sizeProblems(el: HTMLElement): string[] {
  const name = `${el.tagName.toLowerCase()}.${el.className}[${el.textContent?.trim().slice(0, 20)}]`;
  const problems: string[] = [];
  const matched = matchingRules(el);
  let guaranteed = false;
  for (const r of matched) {
    for (const prop of ['height', 'min-height', 'max-height', 'block-size', 'min-block-size', 'max-block-size']) {
      const raw = r.decls.get(prop);
      if (raw === undefined) continue;
      const px = toPx(raw);
      if (px === null) continue;
      if (Number.isNaN(px) || px < MIN_PX) problems.push(`${name}: ${prop}: ${raw} in "${r.selectors.join(', ')}" is below ${MIN_PX}px`);
      else if (prop === 'min-height' && r.context === '') guaranteed = true;
    }
    const shorthand = r.decls.get('all');
    if (shorthand !== undefined) problems.push(`${name}: "all: ${shorthand}" may reset the size`);
  }
  if (!guaranteed) problems.push(`${name}: no unconditional rule sets min-height >= ${MIN_PX}px`);
  for (const prop of ['height', 'min-height', 'max-height']) {
    const raw = el.style.getPropertyValue(prop);
    if (raw && toPx(raw) !== null && !(toPx(raw)! >= MIN_PX)) problems.push(`${name}: inline ${prop}: ${raw}`);
  }
  return problems;
}

/** Every Scan_Item: elements with data-scan-id plus every element styled as one. */
function scanItems(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-scan-id], .scan-item'));
}

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

// The 9 Task_Copy variants: broken and fixed for each of the 4 Monsters, plus the control.
const VARIANTS: Array<[string, VariantKind]> = [];
for (const m of MONSTERS) {
  if (m.id === 'no-monster') VARIANTS.push([m.id, 'control']);
  else VARIANTS.push([m.id, 'broken'], [m.id, 'fixed']);
}

const PHASES = ['picking', 'trapped', 'escaped'] as const;
const REASONS = ['not in any scan group', 'hidden or disabled', 'focus lost / no route back', 'press budget exceeded'] as const;

function resultFor(phase: (typeof PHASES)[number]): Result {
  if (phase === 'escaped') return { outcome: 'escaped', pressesUsed: 4, pressBudget: 12 };
  return {
    outcome: 'trapped',
    pressesUsed: 12,
    pressBudget: 12,
    autopsy: buildAutopsy({
      journeyName: 'Say I am thirsty',
      app: 'monster-lab',
      stepIndex: 0,
      step: { select: 'I am thirsty' },
      selectFailure: { target: 'I am thirsty', reason: REASONS[1], pressesUsed: 12, pressBudget: 12 },
    }),
  };
}

describe('Feature: monster-lab, Property 21: Every Scan_Item meets the minimum size', () => {
  it('the stylesheet defines the minimum size as at least 64px', () => {
    expect(toPx(vars.get('--item-min-size') ?? '')).toBeGreaterThanOrEqual(MIN_PX);
  });

  /** Validates: Requirements 11.3 */
  it('every Scan_Item in every Task_Copy variant (incl. dialog OK/Back and More) has min-height >= 64px', () => {
    fc.assert(
      fc.property(fc.constantFrom(...VARIANTS), ([id, kind]) => {
        const build = MONSTERS.find((m) => m.id === id)!.buildVariant(kind);
        const items = scanItems(build.container);
        expect(items.length).toBeGreaterThan(0);
        const problems = items.flatMap(sizeProblems);
        expect(problems).toEqual([]);
        // The popup's dialog items and the list's More item are part of the checked set.
        if (id === 'surprise-popup') {
          const labels = items.map((e) => e.textContent);
          expect(labels).toContain('OK');
          if (kind === 'fixed') expect(labels).toContain('Back');
        }
        if (id === 'endless-list' && kind === 'broken') expect(items.map((e) => e.textContent)).toContain('More');
      }),
      { numRuns: 100 },
    );
  });

  /** Validates: Requirements 11.3 */
  it('every Scan_Item on every Lab screen (card chosen, trapped, escaped) has min-height >= 64px', async () => {
    const ids = MONSTERS.map((m) => m.id);
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...ids), fc.constantFrom(...PHASES), async (id, phase) => {
        cleanup();
        delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
        document.body.innerHTML = '';
        nextResult = resultFor(phase);
        const { container } = render(<App />);
        expect(scanItems(container).flatMap(sizeProblems)).toEqual([]);
        fireEvent.click(container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!);
        if (phase !== 'picking') {
          fireEvent.click(screen.getByText('Release the ghost user'));
          await waitFor(() => expect(container.querySelector('.result-card')).not.toBeNull());
        }
        const items = scanItems(container);
        expect(items.length).toBeGreaterThan(0);
        expect(items.flatMap(sizeProblems)).toEqual([]);
        // Every button on screen is a Scan_Item with the size rule.
        for (const b of Array.from(container.querySelectorAll('button'))) expect(b.classList.contains('scan-item')).toBe(true);
        cleanup();
      }),
      { numRuns: 100 },
    );
  }, 120_000);

  it('detects a rule that shrinks a scan item (checker self-test)', () => {
    const el = document.createElement('button');
    el.className = 'scan-item';
    el.style.maxHeight = '40px';
    expect(sizeProblems(el).length).toBeGreaterThan(0);
  });
});
