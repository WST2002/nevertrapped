import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GHOST_LABEL_ROOM_PX, RING_PX, clipPathFor, keepHighlightsInArea } from '../src/keepInArea';

const theme = readFileSync(resolve(__dirname, '../src/theme.css'), 'utf8');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Highlights never run under the tap bar', () => {
  it('leaves a box inside the scroll area whole, outline included', () => {
    expect(clipPathFor({ top: 100, bottom: 200 }, { top: 0, bottom: 658 }, RING_PX)).toBe(
      `inset(-${RING_PX}px -${RING_PX}px -${RING_PX}px -${RING_PX}px)`,
    );
  });

  it('cuts a box at the bottom of the scroll area (the top of the tap bar)', () => {
    expect(clipPathFor({ top: 505, bottom: 900 }, { top: 0, bottom: 658 }, RING_PX)).toBe(
      `inset(-${RING_PX}px -${RING_PX}px 242px -${RING_PX}px)`,
    );
  });

  it('cuts a box at the top of the scroll area, and keeps room for the ghost label when it fits', () => {
    expect(clipPathFor({ top: -30, bottom: 100 }, { top: 0, bottom: 658 }, RING_PX)).toBe(
      `inset(30px -${RING_PX}px -${RING_PX}px -${RING_PX}px)`,
    );
    expect(clipPathFor({ top: 300, bottom: 400 }, { top: 0, bottom: 658 }, GHOST_LABEL_ROOM_PX)).toBe(
      `inset(-${GHOST_LABEL_ROOM_PX}px -${RING_PX}px -${RING_PX}px -${RING_PX}px)`,
    );
  });

  it('clips every highlight box, including ones added later', async () => {
    const area = document.createElement('main');
    area.getBoundingClientRect = () => ({ top: 0, bottom: 658, left: 0, right: 390, width: 390, height: 658, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(area);
    const stop = keepHighlightsInArea(area);

    const box = document.createElement('div');
    box.setAttribute('data-scan-highlight', '');
    box.style.display = 'block';
    box.style.top = '505px';
    box.style.height = '395px';
    document.body.appendChild(box);
    await Promise.resolve();
    expect(box.dataset.clip).toBe(`inset(-${RING_PX}px -${RING_PX}px 242px -${RING_PX}px)`);

    box.style.top = '100px';
    box.style.height = '100px';
    await Promise.resolve();
    expect(box.dataset.clip).toBe(`inset(-${RING_PX}px -${RING_PX}px -${RING_PX}px -${RING_PX}px)`);
    stop();
  });

  it('keeps a scrolled-to item clear of both edges of the scroll area', () => {
    const at = theme.indexOf('.content {');
    const body = theme.slice(at, theme.indexOf('}', at));
    const pad = /scroll-padding:\s*(\d+)px\s+0\s+(\d+)px/.exec(body);
    expect(pad, '.content scroll-padding').not.toBeNull();
    expect(Number(pad![1])).toBeGreaterThanOrEqual(GHOST_LABEL_ROOM_PX);
    expect(Number(pad![2])).toBeGreaterThan(RING_PX);
  });
});
