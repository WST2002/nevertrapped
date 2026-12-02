// Feature: journey-verifier, Property 14: JSON and text Autopsy renderings carry the same facts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildAutopsy, type Autopsy } from '../../src/autopsy/autopsyBuilder';
import { AUTOPSY_LABELS, renderAutopsyText } from '../../src/autopsy/renderText';
import { arbObservations } from '../helpers/autopsyArb';

const decodeValue = (raw: string): string => (raw.startsWith('"') ? JSON.parse(raw) : raw);

/** Reads the text back into label -> raw value (or list of files). Fails on a repeated label. */
function parse(text: string): Map<string, string | string[]> {
  const out = new Map<string, string | string[]>();
  let list: string[] | null = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('    - ')) {
      expect(list).not.toBeNull();
      list!.push(decodeValue(line.slice(6)));
      continue;
    }
    list = null;
    const body = line.startsWith('  ') ? line.slice(2) : line;
    const at = body.indexOf(': ');
    let label: string;
    let value: string | string[];
    if (at < 0) {
      expect(body.endsWith(':')).toBe(true);
      label = body.slice(0, -1);
      list = [];
      value = list;
    } else {
      label = body.slice(0, at);
      value = body.slice(at + 2);
    }
    expect(out.has(label), `label "${label}" appears twice`).toBe(false);
    out.set(label, value);
  }
  return out;
}

const NUMERIC = new Set<keyof Autopsy>(['pressesUsed', 'pressBudget']);

describe('Property 14: JSON and text Autopsy renderings carry the same facts', () => {
  it('each field label appears once, with exactly its own value, whatever the value holds', () => {
    fc.assert(
      fc.property(arbObservations, (obs) => {
        const a = buildAutopsy(obs);
        const parsed = parse(renderAutopsyText(a));
        const present = (Object.keys(a) as (keyof Autopsy)[]).filter((k) => a[k] !== undefined);
        expect(new Set(parsed.keys())).toEqual(new Set(present.map((k) => AUTOPSY_LABELS[k])));
        for (const k of present) {
          const raw = parsed.get(AUTOPSY_LABELS[k])!;
          const v = a[k];
          if (k === 'step') expect(JSON.parse(raw as string)).toEqual(v);
          else if (k === 'stepIndex') expect(raw).toBe(String((v as number) + 1));
          else if (NUMERIC.has(k)) expect(raw).toBe(String(v));
          else if (k === 'changedFiles') {
            const files = v as string[];
            if (files.length === 0) expect(raw).toBe('(none)');
            else expect(raw).toEqual(files);
          } else expect(decodeValue(raw as string)).toBe(v);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('keeps values with newlines, quotes and colons on their own line', () => {
    const a = buildAutopsy({
      journeyName: 'Say "hi"\nReason: fake',
      app: 'a: b',
      stepIndex: 0,
      step: { select: 'line\nbreak' },
      selectFailure: { target: 'Target: "x"\n  Hint: nope', reason: 'hidden or disabled', pressesUsed: 1, pressBudget: 2 },
      changedFiles: ['src/a: b.ts', 'new\nline.ts'],
    });
    const text = renderAutopsyText(a);
    const lines = text.split('\n');
    expect(lines[0]).toBe('Journey: "Say \\"hi\\"\\nReason: fake"');
    expect(lines).toContain('  App: a: b');
    expect(lines).toContain('  Step: {"select":"line\\nbreak"}');
    expect(lines).toContain('  Target: "Target: \\"x\\"\\n  Hint: nope"');
    expect(lines.filter((l) => l.startsWith('  Reason: '))).toEqual(['  Reason: hidden or disabled']);
    expect(lines.filter((l) => l.startsWith('  Hint: '))).toHaveLength(1);
    expect(lines).toContain('    - src/a: b.ts');
    expect(lines).toContain('    - "new\\nline.ts"');
  });
});