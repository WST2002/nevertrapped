/**
 * Keeps every highlight box inside the scroll area, so no box is drawn over the
 * tap bar below it. The boxes are fixed overlays from scan-core; a box larger
 * than the area (a tall group on a phone) is cut at the area's edge.
 */

/** How far a box's outline reaches outside it: 6 px outline plus 2 px gap. */
export const RING_PX = 8;
/** Room above the ghost user's box for its "Ghost user" label. */
export const GHOST_LABEL_ROOM_PX = 40;

interface Span {
  top: number;
  bottom: number;
}

const px = (n: number): string => `${Math.round(n * 10) / 10}px`;

/** The clip-path that cuts a box (plus `roomAbove` and its outline) at the edges of the area. */
export function clipPathFor(box: Span, area: Span, roomAbove: number): string {
  const top = Math.max(-roomAbove, area.top - box.top);
  const bottom = Math.max(-RING_PX, box.bottom - area.bottom);
  return `inset(${px(top)} ${px(-RING_PX)} ${px(bottom)} ${px(-RING_PX)})`;
}

function clipAll(area: HTMLElement): void {
  const { top, bottom } = area.getBoundingClientRect();
  document.querySelectorAll<HTMLElement>('[data-scan-highlight]').forEach((box) => {
    if (box.style.display === 'none') return;
    // The inline values are where the box is going, even while it is still moving there.
    const boxTop = parseFloat(box.style.top);
    const boxBottom = boxTop + parseFloat(box.style.height);
    if (Number.isNaN(boxBottom)) return;
    const room = box.hasAttribute('data-ghost-highlight') ? GHOST_LABEL_ROOM_PX : RING_PX;
    const clip = clipPathFor({ top: boxTop, bottom: boxBottom }, { top, bottom }, room);
    if (box.dataset.clip === clip) return;
    box.dataset.clip = clip;
    box.style.setProperty('clip-path', clip);
  });
}

/** Watches the highlight boxes and clips them to `area` whenever one moves or appears. Returns a stop function. */
export function keepHighlightsInArea(area: HTMLElement): () => void {
  const observer = new MutationObserver(() => clipAll(area));
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  clipAll(area);
  return () => observer.disconnect();
}
