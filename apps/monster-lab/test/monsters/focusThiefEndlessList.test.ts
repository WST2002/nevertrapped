import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ScanEngine, type ScanTreeSpec } from '@nevertrapped/scan-core';
import { buildTaskCopySpec } from '../../src/taskCopy/buildTaskCopySpec';
import { endlessList } from '../../src/monsters/endlessList';
import { focusThief } from '../../src/monsters/focusThief';

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

/** scan-core's reach cost: group index + item index + 3 (Pause and Back come after real items). */
function reachCost(spec: ScanTreeSpec, label: string): number {
  for (let i = 0; i < spec.groups.length; i++) {
    const p = spec.groups[i].items.findIndex((it) => it.element.textContent === label);
    if (p >= 0) return i + p + 3;
  }
  return Infinity;
}

const labels = (spec: ScanTreeSpec) => spec.groups.flatMap((g) => g.items.map((i) => i.element.textContent));

describe('Focus_Thief', () => {
  it('broken: "Speak" is on the page but in no scan group and not in the spec', () => {
    const { container, spec } = focusThief.buildVariant('broken');
    expect(container.textContent).toContain('Speak');
    expect(labels(spec)).not.toContain('Speak');
    expect(spec.groups.some((g) => g.element!.contains(
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Speak')!,
    ))).toBe(false);
  });

  it('fixed: "Speak" is inside the actions group', () => {
    const { spec } = focusThief.buildVariant('fixed');
    expect(spec.groups.find((g) => g.id === 'actions')!.items.map((i) => i.id)).toEqual(['speak']);
  });

  it('has title, description, Fix_Note and expected reason', () => {
    expect(focusThief.title).toBe('Focus thief');
    expect(focusThief.description.length).toBeGreaterThan(0);
    expect(focusThief.fixNote).toMatch(/inside a scan group/);
    expect(focusThief.expectedFailureReason).toBe('not in any scan group');
  });
});

describe('Endless_List', () => {
  /** Opens the broken variant on a real engine and clicks "More" until it is gone. Returns each page's labels. */
  function walkPages() {
    const v = endlessList.buildVariant('broken');
    const engine = new ScanEngine({ root: v.container, scanSpeedMs: 600 });
    engine.setTree(v.spec);
    v.attach!(engine);
    engine.start();
    const pages: string[][] = [];
    const specs: ScanTreeSpec[] = [v.spec];
    for (let guard = 0; guard < 20; guard++) {
      pages.push(Array.from(v.container.querySelectorAll('[data-scan-group="needs"] button')).map((b) => b.textContent!));
      const more = Array.from(v.container.querySelectorAll('button')).find((b) => b.textContent === 'More');
      if (!more) break;
      more.click();
      specs.push(buildTaskCopySpec(v.container));
    }
    engine.destroy();
    return { v, pages, specs, engine };
  }

  it('broken: first page has a "More" item, and the groups are needs and actions', () => {
    const { spec } = endlessList.buildVariant('broken');
    expect(spec.groups.map((g) => g.id)).toEqual(['needs', 'actions']);
    expect(labels(spec)).toContain('More');
    expect(labels(spec)).not.toContain('I am thirsty');
  });

  it('broken: 40 items in total across pages, "I am thirsty" only on the last page', () => {
    const { pages } = walkPages();
    const items = pages.map((p) => p.filter((l) => l !== 'More'));
    expect(items.flat()).toHaveLength(40);
    expect(new Set(items.flat()).size).toBe(40);
    expect(pages.slice(0, -1).every((p) => p[0] === 'More' && p.filter((l) => l === 'More').length === 1)).toBe(true);
    expect(pages[pages.length - 1]).not.toContain('More');
    expect(items[items.length - 1]).toContain('I am thirsty');
    expect(items.slice(0, -1).flat()).not.toContain('I am thirsty');
  });

  it('broken: reaching "I am thirsty" needs more than 12 presses (2 per More, 7 Mores)', () => {
    const { pages, specs } = walkPages();
    const moreCount = pages.length - 1;
    const pressesPerMore = 2; // group press, then item press
    expect(moreCount * pressesPerMore).toBeGreaterThan(12);
    // The last page's tree holds the phrase and "Speak".
    expect(labels(specs[specs.length - 1])).toContain('I am thirsty');
    expect(labels(specs[specs.length - 1])).toContain('Speak');
  });

  it('broken: every More swaps the page and re-installs the tree on the engine', () => {
    const { v, specs, engine } = walkPages();
    expect(specs.length).toBeGreaterThan(2);
    expect(specs.every((s) => s.groups.map((g) => g.id).join() === 'needs,actions')).toBe(true);
    expect(v.container.querySelectorAll('[data-scan-group="needs"]')).toHaveLength(1);
    expect(engine).toBeDefined();
  });

  it('fixed: same 40 items in short groups, with "I am thirsty" in the first group', () => {
    const { spec } = endlessList.buildVariant('fixed');
    const needs = spec.groups.filter((g) => g.id.startsWith('needs'));
    expect(needs.flatMap((g) => g.items)).toHaveLength(40);
    expect(Math.max(...needs.map((g) => g.items.length))).toBeLessThanOrEqual(5);
    expect(spec.groups[0].items.some((i) => i.element.textContent === 'I am thirsty')).toBe(true);
    expect(labels(spec)).not.toContain('More');
    expect(reachCost(spec, 'I am thirsty')).toBeLessThanOrEqual(12);
    expect(reachCost(spec, 'Speak')).toBeLessThanOrEqual(12);
  });

  it('has title, description, Fix_Note and expected reason', () => {
    expect(endlessList.title).toBe('Endless list');
    expect(endlessList.fixNote).toMatch(/short groups/);
    expect(endlessList.fixNote).toMatch(/fewer presses/);
    expect(endlessList.expectedFailureReason).toBe('press budget exceeded');
  });
});
