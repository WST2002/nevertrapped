#!/usr/bin/env node
import { main } from './main';

main(process.argv.slice(2), {
  cwd: process.cwd(),
  out: (line) => void process.stdout.write(line + '\n'),
  err: (line) => void process.stderr.write(line + '\n'),
}).then(
  (code) => {
    // Set the code and let Node exit on its own: a leaked browser or server
    // would keep the process alive, so tests can catch it.
    process.exitCode = code;
  },
  (err: unknown) => {
    process.stderr.write(`The journeys run stopped with an error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  },
);