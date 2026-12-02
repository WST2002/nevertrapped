import * as fs from 'node:fs';
import { dirname } from 'node:path';
import { journeyPassed, type RunReport } from './types';

export interface ReportFs {
  ensureDir(path: string): void;
  writeFile(path: string, content: string): void;
}

export const REPORT_DIR = '.journeys';
export const REPORT_FILE = 'report.json';
export const LAST_PASS_FILE = 'last-pass';

/** Writes the report, replacing any earlier one. Creates the folder if needed. */
export function writeReport(rfs: ReportFs, reportPath: string, report: RunReport): void {
  rfs.ensureDir(dirname(reportPath));
  rfs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
}

export type LastPassOutcome = 'written' | 'not-all-passed' | 'limited-run' | 'no-git' | 'no-journeys';

/**
 * Writes the commit to the last-pass file only when every journey passed and
 * the run covered every app. Otherwise the file is left as it was.
 */
export function updateLastPass(
  rfs: ReportFs,
  lastPassPath: string,
  report: RunReport,
  opts: { ranAllApps: boolean; currentCommit: string | null },
): LastPassOutcome {
  if (report.journeys.length === 0) return 'no-journeys';
  if (!report.journeys.every(journeyPassed)) return 'not-all-passed';
  if (!opts.ranAllApps) return 'limited-run';
  if (!opts.currentCommit) return 'no-git';
  rfs.ensureDir(dirname(lastPassPath));
  rfs.writeFile(lastPassPath, opts.currentCommit + '\n');
  return 'written';
}

export function readLastPass(path: string): { exists: boolean; commit?: string } {
  try {
    return { exists: true, commit: fs.readFileSync(path, 'utf8').trim() };
  } catch {
    return { exists: false };
  }
}

export const nodeReportFs: ReportFs = {
  ensureDir: (p) => void fs.mkdirSync(p, { recursive: true }),
  writeFile: (p, c) => fs.writeFileSync(p, c, 'utf8'),
};