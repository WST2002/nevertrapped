// Feature: scan-core, Property 6: Dialog Focus
// **Validates: Requirements 18.1, 9.1, 9.2, 9.3, 4.3**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { arbDialogTree } from '../helpers/arbitraries';
import { flushMutations, setShown, touch } from '../helpers/engineHarness';
import { buildEngine, toSpec, type GenTree } from '../helpers/treeHarness';

const SEED = 20240606;
const NUM_RUNS = 150;

/** Independent eligibility oracle, written from the DOM state only. */
function oracleEligible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.hasAttribute('inert')) return false;
    if (n.style.display === 'none') return false;
    if (n !== el && n.tagName === 'FIELDSET' && n.hasAttribute('disabled')) return false;
  }
  return true;
}

describe('Property 6: Dialog Focus', () => {
  it('opening takes focus on the first eligible group; closing restores the prior target or the first eligible group', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbDialogTree(),
        fc.record({
          viaOpener: fc.boolean(),
          groupSteps: fc.nat(6),
          enter: fc.boolean(),
          itemSteps: fc.nat(6),
        }),
        async (dc, nav) => {
          const rig = buildEngine(dc.tree);
          const { engine, built } = rig;
          const dialogBuilt = toSpec(dc.dialog, built.container);
          const problems: string[] = [];
          const screen = () => engine.getTree()?.screenId;

          // ----- independent expectations ---------------------------------
          const mainGroupEligible = (tree: GenTree, builtTree: typeof built, gi: number): boolean =>
            gi === 0 || // the first group always holds Pause
            tree.groups[gi]!.items.some((it) =>
              oracleEligible(builtTree.items.get(`${tree.groups[gi]!.id}/${it.id}`)!.el),
            );
          const firstEligibleGroup = (tree: GenTree, builtTree: typeof built): string => {
            for (let gi = 0; gi < tree.groups.length; gi++) {
              if (mainGroupEligible(tree, builtTree, gi)) return tree.groups[gi]!.id;
            }
            return tree.groups[0]!.id;
          };
          const dialogFirst = firstEligibleGroup(dc.dialog, dialogBuilt);

          // ----- reach a prior target on the screen -------------------------
          engine.start();
          engine.press(); // resume
          if (nav.viaOpener) {
            const [openerGroup] = dc.openerId.split('/');
            const opener = built.items.get(dc.openerId)!;
            opener.el.addEventListener('click', () => engine.openDialog(dialogBuilt.spec));
            for (let i = 0; i < 10 && engine.getFocusId() !== openerGroup; i++) engine.advance();
            engine.press(); // enter the group
            for (let i = 0; i < 20 && engine.getFocusId() !== dc.openerId; i++) engine.advance();
            if (engine.getFocusId() !== dc.openerId) problems.push(`could not reach opener ${dc.openerId}`);
          } else {
            for (let i = 0; i < nav.groupSteps; i++) engine.advance();
            if (nav.enter) {
              engine.press();
              for (let i = 0; i < nav.itemSteps; i++) engine.advance();
            }
          }
          const prior = engine.getFocusId()!;
          if (nav.viaOpener && prior !== dc.openerId) problems.push(`prior ${prior} is not the opener`);
          const priorIsGroup = dc.tree.groups.some((g) => g.id === prior);
          const eventsBeforeOpen = engine.getEvents().length;

          // ----- open -------------------------------------------------------
          if (nav.viaOpener) engine.press();
          else engine.openDialog(dialogBuilt.spec);

          if (screen() !== 'dialog') problems.push(`after open: screen is ${String(screen())}`);
          if (engine.getFocusId() !== dialogFirst) {
            problems.push(`after open: focus ${String(engine.getFocusId())}, expected ${dialogFirst}`);
          }
          if (engine.getState() !== 'ScanningGroups') {
            problems.push(`after open: state ${engine.getState()}`);
          }
          if (
            !engine
              .getEvents()
              .slice(eventsBeforeOpen)
              .some((e) => e.type === 'highlight' && e.targetId === dialogFirst)
          ) {
            problems.push(`after open: no highlight event for ${dialogFirst}`);
          }

          // ----- make the prior target ineligible, if asked -----------------
          if (dc.invalidatePrior) {
            const keys: string[] = [];
            if (priorIsGroup) {
              const g = dc.tree.groups.find((x) => x.id === prior)!;
              for (const it of g.items) keys.push(`${g.id}/${it.id}`);
            } else keys.push(prior);
            for (const k of keys) {
              const mock = built.items.get(k);
              if (mock) setShown(mock, false); // Pause and Back have no element
            }
          }

          // ----- expected focus after close (DOM state, not engine state) ----
          let expected: string;
          let expectItemLevel = false;
          if (priorIsGroup) {
            const gi = dc.tree.groups.findIndex((g) => g.id === prior);
            expected = mainGroupEligible(dc.tree, built, gi) ? prior : firstEligibleGroup(dc.tree, built);
          } else {
            const mock = built.items.get(prior);
            const stillThere = mock === undefined ? true : oracleEligible(mock.el);
            expected = stillThere ? prior : firstEligibleGroup(dc.tree, built);
            expectItemLevel = stillThere;
          }

          // ----- close ------------------------------------------------------
          const eventsBeforeClose = engine.getEvents().length;
          if (dc.closeVia === 'api') {
            engine.closeDialog();
          } else if (dc.closeVia === 'back') {
            engine.press(); // enter the dialog's first group
            for (let i = 0; i < 20 && !String(engine.getFocusId()).endsWith('/__back'); i++) engine.advance();
            if (!String(engine.getFocusId()).endsWith('/__back')) problems.push('could not reach dialog Back');
            engine.press();
            if (!engine.getEvents().slice(eventsBeforeClose).some((e) => e.type === 'back')) {
              problems.push('Back did not log a back event');
            }
          } else {
            for (const m of dialogBuilt.items.values()) m.el.remove();
            touch(built.container);
            await flushMutations();
            rig.sched.advanceBy(0);
          }

          if (screen() !== 'home') problems.push(`after close (${dc.closeVia}): screen is ${String(screen())}`);
          if (engine.getFocusId() !== expected) {
            problems.push(
              `after close (${dc.closeVia}): focus ${String(engine.getFocusId())}, expected ${expected} (prior ${prior}, invalidated ${dc.invalidatePrior})`,
            );
          }
          const wantState = expectItemLevel ? 'ScanningItems' : 'ScanningGroups';
          if (engine.getState() !== wantState) {
            problems.push(`after close (${dc.closeVia}): state ${engine.getState()}, expected ${wantState}`);
          }
          if (
            !engine
              .getEvents()
              .slice(eventsBeforeClose)
              .some((e) => e.type === 'highlight' && e.targetId === expected)
          ) {
            problems.push(`after close (${dc.closeVia}): no highlight event for ${expected}`);
          }

          // A later rebuild must not move the restored focus.
          touch(built.container);
          await flushMutations();
          rig.sched.advanceBy(0);
          if (engine.getFocusId() !== expected) {
            problems.push(`after later rebuild: focus ${String(engine.getFocusId())}, expected ${expected}`);
          }

          expect(problems).toEqual([]);
        },
      ),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);
});
