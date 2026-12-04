import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { main, parseArgs, USAGE } from '../../src/cli/main';
import type { RunReport } from '../../src/report/types';
import { childrenOf, makeRepo, playwrightBrowserPids, runCli, servedUrls } from '../helpers/cliHarness';

const T = 180_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const repo = (...a: Parameters<typeof makeRepo>) => {
  const r = makeRepo(...a);
  dirs.push(r.dir);
  return r;
};

async function waitUntil(check: () => boolean, ms = 10_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return check();
}

async function expectNothingLeftRunning(before: Set<number>, run: { pid: number; startedAtMs: number; stdout: string }): Promise<void> {
  const { stdout } = run;
  const urls = servedUrls(stdout);
  expect(urls.length).toBeGreaterThan(0);
  for (const url of urls) await expect(fetch(url)).rejects.toThrow();
  const clean = await waitUntil(() => [...playwrightBrowserPids()].every((p) => before.has(p)));
  expect(clean, 'a Chromium process from the run is still running').toBe(true);
  const leftover = await waitUntil(() => childrenOf(run.pid, run.startedAtMs).length === 0);
  expect(leftover, 'a process started by the CLI is still running').toBe(true);
}

describe('leftover-process check', () => {
  it.runIf(process.platform === 'win32')('detects a real orphan left behind by a parent that exited', async () => {
    const startedAtMs = Date.now();
    const orphanScript = 'setTimeout(() => {}, 20000)';
    const parentScript = `const { spawn } = require('node:child_process'); const c = spawn(process.execPath, ['-e', ${JSON.stringify(orphanScript)}], { detached: true, stdio: 'ignore' }); c.unref(); console.log(c.pid);`;
    const parent = spawn(process.execPath, ['-e', parentScript], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    parent.stdout.on('data', (d) => (out += d));
    await new Promise((r) => parent.on('close', r));
    const orphan = Number(out.trim());
    try {
      expect(childrenOf(parent.pid!, startedAtMs)).toEqual([orphan]);
    } finally {
      process.kill(orphan);
    }
    expect(await waitUntil(() => childrenOf(parent.pid!, startedAtMs).length === 0)).toBe(true);
  }, 60_000);
});

describe('final gate: a trapped app blocks the run', () => {
  it('exits 1, keeps the previous last-pass, writes a complete report, and leaves nothing running', async () => {
    const previous = '0123456789abcdef0123456789abcdef01234567\n';
    const { dir } = repo(['clean-pass', 'dialog-trap'], { lastPass: previous });
    const before = playwrightBrowserPids();

    const r = await runCli(dir, []);

    expect(r.code, r.stderr).toBe(1);
    expect(r.stdout).toContain('PASS  Say: I am thirsty (clean-pass)');
    expect(r.stdout).toContain('FAIL  Open the note, then say hello (dialog-trap)');
    expect(r.stdout).toContain('  [FAIL]    1. select "Open note" (focus lost / no route back)');
    expect(r.stdout).toContain('  What happened: A dialog is on screen that the scan engine does not manage, so it has no Back item that closes it.');
    expect(r.stdout).toContain('  Dialog: Note');
    expect(r.stdout).toContain('  Reason: focus lost / no route back');
    expect(r.stdout).toContain('  Hint: Open the dialog with engine.openDialog(...) so it gets a Back item that closes it and returns focus.');
    expect(r.stdout).toContain('1 of 2 journeys passed.');

    expect(readFileSync(join(dir, '.journeys', 'last-pass'), 'utf8')).toBe(previous);

    const report = JSON.parse(readFileSync(join(dir, '.journeys', 'report.json'), 'utf8')) as RunReport;
    expect(Date.parse(report.startedAt)).toBeLessThanOrEqual(Date.parse(report.endedAt));
    expect(report.apps).toEqual(['clean-pass', 'dialog-trap']);
    expect(report.journeys.map((j) => [j.app, j.passed])).toEqual([
      ['clean-pass', true],
      ['dialog-trap', false],
    ]);
    for (const j of report.journeys) {
      const file = JSON.parse(readFileSync(join(dir, j.file!), 'utf8'));
      expect(j.steps.map((s) => s.step)).toEqual(file.steps);
      expect(j.maxPresses).toBe(file.maxPresses);
      expect(j.pressesUsed).toBeGreaterThan(0);
    }
    const trap = report.journeys[1]!;
    expect(trap.steps.map((s) => s.status)).toEqual(['failed', 'not-run', 'not-run', 'not-run']);
    expect(trap.steps[0]!.reason).toBe('focus lost / no route back');
    expect(trap.autopsy).toMatchObject({
      journeyName: 'Open the note, then say hello',
      app: 'dialog-trap',
      stepIndex: 0,
      screenId: 'note',
      dialogName: 'Note',
      target: 'Open note',
      failureReason: 'focus lost / no route back',
      pressBudget: 12,
      pressesUsed: trap.pressesUsed,
      changedFilesNote: 'The commit of the last passing run was not found, so the run cannot be compared.',
    });
    expect(trap.autopsy!.repairHint).toBeTruthy();
    expect(report.journeys[0]!.autopsy).toBeUndefined();

    await expectNothingLeftRunning(before, r);
  }, T);
});

describe('cli runs', () => {
  it('a full pass of every app exits 0 and saves the commit as the last pass', async () => {
    const { dir, head } = repo(['clean-pass']);
    const before = playwrightBrowserPids();
    const r = await runCli(dir, []);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(readFileSync(join(dir, '.journeys', 'last-pass'), 'utf8').trim()).toBe(head);
    const report = JSON.parse(readFileSync(join(dir, '.journeys', 'report.json'), 'utf8')) as RunReport;
    expect(report.journeys).toHaveLength(1);
    expect(report.journeys[0]!.passed).toBe(true);
    await expectNothingLeftRunning(before, r);
  }, T);

  it('a run limited with --app leaves the last pass unchanged, even when it passes', async () => {
    const { dir } = repo(['clean-pass', 'dialog-trap'], { lastPass: 'keep-me\n' });
    const r = await runCli(dir, ['--app', 'clean-pass']);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(readFileSync(join(dir, '.journeys', 'last-pass'), 'utf8')).toBe('keep-me\n');
    const report = JSON.parse(readFileSync(join(dir, '.journeys', 'report.json'), 'utf8')) as RunReport;
    expect(report.apps).toEqual(['clean-pass']);
    expect(r.stdout).not.toContain('dialog-trap');
  }, T);
});

describe('cli checks that stop before any browser opens', () => {
  function io(cwd: string) {
    const out: string[] = [];
    const err: string[] = [];
    return { io: { cwd, out: (l: string) => void out.push(l), err: (l: string) => void err.push(l) }, out, err };
  }

  it('--app with an unknown name prints the name and the known apps', async () => {
    const { dir } = repo(['clean-pass', 'dialog-trap']);
    const h = io(dir);
    const runApp = vi.fn();
    expect(await main(['--app', 'nope'], h.io, { runApp })).toBe(1);
    expect(h.err).toEqual(['There is no app named "nope". Known apps: clean-pass, dialog-trap.']);
    expect(runApp).not.toHaveBeenCalled();
  });

  it('an invalid journey file exits 1 with its path and field, and no browser', async () => {
    const { dir } = repo(['clean-pass']);
    writeFileSync(join(dir, 'apps', 'clean-pass', 'journeys', 'broken.json'), JSON.stringify({ name: 'x', app: 'clean-pass', maxPresses: -1, steps: [] }));
    const h = io(dir);
    const runApp = vi.fn();
    expect(await main([], h.io, { runApp })).toBe(1);
    expect(h.err).toEqual([`${join('apps', 'clean-pass', 'journeys', 'broken.json')}: Invalid field: maxPresses`]);
    expect(runApp).not.toHaveBeenCalled();
    expect(existsSync(join(dir, '.journeys', 'report.json'))).toBe(false);
  });

  it('an app with no journey files exits 1', async () => {
    const { dir } = repo(['clean-pass']);
    mkdirSync(join(dir, 'apps', 'family-phone', 'journeys'), { recursive: true });
    const h = io(dir);
    const runApp = vi.fn();
    expect(await main([], h.io, { runApp })).toBe(1);
    expect(h.err).toEqual(['No journeys were found for family-phone.']);
    expect(runApp).not.toHaveBeenCalled();
  });

  it('no apps at all exits 1 with a clear message', async () => {
    const { dir } = repo([]);
    const h = io(dir);
    expect(await main([], h.io)).toBe(1);
    expect(h.err).toEqual(['No apps with a journeys folder were found under apps/.']);
  });

  it('a bad option prints the usage and exits 1; --help exits 0', async () => {
    const h = io('.');
    expect(await main(['--fast'], h.io)).toBe(1);
    expect(h.err).toEqual(['Unknown option: --fast', USAGE]);
    const h2 = io('.');
    expect(await main(['--help'], h2.io)).toBe(0);
    expect(h2.out).toEqual([USAGE]);
  });

  it('parses --app and --apps-dir in both forms', () => {
    expect(parseArgs(['--app', 'talk-board'])).toEqual({ help: false, app: 'talk-board' });
    expect(parseArgs(['--app=talk-board', '--apps-dir', 'x'])).toEqual({ help: false, app: 'talk-board', appsDir: 'x' });
    expect(parseArgs(['--app'])).toEqual({ error: '--app needs a value.' });
  });
});