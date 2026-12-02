/**
 * The journeys command. Runs every journey of every app (or one app) with the
 * switch only, prints each result and autopsy, writes .journeys/report.json
 * and, after a full passing run of every app, .journeys/last-pass.
 */
import { join, relative, resolve } from 'node:path';
import { getChangedFiles, nodeGit } from '../autopsy/gitDiff';
import { listAppsWithJourneys, loadJourneys, nodeFileSystem, type LoadedJourney } from '../loader/journeyLoader';
import { LAST_PASS_FILE, nodeReportFs, readLastPass, REPORT_DIR, REPORT_FILE, updateLastPass, writeReport } from '../report/reportWriter';
import type { JourneyRunResult, RunReport } from '../report/types';
import { runApp } from '../runner/runner';
import { exitCode, formatJourneyResult, formatSummary } from './formatReport';
import { NO_APPS_MESSAGE, selectApps, unknownAppMessage } from './selectApps';

export const USAGE = [
  'Usage: npm run journeys [-- --app <name>] [--apps-dir <path>]',
  '',
  '  --app <name>       Run only the journeys of this app.',
  '  --apps-dir <path>  Look for apps in this folder instead of apps/.',
  '  --help             Show this help.',
  '',
  'Exit code 0 when every journey passes, 1 otherwise.',
].join('\n');

export interface CliArgs {
  help: boolean;
  app?: string;
  appsDir?: string;
}

export function parseArgs(argv: readonly string[]): CliArgs | { error: string } {
  const args: CliArgs = { help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const [flag, inline] = a.startsWith('--') && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined];
    if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--app' || flag === '--apps-dir') {
      const v = inline ?? argv[++i];
      if (!v || v.startsWith('--')) return { error: `${flag} needs a value.` };
      if (flag === '--app') args.app = v;
      else args.appsDir = v;
    } else return { error: `Unknown option: ${a}` };
  }
  return args;
}

export interface CliIo {
  cwd: string;
  out(line: string): void;
  err(line: string): void;
}

export interface CliDeps {
  runApp?: typeof runApp;
}

export async function main(argv: readonly string[], io: CliIo, deps: CliDeps = {}): Promise<number> {
  const parsed = parseArgs(argv);
  if ('error' in parsed) {
    io.err(parsed.error);
    io.err(USAGE);
    return 1;
  }
  if (parsed.help) {
    io.out(USAGE);
    return 0;
  }
  const repoRoot = io.cwd;
  const appsRoot = resolve(repoRoot, parsed.appsDir ?? 'apps');
  const fs = nodeFileSystem();

  const known = listAppsWithJourneys(fs, appsRoot);
  const sel = selectApps(known, parsed.app);
  if ('error' in sel) {
    io.err(unknownAppMessage(sel.requested, sel.known));
    return 1;
  }
  if (sel.apps.length === 0) {
    io.err(parsed.appsDir ? NO_APPS_MESSAGE.replace('apps/', `${parsed.appsDir}`) : NO_APPS_MESSAGE);
    return 1;
  }

  // Check every journey file before any browser opens.
  const load = loadJourneys(fs, appsRoot, sel.apps);
  if (load.errors.length > 0 || load.emptyApps.length > 0) {
    for (const e of load.errors) io.err(`${relative(repoRoot, e.filePath)}: ${e.message}`);
    for (const a of load.emptyApps) io.err(`No journeys were found for ${a}.`);
    return 1;
  }

  const git = nodeGit(repoRoot);
  const lastPassPath = join(repoRoot, REPORT_DIR, LAST_PASS_FILE);
  const changedFiles = getChangedFiles(git, readLastPass(lastPassPath));
  const startedAt = new Date().toISOString();
  const results: JourneyRunResult[] = [];
  const byApp = new Map<string, LoadedJourney[]>();
  for (const l of load.loaded) byApp.set(l.journey.app, [...(byApp.get(l.journey.app) ?? []), l]);

  for (const app of sel.apps) {
    const journeys = byApp.get(app) ?? [];
    io.out(`Running ${journeys.length} journey(s) for ${app}.`);
    const rs = await (deps.runApp ?? runApp)({
      appName: app,
      appDir: join(appsRoot, app),
      journeys: journeys.map((l) => ({ journey: l.journey, file: relative(repoRoot, l.filePath) })),
      changedFiles,
      onServe: (url) => io.out(`Serving ${app} at ${url}`),
    });
    for (const r of rs) {
      io.out(formatJourneyResult(r));
      io.out('');
      results.push(r);
    }
  }

  const report: RunReport = { startedAt, endedAt: new Date().toISOString(), apps: sel.apps, journeys: results };
  const reportPath = join(repoRoot, REPORT_DIR, REPORT_FILE);
  writeReport(nodeReportFs, reportPath, report);
  const ranAllApps = parsed.app === undefined && parsed.appsDir === undefined;
  const outcome = updateLastPass(nodeReportFs, lastPassPath, report, { ranAllApps, currentCommit: git.currentCommit() });
  io.out(formatSummary(report));
  io.out(`Report written to ${relative(repoRoot, reportPath)}.`);
  if (outcome === 'written') io.out(`Every journey passed. Saved this commit in ${relative(repoRoot, lastPassPath)}.`);
  if (outcome === 'no-git') io.out('Note: this folder has no git commit, so the last passing run was not saved.');
  return exitCode(report);
}