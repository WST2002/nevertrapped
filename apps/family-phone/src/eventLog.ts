// Ordered list of things the app has shown, in the order they appeared.
// Each entry holds the exact text the screen also shows.
export interface AppEvent {
  seq: number; // 0-based, increases by one for each event
  t: number; // performance.now() when recorded
  text: string;
}

export interface AppEventLog {
  record(text: string): void;
  getEvents(): AppEvent[];
}

export function createAppEventLog(): AppEventLog {
  const events: AppEvent[] = [];
  return {
    record(text: string): void {
      events.push({ seq: events.length, t: performance.now(), text });
    },
    getEvents(): AppEvent[] {
      return events.slice();
    },
  };
}

/** The one log the whole app records into. */
export const appEventLog: AppEventLog = createAppEventLog();
