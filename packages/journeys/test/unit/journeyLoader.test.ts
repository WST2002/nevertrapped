import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadJourneys, orderJourneyFiles } from '../../src/loader/journeyLoader';
import { memoryFs } from '../helpers/memoryFs';

const root = join('/repo', 'apps');

describe('loadJourneys examples', () => {
  it('reports the path of a file that is not valid JSON', () => {
    const bad = join(root, 'talk-board', 'journeys', 'broken.json');
    const fs = memoryFs({ [bad]: '{ "name": ' });
    const r = loadJourneys(fs, root, ['talk-board']);
    expect(r.loaded).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]!.filePath).toBe(bad);
    expect(r.errors[0]!.field).toBe('(file)');
    expect(r.errors[0]!.message).toMatch(/not valid JSON/);
  });

  it('names the first invalid field', () => {
    const f = join(root, 'talk-board', 'journeys', 'a.json');
    const fs = memoryFs({ [f]: JSON.stringify({ name: 'Say hi', app: 'talk-board', maxPresses: 0, steps: [] }) });
    const r = loadJourneys(fs, root, ['talk-board']);
    expect(r.errors[0]).toMatchObject({ filePath: f, field: 'maxPresses' });
  });

  it('lists an app with no journey files as empty', () => {
    const fs = memoryFs({}, [join(root, 'family-phone', 'journeys')]);
    const r = loadJourneys(fs, root, ['family-phone']);
    expect(r.emptyApps).toEqual(['family-phone']);
    expect(r.loaded).toEqual([]);
    expect(r.errors).toEqual([]);
  });

  it('loads a valid journey', () => {
    const f = join(root, 'talk-board', 'journeys', 'say.json');
    const j = { name: 'Say: I am thirsty', app: 'talk-board', maxPresses: 12, steps: [{ select: 'Needs' }, { expect: { spoken: 'I am thirsty' } }] };
    const r = loadJourneys(memoryFs({ [f]: JSON.stringify(j) }), root, ['talk-board']);
    expect(r.loaded).toEqual([{ journey: j, filePath: f }]);
  });
});

describe('orderJourneyFiles', () => {
  it('sorts by file name', () => {
    expect(orderJourneyFiles(['/a/b.json', '/a/a.json', '/a/c.json'])).toEqual(['/a/a.json', '/a/b.json', '/a/c.json']);
  });
});