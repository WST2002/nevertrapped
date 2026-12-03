import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateJourney } from '../../../packages/journeys/src/loader/journeySchema';

// Validates: Requirements 14.1, 14.2, 14.3
const file = resolve(__dirname, '../journeys/run-the-control-and-see-escaped.json');
const journey = JSON.parse(readFileSync(file, 'utf8'));

describe('run-the-control-and-see-escaped.json', () => {
  it('has the expected name and app', () => {
    expect(journey.name).toBe('Run the control and see ESCAPED');
    expect(journey.app).toBe('monster-lab');
  });

  it('selects the control, releases the ghost user, follows the press counter, and ends on ESCAPED', () => {
    // Each expect waits at most 3 s, so the run is followed press by press until ESCAPED.
    expect(journey.steps).toEqual([
      { select: 'No monster' },
      { select: 'Release the ghost user' },
      { expect: { text: 'The ghost user is trying the task' } },
      { expect: { text: 'Presses: 1 of 12' } },
      { expect: { text: 'Presses: 2 of 12' } },
      { expect: { text: 'Presses: 3 of 12' } },
      { expect: { text: 'Presses: 4 of 12' } },
      { expect: { text: 'ESCAPED' } },
    ]);
  });

  it('has a positive integer maxPresses of at least 5', () => {
    expect(Number.isInteger(journey.maxPresses)).toBe(true);
    expect(journey.maxPresses).toBeGreaterThanOrEqual(5);
    expect(journey.maxPresses).toBeLessThanOrEqual(200);
  });

  it('passes the journey schema validation', () => {
    const result = validateJourney(journey);
    expect(result).toEqual({ valid: true });
  });
});
