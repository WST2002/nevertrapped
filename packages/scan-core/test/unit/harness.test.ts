import { describe, expect, it } from 'vitest';
import {
  classifyEngine,
  exploreStates,
  runPath,
  stateKey,
  type AbstractState,
} from '../helpers/exploreStates';
import { buildEngine, referenceMaxReachCost, toSpec, type GenTree } from '../helpers/treeHarness';

const homeTree: GenTree = {
  screenId: 'home',
  isHome: true,
  groups: [
    { id: 'g1', items: [{ id: 'a' }, { id: 'b' }] },
    { id: 'g2', items: [{ id: 'c' }] },
  ],
};

const key = (s: Partial<AbstractState> & Pick<AbstractState, 'level' | 'focusId'>): string =>
  stateKey({ screenId: 'home', paused: false, postActivate: false, ...s });

describe('referenceMaxReachCost', () => {
  it('matches a hand-computed value and skips groups with no eligible real item', () => {
    const tree: GenTree = {
      screenId: 'home',
      isHome: true,
      groups: [
        { id: 'g1', items: [{ id: 'a' }, { id: 'b' }] }, // a, b, Pause, Back: 0 + 3 + 3 = 6
        { id: 'g2', items: [{ id: 'c', fault: 'hidden' }] }, // only Pause and Back: skipped
        { id: 'g3', items: [{ id: 'd' }, { id: 'e', fault: 'inert' }] }, // d, Pause, Back: 1 + 2 + 3 = 6
      ],
    };
    expect(referenceMaxReachCost(tree)).toBe(6);
    expect(buildEngine(tree).engine.getMaxReachCost()).toBe(6);
  });

  it('counts the first group even when all its real items are ineligible', () => {
    const tree: GenTree = {
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g1', items: [{ id: 'a', fault: 'detached' }] }],
    };
    expect(referenceMaxReachCost(tree)).toBe(4); // Pause, Back: 0 + 1 + 3
    expect(buildEngine(tree).engine.getMaxReachCost()).toBe(4);
  });
});

describe('toSpec mock elements', () => {
  it('counts clicks and reports each fault as ineligible', () => {
    const faults = [
      'hidden',
      'ancestor-hidden',
      'inert',
      'detached',
      'disabled',
      'fieldset-disabled',
      'aria-disabled',
    ] as const;
    const tree: GenTree = {
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g1', items: [{ id: 'ok' }, ...faults.map((f) => ({ id: f, fault: f }))] }],
    };
    const { engine, built } = buildEngine(tree);
    const eligibleIds = engine
      .getTree()!
      .groups[0]!.items.filter((i) => i.element !== null)
      .map((i) => i.id);
    expect(built.items.size).toBe(8);
    built.items.get('g1/ok')!.el.click();
    expect(built.totalClicks()).toBe(1);
    // Every faulty item is still in the tree; eligibility is what differs.
    expect(eligibleIds).toHaveLength(8);
    const maxCost = engine.getMaxReachCost();
    expect(maxCost).toBe(referenceMaxReachCost(tree));
    expect(toSpec(tree).spec.groups[0]!.items).toHaveLength(8);
  });
});

describe('exploreStates', () => {
  it('finds the expected states and shortest paths on a hand-built tree', () => {
    const r = exploreStates(homeTree);
    expect(r.truncated).toBe(false);
    expect(r.unmodelled).toEqual([]);
    expect(r.stuck).toEqual([]);

    const initial = key({ level: 'group', focusId: 'g1', paused: true });
    expect(r.initialKey).toBe(initial);
    for (const k of [
      key({ level: 'group', focusId: 'g1' }),
      key({ level: 'group', focusId: 'g2' }),
      key({ level: 'item', focusId: 'g1/a' }),
      key({ level: 'item', focusId: 'g1/__back' }),
      key({ level: 'item', focusId: 'g2/c', postActivate: true }),
      key({ level: 'item', focusId: 'g1/__pause', paused: true }),
    ]) {
      expect(r.states.has(k)).toBe(true);
    }

    // Resume is one press, and then the state is Home.
    expect(r.pathToHome(initial)).toEqual(['press']);
    // After an activation the delay returns to group scanning in one advance.
    expect(r.pathToHome(key({ level: 'item', focusId: 'g2/c', postActivate: true }))).toEqual(['advance']);
    // From g1/a: pressing activates it, and the delay then returns to group scanning.
    expect(r.pathToHome(key({ level: 'item', focusId: 'g1/a' }))).toEqual(['press', 'advance']);
    // From Back: one press.
    expect(r.pathToHome(key({ level: 'item', focusId: 'g1/__back' }))).toEqual(['press']);
    // Paused on Pause: resume (on the first real item), choose it, the delay ends.
    expect(r.pathToHome(key({ level: 'item', focusId: 'g1/__pause', paused: true }))).toEqual([
      'press',
      'press',
      'advance',
    ]);
    expect(r.longestHomePath).toBe(3);
  });

  it('reports a path that really ends at Home when replayed', () => {
    const r = exploreStates(homeTree);
    for (const node of r.states.values()) {
      const end = runPath(homeTree, [...node.path, ...r.pathToHome(node.key)!]);
      expect(end.ok).toBe(true);
      if (end.ok) {
        expect(end.state).toMatchObject({ screenId: 'home', level: 'group', paused: false, postActivate: false });
      }
    }
  });

  it('reports when the state bound is hit', () => {
    const r = exploreStates(homeTree, { maxStates: 3 });
    expect(r.truncated).toBe(true);
    expect(r.states.size).toBe(3);
    expect(r.maxStates).toBe(3);
  });

  it('explores dialog states and finds the way back', () => {
    const tree: GenTree = {
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g1', items: [{ id: 'open' }] }],
    };
    const dialog: GenTree = {
      screenId: 'dlg',
      isHome: true,
      groups: [{ id: 'd1', items: [{ id: 'ok' }] }],
    };
    const r = exploreStates(tree, { dialog: { tree: dialog, openerId: 'g1/open', closerId: 'd1/ok' } });
    expect(r.unmodelled).toEqual([]);
    expect(r.stuck).toEqual([]);
    expect(r.truncated).toBe(false);
    const dialogStates = [...r.states.values()].filter((n) => n.state.screenId === 'dlg');
    expect(dialogStates.length).toBeGreaterThan(0);
    expect(dialogStates.every((n) => r.pathToHome(n.key) !== null)).toBe(true);
  });

  it('follows a Home item from a non-home screen to the home screen', () => {
    const home: GenTree = { screenId: 'home', isHome: true, groups: [{ id: 'h1', items: [{ id: 'x' }] }] };
    const other: GenTree = {
      screenId: 'other',
      groups: [{ id: 'o1', items: [{ id: 'home', kind: 'home' }] }],
    };
    const r = exploreStates(other, { homeTree: home });
    expect(r.unmodelled).toEqual([]);
    expect(r.stuck).toEqual([]);
    expect([...r.states.values()].some((n) => n.state.screenId === 'home')).toBe(true);
  });
});

describe('classifyEngine', () => {
  it('rejects engine values the abstract model does not recognise', () => {
    const { engine } = buildEngine(homeTree, { start: true });
    const ok = classifyEngine(engine);
    expect(ok.ok).toBe(true);

    const view = (state: string, focus: string | null) => ({
      getState: () => state,
      getFocusId: () => focus,
      getTree: () => engine.getTree(),
    });
    expect(classifyEngine(view('Exploding', 'g1')).ok).toBe(false);
    expect(classifyEngine(view('ScanningGroups', 'nowhere')).ok).toBe(false);
    expect(classifyEngine(view('ScanningItems', 'g1')).ok).toBe(false);
    expect(classifyEngine(view('ScanningGroups', 'g1/a')).ok).toBe(false);
    expect(classifyEngine(view('PostActivate', 'g1')).ok).toBe(false);
    expect(classifyEngine(view('Paused', null)).ok).toBe(false);
  });
});
