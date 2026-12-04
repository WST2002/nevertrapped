import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { describe, expect, it, vi } from 'vitest';
import { UNMANAGED_DIALOG_HINT, UNMANAGED_DIALOG_NOTE } from '../../src/autopsy/repairHints';
import type { Journey } from '../../src/loader/journeySchema';
import { DEFAULT_TIMING, HOOK_TIMEOUT_MS, runApp, TEST_SCAN_SPEED_MS, type RunTiming } from '../../src/runner/runner';
import { serveDist } from '../../src/runner/serve';
import { fixtureDir, type FixtureName } from '../helpers/fixtures';

const T = 90_000;

/**
 * Short timing for the integration tests. 600 ms is the fastest scan speed
 * scan-core allows, so the speed cannot be shorter; the timeouts are.
 */
const FAST: RunTiming = { scanSpeedMs: 600, highlightTimeoutMs: 1500, expectTimeoutMs: 1000, hookTimeoutMs: 5000 };

function journeyOf(name: FixtureName): Journey {
  return JSON.parse(readFileSync(join(fixtureDir(name), 'journeys', `${name}.json`), 'utf8'));
}

async function run(name: FixtureName, journeys: Journey[] = [journeyOf(name)], extra: Partial<Parameters<typeof runApp>[0]> = {}) {
  return runApp({
    appName: name,
    appDir: fixtureDir(name),
    journeys: journeys.map((journey) => ({ journey })),
    changedFiles: ['x.ts'],
    timing: FAST,
    ...extra,
  });
}

function hashDir(dir: string): string {
  const h = createHash('sha256');
  const walk = (d: string) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(n).update(readFileSync(p));
    }
  };
  walk(dir);
  return h.digest('hex');
}

describe('runner against the fixtures (short timing)', () => {
  it('clean-pass: every step passes within the press budget, and the build is unchanged', async () => {
    const before = hashDir(join(fixtureDir('clean-pass'), 'dist'));
    const [r] = await run('clean-pass');
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'passed', 'passed', 'passed', 'passed']);
    expect(r!.passed).toBe(true);
    expect(r!.autopsy).toBeUndefined();
    expect(r!.pressesUsed).toBe(5);
    expect(r!.pressesUsed).toBeLessThanOrEqual(r!.maxPresses);
    expect(hashDir(join(fixtureDir('clean-pass'), 'dist'))).toBe(before);
  }, T);

  it('sets the injected scan speed on the engine through the hook', async () => {
    let speed: unknown;
    const [r] = await run('paused-start', undefined, {
      timing: { ...FAST, scanSpeedMs: 700 },
      inspect: async (evaluate) => {
        speed = await evaluate('window.__neverTrapped.getConfig().scanSpeedMs');
      },
    });
    expect(r!.passed).toBe(true);
    expect(speed).toBe(700);
  }, T);

  it('dialog-trap: fails with "focus lost / no route back" at the step that opens the unmanaged dialog', async () => {
    const [r] = await run('dialog-trap');
    expect(r!.steps.map((s) => s.status)).toEqual(['failed', 'not-run', 'not-run', 'not-run']);
    expect(r!.steps[0]!.reason).toBe('focus lost / no route back');
    expect(r!.autopsy).toMatchObject({
      journeyName: 'Open the note, then say hello',
      app: 'dialog-trap',
      stepIndex: 0,
      step: { select: 'Open note' },
      note: UNMANAGED_DIALOG_NOTE,
      dialogName: 'Note',
      screenId: 'note',
      target: 'Open note',
      failureReason: 'focus lost / no route back',
      pressesUsed: r!.pressesUsed,
      pressBudget: 12,
      repairHint: UNMANAGED_DIALOG_HINT,
      changedFiles: ['x.ts'],
    });
  }, T);

  it('outside-group: fails with "not in any scan group"', async () => {
    const [r] = await run('outside-group');
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'passed', 'failed', 'not-run']);
    expect(r!.autopsy).toMatchObject({ failureReason: 'not in any scan group', target: 'Help', screenId: 'home', lastHighlightedGroupId: 'main' });
  }, T);

  it('budget-too-low: fails with "press budget exceeded" without going over', async () => {
    const [r] = await run('budget-too-low');
    expect(r!.steps.map((s) => s.status)).toEqual(['failed', 'not-run']);
    expect(r!.autopsy).toMatchObject({ failureReason: 'press budget exceeded', pressesUsed: 2, pressBudget: 2 });
    expect(r!.pressesUsed).toBe(2);
  }, T);

  it('hidden-target: fails with "hidden or disabled"', async () => {
    const [r] = await run('hidden-target');
    expect(r!.steps.map((s) => s.status)).toEqual(['failed', 'not-run']);
    expect(r!.autopsy).toMatchObject({ failureReason: 'hidden or disabled', target: 'Goodbye' });
  }, T);

  it('paused-start: the engine waits paused; the first press resumes and is counted', async () => {
    const served = await serveDist(fixtureDir('paused-start'));
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(served.url);
      await page.waitForFunction('!!window.__neverTrapped');
      await page.waitForTimeout(2500);
      const idle = (await page.evaluate('window.__neverTrapped.getEvents().map((e) => e.type)')) as string[];
      expect(idle).toEqual(['highlight']);
      expect(await page.evaluate('window.__neverTrapped.getState()')).toBe('Paused');
    } finally {
      await browser.close();
      await served.stop();
    }
    let types: string[] = [];
    const [r] = await run('paused-start', undefined, {
      inspect: async (evaluate) => {
        types = (await evaluate('window.__neverTrapped.getEvents().map((e) => e.type)')) as string[];
      },
    });
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'passed']);
    expect(r!.pressesUsed).toBe(3);
    expect(types.slice(0, 2)).toEqual(['highlight', 'resume']);
  }, T);

  it('each journey gets a fresh page: no state carries over', async () => {
    const j = journeyOf('clean-pass');
    const logs: number[] = [];
    const results = await run('clean-pass', [j, j], {
      inspect: async (evaluate) => {
        logs.push((await evaluate('window.__neverTrapped.getEvents().filter((e) => e.type === "activate").length')) as number);
      },
    });
    expect(results.map((r) => r.passed)).toEqual([true, true]);
    expect(results[0]!.pressesUsed).toBe(results[1]!.pressesUsed);
    expect(logs).toEqual([2, 2]);
  }, T);
});

describe('modal dialogs the scan engine does not manage (unmanaged-dialog fixture)', () => {
  const journey = (file: string): Journey =>
    JSON.parse(readFileSync(join(fixtureDir('unmanaged-dialog'), 'journeys', `${file}.json`), 'utf8'));

  it('fails at the step that opens it, even though Yes would finish the task', async () => {
    const [r] = await run('unmanaged-dialog');
    expect(r!.steps.map((s) => s.status)).toEqual(['failed', 'not-run', 'not-run']);
    expect(r!.steps[0]!.reason).toBe('focus lost / no route back');
    expect(r!.autopsy).toEqual({
      journeyName: 'Clear through a confirm dialog the engine does not manage',
      app: 'unmanaged-dialog',
      stepIndex: 0,
      step: { select: 'Clear' },
      note: UNMANAGED_DIALOG_NOTE,
      dialogName: 'Clear the sentence?',
      screenId: 'confirm',
      lastHighlightedGroupId: expect.any(String),
      lastHighlightedItemId: 'main/clear',
      target: 'Clear',
      failureReason: 'focus lost / no route back',
      pressesUsed: r!.pressesUsed,
      pressBudget: 12,
      repairHint: UNMANAGED_DIALOG_HINT,
      changedFiles: ['x.ts'],
    });
  }, T);

  it('passes a dialog opened with openDialog, while it is open and after it closes', async () => {
    const [r] = await run('unmanaged-dialog', [journey('managed-dialog')]);
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'passed', 'passed', 'passed']);
    expect(r!.autopsy).toBeUndefined();
  }, T);

  it('ignores a non-modal role="dialog" and modal dialogs that are hidden', async () => {
    let dialogs: unknown;
    const [r] = await run('unmanaged-dialog', [journey('non-modal-dialog')], {
      inspect: async (evaluate) => {
        dialogs = await evaluate('[...document.querySelectorAll("[role=dialog], [role=alertdialog], dialog")].map((d) => [d.getAttribute("aria-label"), d.hidden || !d.getClientRects().length])');
      },
    });
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'passed']);
    expect(dialogs).toEqual([
      ['Tips', false],
      ['Clear the sentence?', true],
      [null, true],
      ['Saved', true],
      ['Closed', true],
    ]);
  }, T);
});

describe('spoken expectations (speaks fixture)', () => {
  it('passes when the last spoken text matches, including punctuation', async () => {
    const [r] = await run('speaks');
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'passed']);
  }, T);

  it('fails on a different phrase, with the expected value and no reason or hint', async () => {
    const j: Journey = { name: 'Wrong phrase', app: 'speaks', maxPresses: 6, steps: [{ select: 'Say thank you' }, { expect: { spoken: 'Hello, how are you?' } }] };
    const t0 = Date.now();
    const [r] = await run('speaks', [j]);
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'failed']);
    expect(r!.autopsy).toMatchObject({ expectedKind: 'spoken', expectedValue: 'Hello, how are you?' });
    expect(r!.autopsy!.failureReason).toBeUndefined();
    expect(r!.autopsy!.repairHint).toBeUndefined();
    // The injected 1 s expectation timeout is used, not the 3 s default.
    expect(Date.now() - t0).toBeLessThan(15_000);
  }, T);

  it('fails when the page hook has no getLastSpoken accessor', async () => {
    const j: Journey = { name: 'No speech', app: 'paused-start', maxPresses: 3, steps: [{ select: 'Start' }, { expect: { spoken: 'Started' } }] };
    const [r] = await run('paused-start', [j]);
    expect(r!.steps.map((s) => s.status)).toEqual(['passed', 'failed']);
    expect(r!.autopsy).toMatchObject({ expectedKind: 'spoken', expectedValue: 'Started' });
  }, T);
});

describe('smoke test at real timing', () => {
  it('clean-pass passes with the default timing', async () => {
    expect(DEFAULT_TIMING).toEqual({ scanSpeedMs: TEST_SCAN_SPEED_MS, expectTimeoutMs: 3000, hookTimeoutMs: HOOK_TIMEOUT_MS });
    let speed: unknown;
    const [r] = await runApp({
      appName: 'clean-pass',
      appDir: fixtureDir('clean-pass'),
      journeys: [{ journey: journeyOf('clean-pass') }],
      inspect: async (evaluate) => {
        speed = await evaluate('window.__neverTrapped.getConfig().scanSpeedMs');
      },
    });
    expect(r!.passed).toBe(true);
    expect(speed).toBe(TEST_SCAN_SPEED_MS);
  }, T);
});

describe('smoke test at real timing: one-group screen', () => {
  it('budget-too-low reports "press budget exceeded" with the default timing', async () => {
    const [r] = await runApp({ appName: 'budget-too-low', appDir: fixtureDir('budget-too-low'), journeys: [{ journey: journeyOf('budget-too-low') }] });
    expect(r!.autopsy).toMatchObject({ failureReason: 'press budget exceeded', pressesUsed: 2, pressBudget: 2 });
  }, T);
});

describe('runner without a usable page', () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'nt-run-'));
  const j: Journey = { name: 'Any', app: 'x', maxPresses: 5, steps: [{ select: 'Hello' }, { expect: { text: 'Hi' } }] };

  it('reports a missing dist folder and never starts a browser', async () => {
    const dir = tmp();
    try {
      const launch = vi.fn();
      const serve = vi.fn();
      const rs = await runApp({ appName: 'x', appDir: dir, journeys: [{ journey: j }, { journey: j }], launch, serve });
      expect(launch).not.toHaveBeenCalled();
      expect(serve).not.toHaveBeenCalled();
      expect(rs).toHaveLength(2);
      for (const r of rs) {
        expect(r.steps.map((s) => s.status)).toEqual(['failed', 'not-run']);
        expect(r.autopsy!.note).toContain('not built');
        expect(r.autopsy!.note).toContain(join(dir, 'dist'));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails with "page hook not found" when the page never installs the hook', async () => {
    expect(HOOK_TIMEOUT_MS).toBe(10_000);
    const dir = tmp();
    try {
      mkdirSync(join(dir, 'dist'));
      writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><html><body><button>Hello</button></body></html>');
      const t0 = Date.now();
      const [r] = await runApp({ appName: 'x', appDir: dir, journeys: [{ journey: j }], timing: { hookTimeoutMs: 1500 } });
      expect(Date.now() - t0).toBeGreaterThanOrEqual(1500);
      expect(r!.steps.map((s) => s.status)).toEqual(['failed', 'not-run']);
      expect(r!.pressesUsed).toBe(0);
      expect(r!.autopsy!.note).toBe('The page hook window.__neverTrapped was not found within 1.5 seconds of loading.');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, T);
});