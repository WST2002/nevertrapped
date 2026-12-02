import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Validates: Requirements 1.1, 2.1, 3.1, 7.2, 8.2, 8.4, 9.1, 9.3
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const hooksDir = path.join(root, '.kiro', 'hooks');

const read = (...p: string[]) => fs.readFileSync(path.join(root, ...p), 'utf8');

interface Hook {
  name: string;
  trigger: string;
  matcher?: string;
  action: { type: string; command: string };
  timeout?: number;
}
interface HookFile {
  version: string;
  hooks: Hook[];
}

const hookFiles = fs.readdirSync(hooksDir).filter((f) => f.endsWith('.json'));
const load = (f: string): HookFile => JSON.parse(fs.readFileSync(path.join(hooksDir, f), 'utf8'));

describe('.kiro/hooks/*.json', () => {
  it('finds the three expected hook files', () => {
    expect(hookFiles).toEqual(
      expect.arrayContaining(['run-tests-on-save.json', 'ghost-user-check.json', 'journey-gate.json']),
    );
  });

  for (const file of hookFiles) {
    describe(file, () => {
      it('is valid JSON with the expected shape', () => {
        const cfg = load(file);
        expect(cfg.version).toBe('v1');
        expect(Array.isArray(cfg.hooks)).toBe(true);
        expect(cfg.hooks.length).toBeGreaterThan(0);
        for (const h of cfg.hooks) {
          expect(typeof h.name).toBe('string');
          expect(h.name.length).toBeGreaterThan(0);
          expect(typeof h.trigger).toBe('string');
          expect(h.action.type).toBe('command');
          expect(typeof h.action.command).toBe('string');
          expect(h.action.command.length).toBeGreaterThan(0);
          if (h.timeout !== undefined) {
            expect(typeof h.timeout).toBe('number');
            expect(h.timeout).toBeGreaterThan(0);
          }
        }
      });

      it('references a script under scripts/hooks/ that exists', () => {
        for (const h of load(file).hooks) {
          const m = /scripts\/hooks\/[\w.-]+\.mjs/.exec(h.action.command);
          expect(m, h.action.command).not.toBeNull();
          expect(fs.existsSync(path.join(root, m![0]))).toBe(true);
        }
      });
    });
  }

  it('run-tests-on-save uses PostFileSave with a path matcher', () => {
    const h = load('run-tests-on-save.json').hooks[0];
    expect(h.trigger).toBe('PostFileSave');
    const re = new RegExp(h.matcher!);
    for (const p of [
      'apps/talk-board/src/App.tsx',
      'packages/journeys/src/cli/index.ts',
      'packages\\journeys\\src\\cli\\index.ts',
      'C:\\repo\\packages\\scan-core\\src\\a.ts',
    ]) {
      expect(re.test(p), p).toBe(true);
    }
    for (const p of ['docs/HOOKS.md', 'packages/journeys/test/x.test.ts', 'scripts/journey-gate.mjs']) {
      expect(re.test(p), p).toBe(false);
    }
  });

  it('ghost-user-check uses Stop', () => {
    expect(load('ghost-user-check.json').hooks[0].trigger).toBe('Stop');
  });

  it('journey-gate uses PreToolUse with matcher shell', () => {
    const h = load('journey-gate.json').hooks[0];
    expect(h.trigger).toBe('PreToolUse');
    expect(h.matcher).toBe('shell');
  });
});

describe('trap-hunter agent', () => {
  const raw = read('.kiro', 'agents', 'trap-hunter.md').replace(/\r\n/g, '\n');
  const lines = raw.split('\n');
  const start = lines.indexOf('---');
  const end = lines.indexOf('---', start + 1);
  const front = lines.slice(start + 1, end).join('\n');
  const body = lines.slice(end + 1).join('\n');

  it('has front matter', () => {
    expect(start).toBe(0);
    expect(end).toBeGreaterThan(start);
  });

  it('tools list has no write or fs_write', () => {
    const m = /^tools:\s*\[(.*)\]\s*$/m.exec(front);
    expect(m).not.toBeNull();
    const tools = m![1].split(',').map((t) => t.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools).not.toContain('write');
    expect(tools).not.toContain('fs_write');
  });

  it('denies fs_write', () => {
    expect(front).toMatch(/capability:\s*fs_write\s*\n(?:\s+.*\n)*?\s+effect:\s*deny/);
  });

  it('references one-switch-rules.md', () => {
    expect(raw).toContain('one-switch-rules.md');
  });

  it('body contains the exact phrase No traps found', () => {
    expect(body).toContain('No traps found');
  });
});

describe('docs/HOOKS.md', () => {
  const doc = read('docs', 'HOOKS.md');
  for (const phrase of [
    'Run tests on save',
    'Ghost user check',
    'Journey gate',
    'Trap Hunter',
    'hooks:install',
    '.githooks/pre-commit',
  ]) {
    it(`mentions ${phrase}`, () => {
      expect(doc).toContain(phrase);
    });
  }
});

describe('package.json', () => {
  it('hooks:install sets core.hooksPath', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.scripts['hooks:install']).toBe('git config core.hooksPath .githooks');
  });
});

describe('no dependency on apps/', () => {
  it("scripts do not hard-code an existsSync('apps...') check", () => {
    const files = [
      path.join(root, 'scripts', 'journey-gate.mjs'),
      ...fs
        .readdirSync(path.join(root, 'scripts', 'hooks'))
        .filter((f) => f.endsWith('.mjs'))
        .map((f) => path.join(root, 'scripts', 'hooks', f)),
    ];
    for (const f of files) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/existsSync\(\s*['"`]apps/);
    }
  });
});
