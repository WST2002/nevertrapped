/**
 * Second real-user and judge retest.
 */
import { describe, expect, it, vi } from 'vitest';
import { declared, goHome, open, rules, useAppEnv } from './retest2Setup';

useAppEnv();

describe('Every screen opens at the top', () => {
  it('scrolls to the top when the screen changes', () => {
    const set = vi.fn();
    const root = document.documentElement;
    Object.defineProperty(root, 'scrollTop', { configurable: true, get: () => 0, set });
    try {
      goHome();
      set.mockClear();
      open('Settings');
      expect(set).toHaveBeenCalledWith(0);
    } finally {
      delete (root as unknown as { scrollTop?: number }).scrollTop;
    }
  });

  it('the highlight top border is never cut off', () => {
    const margin = rules.find((r) => r.selectors.includes('.scan-item') && r.selectors.includes('.scan-group'));
    expect(margin && declared(margin.body, 'scroll-margin-top')).toBe('24px');
  });
});

