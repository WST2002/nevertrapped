import { afterEach, describe, expect, it } from 'vitest';
import {
  BudgetExceededError,
  HomeMissingError,
  UnplaceableControlError,
  buildScanTree,
  isEligible,
  maxReachCost,
  reachCost,
  scannableGroups,
  type ScanGroupSpec,
  type ScanItem,
  type ScanItemSpec,
  type ScanTreeSpec,
} from '../../src/tree';

/** Make an element that jsdom treats as having a non-zero size. */
function sized<T extends HTMLElement>(el: T, w = 50, h = 50): T {
  el.getBoundingClientRect = () =>
    ({ width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON() {} }) as DOMRect;
  return el;
}

function btn(attach = true, parent: HTMLElement = document.body): HTMLButtonElement {
  const el = sized(document.createElement('button'));
  if (attach) parent.appendChild(el);
  return el;
}

function item(id: string, kind: 'action' | 'home' = 'action', el?: HTMLElement): ScanItemSpec {
  return { id, kind, element: el ?? btn() };
}

function group(id: string, items: ScanItemSpec[]): ScanGroupSpec {
  return { id, element: null, items };
}

function homeSpec(groups: ScanGroupSpec[]): ScanTreeSpec {
  return { screenId: 'home', isHome: true, groups };
}

function realItem(spec: ScanItemSpec) {
  const root = buildScanTree(homeSpec([group('g', [spec])]));
  return root.groups[0]!.items[0]!;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('tree structure', () => {
  it('builds one root with flat groups and stable ids', () => {
    const root = buildScanTree(
      homeSpec([group('a', [item('x'), item('y')]), group('b', [item('z')])]),
    );
    expect(root.groups).toHaveLength(2);
    expect(root.firstGroup).toBe(root.groups[0]);
    expect(root.groups[0]!.items.map((i) => i.id)).toEqual(['a/x', 'a/y', 'a/__pause', 'a/__back']);
    for (const g of root.groups) {
      for (const i of g.items) expect(i.group).toBe(g);
    }
  });

  it('places each control exactly once', () => {
    const root = buildScanTree(homeSpec([group('a', [item('x')]), group('b', [item('y')])]));
    const real = root.groups.flatMap((g) => g.items).filter((i) => i.element !== null);
    expect(real.map((i) => i.id)).toEqual(['a/x', 'b/y']);
    expect(new Set(real.map((i) => i.element)).size).toBe(2);
  });

  it('rejects the same element placed twice', () => {
    const el = btn();
    expect(() =>
      buildScanTree(homeSpec([group('a', [item('x', 'action', el), item('y', 'action', el)])])),
    ).toThrow(UnplaceableControlError);
  });

  it('puts Back last in every group and Back is always eligible', () => {
    const root = buildScanTree(
      homeSpec([group('a', [item('x')]), group('b', [item('y')]), group('c', [])]),
    );
    for (const g of root.groups) {
      const last = g.items[g.items.length - 1]!;
      expect(last.kind).toBe('back');
      expect(last).toBe(g.backItem);
      expect(last.element).toBeNull();
      expect(isEligible(last)).toBe(true);
    }
  });

  it('puts Pause just before Back in every group, on home and non-home screens', () => {
    const home = buildScanTree(homeSpec([group('a', [item('x')]), group('b', [item('y')])]));
    const other = buildScanTree({
      screenId: 'other',
      groups: [group('a', [item('h', 'home')]), group('b', [item('y')])],
    });
    for (const root of [home, other]) {
      for (const g of root.groups) {
        const kinds = g.items.map((i) => i.kind);
        expect(kinds.slice(-2)).toEqual(['pause', 'back']);
        expect(kinds.filter((k) => k === 'pause')).toHaveLength(1);
        expect(isEligible(g.items[g.items.length - 2]!)).toBe(true);
      }
    }
  });

  it('leaves Pause out of a later group only when it would push that group over the budget', () => {
    // a: x, Pause, Back => Back costs 5. b (i = 1): y, z, [Pause], Back.
    // With Pause b/Back costs 1 + 3 + 3 = 7; without it 6.
    const spec = () => homeSpec([group('a', [item('x')]), group('b', [item('y'), item('z')])]);
    const roomy = buildScanTree(spec(), { budget: 7 });
    expect(roomy.groups[1]!.items.map((i) => i.kind)).toEqual(['action', 'action', 'pause', 'back']);
    const tight = buildScanTree(spec(), { budget: 6 });
    expect(tight.groups[1]!.items.map((i) => i.kind)).toEqual(['action', 'action', 'back']);
    expect(tight.groups[0]!.items.map((i) => i.kind)).toEqual(['action', 'pause', 'back']);
    expect(maxReachCost(tight)).toBe(6);
  });

  it('skips a later group whose only eligible steps are Pause and Back, never the first group', () => {
    const hiddenA = btn();
    hiddenA.style.display = 'none';
    const hiddenB = btn();
    hiddenB.style.display = 'none';
    const root = buildScanTree(
      homeSpec([group('a', [item('x', 'action', hiddenA)]), group('b', [item('y', 'action', hiddenB)]), group('c', [item('z')])]),
    );
    expect(scannableGroups(root).map((g) => g.id)).toEqual(['a', 'c']);
  });

  it('rejects an empty group list and duplicate ids', () => {
    expect(() => buildScanTree(homeSpec([]))).toThrow();
    expect(() => buildScanTree(homeSpec([group('a', []), group('a', [])]))).toThrow();
    expect(() => buildScanTree(homeSpec([group('a', [item('x'), item('x')])]))).toThrow();
  });
});

describe('Home required', () => {
  it('allows a home screen without a Home item', () => {
    expect(() => buildScanTree(homeSpec([group('a', [item('x')])]))).not.toThrow();
  });

  it('throws naming the screenId for a non-home screen without Home', () => {
    let error: unknown;
    try {
      buildScanTree({ screenId: 'settings', groups: [group('a', [item('x')])] });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(HomeMissingError);
    expect((error as HomeMissingError).screenId).toBe('settings');
    expect((error as Error).message).toContain('settings');
  });

  it('throws when Home is only in a later group', () => {
    expect(() =>
      buildScanTree({
        screenId: 's',
        groups: [group('a', [item('x')]), group('b', [item('h', 'home')])],
      }),
    ).toThrow(HomeMissingError);
  });

  it('throws when the Home item is ineligible', () => {
    const h = btn();
    h.disabled = true;
    expect(() =>
      buildScanTree({ screenId: 's', groups: [group('a', [item('h', 'home', h)])] }),
    ).toThrow(HomeMissingError);
  });

  it('accepts a non-home screen with an eligible Home in the first group', () => {
    const root = buildScanTree({ screenId: 's', groups: [group('a', [item('h', 'home')])] });
    expect(root.isHome).toBe(false);
  });
});

describe('unplaceable controls', () => {
  it('rejects a null element with its identity and the controls placed so far', () => {
    let error: unknown;
    try {
      buildScanTree(
        homeSpec([
          group('a', [
            item('ok'),
            { id: 'broken', element: null as unknown as HTMLElement },
          ]),
        ]),
      );
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(UnplaceableControlError);
    const err = error as UnplaceableControlError;
    expect(err.controlId).toBe('broken');
    expect(err.groupId).toBe('a');
    expect(err.placed).toEqual(['a/ok']);
    expect(err.message).toContain('broken');
  });

  it('rejects an unknown kind', () => {
    expect(() =>
      buildScanTree(
        homeSpec([
          group('a', [{ id: 'x', element: btn(), kind: 'weird' as unknown as 'action' }]),
        ]),
      ),
    ).toThrow(UnplaceableControlError);
  });

  it('rejects app-supplied back and pause kinds', () => {
    for (const kind of ['back', 'pause'] as const) {
      expect(() =>
        buildScanTree(
          homeSpec([group('a', [{ id: 'x', element: btn(), kind: kind as unknown as 'action' }])]),
        ),
      ).toThrow(UnplaceableControlError);
    }
  });
});

describe('eligibility', () => {
  it('accepts a normal attached, sized button', () => {
    expect(isEligible(realItem(item('x')))).toBe(true);
  });

  it('rejects a hidden element', () => {
    const el = btn();
    el.style.display = 'none';
    expect(isEligible(realItem(item('x', 'action', el)))).toBe(false);
  });

  it('rejects visibility:hidden', () => {
    const el = btn();
    el.style.visibility = 'hidden';
    expect(isEligible(realItem(item('x', 'action', el)))).toBe(false);
  });

  it('rejects an element whose ancestor is hidden', () => {
    const wrapper = document.createElement('div');
    document.body.appendChild(wrapper);
    const el = btn(true, wrapper);
    const spec = item('x', 'action', el);
    const it1 = realItem(spec);
    expect(isEligible(it1)).toBe(true);
    wrapper.style.display = 'none';
    expect(isEligible(it1)).toBe(false);
  });

  it('rejects an inert element and an element under an inert ancestor', () => {
    const wrapper = document.createElement('div');
    document.body.appendChild(wrapper);
    const el = btn(true, wrapper);
    const it1 = realItem(item('x', 'action', el));
    expect(isEligible(it1)).toBe(true);
    wrapper.setAttribute('inert', '');
    expect(isEligible(it1)).toBe(false);
    wrapper.removeAttribute('inert');
    el.setAttribute('inert', '');
    expect(isEligible(it1)).toBe(false);
  });

  it('rejects a detached element', () => {
    const el = btn(false);
    expect(isEligible(realItem(item('x', 'action', el)))).toBe(false);
  });

  it('rejects a zero-size element', () => {
    const el = btn();
    el.getBoundingClientRect = () => ({ width: 0, height: 0 }) as DOMRect;
    expect(isEligible(realItem(item('x', 'action', el)))).toBe(false);
  });

  it('rejects a disabled element', () => {
    const el = btn();
    const it1 = realItem(item('x', 'action', el));
    el.disabled = true;
    expect(isEligible(it1)).toBe(false);
  });

  it('rejects an element inside a disabled fieldset', () => {
    const fs = document.createElement('fieldset');
    document.body.appendChild(fs);
    const el = btn(true, fs);
    const it1 = realItem(item('x', 'action', el));
    expect(isEligible(it1)).toBe(true);
    fs.disabled = true;
    expect(isEligible(it1)).toBe(false);
  });

  it('rejects aria-disabled="true" but not aria-disabled="false"', () => {
    const el = btn();
    const it1 = realItem(item('x', 'action', el));
    el.setAttribute('aria-disabled', 'true');
    expect(isEligible(it1)).toBe(false);
    el.setAttribute('aria-disabled', 'false');
    expect(isEligible(it1)).toBe(true);
  });
});

describe('reach cost', () => {
  function find(root: ReturnType<typeof buildScanTree>, id: string): ScanItem {
    return root.groups.flatMap((g) => g.items).find((i) => i.id === id)!;
  }

  it('computes i + p + 3 on a hand-built tree', () => {
    // Group a: x, y, Pause, Back (indexes 0..3). Group b: z, Pause, Back.
    const root = buildScanTree(homeSpec([group('a', [item('x'), item('y')]), group('b', [item('z')])]));
    expect(reachCost(root, find(root, 'a/x'))).toBe(3);
    expect(reachCost(root, find(root, 'a/y'))).toBe(4);
    expect(reachCost(root, find(root, 'a/__pause'))).toBe(5);
    expect(reachCost(root, find(root, 'a/__back'))).toBe(6);
    expect(reachCost(root, find(root, 'b/z'))).toBe(4);
    expect(reachCost(root, find(root, 'b/__pause'))).toBe(5);
    expect(reachCost(root, find(root, 'b/__back'))).toBe(6);
    expect(maxReachCost(root)).toBe(6);
  });

  it('counts only eligible items when computing positions', () => {
    const hidden = btn();
    hidden.style.display = 'none';
    const root = buildScanTree(
      homeSpec([group('a', [item('x', 'action', hidden), item('y')])]),
    );
    expect(reachCost(root, find(root, 'a/y'))).toBe(3);
    expect(reachCost(root, find(root, 'a/x'))).toBe(Infinity);
    expect(maxReachCost(root)).toBe(5); // y, Pause, Back
  });

  it('skips Back-only groups', () => {
    const hidden = btn();
    hidden.style.display = 'none';
    const root = buildScanTree(
      homeSpec([
        group('a', [item('x')]),
        group('empty', [item('h', 'action', hidden)]),
        group('c', [item('z')]),
      ]),
    );
    expect(scannableGroups(root).map((g) => g.id)).toEqual(['a', 'c']);
    expect(reachCost(root, find(root, 'c/z'))).toBe(4); // i = 1, not 2
    expect(reachCost(root, find(root, 'empty/__back'))).toBe(Infinity);
    expect(maxReachCost(root)).toBe(6); // a: x,Pause,Back => 5; c: z,Pause,Back => 6
  });

  it('throws BudgetExceededError when over budget and accepts at the budget', () => {
    const spec = homeSpec([group('a', [item('x'), item('y')])]); // max = 3 + 3 = 6
    expect(() => buildScanTree(spec, { budget: 6 })).not.toThrow();
    let error: unknown;
    try {
      buildScanTree(homeSpec([group('a', [item('x'), item('y')])]), { budget: 5 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BudgetExceededError);
    expect((error as BudgetExceededError).maxReachCost).toBe(6);
    expect((error as BudgetExceededError).budget).toBe(5);
  });
});
