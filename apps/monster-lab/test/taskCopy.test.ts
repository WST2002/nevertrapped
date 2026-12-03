import { describe, expect, it } from 'vitest';
import { ScanEngine } from '@nevertrapped/scan-core';
import { buildControlVariant } from '../src/monsters/control';
import { buildTaskCopySpec, createTaskCopyDom } from '../src/taskCopy/buildTaskCopySpec';

describe('Task_Copy', () => {
  it('has a Needs group with "I am thirsty" and an action group with "Speak"', () => {
    const { spec } = buildControlVariant();
    expect(spec.groups.map((g) => g.id)).toEqual(['needs', 'actions']);
    expect(spec.groups[0].items.map((i) => i.id)).toEqual(['i-am-thirsty']);
    expect(spec.groups[1].items.map((i) => i.id)).toEqual(['speak']);
    const engine = new ScanEngine({ scanSpeedMs: 600, budget: 12 });
    expect(() => engine.setTree(spec)).not.toThrow();
    engine.destroy();
  });

  it('shows the caption "I am thirsty" after "Speak" is selected', () => {
    const { container } = buildControlVariant();
    const caption = container.querySelector('[data-testid="task-caption"]')!;
    expect(caption.textContent).toBe('');
    container.querySelector<HTMLElement>('[data-scan-id="actions/speak"]')!.click();
    expect(caption.textContent).toBe('I am thirsty');
  });

  it('leaves a Speak control outside every group out of the spec', () => {
    const container = createTaskCopyDom({ speak: 'outside' });
    const ids = buildTaskCopySpec(container).groups.flatMap((g) => g.items.map((i) => i.id));
    expect(ids).not.toContain('speak');
  });
});
