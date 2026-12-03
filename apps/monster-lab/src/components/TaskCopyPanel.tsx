import { useEffect, useRef } from 'react';

export const PRESS_BUDGET_SHOWN = 12;

export interface TaskCopyPanelProps {
  /** The Variant's DOM tree, mounted into the panel as is. */
  container: HTMLElement;
  /** Live press count. */
  pressesUsed: number;
  /** Id of the group or item the Task_Engine highlights, or null. */
  highlightId: string | null;
  /** Marks the Ghost_Cursor target while a run is in progress. */
  running: boolean;
}

function findTarget(root: HTMLElement, id: string): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>('[data-scan-group], [data-scan-id]')) {
    if (el.getAttribute('data-scan-id') === id || el.getAttribute('data-scan-group') === id) return el;
  }
  return null;
}

/**
 * Hosts the Task_Engine tree and the Press_Counter. The Ghost_Cursor is the
 * ghost engine's dashed box with its "Ghost user" label; the panel also marks
 * the highlighted element itself with `data-ghost-cursor`.
 */
export function TaskCopyPanel({ container, pressesUsed, highlightId, running }: TaskCopyPanelProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.replaceChildren(container);
    return () => {
      if (container.parentNode === host) host.removeChild(container);
    };
  }, [container]);

  useEffect(() => {
    container.querySelectorAll('[data-ghost-cursor]').forEach((el) => el.removeAttribute('data-ghost-cursor'));
    if (!running || !highlightId) return;
    const target = findTarget(container, highlightId);
    if (!target) return;
    target.setAttribute('data-ghost-cursor', 'true');
    // Follow the ghost so the visitor can watch it without scrolling.
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' });
  }, [container, highlightId, running]);

  return (
    <section className="task-copy-panel" aria-label="Task copy">
      <p className="press-counter" data-testid="press-counter">
        {`Presses: ${pressesUsed} of ${PRESS_BUDGET_SHOWN}`}
      </p>
      <div ref={hostRef} data-testid="task-copy" />
    </section>
  );
}
