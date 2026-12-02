import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPAIR_HINTS } from '../../src/autopsy/repairHints';
import { FAILURE_PRECEDENCE } from '../../src/runner/decideFailureReason';
import { FAILURE_REASONS } from '../../src/runner/types';

const readme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'README.md'), 'utf8');

describe('README', () => {
  it('explains the journey format', () => {
    for (const s of ['## Journey format', '"maxPresses"', '"select"', '"expect"', '`text`', '`testId`', '`spoken`']) expect(readme).toContain(s);
  });

  it('explains the page hook contract', () => {
    for (const s of ['window.__neverTrapped', 'installNeverTrappedHook', 'getLastSpoken', '@nevertrapped/journeys/page-hook']) expect(readme).toContain(s);
  });

  it('lists the four failure reasons with their exact hints, in precedence order', () => {
    for (const r of FAILURE_REASONS) {
      expect(readme).toContain(`\`${r}\``);
      expect(readme).toContain(`**${r}**: ${REPAIR_HINTS[r]}`);
    }
    const rows = [...readme.matchAll(/^\| (\d) \| .+ \| `(.+)` \|$/gm)].map((m) => [Number(m[1]), m[2]]);
    expect(rows).toEqual(FAILURE_PRECEDENCE.map((r) => [r.rank, r.reason]));
  });

  it('explains the CLI options and outputs', () => {
    for (const s of ['npm run journeys', '--app', '--apps-dir', 'Exit code', '.journeys/report.json', '.journeys/last-pass']) expect(readme).toContain(s);
  });

  it('calls NeverTrapped a communication aid prototype and makes no claims', () => {
    expect(readme).toContain('communication aid prototype');
    expect(readme).toContain('not a medical device');
  });
});