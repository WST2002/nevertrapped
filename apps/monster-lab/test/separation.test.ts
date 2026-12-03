import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const SOURCE_EXT = /\.(?:ts|tsx|js|jsx|mjs|cjs|css|html)$/;

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (SOURCE_EXT.test(name)) out.push(full);
  }
  return out;
}

const rel = (f: string) => relative(repoRoot, f).replace(/\\/g, '/');

const labSrc = listFiles(join(repoRoot, 'apps', 'monster-lab', 'src'));
const labAll = listFiles(join(repoRoot, 'apps', 'monster-lab')).filter(
  (f) => !/[\\/]test[\\/]separation\.test\.ts$/.test(f),
);

// Whole-word Halloween vocabulary (word boundaries avoid e.g. "switch" matching "witch").
const HALLOWEEN =
  /\b(?:ghosts?|monsters?|halloween|kiroween|spooky|spookier|haunt(?:s|ed|ing)?|haunted|pumpkins?|witch(?:es)?|zombies?|skeletons?|vampires?|goblins?|ghouls?|cobwebs?|trick-or-treat)\b/i;

const sharedAndOtherApps = [
  join(repoRoot, 'packages', 'journeys', 'src', 'shared'),
  join(repoRoot, 'packages', 'scan-core', 'src'),
  join(repoRoot, 'apps', 'talk-board', 'src'),
  join(repoRoot, 'apps', 'family-phone', 'src'),
].flatMap(listFiles);

describe('separation: Halloween wording stays in apps/monster-lab', () => {
  it('finds the source files to scan', () => {
    expect(sharedAndOtherApps.length).toBeGreaterThan(10);
    expect(labSrc.length).toBeGreaterThan(10);
    expect(sharedAndOtherApps.some((f) => rel(f) === 'packages/journeys/src/shared/index.ts')).toBe(true);
  });

  it('no Halloween word in Shared_Core, talk-board or family-phone sources', () => {
    const hits: string[] = [];
    for (const f of sharedAndOtherApps) {
      const lines = readFileSync(f, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (HALLOWEEN.test(line)) hits.push(`${rel(f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it('the vocabulary check does detect Halloween words in monster-lab (sanity)', () => {
    const any = labSrc.some((f) => HALLOWEEN.test(readFileSync(f, 'utf8')));
    expect(any).toBe(true);
  });
});

describe('separation: monster-lab does not depend on talk-board', () => {
  const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

  it('no file in apps/monster-lab imports from apps/talk-board', () => {
    const bad: string[] = [];
    for (const f of labAll) {
      if (!/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(f)) continue;
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(IMPORT_RE)) {
        const spec = m[1]!;
        if (/talk-board/.test(spec)) bad.push(`${rel(f)}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('no file in apps/monster-lab mentions a talk-board path', () => {
    const bad = labAll.filter((f) => /apps[\\/]talk-board|@nevertrapped\/talk-board/.test(readFileSync(f, 'utf8')));
    expect(bad.map(rel)).toEqual([]);
  });
});

describe('separation: monster-lab src is deterministic and offline', () => {
  const FORBIDDEN: Array<[string, RegExp]> = [
    ['Math.random', /\bMath\s*\.\s*random\b/],
    ['Date.now', /\bDate\s*\.\s*now\b/],
    ['new Date', /\bnew\s+Date\b/],
    ['fetch(', /\bfetch\s*\(/],
    ['XMLHttpRequest', /\bXMLHttpRequest\b/],
    ['WebSocket', /\bWebSocket\b/],
    ['navigator.sendBeacon', /\bnavigator\s*\.\s*sendBeacon\b/],
  ];

  for (const [name, re] of FORBIDDEN) {
    it(`no ${name} in apps/monster-lab/src`, () => {
      const hits = labSrc.filter((f) => re.test(readFileSync(f, 'utf8')));
      expect(hits.map(rel)).toEqual([]);
    });
  }
});
