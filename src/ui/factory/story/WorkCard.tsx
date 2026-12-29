import { ChevronDown, ChevronUp } from 'lucide-react'
import { createElement, useMemo, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import { commandUnavailable } from '../../../commands/meta'
import { graphOfRun, runReader, useRun } from '../../../factory'
import type { Beat, FactoryGraph, RunReader } from '../../../factory/engine/types'
import { factsOf, lineage } from '../../../factory/story/facts'
import { namesWornAt } from '../../../factory/story/namesWorn'
import type { NamesWorn } from '../../../factory/story/namesWorn'
import { leadCase, workName } from '../../../factory/story/path'
import { formatClock, formatMoney, formatSpan, kindName } from '../../../factory/words'
import { glyphNodes } from '../../../glyphs'
import { inkFor } from '../../../model/colors'
import { isTour, workKind } from '../../../model/factory'
import type { ArchDocument, FactoryRun, RunItem, Scenario, Seconds, WorkKindId } from '../../../model/types'
import { runCosts } from '../../../runDebug/workWords'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { IconButton, Kbd } from '../../kit'
import { ONE_PIECE } from '../shellWords'
import { runOr, useShellCommand } from '../useShellCommand'
import { nameWork } from './actions'
import { AskedOnCard } from './AskedOnCard'
import { NAME_WORK_TITLE } from './commands'
import { KeepPath } from './KeepPath'
import { NO_STEPS_YET } from './nextStep'
import { useQuestion } from './question'
import { recordingKeys } from './recording'
import { useOnStage, useStory } from './store'
import { OWN_PATH } from './storyWords'
import { AddStepButton } from './WaysOn'
import './dock.css'

/**
 * "One piece of work": the Story view's card on the stage (docs/design/ai-factory-spec.md, 9.5). The face of the piece
 * of work the story follows (its kind's tile, as the stage draws it), its name and the stop; what it is now and
 * where; what it has been and is; the clock at the playhead, the time in, and the money so far.
 *
 * Three states, as the specification draws them: before the first step ("task, not started", and the key that
 * begins); at a step, and at the story's last step the button that adds the next one (so that a person sees
 * how a story is added to), and under that button, where a press must choose, the question with the
 * ways to press (./AskedOnCard.tsx); and, for a scenario with no steps, the button that adds the first step, then the path
 * the work takes by itself with the way to keep it, which is the shared command that makes a scenario from what is here (2.4). The first line
 * is the lead's name, or its kind's name when it has none; the second what it is now and where. The fold mark
 * keeps the first line only.
 *
 * A tour (2.3) has no work to show: the card reads "A tour", the scenario's name with the stop, and "Nothing
 * travels in this scenario."; nothing in it names a lead.
 *
 * Nothing at all when there is nothing to run, and while a picture or a video is being made.
 */

/** What the card says of a tour and of a path nobody wrote; it is headed and named `ONE_PIECE`. */
const A_TOUR = 'A tour'
const NOTHING_TRAVELS = 'Nothing travels in this scenario.'

/**
 * A window lower than this shows the card as the specification draws it at 1280 × 720 (9.2): the name and the
 * stop, what the lead is and where, and the clock. What it has been is behind the fold mark.
 */
const LOW_WINDOW = '(max-height: 800px)'

function watchWindow(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(LOW_WINDOW)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

function windowIsLow(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(LOW_WINDOW).matches
}

/** What the card says about the work, read from the run for the step on the stage. */
interface Reading {
  /** What it is now. */
  kind: WorkKindId
  /** What it is called; '' when it has no name. */
  name: string
  /** "pull request, at Pull request"; "request, not started". */
  now: string
  /** "19 of 27"; before the first step, "27 steps". */
  count: string
  /** What it has been and what it is, in that order; none before the first step. */
  kinds: Array<{ kind: WorkKindId; when: 'before' | 'now' }>
  /** The money spent in the whole run up to the end of this step; null before the first, and in a run that costs nothing. */
  cost: number | null
  lap: number
}

/** "Tests", "Tests and Review", "Tests, Review and Deploy". */
function listed(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * Where the work rests once everything of a step has arrived, and as what: read from the picture the stage
 * itself draws for that step, so the card and the stage cannot say two things. Each place is said by the name
 * that its shape wears at the step (`worn`), on one line. A piece of work that was split rests in several
 * places; one that has ended, or is in another diagram, in none.
 */
function restsAt(graph: FactoryGraph, reader: RunReader, beat: Beat, lead: number, worn: NamesWorn): { kind: WorkKindId | null; places: string[] } {
  const frame = reader.frameAt({ at: 'beat', beat, progress: 1 }, { scope: beat.scope })
  const mine = frame.resting.filter((item) => item.case === lead && !item.call)
  const places: string[] = []
  for (const item of mine) {
    const station = graph.stations.get(beat.scope === '' ? item.nodeId : `${beat.scope}/${item.nodeId}`)
    const name = (station && worn(station).replace(/\s+/g, ' ').trim()) || 'a shape with no name'
    if (!places.includes(name)) places.push(name)
  }
  return { kind: mine[0]?.kind ?? null, places }
}

/** How a piece of work that rests nowhere reads: it has ended, or it is on its way. */
function fateWords(item: RunItem, until: Seconds): string {
  if (item.ended === null || item.ended > until) return 'on its way'
  if (item.fate === 'done') return 'done'
  if (item.fate === 'failed') return 'failed'
  if (item.fate === 'dropped') return 'dropped'
  return item.fate === 'merged' ? 'joined with other work' : 'still open'
}

function read(
  doc: ArchDocument,
  graph: FactoryGraph,
  run: FactoryRun,
  reader: RunReader,
  scenario: Scenario,
  beats: readonly Beat[],
  index: number,
  followed: number | null,
): Reading | null {
  // The piece of work the steps are of: the one that is followed (a scenario with no story), else the story's own.
  const lead = followed ?? leadCase(run)
  const item = lead < 0 ? undefined : run.items.find((one) => one.case === lead && one.parent === null && !one.call)
  if (!item) return null
  const name = workName(scenario).trim()
  const beat = index >= 0 ? beats[index] : undefined
  if (!beat) {
    const kind = item.kinds[0]?.[1] ?? 'task'
    const steps = beats.length
    const count = scenario.steps.length === 0 ? NO_STEPS_YET : steps === 1 ? '1 step' : `${steps} steps`
    return { kind, name, now: `${kindName(doc, kind)}, not started`, count, kinds: [], cost: null, lap: 1 }
  }

  const facts = factsOf(run, reader, graph, beat)
  const rests = restsAt(graph, reader, beat, lead, namesWornAt(scenario, beats, index))
  const kind = rests.kind ?? facts.kindAfter
  const where = rests.places.length > 0 ? `at ${listed(rests.places)}` : fateWords(item, beat.end)

  // The kind in force when the step begins, unless the stage shows another by its end: it changes on the way.
  const became = lineage(run, lead)
  let at = 0
  for (let i = 0; i < became.length; i++) if (became[i].from <= beat.start) at = i
  if (became[at]?.kind !== kind) {
    const after = became.findIndex((entry, i) => i > at && entry.kind === kind)
    if (after >= 0) at = after
  }
  return {
    kind,
    name,
    now: `${kindName(doc, kind)}, ${where}`,
    count: `${index + 1} of ${beats.length}`,
    // What it will become is not told ahead of the story: the line ends with what it is.
    kinds: became.slice(0, at + 1).map((entry, i) => ({ kind: entry.kind, when: i < at ? 'before' : 'now' })),
    cost: runCosts(run.totals.cost) ? facts.cost : null,
    lap: facts.lap,
  }
}

/** "5 min in", as the status bar says it: whole minutes within the first hour, so the clock and the count agree. */
function timeIn(time: Seconds): string {
  if (time < 0.5) return 'at the start'
  return `${formatSpan(time >= 60 && time < 3600 ? Math.floor(time / 60) * 60 : time)} in`
}

/** The kind's tile: its colour, and its glyph in the ink that reads on it. */
function KindTile({ color, glyph }: { color: string; glyph: string }) {
  const nodes = glyphNodes(glyph) ?? glyphNodes('square-check') ?? []
  return (
    <span className="story-work__tile" style={{ '--kind': color, '--kind-ink': inkFor(color) } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {nodes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
      </svg>
    </span>
  )
}

export function WorkCard() {
  const { scenario, beats, index, told } = useOnStage()
  const doc = useDoc((state) => state.doc)
  const run = useRun((state) => state.run)
  const status = useRun((state) => state.status)
  const time = useRun((state) => state.time)
  const followed = useRun((state) => state.followCase)
  const exporting = useUI((state) => state.exporting)
  const folded = useStory((state) => state.settings.cardFolded)
  const recording = useStory((state) => state.recording)
  const presenting = useUI((state) => state.presenting)
  const low = useSyncExternalStore(watchWindow, windowIsLow, () => false)
  /** In a low window: what the lead has been was asked for. For this session. */
  const [more, setMore] = useState(false)
  const naming = useShellCommand('story.nameWork')
  const next = useShellCommand('run.stepForward')
  const nextPage = useShellCommand('run.stepForward.page')
  const question = useQuestion()
  const tour = isTour(scenario)

  const reading = useMemo(() => {
    const reader = runReader()
    // Read again when the status changes: a run is one object while it is being worked out, and whole when ready.
    return !tour && status !== 'none' && run && reader ? read(doc, graphOfRun(), run, reader, scenario, beats, index, followed) : null
  }, [tour, doc, run, status, scenario, beats, index, followed])

  if (exporting) return null

  const atStart = index < 0
  const chord = next.chord ?? nextPage.chord
  /** Before the first step: the key that begins. A scenario with no steps has no first step yet: the key steps through its path. */
  const begin = (
    <p className="story-work__line">
      {chord === undefined ? (
        told || tour ? (
          'Step forward for the first step'
        ) : (
          'Step forward to step through it'
        )
      ) : told || tour ? (
        <>
          Press <Kbd chord={chord} /> for the first step
        </>
      ) : (
        <>
          Press <Kbd chord={chord} /> to step through it
        </>
      )}
    </p>
  )

  if (tour) {
    // No work, so no tile, no name to give and nothing the work is or was: the scenario's name and the stop.
    const stops = beats.length > 0 ? beats.length : scenario.steps.length
    const name = scenario.name.trim() || 'Untitled'
    const foldTour = () => useStory.getState().set({ cardFolded: !folded })
    return (
      <div
        className="story-work"
        role="group"
        aria-label={A_TOUR}
        data-testid="work-card"
        data-tour=""
        data-folded={folded ? '' : undefined}
        onKeyDown={recordingKeys}
      >
        {!folded && <div className="story-work__head">{A_TOUR}</div>}
        <IconButton
          className="story-work__fold"
          size="sm"
          icon={folded ? <ChevronDown /> : <ChevronUp />}
          label={folded ? 'Show more about the tour' : 'Show the first line only'}
          aria-expanded={!folded}
          onClick={foldTour}
        />
        <div className="story-work__first">
          <span className="story-work__name" title={name}>
            {name}
          </span>
          <span className="story-work__count" data-testid="work-count">
            {atStart ? (stops === 1 ? '1 step' : `${stops} steps`) : `${index + 1} of ${stops}`}
          </span>
        </div>
        {!folded && <p className="story-work__line">{NOTHING_TRAVELS}</p>}
        {!folded && atStart && begin}
      </div>
    )
  }

  if (!reading || !run) return null

  const kind = workKind(doc, reading.kind)
  /** The line a low window keeps behind the fold mark: what the lead has been and is. */
  const hasMore = told && !atStart
  /** The stage stands at the story's last step: the next one is added from here. Record's own part under the card is the way while it is on, and nothing is added before a room. */
  const addsOn = told && !atStart && index === beats.length - 1 && !recording && !presenting
  const brief = low && !more && hasMore
  const all = !folded && !brief
  /** A press that must choose asks here, under the card's button; the folded card says its first line alone. */
  const asks = !folded && question !== null && <AskedOnCard question={question} />

  const fold = () => {
    const story = useStory.getState()
    if (folded) story.set({ cardFolded: false })
    else if (brief) setMore(true)
    else story.set({ cardFolded: true })
    if (!brief) setMore(false)
  }

  // Line 1: the lead's name; for a lead with no name, its kind's name, as a name is written. Line 2: what it is
  // now and where. Where there is no second line to say that (the card folded to one line, and a scenario with
  // no story of its own, as the specification draws it), a lead with no name says it on the first. Either way
  // the first line is the way to naming the lead.
  const kindWords = kindName(doc, reading.kind)
  const first = reading.name || (told && !folded ? `${kindWords.charAt(0).toUpperCase()}${kindWords.slice(1)}` : reading.now)
  const second = !folded && first !== reading.now

  return (
    <div
      className="story-work"
      role="group"
      aria-label={ONE_PIECE}
      data-testid="work-card"
      data-folded={folded ? '' : undefined}
      // Escape anywhere in the stage card ends recording: the part under this one has the same handler.
      onKeyDown={recordingKeys}
    >
      {!folded && <div className="story-work__head">{ONE_PIECE}</div>}
      <IconButton
        className="story-work__fold"
        size="sm"
        icon={folded || brief ? <ChevronDown /> : <ChevronUp />}
        label={folded || brief ? 'Show more about the work' : 'Show the first line only'}
        aria-expanded={all}
        onClick={fold}
      />
      <div className="story-work__first">
        <KindTile color={kind.color} glyph={kind.glyph} />
        {naming.enabled ? (
          <button
            type="button"
            className="story-work__name"
            // One of the kit's controls as far as the keyboard goes: a click does not keep the focus (docs/ui-kit.md, 2).
            data-k-control=""
            title={NAME_WORK_TITLE}
            onClick={() => runOr('story.nameWork', nameWork)}
          >
            {first}
          </button>
        ) : (
          <span className="story-work__name" title={naming.registered ? commandUnavailable('story.nameWork') : undefined}>
            {first}
          </span>
        )}
        <span className="story-work__count" data-testid="work-count">
          {reading.count}
        </span>
      </div>
      {second && (
        <p className="story-work__line" data-testid="work-now">
          {reading.now}
        </p>
      )}
      {!folded && told && atStart && begin}
      {all && told && reading.kinds.length > 0 && (
        <ol className="story-work__lineage" aria-label="What the work has been and is">
          {reading.kinds.map((entry, i) => (
            <li key={i} className="story-work__kind" data-when={entry.when} aria-current={entry.when === 'now' ? 'step' : undefined}>
              <span>{kindName(doc, entry.kind)}</span>
            </li>
          ))}
        </ol>
      )}
      {!folded && told && !atStart && (
        <p className="story-work__clock" data-testid="work-clock">
          <span>{formatClock(run, time)}</span>
          <span>{timeIn(time)}</span>
          {reading.cost !== null && <span>{formatMoney(reading.cost)} so far</span>}
          {reading.lap > 1 && <span>lap {reading.lap}</span>}
        </p>
      )}
      {!folded && addsOn && <AddStepButton />}
      {told && asks}
      {!folded && !told && (
        <>
          {atStart && <AddStepButton />}
          {asks}
          <p className="story-work__line">{OWN_PATH}</p>
          {atStart && begin}
          <KeepPath className="story-work__keep" />
        </>
      )}
    </div>
  )
}
