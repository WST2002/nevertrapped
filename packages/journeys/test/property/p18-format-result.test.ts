// Feature: journey-verifier, Property 18: Printed report always names the journey, marks every step, and includes the Autopsy text on failure
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatJourneyResult, STEP_MARKS } from '../../src/cli/formatReport';
import { renderAutopsyText } from '../../src/autopsy/renderText';
import { arbJourneyResult } from '../helpers/reportArb';

describe('Property 18: Printed report always names the journey, marks every step, and includes the Autopsy text on failure', () => {
  it('has the name, one mark per step in order, the press counts, and the autopsy iff failed', () => {
    fc.assert(
      fc.property(arbJourneyResult, (r) => {
        const out = formatJourneyResult(r);
        const lines = out.split('\n');
        expect(lines[0]).toContain(r.name);
        expect(lines[0]).toContain(`${r.pressesUsed} of ${r.maxPresses} presses used`);
        const failed = r.steps.some((s) => s.status !== 'passed');
        expect(lines[0]!.startsWith(failed ? 'FAIL' : 'PASS')).toBe(true);
        r.steps.forEach((s, i) => {
          expect(lines[1 + i]!.startsWith(`  ${STEP_MARKS[s.status]} ${i + 1}. `)).toBe(true);
        });
        const text = renderAutopsyText(r.autopsy ?? { journeyName: '\u0000', app: '', stepIndex: 0, step: { select: '\u0000' } });
        expect(out.includes(text)).toBe(failed && r.autopsy !== undefined);
      }),
      { numRuns: 300 },
    );
  });
});