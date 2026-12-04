// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { buildAutopsy } from '../../src/autopsy/autopsyBuilder';
import { renderAutopsyText } from '../../src/autopsy/renderText';
import { UNMANAGED_DIALOG_HINT, UNMANAGED_DIALOG_NOTE } from '../../src/autopsy/repairHints';
import { checkForUnmanagedDialog, isUnmanagedDialog, type ModalDialog } from '../../src/runner/dialogCheck';
import type { ScanDriver } from '../../src/runner/driver';
import { MODAL_DIALOG_JS } from '../../src/runner/pageScripts';
import { runSteps, type StepResult } from '../../src/runner/stepRunner';
import type { EngineView } from '../../src/runner/types';
import { stubRect } from '../helpers/engineHarness';

// eslint-disable-next-line no-eval
const readDialog = () => (0, eval)(MODAL_DIALOG_JS) as ModalDialog | null;

function add(html: string, visible = true): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  const el = wrap.firstElementChild as HTMLElement;
  document.body.appendChild(el);
  if (visible) stubRect(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('reading the visible modal dialog from the page', () => {
  it('finds nothing on a page with no dialog', () => {
    add('<button>Hello</button>');
    expect(readDialog()).toBeNull();
  });

  it('finds a visible aria-modal dialog and names it by aria-label', () => {
    add('<div role="dialog" aria-modal="true" aria-label="Clear the sentence?"><button>Yes</button></div>');
    expect(readDialog()).toEqual({ name: 'Clear the sentence?' });
  });

  it('names a dialog by aria-labelledby, then by its first heading', () => {
    add('<p id="t1">Call   Mum?</p>');
    add('<div role="alertdialog" aria-labelledby="t1"><button>OK</button></div>');
    expect(readDialog()).toEqual({ name: 'Call Mum?' });
    document.body.replaceChildren();
    add('<dialog open><h2> Your note </h2><button>OK</button></dialog>');
    expect(readDialog()).toEqual({ name: 'Your note' });
  });

  it('gives an empty name to a dialog with no label or heading', () => {
    add('<div role="alertdialog"><button>OK</button></div>');
    expect(readDialog()).toEqual({ name: '' });
  });

  it('ignores a non-modal role="dialog", hidden dialogs and a closed <dialog>', () => {
    add('<div role="dialog" aria-label="Tips">Tips</div>');
    add('<div role="dialog" aria-modal="false" aria-label="Also tips">Tips</div>');
    add('<div role="dialog" aria-modal="true" aria-label="Hidden" hidden>x</div>');
    add('<div role="alertdialog" aria-label="Display none" style="display:none">x</div>');
    add('<div role="alertdialog" aria-label="No size">x</div>', false);
    add('<dialog aria-label="Closed">x</dialog>');
    expect(readDialog()).toBeNull();
  });
});

const view = (isDialogOpen: boolean): EngineView => ({
  tree: { screenId: 'confirm', isHome: true, isDialogOpen, groups: [] },
  state: 'ScanningGroups',
  focusId: 'confirm',
  lastSeq: 3,
  dwellAgeMs: 0,
  lastHighlightedGroupId: 'confirm',
  scanSpeedMs: 600,
  debounceMs: 250,
});

describe('deciding whether a dialog is a trap', () => {
  it('is a trap only when a modal dialog shows and the engine has no dialog open', () => {
    expect(isUnmanagedDialog(null, view(false))).toBe(false);
    expect(isUnmanagedDialog(null, view(true))).toBe(false);
    expect(isUnmanagedDialog({ name: 'X' }, view(true))).toBe(false);
    expect(isUnmanagedDialog({ name: 'X' }, view(false))).toBe(true);
    expect(isUnmanagedDialog({ name: 'X' }, { ...view(false), tree: null })).toBe(true);
    expect(isUnmanagedDialog({ name: 'X' }, null)).toBe(true);
  });
});

function fakeDriver(frames: { dialog: ModalDialog | null; open: boolean }[]): ScanDriver & { waited: number[] } {
  let i = 0;
  const frame = () => frames[Math.min(i, frames.length - 1)]!;
  const waited: number[] = [];
  return {
    counter: { used: 3, budget: 12 },
    read: async () => view(frame().open),
    modalDialog: async () => frame().dialog,
    eventsSince: async () => [],
    lookup: async () => ({ exists: false }),
    pageState: async () => ({ visibleText: [''], visibleTestIds: {}, lastSpoken: null }),
    press: async () => {},
    msSinceLastPress: () => Infinity,
    now: () => 0,
    wait: async (ms) => {
      waited.push(ms);
      i++;
    },
    waited,
  };
}

describe('checking the screen for an unmanaged dialog', () => {
  it('passes at once with no dialog or a managed one', async () => {
    for (const f of [{ dialog: null, open: false }, { dialog: { name: 'Call?' }, open: true }]) {
      const d = fakeDriver([f]);
      expect(await checkForUnmanagedDialog(d)).toBeNull();
      expect(d.waited).toEqual([]);
    }
  });

  it('fails when the dialog is still unmanaged after a short settle', async () => {
    const d = fakeDriver([{ dialog: { name: 'Clear the sentence?' }, open: false }]);
    expect(await checkForUnmanagedDialog(d, 100)).toEqual({
      status: 'failed',
      reason: 'focus lost / no route back',
      facts: { screenId: 'confirm', lastHighlightedGroupId: 'confirm' },
      unmanagedDialog: { name: 'Clear the sentence?' },
    });
    expect(d.waited).toEqual([100]);
  });

  it('does not fail on a moment where the dialog shows before openDialog runs', async () => {
    const d = fakeDriver([
      { dialog: { name: 'Call?' }, open: false },
      { dialog: { name: 'Call?' }, open: true },
    ]);
    expect(await checkForUnmanagedDialog(d)).toBeNull();
  });
});

describe('running steps with the screen check', () => {
  const steps = [{ select: 'Clear' }, { select: 'Yes' }, { expect: { text: 'Cleared' } }];
  const trap: StepResult = { status: 'failed', reason: 'focus lost / no route back', unmanagedDialog: { name: 'Clear?' } };

  it('checks at the start and after every passed step', async () => {
    let checks = 0;
    const rs = await runSteps(steps, {
      runSelectStep: async () => ({ status: 'passed' }),
      runExpectStep: async () => ({ status: 'passed' }),
      checkScreen: async () => {
        checks++;
        return null;
      },
    });
    expect(rs.map((r) => r.status)).toEqual(['passed', 'passed', 'passed']);
    expect(checks).toBe(4);
  });

  it('fails the step after which the dialog shows, and runs nothing more', async () => {
    let checks = 0;
    const ran: number[] = [];
    const rs = await runSteps(steps, {
      runSelectStep: async (_s, i) => (ran.push(i), { status: 'passed' }),
      runExpectStep: async (_s, i) => (ran.push(i), { status: 'passed' }),
      checkScreen: async () => (++checks === 2 ? trap : null),
    });
    expect(rs).toEqual([trap, { status: 'not-run' }, { status: 'not-run' }]);
    expect(ran).toEqual([0]);
  });

  it('fails the first step, without running it, when the dialog shows at the start', async () => {
    const ran: number[] = [];
    const rs = await runSteps(steps, {
      runSelectStep: async (_s, i) => (ran.push(i), { status: 'passed' }),
      runExpectStep: async (_s, i) => (ran.push(i), { status: 'passed' }),
      checkScreen: async () => trap,
    });
    expect(rs).toEqual([trap, { status: 'not-run' }, { status: 'not-run' }]);
    expect(ran).toEqual([]);
  });

  it('keeps a step failure as it is and does not check after it', async () => {
    let checks = 0;
    const fail: StepResult = { status: 'failed', reason: 'hidden or disabled', target: 'Clear' };
    const rs = await runSteps(steps, {
      runSelectStep: async () => fail,
      runExpectStep: async () => ({ status: 'passed' }),
      checkScreen: async () => (checks++, null),
    });
    expect(rs[0]).toEqual(fail);
    expect(checks).toBe(1);
  });
});

describe('the autopsy of an unmanaged dialog', () => {
  it('says what happened in plain English, names the dialog and gives the openDialog hint', () => {
    const a = buildAutopsy({
      journeyName: 'Build and clear a sentence',
      app: 'talk-board',
      stepIndex: 4,
      step: { select: 'Clear' },
      screenId: 'home',
      lastHighlightedGroupId: 'confirm-clear',
      lastHighlightedItemId: 'sentence/clear',
      unmanagedDialog: { name: 'Clear the sentence?', target: 'Clear', pressesUsed: 9, pressBudget: 14 },
      changedFiles: ['apps/talk-board/src/components/ConfirmClearDialog.tsx'],
    });
    expect(UNMANAGED_DIALOG_NOTE).toBe('A dialog is on screen that the scan engine does not manage, so it has no Back item that closes it.');
    expect(UNMANAGED_DIALOG_HINT).toBe('Open the dialog with engine.openDialog(...) so it gets a Back item that closes it and returns focus.');
    expect(renderAutopsyText(a)).toBe(
      [
        'Journey: Build and clear a sentence',
        '  App: talk-board',
        '  Step number: 5',
        '  Step: {"select":"Clear"}',
        `  What happened: ${UNMANAGED_DIALOG_NOTE}`,
        '  Dialog: Clear the sentence?',
        '  Target: Clear',
        '  Reason: focus lost / no route back',
        '  Screen: home',
        '  Last highlighted group: confirm-clear',
        '  Last highlighted item: sentence/clear',
        '  Presses used: 9',
        '  Press budget: 14',
        '  Files changed since the last passing run:',
        '    - apps/talk-board/src/components/ConfirmClearDialog.tsx',
        `  Hint: ${UNMANAGED_DIALOG_HINT}`,
      ].join('\n'),
    );
  });

  it('leaves out the dialog name and target when they were not seen', () => {
    const a = buildAutopsy({
      journeyName: 'j',
      app: 'a',
      stepIndex: 0,
      step: { expect: { text: 'Hi' } },
      unmanagedDialog: { name: '', pressesUsed: 0, pressBudget: 5 },
    });
    expect(a).toEqual({
      journeyName: 'j',
      app: 'a',
      stepIndex: 0,
      step: { expect: { text: 'Hi' } },
      note: UNMANAGED_DIALOG_NOTE,
      failureReason: 'focus lost / no route back',
      pressesUsed: 0,
      pressBudget: 5,
      repairHint: UNMANAGED_DIALOG_HINT,
    });
  });
});
