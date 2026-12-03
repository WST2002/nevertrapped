// Hook: PreToolUse on shell commands. Runs the journey gate before `git commit`.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isGitCommitCommand } from '../lib/isGitCommitCommand.mjs';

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

function commandFromEvent(evt) {
  if (!evt || typeof evt !== 'object') return undefined;
  return (
    str(evt.tool_input?.command) ??
    str(evt.tool_input?.cmd) ??
    str(evt.tool_input?.script) ??
    str(evt.command)
  );
}

async function main() {
  const raw = (await readStdin()).trim();
  if (!raw) return 0;
  let command;
  try {
    command = commandFromEvent(JSON.parse(raw));
  } catch {
    return 0;
  }
  if (!command) return 0;
  if (!isGitCommitCommand(command)) return 0;

  const gatePath = process.env.JOURNEY_GATE_SCRIPT || path.join(root, 'scripts', 'journey-gate.mjs');
  const res = spawnSync(process.execPath, [gatePath], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });

  if (!res.error && res.status === 0) {
    process.stdout.write(res.stdout ?? '');
    return 0;
  }

  const out = (res.stdout ?? '') + (res.stderr ?? '') + (res.error ? `\n${res.error.message}` : '');
  process.stderr.write(
    'Commit blocked: journeys failed. Trap autopsy:\n' +
      out +
      '\nFix the app code so the journeys pass, then commit again.',
  );
  return 2;
}

main().then((code) => process.exit(code));
