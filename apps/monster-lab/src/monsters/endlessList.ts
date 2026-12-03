import type { ScanEngine } from '@nevertrapped/scan-core';
import { PHRASE_TEXT, buildTaskCopySpec, createTaskCopyDom } from '../taskCopy/buildTaskCopySpec';
import type { MonsterDef, VariantBuild, VariantKind } from './types';

/** 39 other needs, so the list has 40 items with "I am thirsty" among them. */
const OTHER_NEEDS: readonly string[] = [
  'I am hungry', 'I am tired', 'I am cold', 'I am hot', 'I am sad', 'I am happy', 'I am sore', 'I am scared',
  'I need help', 'I need the toilet', 'I need a break', 'I need my medicine', 'I need a blanket', 'I need a hug',
  'I need to move', 'I need to rest', 'I need quiet', 'I need light', 'I need air', 'I need my glasses',
  'I want music', 'I want the TV', 'I want my phone', 'I want a book', 'I want a game', 'I want to go out',
  'I want to go home', 'I want to sleep', 'I want a snack', 'I want a drink of juice', 'I want tea', 'I want coffee',
  'I want a shower', 'I want to call someone', 'I want company', 'I want to be alone', 'I want a walk',
  'I want to sit up', 'I want to lie down',
];

/** Fixed variant group size. "I am thirsty" is first, so reaching it takes few steps. */
export const ENDLESS_FIXED_GROUP_SIZE = 5;

/** Label of the scan item that shows the next page in the broken variant. */
export const MORE_TEXT = 'More';
/** Needs shown per page in the broken variant (the "More" item is extra). */
export const ENDLESS_PAGE_SIZE = 5;

function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Broken: "Needs" holds 40 items in total, shown 5 per page, with a "More"
 * scan item first on every page but the last. "I am thirsty" is the last item, on
 * the last (8th) page. Each "More" swaps the DOM page, re-installs the tree
 * with `engine.setTree` and resumes scanning, so it costs the same two real
 * presses (group, then item) as any other selection: 7 Mores = 14 presses.
 *
 * How the Ghost_User must run this variant (task 4.2). `runSelectStep` looks
 * only at the CURRENT tree. If its target is not there it fails at once with
 * "not in any scan group" and zero presses, even when a "More" item exists.
 * So selecting "I am thirsty" directly would give the wrong reason. The ghost
 * must instead, before selecting "I am thirsty":
 *   while the current tree has no "I am thirsty" item and has a "More" item:
 *     result = await runSelectStep(driver, 'More', opts)
 *     if result failed: return that failure
 * then run `runSelectStep(driver, 'I am thirsty', opts)`. This is
 * deterministic (no timing or random choice). It uses real presses only.
 * After 6 Mores (12 presses) the 7th "More" is in the tree, usable, on the
 * home screen, and its first press would be press 13, so runSelectStep fails
 * with "press budget exceeded" (precedence row 5). scan-core's `budget`
 * (reach cost) option is NOT used. The 12 is the PressCounter budget.
 *
 * Fixed: the same 40 items in groups of 5, with "I am thirsty" in the first
 * group, so the whole Task_Goal takes 4 presses.
 */
function buildEndlessList(kind: VariantKind): VariantBuild {
  if (kind === 'fixed') {
    const container = createTaskCopyDom({
      needs: [PHRASE_TEXT, ...OTHER_NEEDS],
      needsGroupSize: ENDLESS_FIXED_GROUP_SIZE,
    });
    return { container, spec: buildTaskCopySpec(container) };
  }

  const pages = chunk([...OTHER_NEEDS, PHRASE_TEXT], ENDLESS_PAGE_SIZE);
  let engine: ScanEngine | null = null;
  let pageIndex = 0;
  let container!: HTMLElement;

  const needsGroupOf = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-scan-group="needs"]')!;

  const buildPage = (index: number): HTMLElement => {
    const last = index === pages.length - 1;
    // "More" comes first on the page, so a run stays short enough to watch at Ghost_Speed.
    const dom = createTaskCopyDom({ needs: last ? pages[index] : [MORE_TEXT, ...pages[index]] });
    const more = Array.from(dom.querySelectorAll('button')).find((b) => b.textContent === MORE_TEXT);
    more?.addEventListener('click', showNextPage);
    return dom;
  };

  function showNextPage(): void {
    if (pageIndex >= pages.length - 1) return;
    pageIndex += 1;
    needsGroupOf(container).replaceWith(needsGroupOf(buildPage(pageIndex)));
    if (!engine) return;
    try {
      engine.setTree(buildTaskCopySpec(container));
      engine.resume(); // setTree leaves the engine Paused; a resume press would cost a press
    } catch (err) {
      console.error('Endless_List: could not show the next page.', err);
    }
  }

  container = buildPage(0);
  return {
    container,
    spec: buildTaskCopySpec(container),
    attach: (e) => {
      engine = e;
    },
  };
}

export const endlessList: MonsterDef = {
  id: 'endless-list',
  title: 'Endless list',
  description: 'The phrase is buried on the last page of a very long list that needs many presses of More.',
  fixNote: 'The long list is now split into short groups so that the phrase is reached in fewer presses.',
  expectedFailureReason: 'press budget exceeded',
  buildVariant: buildEndlessList,
};
