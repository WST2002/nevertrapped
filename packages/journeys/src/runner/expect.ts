import type { ExpectKind } from '../loader/journeySchema';

/** What the page shows, read without touching it. */
export interface PageState {
  /** Visible text blocks (for example `document.body.innerText`). */
  visibleText: string[];
  /** `data-testid` values of visible elements. */
  visibleTestIds: Record<string, true>;
  /** From the hook's `getLastSpoken()`, or null. */
  lastSpoken: string | null;
}

export function matchesExpectation(state: PageState, expectation: { kind: ExpectKind; value: string }): boolean {
  switch (expectation.kind) {
    case 'text':
      return state.visibleText.some((t) => t.includes(expectation.value));
    case 'testId':
      return Object.prototype.hasOwnProperty.call(state.visibleTestIds, expectation.value);
    case 'spoken':
      return state.lastSpoken === expectation.value;
  }
}