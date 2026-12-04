/**
 * Runs an app's journeys in headless Chromium against its built `dist`
 * folder, with the switch key only.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium, type Browser } from 'playwright';
import { buildAutopsy, type AutopsyObservations, type ChangedFiles } from '../autopsy/autopsyBuilder';
import type { Journey } from '../loader/journeySchema';
import type { JourneyRunResult, StepRecord } from '../report/types';
import { checkForUnmanagedDialog } from './dialogCheck';
import { createDriver } from './driver';
import { HAS_HOOK_JS, setScanSpeedJs } from './pageScripts';
import { PressBudgetExceededError, realClock, type PressCounter } from './press';
import { serveDist, type Served } from './serve';
import { runExpectStep, runSelectStep, runSteps, type StepResult } from './stepRunner';
import { EXPECT_TIMEOUT_MS, pollUntil } from './waitForEvent';

export const TEST_SCAN_SPEED_MS = 600;
export const HOOK_TIMEOUT_MS = 10_000;

/** Timing the runner uses. Every value can be replaced, e.g. by tests. */
export interface RunTiming {
  /** Set on the engine through the page hook. scan-core clamps it to 600-3000 ms. */
  scanSpeedMs: number;
  /** No new scan event for this long, while scanning, means the scan stalled. Default 3 scan steps. */
  highlightTimeoutMs?: number;
  /** How long an expect step may take to show its value. */
  expectTimeoutMs: number;
  /** How long to wait for window.__neverTrapped after the page loads. */
  hookTimeoutMs: number;
}

export const DEFAULT_TIMING: Readonly<RunTiming> = Object.freeze({
  scanSpeedMs: TEST_SCAN_SPEED_MS,
  expectTimeoutMs: EXPECT_TIMEOUT_MS,
  hookTimeoutMs: HOOK_TIMEOUT_MS,
});

export function appNotBuiltNote(distDir: string): string {
  return `The app is not built: there is no folder ${distDir}. Build it first. The runner does not build apps.`;
}

export function hookNotFoundNote(timeoutMs: number): string {
  return `The page hook window.__neverTrapped was not found within ${timeoutMs / 1000} seconds of loading.`;
}

export interface JourneyInput {
  journey: Journey;
  file?: string;
}

export interface AppRunOptions {
  appName: string;
  /** Folder that holds the built `dist` folder. */
  appDir: string;
  journeys: JourneyInput[];
  changedFiles?: ChangedFiles;
  timing?: Partial<RunTiming>;
  launch?: () => Promise<Browser>;
  /** Called with the preview URL once the app is served. */
  onServe?: (url: string) => void;
  serve?: (appDir: string) => Promise<Served>;
  /** Called after each journey's steps, before its page closes. Read-only use (tests). */
  inspect?: (evaluate: (js: string) => Promise<unknown>, journey: Journey) => Promise<void>;
}

const now = () => performance.now();

function failedWithNote(input: JourneyInput, app: string, note: string, changedFiles?: ChangedFiles, pressesUsed = 0): JourneyRunResult {
  const { journey } = input;
  const steps: StepRecord[] = journey.steps.map((step, index) => ({ index, step, status: index === 0 ? 'failed' : 'not-run' }));
  const obs: AutopsyObservations = { journeyName: journey.name, app, stepIndex: 0, step: journey.steps[0]!, note };
  if (changedFiles !== undefined) obs.changedFiles = changedFiles;
  const r: JourneyRunResult = {
    name: journey.name,
    app,
    maxPresses: journey.maxPresses,
    pressesUsed,
    passed: false,
    steps,
    autopsy: buildAutopsy(obs),
  };
  if (input.file) r.file = input.file;
  return r;
}

function toResult(input: JourneyInput, app: string, results: StepResult[], counter: PressCounter, changedFiles?: ChangedFiles): JourneyRunResult {
  const { journey } = input;
  const steps: StepRecord[] = results.map((r, index) => {
    const rec: StepRecord = { index, step: journey.steps[index]!, status: r.status };
    if (r.status === 'failed' && r.reason) rec.reason = r.reason;
    return rec;
  });
  const res: JourneyRunResult = {
    name: journey.name,
    app,
    maxPresses: journey.maxPresses,
    pressesUsed: counter.used,
    passed: results.every((r) => r.status === 'passed'),
    steps,
  };
  if (input.file) res.file = input.file;
  const idx = results.findIndex((r) => r.status === 'failed');
  if (idx >= 0) {
    const f = results[idx] as Extract<StepResult, { status: 'failed' }>;
    const step = journey.steps[idx]!;
    const obs: AutopsyObservations = { journeyName: journey.name, app, stepIndex: idx, step, ...(f.facts ?? {}) };
    if (f.unmanagedDialog) {
      obs.unmanagedDialog = {
        name: f.unmanagedDialog.name,
        ...('select' in step ? { target: step.select } : {}),
        pressesUsed: counter.used,
        pressBudget: counter.budget,
      };
    } else if (f.reason) {
      obs.selectFailure = {
        target: f.target ?? ('select' in step ? step.select : ''),
        reason: f.reason,
        pressesUsed: counter.used,
        pressBudget: counter.budget,
      };
    } else if (f.expected) {
      obs.expectFailure = { value: f.expected.value, kind: f.expected.kind };
    }
    if (f.note !== undefined) obs.note = f.note;
    if (changedFiles !== undefined) obs.changedFiles = changedFiles;
    res.autopsy = buildAutopsy(obs);
  }
  return res;
}

async function runOne(browser: Browser, url: string, input: JourneyInput, opts: AppRunOptions): Promise<JourneyRunResult> {
  const { journey } = input;
  const timing: RunTiming = { ...DEFAULT_TIMING, ...opts.timing };
  const hookTimeout = timing.hookTimeoutMs;
  const counter: PressCounter = { used: 0, budget: journey.maxPresses };
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    if (journey.storage && Object.keys(journey.storage).length > 0) {
      await context.addInitScript((entries: Record<string, string>) => {
        try {
          for (const [k, v] of Object.entries(entries)) window.localStorage.setItem(k, v);
        } catch {
          // Storage not available: the journey will show it.
        }
      }, journey.storage);
    }
    const page = await context.newPage();
    const evaluate = (js: string) => page.evaluate(js);
    const driver = createDriver({
      evaluate,
      page: { keyboard: { down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k) } },
      clock: { wait: realClock.wait, now },
      counter,
    });
    await page.goto(url);
    const hook = await pollUntil(driver, async () => ((await evaluate(HAS_HOOK_JS)) ? true : undefined), hookTimeout, 50);
    if (!hook) return failedWithNote(input, opts.appName, hookNotFoundNote(hookTimeout), opts.changedFiles);
    await evaluate(setScanSpeedJs(timing.scanSpeedMs));
    const start = await driver.read();
    const homeScreenId = start?.tree?.screenId ?? '';
    if (start?.state === 'Paused') {
      try {
        await driver.press();
      } catch (err) {
        if (!(err instanceof PressBudgetExceededError)) throw err;
      }
    }
    const results = await runSteps(journey.steps, {
      runSelectStep: (s) =>
        runSelectStep(driver, s.select, {
          homeScreenId,
          ...(timing.highlightTimeoutMs !== undefined ? { highlightTimeoutMs: timing.highlightTimeoutMs } : {}),
        }),
      runExpectStep: (s) => runExpectStep(driver, s, timing.expectTimeoutMs),
      checkScreen: () => checkForUnmanagedDialog(driver),
    });
    if (opts.inspect) await opts.inspect(evaluate, journey);
    return toResult(input, opts.appName, results, counter, opts.changedFiles);
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n')[0] : String(err);
    return failedWithNote(input, opts.appName, `The run stopped with an error: ${msg}`, opts.changedFiles, counter.used);
  } finally {
    await context.close().catch(() => {});
  }
}

/** Runs every journey of one app, one after another, each in a fresh page. */
export async function runApp(opts: AppRunOptions): Promise<JourneyRunResult[]> {
  const distDir = join(opts.appDir, 'dist');
  if (!existsSync(distDir)) {
    return opts.journeys.map((j) => failedWithNote(j, opts.appName, appNotBuiltNote(distDir), opts.changedFiles));
  }
  let served: Served | null = null;
  let browser: Browser | null = null;
  try {
    served = await (opts.serve ?? serveDist)(opts.appDir);
    opts.onServe?.(served.url);
    browser = await (opts.launch ?? (() => chromium.launch({ headless: true })))();
    const results: JourneyRunResult[] = [];
    for (const j of opts.journeys) results.push(await runOne(browser, served.url, j, opts));
    return results;
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n')[0] : String(err);
    return opts.journeys.map((j) => failedWithNote(j, opts.appName, `The run could not start: ${msg}`, opts.changedFiles));
  } finally {
    await browser?.close().catch(() => {});
    await served?.stop().catch(() => {});
  }
}