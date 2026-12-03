/**
 * Second real-user and judge retest.
 */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { appEventLog } from '../src/eventLog';
import { FakeContext, goHome, open, treeItem, useAppEnv } from './retest2Setup';

useAppEnv({ audio: true });

describe('Music can be played again after Stop', () => {
  it('the one item toggles: Stop while playing, Play while stopped', () => {
    goHome();
    open('Calm music');
    const item = screen.getByRole('button', { name: 'Stop' });
    expect(item.getAttribute('data-scan-id')).toBe('main/play-stop');
    open('Stop');
    expect(screen.getByText('Music stopped')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    const play = screen.getByRole('button', { name: 'Play' });
    // Same control, so the scan tree still points at a control on the page.
    expect(play).toBe(item);
    expect(document.contains(treeItem('main/play-stop')!.element)).toBe(true);

    open('Play');
    expect(screen.getByText('Music playing')).toBeTruthy();
    expect(FakeContext.made).toHaveLength(2);
    expect(FakeContext.made[1].oscillators.length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Stop' })).toBe(item);
    expect(appEventLog.getEvents().map((e) => e.text).filter((t) => t === 'Music playing').length).toBeGreaterThanOrEqual(2);
  });

  it('music started again stops when leaving by Home', () => {
    goHome();
    open('Calm music');
    open('Stop');
    open('Play');
    open('Home');
    const ramps = FakeContext.made[1].gain.linearRampToValueAtTime.mock.calls;
    expect(ramps[ramps.length - 1]?.[0]).toBe(0);
  });
});

