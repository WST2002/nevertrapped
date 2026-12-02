import type { Clock, PageLike } from '../../src/runner/press';

export type Call = { kind: 'down' | 'up' | 'wait' | 'click' | 'dispatchEvent' | 'mouse'; arg: string | number };

/** Records every call. click/dispatchEvent/mouse exist only to prove they are never used. */
export function recordingPage(): { page: PageLike & Record<string, unknown>; clock: Clock; calls: Call[] } {
  const calls: Call[] = [];
  const page = {
    keyboard: {
      down: async (k: string) => void calls.push({ kind: 'down', arg: k }),
      up: async (k: string) => void calls.push({ kind: 'up', arg: k }),
    },
    click: async (s: string) => void calls.push({ kind: 'click', arg: s }),
    dispatchEvent: async (s: string) => void calls.push({ kind: 'dispatchEvent', arg: s }),
    mouse: { click: async () => void calls.push({ kind: 'mouse', arg: 'click' }) },
  };
  const clock: Clock = { wait: async (ms) => void calls.push({ kind: 'wait', arg: ms }) };
  return { page, clock, calls };
}