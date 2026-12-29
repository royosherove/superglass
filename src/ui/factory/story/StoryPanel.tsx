import { BookOpen, CircleDot } from 'lucide-react'
import { useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { factoryGraph, runReader, useRun } from '../../../factory'
import { nothingStarts } from '../../../factory/advice'
import type { FactoryGraph } from '../../../factory/engine/types'
import { readStep, shapeName } from '../../../factory/story/captions'
import { journeyOf, rowsOf } from '../../../factory/story/facts'
import type { StepRow } from '../../../factory/story/facts'
import { leadCase } from '../../../factory/story/path'
import { stepsFromRun } from '../../../factory/story/steps'
import { formatMoney, formatSpan } from '../../../factory/words'
import { factoryOf, isTour } from '../../../model/factory'
import type { ArchDocument, FactoryRun, ID, Scenario } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { saidInUse } from '../../chrome/leanPlace'
import { graphAsDrawn, graphUnderPhase, useNamesDrawn } from '../../lineCard/graphAsDrawn'
import { Button, EmptyState, Progress } from '../../kit'
import { openView } from '../shell'
import { runOr, useShellCommand } from '../useShellCommand'
import { goToStep, record } from './actions'
import { useStoryHint } from './hint'
import { KeepPath } from './KeepPath'
import { OtherWays } from './OtherWays'
import { Problems } from './Problems'
import { ShowMeHow } from './ShowMeHow'
import { StepEditor } from './StepEditor'
import { StepList } from './StepList'
import { runBeats, useOnStage, useStory } from './store'
import { StoryHeader } from './StoryHeader'
import { STORY_IS } from './storyWords'
import { CommandButton, TellingOptions } from './TellingOptions'
import './story.css'

/**
 * The Story tab of the side panel (docs/design/ai-factory-spec.md, 9.4): where a story is read as a list and
 * written as words. Top to bottom: what there is to say first; the head (the scenario's name and the one
 * sentence that says what a story is); the steps, which end in the button that adds one; the step in hand,
 * where its caption is written; problems. After them, kept from the first wave (docs/design/ai-factory-story.md,
 * 3.5 and 4.7): other ways this goes, and how it is told. Where nothing is drawn, one state stands in their place.
 *
 * Everything about the stage is read through `useOnStage()`, and one row for each stop through `rowsOf`, which
 * the dock's cards print too, so the tab and the dock cannot disagree about a step. (Two things the tab says in
 * its own words: a row of the path the work takes by itself is named by the two ends of its hop, and the list
 * ends the first words of a caption where its narrowest row has room for them: `StepList.tsx`.) The rows are
 * worked out when the run, the document or the scenario changes, never for a frame. The tab draws nothing on
 * the stage and keeps no copy of the run: what it changes, it changes through the actions of the view.
 */

const NO_ROWS: readonly StepRow[] = Object.freeze([])

/** A window this tall has room for every part of the tab; in a lower one "Other ways this goes" and "How it is told" start folded (3.2). */
const ROOMY_HEIGHT = 800

/*
 * The document as the tab reads it: the one on the stage, except while a gesture holds it (a shape being
 * dragged, a slider being pulled). The tab does not follow such a gesture move by move, which would work its
 * rows out again for every pixel of a drag: it reads the document once, when the gesture is over.
 */
let settled = useDoc.getState().doc
const settledListeners = new Set<() => void>()

useDoc.subscribe((state) => {
  if (state.doc === settled || state.inGesture()) return
  settled = state.doc
  for (const listener of [...settledListeners]) listener()
})

function subscribeToSettled(listener: () => void): () => void {
  settledListeners.add(listener)
  return () => settledListeners.delete(listener)
}

function useSettledDoc(): ArchDocument {
  return useSyncExternalStore(
    subscribeToSettled,
    () => settled,
    () => settled,
  )
}

/** The scenarios the document has of its own, now. */
function ownScenarios(): readonly Scenario[] {
  return factoryOf(useDoc.getState().doc).scenarios
}

/** True for a document with nothing drawn in its main diagram. */
function nothingDrawn(doc: ArchDocument): boolean {
  const main = doc.trail?.[0] ?? doc
  for (const _id in main.nodes) return false
  return true
}

/**
 * One row for each step of the run on the stage; null while there is no run to read. A run that is out of date
 * (the drawing changed a moment ago and the run is about to be worked out again) may no longer fit the drawing:
 * then, too, there is nothing to read for that moment, and the rows shown stay as they were.
 */
function readRows(
  doc: ArchDocument,
  graph: FactoryGraph,
  scenario: Scenario,
  run: FactoryRun | null,
  ready: boolean,
  problems: Parameters<typeof rowsOf>[6],
): StepRow[] | null {
  const reader = runReader()
  if (!run || !reader) return null
  const read = (): StepRow[] => {
    const beats = runBeats()
    // A row, and what is told with it, calls each shape as the phase in hand draws it, as the caption on the stage does.
    const named = graphUnderPhase(graph)
    const rows = rowsOf(doc, named, run, reader, scenario, beats, problems)
    if (rows.every((row) => row.steps.length > 0)) return rows
    // A row that shows no step of the document is a hop the work found by itself: named by where it leaves and
    // where it arrives ("Chat message to Slack", 3.9), not by the first words of the sentence Story wrote for it.
    // That sentence is written into the story once the path is kept, so it has the names of the file.
    const written = named === graph ? rows : rowsOf(doc, graph, run, reader, scenario, beats, problems)
    return rows.map((row, at) => {
      if (row.steps.length > 0) return row
      const { say } = written[at]
      const hop = beats[at] === undefined ? null : readStep(run, graph, beats[at], reader).hop
      return hop === null ? { ...row, say } : { ...row, say, title: `${shapeName(named.stations.get(hop.from.id))} to ${shapeName(named.stations.get(hop.to.id))}` }
    })
  }
  // The run fits the document for certain only when it is up to date and no gesture is changing the document.
  if (ready && useDoc.getState().doc === doc) return read()
  try {
    return read()
  } catch {
    return null
  }
}

/** A line of the tab that says one thing about the scenario, with at most one button. */
function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="story-notice">
      <p className="story-notice__say">{children}</p>
      {action && <div className="story-notice__action">{action}</div>}
    </div>
  )
}

/** A new diagram, nothing drawn. */
function NothingToTell() {
  return (
    <div className="story-tab story-tab--empty" data-testid="story-tab" data-state="empty">
      <EmptyState
        icon={<BookOpen />}
        title="Nothing to tell yet"
        hint={`${STORY_IS} Draw a factory first, or open one.`}
        action={
          <div className="story-empty__actions">
            <CommandButton variant="primary" command="factory.view.build" otherwise={() => openView('build')}>
              Go to Build
            </CommandButton>
            <CommandButton command="file.examples" otherwise={() => useUI.getState().openDialog('examples')}>
              Open an example
            </CommandButton>
            <CommandButton command="agent.chat" otherwise={() => useUI.getState().setSidePanel('agent')}>
              Ask the agent to draw one
            </CommandButton>
          </div>
        }
      />
    </div>
  )
}

/**
 * "Record from step 1", for a story whose connectors have all left the diagram: Record on, the stage at its
 * first step, and nothing removed, because the sentence beside it says the captions are kept and no step of such
 * a story is one that cannot happen. While Record is on it is the way out of recording: `story.record` is one
 * switch (again: off), so the button says what a press now does.
 */
function RecordFromStart({ first }: { first: number }) {
  const recording = useStory((state) => state.recording)
  const stop = useShellCommand('story.record')
  const start = (): void => {
    record(true)
    // Record goes to the last step; this button says where it starts.
    if (useStory.getState().recording) goToStep(first)
  }
  return (
    <Button
      size="sm"
      className={recording ? 'story-tab__stop' : undefined}
      icon={recording ? <CircleDot /> : undefined}
      shortcut={recording ? stop.chord : undefined}
      title={recording ? undefined : 'Turns Record on at step 1. Every caption stays.'}
      onClick={() => (recording ? runOr('story.record', () => record(false)) : start())}
    >
      {recording ? 'Stop recording' : 'Record from step 1'}
    </Button>
  )
}

/**
 * What the lead came to on the path it found: how long it took and what it cost. Story plays the lead alone
 * (2.3), so these are the sums of the run, as the strip says them; in a run that sends more than the lead they
 * are the lead's own.
 */
function leadSums(run: FactoryRun): { took: number; cost: number } {
  const reader = run.totals.started > 1 ? runReader() : null
  if (reader) {
    const lead = reader.cases().find((one) => one.lead)?.case ?? leadCase(run)
    const { totals } = journeyOf(run, reader, lead)
    return { took: totals.leadTime?.typical ?? run.ended, cost: totals.cost }
  }
  return { took: run.totals.leadTime?.typical ?? run.ended, cost: run.totals.cost }
}

/**
 * How many steps keeping the path would make: one for every move the piece of work on the stage makes by
 * itself, as `stepsFromRun` writes them. Null while there is no run to read, or it no longer fits the drawing.
 */
function stepsOfPath(doc: ArchDocument, graph: FactoryGraph, run: FactoryRun | null, followCase: number | null): number | null {
  const reader = runReader()
  if (!run || !reader) return null
  try {
    return stepsFromRun(doc, graph, run, reader, followCase ?? undefined).length
  } catch {
    return null
  }
}

/** Under "Add the first step", for a scenario with no steps: the other ways to a story, each a quieter door with one line. */
function OtherDoors({ makes }: { makes: number | null }) {
  // Record is one switch: while it is on, its button here is the way out, and the line under it says what a click
  // on the stage does, in the status bar's words.
  const recording = useStory((state) => state.recording)
  const hint = useStoryHint()
  const recordTitle = useShellCommand('story.record').title ?? 'Record steps'
  const counted = makes !== null && makes > 0 ? `Makes ${makes} ${makes === 1 ? 'step' : 'steps'}, one` : 'One step'
  return (
    <div className="story-doors" data-testid="story-doors">
      <div className="story-doors__way">
        <KeepPath />
        <p className="story-note">{counted} for every move the work makes by itself. Each caption is yours to change.</p>
      </div>
      <div className="story-doors__way">
        <CommandButton size="sm" className={recording ? 'story-tab__stop' : undefined} icon={recording ? <CircleDot /> : undefined} command="story.record" otherwise={() => record()}>
          {recording ? 'Stop recording' : recordTitle}
        </CommandButton>
        <p className="story-note" aria-live="polite">
          {recording ? hint : 'Click the shapes in the order the work visits them.'}
        </p>
      </div>
      <div className="story-doors__way">
        <CommandButton size="sm" command="agent.chat" otherwise={() => useUI.getState().setSidePanel('agent')}>
          Ask the agent to write it
        </CommandButton>
        <p className="story-note">{saidInUse('Opens the Agent tab, where you say what the story should tell.')}</p>
      </div>
      <ShowMeHow />
    </div>
  )
}

export function StoryPanel() {
  const stage = useOnStage()
  const doc = useSettledDoc()
  const run = useRun((state) => state.run)
  const status = useRun((state) => state.status)
  const problems = useRun((state) => state.advice)
  const beatCount = useRun((state) => state.beats)
  const followCase = useRun((state) => state.followCase)
  const alone = useRun((state) => state.alone)
  const [roomy] = useState(() => typeof window === 'undefined' || window.innerHeight >= ROOMY_HEIGHT)
  const phase = useUI((state) => state.phaseHolds?.phase)
  const { scenario, told } = stage

  // The graph of the document as the tab reads it: read when that document is the one on the stage, and kept with it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const graph = useMemo(() => factoryGraph(), [doc])
  // The head and the step call each shape as the stage draws it, a name that a step gives it too.
  useNamesDrawn()
  const named = graphAsDrawn(graph)
  const read = useMemo(
    () => readRows(doc, graph, scenario, run, status === 'ready', problems),
    // `phase` is what the names of the shapes change with, `beatCount` and `followCase` are what the beats change with: a record that grows, another piece of work followed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, phase, graph, scenario, run, status, problems, beatCount, followCase],
  )
  // While there is nothing to read (the run is being worked out again), the rows of the same scenario stay, dimmed.
  const [kept, setKept] = useState<{ scenario: ID; rows: readonly StepRow[] } | null>(null)
  if (read !== null && kept?.rows !== read) setKept({ scenario: scenario.id, rows: read })
  const rows = read ?? (kept !== null && kept.scenario === scenario.id ? kept.rows : NO_ROWS)

  // The head of the tab starts anew for another scenario. The first edit of a built-in scenario makes the
  // document's own copy of it, under another id (and an undo takes the copy back): to the person it is the same
  // scenario, so the head stays, and with it the keyboard, which is in one of its fields when that edit is made.
  const [head, setHead] = useState(() => ({ key: 0, scenario: scenario.id, own: stage.own, known: ownScenarios() }))
  if (head.scenario !== scenario.id) {
    const now = ownScenarios()
    const copied = !head.own && stage.own && !head.known.some((one) => one.id === scenario.id)
    const takenBack = head.own && !stage.own && !now.some((one) => one.id === head.scenario)
    setHead({ key: copied || takenBack ? head.key : head.key + 1, scenario: scenario.id, own: stage.own, known: now })
  }

  const total = rows.length > 0 ? rows.length : stage.beats.length
  const makes = useMemo(() => (told ? null : stepsOfPath(doc, graph, run, followCase)), [told, doc, graph, run, followCase])
  const doors = useMemo(() => (told ? null : <OtherDoors makes={makes} />), [told, makes])
  const pathSums = useMemo(() => {
    if (told || !run || total === 0) return undefined
    const { took, cost } = leadSums(run)
    return `${formatSpan(took)}, ${formatMoney(cost)}`
  }, [told, run, total])

  if (nothingDrawn(doc)) return <NothingToTell />

  const row = rows.find((one) => one.index === stage.index) ?? null
  // Nothing starts work, as far as anybody has said: once a person has said that the shape that stands in is
  // meant to be the start, Build's list has nothing to fix there, and the tab does not send anyone to it.
  const noSource = nothingStarts(doc, graph)
    ? (problems.find((problem) => problem.code === 'noSource') ?? graph.problems.find((problem) => problem.code === 'noSource'))
    : undefined
  // Every connector of the story has left the diagram: its steps are captions with nothing moving, pointing at nothing.
  const allGone = told && scenario.steps.every((one) => one.hops.length === 0 && one.at === undefined)
  const canRun = graph.entries.length > 0 || scenario.starts.length > 0

  return (
    <div className="story-tab" data-testid="story-tab" data-state={told ? 'story' : 'path'}>
      <div className="story-notices">
        {status === 'working' && <Progress label="Working the run out…" />}
        {noSource && (
          <Notice
            action={
              <CommandButton size="sm" command="factory.view.build" otherwise={() => openView('build')}>
                Fix it in Build
              </CommandButton>
            }
          >
            {noSource.say}
          </Notice>
        )}
        {!run && status !== 'working' && canRun && (
          <Notice
            action={
              <Button size="sm" onClick={() => useRun.getState().rerun()}>
                Work it out
              </Button>
            }
          >
            This scenario has not been worked out yet.
          </Notice>
        )}
        {allGone && (
          <Notice action={<RecordFromStart first={rows[0]?.index ?? 0} />}>This story&apos;s connectors are no longer in the diagram. Its captions are kept.</Notice>
        )}
        {alone && <Notice>This diagram alone: no work reaches it from outside in this scenario.</Notice>}
      </div>

      <StoryHeader key={`${head.key}:${told}`} doc={doc} graph={named} scenario={scenario} />
      <StepList rows={rows} index={stage.index} inHand={stage.step?.id ?? null} told={told} stale={read === null || status === 'working'} doors={doors} pathSums={pathSums} />
      {total > 0 && (
        <StepEditor doc={doc} graph={named} unworn={graphUnderPhase(graph)} scenario={scenario} beat={stage.beat} index={stage.index} step={stage.step} steps={stage.steps} row={row} total={total} tour={isTour(scenario)} />
      )}
      <Problems scenario={scenario} rows={rows} problems={problems} index={stage.index} />
      <OtherWays doc={doc} scenario={scenario} defaultOpen={roomy} />
      <TellingOptions defaultOpen={roomy} />
    </div>
  )
}
