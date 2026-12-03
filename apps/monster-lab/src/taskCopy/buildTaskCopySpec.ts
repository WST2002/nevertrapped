import type { ScanGroupSpec, ScanTreeSpec } from '@nevertrapped/scan-core';

export const TASK_COPY_SCREEN_ID = 'task-copy';
export const PHRASE_TEXT = 'I am thirsty';
export const SPEAK_TEXT = 'Speak';

export interface TaskCopyDomOptions {
  /** Phrase items in the "Needs" group, in order. Must include "I am thirsty". */
  needs?: readonly string[];
  /** Where "Speak" goes. Default 'actions' (inside the action group). */
  speak?: 'actions' | 'outside' | 'hidden';
  /** Split the phrase items into groups of this size (ids needs, needs-2, ...). */
  needsGroupSize?: number;
  /** Called when "I am thirsty" is selected. */
  onPhrase?: () => void;
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function makeButton(group: string, label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'scan-item';
  b.dataset.scanId = `${group}/${slug(label)}`;
  b.textContent = label;
  return b;
}

function makeGroup(id: string, label: string): HTMLElement {
  const g = document.createElement('div');
  g.className = 'scan-group';
  g.dataset.scanGroup = id;
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', label);
  return g;
}

/**
 * Builds the Task_Copy DOM: a "Needs" group with "I am thirsty", an action
 * group with "Speak", and a caption. Selecting "Speak" shows "I am thirsty".
 * The result is fixed by the options; nothing here varies between calls.
 */
export function createTaskCopyDom(options: TaskCopyDomOptions = {}): HTMLElement {
  const needs = options.needs ?? [PHRASE_TEXT];
  const speak = options.speak ?? 'actions';
  const size = options.needsGroupSize && options.needsGroupSize > 0 ? options.needsGroupSize : needs.length;

  const container = document.createElement('div');
  container.className = 'task-copy';
  container.dataset.testid = 'task-copy';

  const caption = document.createElement('p');
  caption.className = 'task-caption';
  caption.dataset.testid = 'task-caption';
  caption.setAttribute('aria-live', 'polite');

  for (let start = 0, n = 0; start < needs.length; start += size, n++) {
    const id = n === 0 ? 'needs' : `needs-${n + 1}`;
    const group = makeGroup(id, n === 0 ? 'Needs' : `Needs ${n + 1}`);
    for (const label of needs.slice(start, start + size)) {
      const b = makeButton(id, label);
      if (label === PHRASE_TEXT) b.addEventListener('click', () => options.onPhrase?.());
      group.appendChild(b);
    }
    container.appendChild(group);
  }

  const speakButton = (group: string): HTMLButtonElement => {
    const b = makeButton(group, SPEAK_TEXT);
    b.addEventListener('click', () => {
      caption.textContent = PHRASE_TEXT;
    });
    return b;
  };

  const actions = makeGroup('actions', 'Actions');
  if (speak === 'outside') {
    container.appendChild(actions);
    const loose = speakButton('loose');
    delete loose.dataset.scanId;
    container.appendChild(loose);
  } else {
    const b = speakButton('actions');
    if (speak === 'hidden') b.style.display = 'none';
    actions.appendChild(b);
    container.appendChild(actions);
  }

  container.appendChild(caption);
  return container;
}

/**
 * Reads the scan tree spec from a Task_Copy DOM, in page order. Controls
 * outside every `data-scan-group` are not in the spec.
 */
export function buildTaskCopySpec(container: HTMLElement): ScanTreeSpec {
  const groups: ScanGroupSpec[] = Array.from(
    container.querySelectorAll<HTMLElement>('[data-scan-group]'),
  ).map((groupEl) => {
    const groupId = groupEl.dataset.scanGroup!;
    const items = Array.from(groupEl.querySelectorAll<HTMLElement>('[data-scan-id]')).map((el) => ({
      id: el.dataset.scanId!.slice(groupId.length + 1),
      element: el,
    }));
    return { id: groupId, element: groupEl, items };
  });
  return { screenId: TASK_COPY_SCREEN_ID, isHome: true, groups };
}
