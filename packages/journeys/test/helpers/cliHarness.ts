import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureDir, type FixtureName } from './fixtures';

const here = dirname(fileURLToPath(import.meta.url));
export const PKG_DIR = join(here, '..', '..');
export const REPO_ROOT = join(PKG_DIR, '..', '..');
const TSX_CLI = join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const CLI = join(PKG_DIR, 'src', 'cli', 'index.ts');

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8' });
}

/** A throwaway git repo with `apps/<fixture>/{dist,journeys}` for each fixture, committed. */
export function makeRepo(apps: FixtureName[], opts: { lastPass?: string } = {}): { dir: string; head: string } {
  const dir = mkdtempSync(join(tmpdir(), 'nt-cli-'));
  for (const a of apps) {
    cpSync(join(fixtureDir(a), 'dist'), join(dir, 'apps', a, 'dist'), { recursive: true });
    cpSync(join(fixtureDir(a), 'journeys'), join(dir, 'apps', a, 'journeys'), { recursive: true });
  }
  writeFileSync(join(dir, '.gitignore'), '.journeys/\n');
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'fixtures');
  const head = git(dir, 'rev-parse', 'HEAD').trim();
  if (opts.lastPass !== undefined) {
    mkdirSync(join(dir, '.journeys'), { recursive: true });
    writeFileSync(join(dir, '.journeys', 'last-pass'), opts.lastPass);
  }
  return { dir, head };
}

export interface CliRun {
  code: number | null;
  stdout: string;
  stderr: string;
  pid: number;
  startedAtMs: number;
}

/** Spawns the real CLI. Rejects if it does not exit on its own within `timeoutMs`. */
export function runCli(cwd: string, args: string[], timeoutMs = 150_000): Promise<CliRun> {
  return new Promise((resolve, reject) => {
    const startedAtMs = Date.now();
    const child = spawn(process.execPath, [TSX_CLI, CLI, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The CLI did not exit within ${timeoutMs} ms. Output:\n${stdout}\n${stderr}`));
    }, timeoutMs);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, pid: child.pid!, startedAtMs });
    });
  });
}

/** Process ids of Playwright's Chromium processes now running. */
export function playwrightBrowserPids(): Set<number> {
  if (process.platform === 'win32') {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name LIKE '%chrome%'\" | Where-Object { $_.CommandLine -like '*ms-playwright*' } | ForEach-Object { $_.ProcessId }"],
      { encoding: 'utf8' },
    );
    return new Set(out.split(/\s+/).filter(Boolean).map(Number));
  }
  const out = execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
  return new Set(
    out
      .split('\n')
      .filter((l) => l.includes('ms-playwright') && /chrom|headless/i.test(l))
      .map((l) => Number(l.trim().split(/\s+/)[0])),
  );
}

/**
 * Processes still running whose parent was the CLI. Windows keeps the parent
 * id of a dead parent, so leftovers of the CLI show up here. Windows also
 * reuses ids, so only processes created after the CLI started count.
 */
export function childrenOf(pid: number, startedAtMs: number): number[] {
  if (process.platform !== 'win32') return [];
  const script = `Get-CimInstance Win32_Process -Filter "ParentProcessId=${Number(pid)}" | Where-Object { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() -ge ${Math.floor(startedAtMs) - 1000} } | ForEach-Object { $_.ProcessId }`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  return out.split(/\s+/).filter(Boolean).map(Number);
}

export function servedUrls(stdout: string): string[] {
  return [...stdout.matchAll(/^Serving \S+ at (\S+)$/gm)].map((m) => m[1]!);
}