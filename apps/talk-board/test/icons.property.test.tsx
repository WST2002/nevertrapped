import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { ScanGroupView } from '../src/components/ScanGroupView';
import { PHRASE_GROUPS, slugify, tileLabel } from '../src/data/phrases';

afterEach(cleanup);

/** Feature: ui-polish-pass, Property 2: every phrase tile shows exactly one decorative icon (its own, else the group icon). */
describe('phrase group icons', () => {
  it('shows exactly one decorative icon on every tile of every shipped group', () => {
    for (const g of PHRASE_GROUPS) {
      const { container } = render(
        <ScanGroupView
          id={g.id}
          label={g.label}
          icon={g.icon}
          items={g.phrases.map((text) => ({ id: slugify(text), label: tileLabel(text), icon: g.phraseIcons[tileLabel(text)], onSelect: () => {} }))}
        />,
      );
      const buttons = container.querySelectorAll('button.scan-item');
      expect(buttons).toHaveLength(g.phrases.length);
      buttons.forEach((button, i) => {
        const icons = button.querySelectorAll('.item-icon');
        expect(icons).toHaveLength(1);
        expect(icons[0].textContent).toBe(g.phraseIcons[tileLabel(g.phrases[i])]);
        expect(icons[0].getAttribute('aria-hidden')).toBe('true');
        expect(button.getAttribute('data-scan-id')).toBe(`${g.id}/${slugify(g.phrases[i])}`);
        expect(button.getAttribute('aria-label')).toBe(tileLabel(g.phrases[i]));
      });
      cleanup();
    }
  });

  it('gives every shipped phrase its own non-empty icon within its group', () => {
    for (const g of PHRASE_GROUPS) {
      const icons = g.phrases.map((p) => g.phraseIcons[tileLabel(p)]);
      expect(icons.every((i) => typeof i === 'string' && i.length > 0)).toBe(true);
      expect(new Set(icons).size).toBe(icons.length);
      expect(Object.keys(g.phraseIcons).sort()).toEqual(g.phrases.map(tileLabel).sort());
    }
  });

  it('gives every shipped group a different, non-empty icon', () => {
    const icons = PHRASE_GROUPS.map((g) => g.icon);
    expect(icons.every((i) => i.length > 0)).toBe(true);
    expect(new Set(icons).size).toBe(icons.length);
  });

  /**
   * **Validates: Requirements 2.4, 2.5**
   */
  it('holds for any generated group: each tile has exactly the group icon, hidden from assistive tech', () => {
    const word = fc.stringMatching(/^[a-z]{1,8}$/);
    const group = fc.record({
      id: word,
      icon: fc.constantFrom('🥤', '😊', '👪', '💬', '⭐', '🏠'),
      labels: fc.uniqueArray(word, { minLength: 1, maxLength: 8 }),
    });
    fc.assert(
      fc.property(group, ({ id, icon, labels }) => {
        const { container, unmount } = render(
          <ScanGroupView
            id={id}
            icon={icon}
            items={labels.map((label) => ({ id: label, label, onSelect: () => {} }))}
          />,
        );
        const buttons = Array.from(container.querySelectorAll('button.scan-item'));
        const ok =
          buttons.length === labels.length &&
          buttons.every((b, i) => {
            const spans = b.querySelectorAll('.item-icon');
            return (
              spans.length === 1 &&
              spans[0].textContent === icon &&
              spans[0].getAttribute('aria-hidden') === 'true' &&
              b.getAttribute('aria-label') === labels[i]
            );
          });
        unmount();
        return ok;
      }),
      { numRuns: 50 },
    );
  });
});
