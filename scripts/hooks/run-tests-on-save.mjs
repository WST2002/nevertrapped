// Hook: run the owning workspace's tests when a watched file is saved.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesWatchedPath } from '../lib/matchesWatchedPath.mjs';
import { owningWorkspace } from '../lib/ownsPackage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function readStdin(timeoutMs = 2000) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('');
    let data = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      process.stdin.removeAllListeners('data');
      process.stdin.removeAllListeners('end');
      process.stdin.removeAllListeners('error');
      process.stdin.pause();
      resolve(data);
    };
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

const str = (v) => (typeof v === 'string' && v !== '' ? v : undefined);

function pathFromEvent(evt) {
  if (!evt || typeof evt !== 'object') return undefined;
  return (
    str(evt.tool_input?.file_path) ??
    str(evt.tool_input?.path) ??
    str(evt.file_path) ??
    str(evt.filePath) ??
    str(evt.file) ??
    str(Array.isArray(evt.paths) ? evt.paths[0] : undefined) ??
    str(Array.isArray(evt.files) ? evt.files[0] : undefined)
  );
}

function pathFromEnv() {
  const list = process.env.FILE_PATHS;
  if (list) {
    const first = list.split(/[\r\n,]+/).map((s) => s.trim()).find((s) => s !== '');
    if (first) return first;
  }
  return str(process.env.FILE_PATH?.trim());
}

function toRepoRelative(p) {
  let rel = p;
  if (path.isAbsolute(p)) rel = path.relative(root, p);
  rel = rel.replace(/\\/g, '/');
  if (rel.startsWith('./')) rel = rel.slice(2);
  return rel;
}

async function main() {
  const raw = (await readStdin()).trim();
  let filePath;
  if (raw) {
    try {
      filePath = pathFromEvent(JSON.parse(raw));
    } catch {
      filePath = undefined;
    }
  }
  filePath ??= pathFromEnv();
  if (!filePath) return 0;

  const rel = toRepoRelative(filePath);
  if (!matchesWatchedPath(rel)) return 0;

  const ws = owningWorkspace(rel);
  if (!ws || !/^(packages|apps)\/[A-Za-z0-9._-]+$/.test(ws)) return 0;
  if (!existsSync(path.join(root, ws, 'package.json'))) {
    console.log(`No package.json in ${ws}; skipping tests.`);
    return 0;
  }

  const res = spawnSync('npm', ['test', '--workspace', ws, '--', '--run'], {
    stdio: 'inherit',
    cwd: root,
    shell: process.platform === 'win32',
  });
  const code = res.error || res.status === null ? 1 : res.status;
  if (code !== 0) {
    console.log(
      `Tests failed in ${ws}. Report each failing property test with its counterexample (the 'Counterexample:' line above).`,
    );
  }
  return code;
}

main().then((code) => process.exit(code));
