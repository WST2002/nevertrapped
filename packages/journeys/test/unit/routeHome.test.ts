import { describe, expect, it } from 'vitest';
import { hasRouteHome } from '../../src/runner/decideFailureReason';
import type { TreeSnapshot } from '../../src/runner/types';

const snap = (over: Partial<TreeSnapshot>): TreeSnapshot => ({
  screenId: 'note',
  isHome: true,
  isDialogOpen: false,
  groups: [{ id: 'g', items: [{ id: 'g/ok', kind: 'action', label: 'OK', hidden: false, disabled: false }] }],
  ...over,
});

describe('hasRouteHome', () => {
  it('is true on the starting home screen', () => {
    expect(hasRouteHome(snap({ screenId: 'home' }), 'home')).toBe(true);
  });
  it('is true inside a real dialog, whose Back closes it', () => {
    expect(hasRouteHome(snap({ isDialogOpen: true }), 'home')).toBe(true);
  });
  it('is true when the first group has a usable Home item', () => {
    const s = snap({ groups: [{ id: 'g', items: [{ id: 'g/home', kind: 'home', label: 'Home', hidden: false, disabled: false }] }] });
    expect(hasRouteHome(s, 'home')).toBe(true);
  });
  it('is false on another screen with no Home item and no open dialog (a trap)', () => {
    expect(hasRouteHome(snap({}), 'home')).toBe(false);
  });
  it('is false when the Home item is hidden or disabled', () => {
    const s = snap({ groups: [{ id: 'g', items: [{ id: 'g/home', kind: 'home', label: 'Home', hidden: true, disabled: false }] }] });
    expect(hasRouteHome(s, 'home')).toBe(false);
  });
  it('is false with no tree', () => {
    expect(hasRouteHome(null, 'home')).toBe(false);
  });
});