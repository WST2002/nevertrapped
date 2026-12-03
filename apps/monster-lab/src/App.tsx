import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ScanEngine, type ScanTreeSpec } from '@nevertrapped/scan-core';
import { installNeverTrappedHook } from '@nevertrapped/journeys/page-hook';
import { EscapedCard } from './components/EscapedCard';
import { MonsterCard } from './components/MonsterCard';
import { ScanGroupView, type ScanItemView } from './components/ScanGroupView';
import { ScreenShell } from './components/ScreenShell';
import { TaskCopyPanel } from './components/TaskCopyPanel';
import { TrapReportCard } from './components/TrapReportCard';
import { createTaskEngine, runGhost, type GhostRunResult } from './ghost/ghostUser';
import { keepHighlightsInArea } from './keepInArea';
import { MONSTERS, type MonsterDef, type VariantBuild, type VariantKind } from './monsters';
import { TASK_COPY_SCREEN_ID } from './taskCopy/buildTaskCopySpec';

type Phase = 'picking' | 'running' | 'trapped' | 'escaped';

/** A Ghost_Run that does not end in this time is stopped. */
export const RUN_TIMEOUT_MS = 60_000;

/** The group of follow-up actions. It is scanned first, so the highlight starts on it. */
const NEXT_GROUP = 'next';
/** The group that holds "Release the ghost user". */
const RELEASE_GROUP = 'release';

/**
 * Reads the Lab controls from the page, in page order, leaving out the Task_Copy
 * (that belongs to the Task_Engine). The follow-up group is moved to the front.
 */
function buildSpec(content: HTMLElement): ScanTreeSpec {
  const groups = Array.from(content.querySelectorAll<HTMLElement>('[data-scan-group]'))
    .filter((el) => !el.closest('[data-testid="task-copy"]'))
    .map((groupEl) => {
      const groupId = groupEl.dataset.scanGroup!;
      const items = Array.from(groupEl.querySelectorAll<HTMLElement>('[data-scan-id]')).map((el) => ({
        id: el.dataset.scanId!.slice(groupId.length + 1),
        element: el,
      }));
      return { id: groupId, element: groupEl, items };
    });
  groups.sort((a, b) => Number(b.id === NEXT_GROUP) - Number(a.id === NEXT_GROUP));
  return { screenId: 'lab', isHome: true, groups };
}

/** Scrolls an element into view only as far as needed (jsdom has no scrollIntoView). */
function reveal(el: Element | null | undefined, block: ScrollLogicalPosition = 'nearest'): void {
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block });
}

/** The element of the group or item the engine highlights. */
function focusedElement(eng: ScanEngine): HTMLElement | null | undefined {
  const id = eng.getFocusId();
  const tree = eng.getTree();
  if (!id || !tree) return null;
  const group = tree.groups.find((g) => g.id === id);
  return group ? group.element : tree.groups.flatMap((g) => g.items).find((i) => i.id === id)?.element;
}

/** Lab_Engine events that come from a press of the switch. */
const PRESS_EVENTS: ReadonlySet<string> = new Set(['enter', 'activate', 'back', 'pause', 'resume']);

/** The words on the yellow bar. */
function barText(pointerFine: boolean, paused: boolean, running: boolean): string {
  if (running) return 'Please wait. The ghost user is trying the task.';
  const press = pointerFine ? 'Press Space or tap here' : 'Tap here';
  return paused ? `${press} to start` : press;
}

/** The first-visit line that says how to choose. */
function howToText(pointerFine: boolean): string {
  return pointerFine
    ? 'Press Space, or tap the yellow bar, when the white box is on what you want.'
    : 'Tap the yellow bar when the white box is on what you want.';
}

/** Moves a scanning Lab_Engine on to the release action: to its group, then into it. */
function focusRelease(eng: ScanEngine): void {
  const groups = eng.getTree()?.groups ?? [];
  for (let i = 0; i < groups.length && eng.getState() === 'ScanningGroups' && eng.getFocusId() !== RELEASE_GROUP; i++) {
    eng.advance();
  }
  if (eng.getState() === 'ScanningGroups' && eng.getFocusId() === RELEASE_GROUP) eng.press();
}

function kindFor(monster: MonsterDef): VariantKind {
  return monster.id === 'no-monster' ? 'control' : 'broken';
}

interface Run {
  build: VariantBuild;
}

export function App() {
  const engineRef = useRef<ScanEngine | null>(null);
  if (!engineRef.current) engineRef.current = new ScanEngine({ scanSpeedMs: 1000 });
  const contentRef = useRef<HTMLElement | null>(null);
  const shownRef = useRef(false);
  const runningRef = useRef(false);

  const [phase, setPhase] = useState<Phase>('picking');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [kind, setKind] = useState<VariantKind>('broken');
  const [build, setBuild] = useState<VariantBuild | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [pressesUsed, setPressesUsed] = useState(0);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [result, setResult] = useState<GhostRunResult | null>(null);
  const [fixNote, setFixNote] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [labPaused, setLabPaused] = useState(true);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  /** True from a result until the visitor's next press: the view stays on the result. */
  const holdResultRef = useRef(false);
  /** True after a monster is picked: the scan then moves on to the release action. */
  const pickedRef = useRef(false);
  /** Counts picks, so picking the same card again also moves the scan on. */
  const [pickSeq, setPickSeq] = useState(0);
  const pointerFine = useMemo(
    () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches,
    [],
  );

  const emptyContainer = useMemo(() => document.createElement('div'), []);
  const chosen = MONSTERS.find((m) => m.id === chosenId) ?? null;

  /** Installs the Lab tree. A failed build keeps the previous tree. */
  const installTree = useCallback((resume: boolean) => {
    const content = contentRef.current;
    const eng = engineRef.current;
    if (!content || !eng) return;
    try {
      eng.setTree(buildSpec(content));
      if (resume) eng.resume();
    } catch (err) {
      console.error('Monster Lab: the screen could not be set up.', err);
    }
  }, []);

  useLayoutEffect(() => {
    const first = !shownRef.current;
    shownRef.current = true;
    // The Lab waits while the ghost user runs; every run ends by itself (finish, trap or time-out).
    installTree(!first && phase !== 'running');
    const eng = engineRef.current;
    const result = phase === 'trapped' || phase === 'escaped';
    // A result: put the highlight on the first next action ("Show the fix" or "Try another monster").
    if (result && eng && eng.getState() === 'ScanningGroups' && eng.getFocusId() === NEXT_GROUP) {
      eng.press();
    }
    holdResultRef.current = result;
    // A monster was just picked: the next thing to do is release the ghost user.
    // In a timer, so the visitor's tap stays exactly one press of the engine.
    if (!pickedRef.current || phase !== 'picking' || !eng) return;
    pickedRef.current = false;
    const timer = setTimeout(() => focusRelease(eng), 0);
    return () => clearTimeout(timer);
  }, [phase, chosenId, stopped, pickSeq, installTree]);

  // During a run the Lab waits, so its own highlight is hidden and only the ghost box moves.
  useLayoutEffect(() => {
    document.body.toggleAttribute('data-ghost-run', phase === 'running');
    return () => document.body.removeAttribute('data-ghost-run');
  }, [phase]);

  useEffect(() => {
    const eng = engineRef.current!;
    eng.start(); // starts Paused
    installNeverTrappedHook(eng);
    const stopClipping = contentRef.current ? keepHighlightsInArea(contentRef.current) : () => {};
    const off = eng.onEvent((e) => {
      // During a run a press does nothing: the Lab stays paused until the result.
      if (e.type === 'resume' && phaseRef.current === 'running') {
        eng.pause();
        return;
      }
      setLabPaused(eng.getState() === 'Paused');
      if (e.type !== 'highlight') {
        if (PRESS_EVENTS.has(e.type)) holdResultRef.current = false;
        return;
      }
      // Keep the highlighted Lab control on screen; during a run the view follows the ghost instead.
      // On a result, group steps do not scroll, so the result stays in view until the visitor acts.
      if (phaseRef.current === 'running') return;
      const groupLevel = eng.getTree()?.groups.some((g) => g.id === e.targetId) ?? false;
      if (holdResultRef.current && groupLevel) return;
      reveal(focusedElement(eng));
    });
    return () => {
      off();
      stopClipping();
      eng.destroy();
    };
  }, []);

  // When a run ends, scroll the fix note (if any) or the next action to the top: the result heading follows right below.
  useEffect(() => {
    if (phase !== 'trapped' && phase !== 'escaped') return;
    const content = contentRef.current;
    reveal(content?.querySelector('[data-testid="fix-note"]') ?? content?.querySelector(`[data-scan-group="${NEXT_GROUP}"]`), 'start');
  }, [phase]);

  // One Ghost_Run per `run`. Changing or clearing `run` stops the previous one.
  useEffect(() => {
    if (!run) return;
    let cancelled = false;
    const engine = createTaskEngine(run.build);
    setHighlightId(engine.getFocusId());
    const off = engine.onEvent((e) => {
      if (e.type === 'highlight') setHighlightId(e.targetId);
    });
    const finish = () => {
      off();
      engine.destroy();
    };
    const timer = setTimeout(() => {
      if (cancelled) return;
      cancelled = true;
      finish();
      runningRef.current = false;
      setHighlightId(null);
      setStopped(true);
      setPhase('picking');
      setRun(null);
    }, RUN_TIMEOUT_MS);

    runGhost(engine, TASK_COPY_SCREEN_ID, run.build, (used) => {
      if (!cancelled) setPressesUsed(used);
    }).then((res) => {
      if (cancelled) return;
      clearTimeout(timer);
      finish();
      runningRef.current = false;
      setHighlightId(null);
      setPressesUsed(res.pressesUsed);
      setResult(res);
      setPhase(res.outcome);
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      finish();
    };
  }, [run]);

  const startRun = (monster: MonsterDef, nextKind: VariantKind) => {
    const next = monster.buildVariant(nextKind);
    runningRef.current = true;
    setKind(nextKind);
    setBuild(next);
    setResult(null);
    setStopped(false);
    setPressesUsed(0);
    setHighlightId(null);
    setPhase('running');
    setRun({ build: next });
  };

  const onSelectCard = (monster: MonsterDef) => {
    const nextKind = kindFor(monster);
    pickedRef.current = true;
    setPickSeq((n) => n + 1);
    runningRef.current = false;
    setRun(null);
    setChosenId(monster.id);
    setKind(nextKind);
    setBuild(monster.buildVariant(nextKind));
    setResult(null);
    setFixNote(null);
    setStopped(false);
    setPressesUsed(0);
    setHighlightId(null);
    setPhase('picking');
  };

  const onRelease = () => {
    if (!chosen || runningRef.current) return;
    startRun(chosen, kind);
  };

  const onShowFix = () => {
    if (!chosen || phase !== 'trapped') return;
    setFixNote(chosen.fixNote ?? null);
    startRun(chosen, 'fixed');
  };

  const onTryAgain = () => {
    if (!chosen || runningRef.current) return;
    startRun(chosen, kind);
  };

  const onTryAnother = () => {
    runningRef.current = false;
    setRun(null);
    setChosenId(null);
    setKind('broken');
    setBuild(null);
    setResult(null);
    setFixNote(null);
    setStopped(false);
    setPressesUsed(0);
    setHighlightId(null);
    setPhase('picking');
  };

  const press = () => engineRef.current?.press();

  const nextItems: ScanItemView[] = [];
  if (phase === 'trapped' && kind === 'broken') nextItems.push({ id: 'show-fix', label: 'Show the fix', onSelect: onShowFix });
  if (phase === 'escaped') nextItems.push({ id: 'try-another', label: 'Try another monster', onSelect: onTryAnother });
  if (stopped && phase === 'picking') nextItems.push({ id: 'try-again', label: 'Try again', onSelect: onTryAgain });
  if (phase === 'trapped' && kind !== 'broken') nextItems.push({ id: 'try-another', label: 'Try another monster', onSelect: onTryAnother });

  return (
    <ScreenShell
      screen="home"
      onSwitchPress={press}
      contentRef={contentRef}
      switchText={barText(pointerFine, labPaused, phase === 'running')}
    >
      <h1>Monster Lab</h1>
      <p className="intro">The ghost user tries to say 'I am thirsty'. If it gets stuck, you see why, then the fix.</p>
      <p>Pick a monster. Then watch a ghost user who can press only one switch.</p>
      <p className="how-to">{howToText(pointerFine)}</p>

      <div className="scan-group" data-scan-group="monsters" role="group" aria-label="Monsters">
        <p className="scan-group-label">Monsters</p>
        {MONSTERS.map((m) => (
          <MonsterCard
            key={m.id}
            scanId={`monsters/${m.id}`}
            title={m.title}
            description={m.description}
            chosen={chosenId === m.id}
            onSelect={() => onSelectCard(m)}
          />
        ))}
      </div>

      <ScanGroupView id={RELEASE_GROUP} label="Ghost user" items={[{ id: 'release', label: 'Release the ghost user', onSelect: onRelease }]} />
      {chosen ? null : <p data-testid="pick-note">Pick a monster first</p>}
      {phase === 'running' ? <p data-testid="running-note">The ghost user is trying the task</p> : null}
      {stopped && phase === 'picking' ? <p data-testid="stopped-note">The ghost user stopped. Try again.</p> : null}

      <TaskCopyPanel
        container={build?.container ?? emptyContainer}
        pressesUsed={pressesUsed}
        highlightId={highlightId}
        running={phase === 'running'}
      />

      {fixNote ? <p data-testid="fix-note">{fixNote}</p> : null}
      {/* The next action sits above the result card, so both fit on screen together, even on a phone. */}
      {nextItems.length > 0 ? <ScanGroupView id={NEXT_GROUP} label="Next" items={nextItems} /> : null}
      {phase === 'trapped' && result?.autopsy ? <TrapReportCard autopsy={result.autopsy} names={result.names} /> : null}
      {phase === 'escaped' && result ? (
        <EscapedCard pressesUsed={result.pressesUsed} pressBudget={result.pressBudget} nothingBlocked={kind === 'control'} />
      ) : null}
    </ScreenShell>
  );
}
