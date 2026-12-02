import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatSummary } from '../../src/cli/formatReport';
import { NO_APPS_MESSAGE, selectApps, unknownAppMessage } from '../../src/cli/selectApps';
import { nodeReportFs, readLastPass, updateLastPass, writeReport } from '../../src/report/reportWriter';
import type { RunReport } from '../../src/report/types';

const passing: RunReport = {
  startedAt: '2026-12-02T10:00:00.000Z',
  endedAt: '2026-12-02T10:00:05.000Z',
  apps: ['talk-board'],
  journeys: [{ name: 'Say hi', app: 'talk-board', maxPresses: 12, pressesUsed: 5, passed: true, steps: [{ index: 0, step: { select: 'Hi' }, status: 'passed' }] }],
};

describe('report files on disk', () => {
  it('creates the .journeys folder when it is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nt-rep-'));
    try {
      const reportPath = join(dir, '.journeys', 'report.json');
      expect(existsSync(join(dir, '.journeys'))).toBe(false);
      writeReport(nodeReportFs, reportPath, passing);
      expect(JSON.parse(readFileSync(reportPath, 'utf8'))).toEqual(passing);
      const lp = join(dir, '.journeys', 'last-pass');
      expect(readLastPass(lp)).toEqual({ exists: false });
      expect(updateLastPass(nodeReportFs, lp, passing, { ranAllApps: true, currentCommit: 'abc1234' })).toBe('written');
      expect(readLastPass(lp)).toEqual({ exists: true, commit: 'abc1234' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips the last-pass file when there is no git commit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nt-rep-'));
    try {
      const lp = join(dir, '.journeys', 'last-pass');
      expect(updateLastPass(nodeReportFs, lp, passing, { ranAllApps: true, currentCommit: null })).toBe('no-git');
      expect(existsSync(lp)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('cli messages', () => {
  it('no apps: a clear message and an empty selection', () => {
    expect(selectApps([])).toEqual({ apps: [] });
    expect(NO_APPS_MESSAGE).toBe('No apps with a journeys folder were found under apps/.');
  });
  it('unknown app lists the known apps', () => {
    expect(unknownAppMessage('nope', ['family-phone', 'talk-board'])).toBe('There is no app named "nope". Known apps: family-phone, talk-board.');
  });
  it('summary counts passing journeys', () => {
    expect(formatSummary(passing)).toBe('1 of 1 journeys passed.');
  });
});