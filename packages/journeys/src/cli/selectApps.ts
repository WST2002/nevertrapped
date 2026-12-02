export type AppSelection = { apps: string[] } | { error: 'unknown-app'; requested: string; known: string[] };

/** `known` are the app folders that have a journeys folder. */
export function selectApps(known: readonly string[], requested?: string): AppSelection {
  const sorted = [...known].sort();
  if (requested === undefined) return { apps: sorted };
  if (sorted.includes(requested)) return { apps: [requested] };
  return { error: 'unknown-app', requested, known: sorted };
}

export const NO_APPS_MESSAGE = 'No apps with a journeys folder were found under apps/.';

export function unknownAppMessage(requested: string, known: readonly string[]): string {
  return `There is no app named "${requested}". Known apps: ${known.length ? known.join(', ') : '(none)'}.`;
}