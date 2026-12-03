export interface GhostCursorProps {
  /** Id of the group or item the Task_Engine highlights, or null when none. */
  targetId: string | null;
}

/**
 * The Ghost_Cursor marker. It shows a ghost symbol and the text "Ghost", so it
 * is identifiable without colour. The panel also marks the highlighted element
 * itself with `data-ghost-cursor`.
 */
export function GhostCursor({ targetId }: GhostCursorProps) {
  return (
    <p className="ghost-cursor" data-testid="ghost-cursor" data-target={targetId ?? ''}>
      <span aria-hidden="true">{'\u{1F47B}'}</span> <span>Ghost</span>
    </p>
  );
}
