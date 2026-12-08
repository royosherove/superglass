import { Component, createElement, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent, KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react'
import { flushSync } from 'react-dom'
import { getCommand, isEnabled } from '../../../../commands/registry'
import { outcomeWords, stageScope, useRun } from '../../../../factory'
import { recordEnd } from '../../../../factory/engine/measures'
import type { CaseSummary, FactoryGraph, Station } from '../../../../factory/engine/types'
import { cells, JOINED, leavesRecord, rowAt, sayRow, sayWork, workRowId } from '../../../../factory/observe'
import type { SayContext, TraceRow } from '../../../../factory/observe'
import { glyphNodes } from '../../../../glyphs'
import { outcomeTone, TONE_COLORS } from '../../../../model/factory'
import type { Tone } from '../../../../model/factory'
import type { ArchDocument, ID, Seconds, StationId, WorkKind } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { ContextMenu, cx, Row, Tooltip } from '../../../kit'
import type { MenuItem, RowProps } from '../../../kit'
import { runOr, workingChord } from '../../useShellCommand'
import { openTrace, pick, showOnDiagram, showProperties, toggleRow } from '../actions'
import { closePicked, movePick, openPicked } from '../actions'
import { caseInHand, pickedRow, rowIsOpen, traceInHand } from '../reading'
import type { Listing, Reading } from '../reading'
import { useObserve } from '../store'
import { costUnknown, tokensUnknown } from '../../traces/told'
import { Bars } from './Bars'
import { inWindow, OVERSCAN, pageRows, ROW_HEIGHT, rowWindow, scrollToShow } from './window'
import type { DockColumns } from './window'
import { onBarsWheel, zoomRow } from './zoom'

/** What the status bar says while the keyboard is on the rows (docs/design/ai-factory-spec.md, 11.10). */
export const ROWS_HINT = 'Enter shows it on the diagram. Right arrow opens it.'

/** For this long after the person scrolls or picks, the list does not go after the playhead (3.10). */
export const QUIET_MS = 3000

/** The keyboard rests this long on a row before the row's tooltip names it. */
export const REST_MS = 500

export interface RowsProps {
  /** What is listed: the pieces of work, or the rows of the trace in hand. */
  list: Listing
  read: Reading
  columns: DockColumns
  /** The listed rows that are at the shape or the connector selected on the stage, by their ids. */
  marked: ReadonlySet<string>
  /** The run is old: every row steps back until the new one is there (3.9). */
  old: boolean
}

/** A value that a piece still being written may not give yet: what it gives, or `otherwise` when it throws. */
function attempt<T>(read: () => T, otherwise: T): T {
  try {
    return read()
  } catch {
    return otherwise
  }
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** True when the keyboard put the focus there (the ring shows), as far as the browser says. */
function byKeyboard(el: Element): boolean {
  return attempt(() => el.matches(':focus-visible'), true)
}

/**
 * Keeps a throw in the bars or the ruler from taking the whole dock with it: their place stays empty, and the
 * toolbar and the rows go on working (the dock is whole with the bars' column empty). Given a `key` that changes
 * with what is listed, it tries again then.
 */
export class Guarded extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.name}] crashed`, error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/* ------------------------------------------------------------ what a row says */

/** One line of the dock, whichever it lists: a row of a trace, or in the list of all work a piece of work as the engine lists it. */
interface Line {
  id: string
  case: number
  row: TraceRow | null
  work: CaseSummary | null
}

function linesOf(list: Listing): Line[] {
  if (list.scope === 'all') return list.cases.map((work) => ({ id: workRowId(work.case), case: work.case, row: null, work }))
  return list.rows.map((row) => ({ id: row.id, case: row.case, row, work: null }))
}

function kindOf(read: Reading, id: string): WorkKind | undefined {
  return read.graph.kinds.get(id) ?? attempt(() => read.doc.factory?.kinds.find((kind) => kind.id === id), undefined)
}

/**
 * How a row ended, as words: one outcome, or for a fold the count of each ("7 done, 1 failed"). A visit whose
 * work became part of other work there (a batch, the other parts of a split) has no outcome of its own and
 * says so, in the plain tone.
 */
function endedOf(row: TraceRow): { words: string; tone: string } {
  if (row.joined) return { words: JOINED, tone: TONE_COLORS.plain }
  if (row.outcome !== undefined) return { words: outcomeWords(row.outcome), tone: TONE_COLORS[outcomeTone(row.outcome)] }
  const counts = Object.entries(row.outcomes ?? {}).filter(([, count]) => count > 0)
  if (counts.length === 0) return { words: '', tone: TONE_COLORS.plain }
  // The worst of them gives the colour: the words carry the rest.
  const rank = { bad: 0, warn: 1, plain: 2, good: 3 } as const
  const worst = counts.map(([name]) => outcomeTone(name)).sort((a, b) => rank[a] - rank[b])[0]
  return { words: counts.map(([name, count]) => `${count} ${outcomeWords(name)}`).join(', '), tone: TONE_COLORS[worst] }
}

/**
 * How a piece of work ended and where (11.3): "failed, CI pipeline"; "still open, Reviewer" while it is in the
 * factory. The word is its fate, said by its last outcome where that says the same more exactly: "denied" for
 * work that failed, "approved" for work that is done.
 */
function endedOfWork(work: CaseSummary, graph: FactoryGraph): { words: string; tone: string } {
  const last = outcomeTone(work.outcome)
  let how: string
  let tone: Tone
  if (work.fate === 'open') {
    how = 'still open'
    tone = 'plain'
  } else if (work.fate === 'dropped') {
    how = 'dropped'
    tone = 'plain'
  } else if (work.fate === 'failed') {
    how = last === 'bad' ? outcomeWords(work.outcome) : 'failed'
    tone = 'bad'
  } else {
    how = last === 'good' ? outcomeWords(work.outcome) : 'done'
    tone = 'good'
  }
  const where = graph.stations.get(work.at)?.label
  return { words: where ? `${how}, ${where}` : how, tone: TONE_COLORS[tone] }
}

/* ----------------------------------------------- a row whose shape is not on the stage */

interface StageNow {
  /** The diagram on the stage as a run names it: '' for the main one. */
  scope: StationId
  doc: ArchDocument
  shown: readonly ID[] | null
}

/**
 * Why the shape of a row cannot be seen on the stage now (3.9), or null when it can: it is inside a shape that
 * is closed, on a layer that is hidden, or left out by show only.
 */
function awayFromStage(row: TraceRow, graph: FactoryGraph, stage: StageNow): string | null {
  if (row.station === null) return null
  const station = graph.stations.get(row.station)
  if (!station) return null
  if ((station.parent ?? '') !== stage.scope) {
    // Not in the diagram on the stage: inside the shape of that diagram that holds it, when there is one.
    let holder: Station | undefined = station
    while (holder && holder.parent !== null && (holder.parent ?? '') !== stage.scope) holder = graph.stations.get(holder.parent)
    const inside = holder && holder !== station && (holder.parent ?? '') === stage.scope ? holder : station.parent !== null ? graph.stations.get(station.parent) : undefined
    return inside ? `Inside ${inside.label}` : 'In the main diagram'
  }
  const node = stage.doc.nodes[station.nodeId]
  if (!node) return null
  const layer = stage.doc.layers.find((candidate) => candidate.id === node.layerId)
  if (layer && !layer.visible) return `On the hidden layer ${layer.name}`
  if (stage.shown !== null && !stage.shown.includes(station.nodeId)) return 'Left out by show only'
  return null
}

/* ------------------------------------------------------------------ the pieces */

type Vars = CSSProperties & Record<`--${string}`, string | number>

/** A kind's glyph, in the kind's colour. A kind without one keeps its place empty. */
function Glyph({ kind }: { kind: WorkKind | undefined }) {
  const nodes = kind ? glyphNodes(kind.glyph) : null
  if (!kind || !nodes) return <span className="observe-dock__glyph" aria-hidden="true" />
  return (
    <svg
      className="observe-dock__glyph"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ '--kind': kind.color } as Vars}
    >
      {nodes.map(([tag, attrs], index) => createElement(tag, { key: index, ...attrs }))}
    </svg>
  )
}

/**
 * The kit's `Row`, named by its tooltip when the pointer rests on it, and when the keyboard has rested on it for
 * half a second. Not at once, as the kit names a control the keyboard comes to: the arrow keys go down the list
 * a row at a time, and a name shown at every step would hide the rows beside it. Someone who does not point
 * still reads why a row has stepped back (3.9): they stop on it.
 *
 * The tooltip is given a place inside the row to stand by, and not the row itself. That began when the kit's
 * tooltip kept quiet for anything that said `aria-expanded="true"`, as an open row does; the kit now does so only
 * for a control with a popup of its own, and the place inside the row stays as it was: it is the whole row.
 */
function Named({ ref, onFocus, onBlur, children, ...row }: RowProps & { ref?: Ref<HTMLElement> }) {
  const rest = useRef(0)
  return (
    <Row
      {...row}
      onFocus={(e: FocusEvent<HTMLDivElement>) => {
        window.clearTimeout(rest.current)
        rest.current = window.setTimeout(() => {
          // The keyboard may have moved on since, or gone back to the stage, or the row may have left the page:
          // then it is not where the keyboard is. (The wait is not taken back when the row goes: a row that
          // comes into the page with the keyboard already on it would lose it to strict mode's rehearsal of that.
          // So it can end after the page itself has gone, and then there is nothing to ask.)
          if (typeof document !== 'undefined' && document.activeElement === e.target) onFocus?.(e)
        }, REST_MS)
      }}
      onBlur={(e: FocusEvent<HTMLDivElement>) => {
        window.clearTimeout(rest.current)
        onBlur?.(e)
      }}
    >
      <span ref={ref} className="observe-dock__anchor" aria-hidden="true" />
      {children}
    </Row>
  )
}

interface LineProps {
  line: Line
  index: number
  read: Reading
  /** What the sentences are said with: the reading's, and the trace in hand when a trace is listed. */
  say: SayContext
  /** Where the record ends: a piece of work that is still open has taken until then. */
  until: Seconds
  columns: DockColumns
  picked: boolean
  /** The one row Tab stops at. */
  tabStop: boolean
  marked: boolean
  playhead: boolean
  /** 0: as it is. 60 and 40: it steps back that far (3.9, 3.10). */
  faint: 0 | 60 | 40
  /** Why its shape cannot be seen on the stage now, for the tooltip. */
  away: string | null
  open: boolean | null
}

/** One row of 24 px: the gutter, the name with its glyph and chips, how it ended, its numbers, and room for its bar. */
const DockLine = memo(function DockLine({ line, index, read, say, until, columns, picked, tabStop, marked, playhead, faint, away, open }: LineProps) {
  const { row, work } = line
  // In the list a piece of work has the glyph of the kind it ended as, and the name the engine gives it.
  const kind = kindOf(read, row ? row.kind : work ? work.endedAs : '')
  const title = row ? (row.type === 'uses' ? `${row.title} in use` : row.title) : (work?.name ?? '')
  const sentence = row ? attempt(() => sayRow(row, say), title) : work ? attempt(() => sayWork(work, say) || title, title) : title
  const ended = row ? endedOf(row) : work ? attempt(() => endedOfWork(work, read.graph), { words: '', tone: TONE_COLORS.plain }) : { words: '', tone: TONE_COLORS.plain }
  const took = row ? attempt(() => cells.took(row.end - row.start), '') : work ? attempt(() => cells.took((work.ended ?? until) - work.born), '') : ''
  // A recorded run whose trace carries no cost (no tokens) leaves that column empty: a dash would say nothing was
  // spent (docs/traces.md). So does a row of a recorded run whose own sum is nothing: a span that says no tokens
  // is not known to have used none.
  const spent = row ? row.costAll : (work?.cost ?? 0)
  const used = row ? row.tokensAll : (work?.tokens ?? 0)
  const notSaid = read.run.source === 'recorded'
  const cost = costUnknown(read.run) || (notSaid && !(spent > 0)) ? '' : attempt(() => cells.cost(spent), '')
  const tokens = tokensUnknown(read.run) || (notSaid && !(used > 0)) ? '' : attempt(() => cells.tokens(used), '')
  const depth = row ? row.depth : 0
  // The small wave: the row's shape is one whose work the factory's own record has, by the rule of the lens
  // "What leaves a record" (2.7), so that a row has the wave exactly where the lens rings its shape. A call that
  // carried a trace to a shape that is no record leaves none.
  const recorded = row !== null && row.station !== null && attempt(() => leavesRecord(read.graph, row.station as StationId), false)

  const chips: ReactNode[] = []
  if (row && row.lap > 1) {
    chips.push(
      <span key="lap" className="observe-dock__chip observe-dock__chip--lap" style={{ '--tone': TONE_COLORS.warn } as Vars}>
        lap {row.lap}
      </span>,
    )
  }
  if (row && row.type === 'fold' && row.count !== undefined) {
    chips.push(
      <span key="fold" className="observe-dock__chip">
        ×{row.count}
      </span>,
    )
  }
  if (row && row.part) {
    chips.push(
      <span key="part" className="observe-dock__chip">
        part {row.part[0]} of {row.part[1]}
      </span>,
    )
  }

  // In the list of all work every sentence begins with when the piece of work entered: which one it is goes in
  // front, so that going down the list each row is heard by its name (a row's own name replaces its cells').
  const named = work && !sentence.startsWith(work.name) ? `${work.name}. ${sentence}` : sentence
  // What a screen reader hears is the sentence, and why the row has stepped back when it has.
  const said = away ? `${named} ${away}.` : named

  return (
    <Tooltip content={said} side="top">
      <Named
        gap={0}
        role="row"
        className={cx(
          'observe-dock__row',
          picked && 'is-picked',
          marked && 'is-marked',
          playhead && 'is-playhead',
          faint === 60 && 'is-faint',
          faint === 40 && 'is-fainter',
        )}
        style={{ top: index * ROW_HEIGHT }}
        tabIndex={tabStop ? 0 : -1}
        data-k-control=""
        data-row={line.id}
        data-case={line.case}
        data-index={index}
        aria-label={said}
        aria-rowindex={index + 1}
        aria-level={depth + 1}
        aria-selected={picked}
        aria-expanded={open === null ? undefined : open}
      >
        <span className="observe-dock__gutter" aria-hidden="true">
          {marked && <span className="observe-dock__mark" data-mark="shape" />}
          {picked && <span className="observe-dock__mark" data-mark="picked" />}
          {playhead && <span className="observe-dock__mark" data-mark="playhead" />}
        </span>
        <span role="gridcell" className="observe-dock__name" style={{ paddingLeft: depth * 14 }}>
          {open === null ? (
            <span className="observe-dock__twist" aria-hidden="true" />
          ) : (
            <span className={cx('observe-dock__twist', 'observe-dock__twist--has', open && 'is-open')} data-twist="" aria-hidden="true" />
          )}
          {row && row.type === 'uses' ? <span className="observe-dock__glyph observe-dock__glyph--unit" aria-hidden="true" /> : depth > 0 || work ? <Glyph kind={kind} /> : null}
          <span className={cx('observe-dock__title', row?.type === 'offDrawing' && 'observe-dock__title--off')}>{title}</span>
          {chips}
          {recorded && (
            <span className="observe-dock__wave" aria-hidden="true">
              <Glyph kind={read.graph.kinds.get('trace')} />
            </span>
          )}
        </span>
        <span role="gridcell" className="observe-dock__ended" style={{ '--tone': ended.tone } as Vars}>
          {ended.words}
        </span>
        <span role="gridcell" className="observe-dock__number">
          {took}
        </span>
        <span role="gridcell" className="observe-dock__number">
          {cost}
        </span>
        {columns.tokens > 0 && (
          <span role="gridcell" className="observe-dock__number">
            {tokens}
          </span>
        )}
      </Named>
    </Tooltip>
  )
})

/* -------------------------------------------------------------------- the list */

/**
 * The rows of the Trace dock (docs/design/ai-factory-spec.md, 11.3; the view's own design, 3.4): a windowed list.
 * The keyboard is on the picked row, or, while nothing is picked, on the rows as a whole: there nothing is
 * picked or followed until a key is pressed, and the first key of the table picks the row the keyboard starts
 * at. Every key and every click is one of the view's actions; what the table of 11.3 does not name goes on to
 * the stage.
 */
export function Rows({ list, read, columns, marked, old }: RowsProps) {
  const scroller = useRef<HTMLDivElement>(null)
  /** The keyboard is in the rows: it stays on the picked one, or on the rows as a whole, while the list changes under it. */
  const here = useRef(false)
  /** Until then the list does not go after the playhead: the person scrolled, or picked. */
  const quietUntil = useRef(0)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewHeight, setViewHeight] = useState(0)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  const picked = useObserve((s) => s.picked)
  const lines = useMemo(() => linesOf(list), [list])
  const places = useMemo(() => new Map(lines.map((line, index) => [line.id, index])), [lines])
  const inTrace = list.scope === 'one'

  /** Where a row of the trace in hand is in what is listed: itself, or the nearest row it is under that is listed. */
  const listedAt = (row: TraceRow | null): number => {
    const trace = attempt(() => traceInHand(), null)
    for (let at = row; at; at = at.parent !== null && trace ? (trace.rows.get(at.parent) ?? null) : null) {
      const index = places.get(at.id)
      if (index !== undefined) return index
    }
    return -1
  }

  let pickedAt = -1
  if (picked) {
    pickedAt = places.get(inTrace ? picked.row : workRowId(picked.case)) ?? -1
    if (pickedAt === -1 && inTrace) pickedAt = listedAt(attempt(() => pickedRow(), null))
  }

  // The row the playhead is in (3.10): the deepest one of the piece of work in hand that holds this moment.
  const playheadAt = useRun((s) => {
    if (!inTrace) return -1
    const trace = attempt(() => traceInHand(), null)
    return trace ? listedAt(attempt(() => rowAt(trace, s.time), null)) : -1
  })
  // In the list, a piece of work that has not entered yet steps back: how many have says which.
  const entered = useRun((s) => (inTrace ? 0 : list.cases.reduce((count, work) => (work.born <= s.time ? count + 1 : count), 0)))
  const allEntered = entered === list.cases.length

  const layers = useDoc((s) => s.doc.layers)
  const openDiagramId = useDoc((s) => s.doc.openDiagramId)
  const shown = useUI((s) => s.shownNodeIds)
  const alone = useRun((s) => s.alone)
  const stage = useMemo<StageNow>(
    () => ({ scope: alone ? '' : stageScope(), doc: useDoc.getState().doc, shown }),
    // The layers and the open diagram are what a row's place on the stage depends on: a shape that moves is not.
    // oxlint-disable-next-line react/exhaustive-deps
    [layers, openDiagramId, shown, alone, read],
  )

  // A stay inside a shape says how many rows it has in all ("in 16 rows"): that takes the whole trace.
  const trace = inTrace ? attempt(() => traceInHand(), null) : null
  const say = useMemo<SayContext>(() => (trace ? { ...read.say, trace } : read.say), [read, trace])

  // A piece of work that is still open has taken until the record's end.
  const until = useMemo(() => attempt(() => recordEnd(read.run), 0), [read])

  /** The row the first key goes to while nothing is picked: the one the playhead is in, else the first (in the list: the piece of work in hand). */
  let startsAt = -1
  if (lines.length > 0) {
    if (inTrace) startsAt = Math.max(0, playheadAt)
    else {
      const inHand = attempt(() => caseInHand(), null)
      startsAt = Math.max(0, inHand === null ? 0 : (places.get(workRowId(inHand)) ?? 0))
    }
  }

  const more = list.left > 0 ? 1 : 0
  const total = lines.length + more
  const page = rowWindow({ total: lines.length, rowHeight: ROW_HEIGHT, scrollTop, viewHeight }, OVERSCAN)

  const view = () => {
    const el = scroller.current
    return { total, rowHeight: ROW_HEIGHT, scrollTop: el?.scrollTop ?? 0, viewHeight: el?.clientHeight ?? 0 }
  }

  /** Brings the row the playhead is in into view (3.10): it glides, and with reduced motion it jumps. */
  const goToPlayhead = () => {
    const el = scroller.current
    if (!el || playheadAt === -1) return
    const to = scrollToShow(playheadAt, view())
    if (to === el.scrollTop) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: to, behavior: reducedMotion() ? 'auto' : 'smooth' })
    else el.scrollTop = to
  }
  // What happens after this draw (the quiet three seconds end) goes by the list as it is drawn then.
  const toPlayhead = useRef(goToPlayhead)
  useEffect(() => {
    toPlayhead.current = goToPlayhead
  })

  /**
   * The person scrolled, or picked: for three seconds the list does not go after the playhead. When they are
   * over it is back on the playhead's row if the run still plays, also when the playhead has not left the row
   * it was in (a long visit); paused, the list stays where it was put.
   */
  const catchUp = useRef(0)
  const quiet = () => {
    quietUntil.current = performance.now() + QUIET_MS
    window.clearTimeout(catchUp.current)
    catchUp.current = window.setTimeout(() => {
      // Nothing to do once the list has gone from the screen: it has no place to scroll then.
      if (scroller.current && useRun.getState().playing) toPlayhead.current()
    }, QUIET_MS)
  }

  // The height of the part of the list that can be seen.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setViewHeight(el.clientHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // A wheel over the bars' column zooms them or moves along them; anywhere, it is the person scrolling.
  const barsLeft = columns.left
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      quiet()
      const box = el.getBoundingClientRect()
      if (e.clientX < box.left + barsLeft) return
      const column = new DOMRect(box.left + barsLeft, box.top, Math.max(0, el.clientWidth - barsLeft), box.height)
      if (onBarsWheel(e, column)) e.preventDefault()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // `quiet` keeps what it knows in refs: the one of any draw does.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [barsLeft])

  // Another list (a trace opens, the list comes back): it starts at its top, unless the picked row says otherwise below.
  const listKey = `${list.scope}:${inTrace ? (lines[0]?.case ?? '') : ''}`
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && el.scrollTop !== 0) el.scrollTop = 0
  }, [listKey])

  // The picked row is brought into view when the pick changes, at once: a pick is a wish to look (3.10).
  const pickedId = pickedAt === -1 ? null : lines[pickedAt].id
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || pickedAt === -1) return
    quiet()
    const to = scrollToShow(pickedAt, view())
    if (to !== el.scrollTop) el.scrollTop = to
    // oxlint-disable-next-line react/exhaustive-deps
  }, [pickedId, pickedAt, listKey])

  // The list keeps the row the playhead is in in view, but not for three seconds after the person scrolls or picks.
  // It goes after the playhead when the playhead moves: a list that has just come onto the screen starts at its top.
  const followed = useRef<{ list: string; at: number } | null>(null)
  useEffect(() => {
    const before = followed.current
    followed.current = { list: listKey, at: playheadAt }
    if (playheadAt === -1 || !before || before.list !== listKey || before.at === playheadAt) return
    // Within the quiet three seconds it waits: `quiet` has set the moment the list catches up.
    if (performance.now() >= quietUntil.current) goToPlayhead()
    // oxlint-disable-next-line react/exhaustive-deps
  }, [playheadAt, listKey])

  // While the keyboard is here it is on the picked row, also when the list has changed under it (a trace opens
  // on Enter and the keyboard stays). With nothing picked it is on the rows as a whole.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !here.current) return
    if (pickedAt === -1) {
      // A row that still has the keyboard keeps it (it is picked by the next key): only a keyboard left with no row comes back here.
      if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
      return
    }
    const want = el.querySelector<HTMLElement>(`[data-index="${pickedAt}"]`)
    if (want && document.activeElement !== want) want.focus({ preventScroll: true })
  })

  const lineOf = (target: EventTarget | null): Line | null => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-row]') : null
    const index = el ? Number(el.dataset.index) : -1
    return lines[index] ?? null
  }

  /**
   * Whether a row is the picked one, asked of the store at this moment: a pick made in the same tick as the key
   * or the focus that follows it (as "Go to the trace" does) has not been drawn yet.
   */
  const isPicked = (line: Line): boolean => {
    const now = useObserve.getState().picked
    if (!now || now.case !== line.case) return false
    if (!inTrace || now.row === line.id) return true
    // A picked row that is not listed is shown on the nearest listed row it is under.
    return now === picked && pickedId === line.id
  }

  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const el = scroller.current
    if (!el) return
    if (e.target === el) {
      // The keyboard came to the rows as a whole (the view opens, Tab, "Go to the list of work").
      here.current = true
      // A pick that has not been drawn yet: its row takes the keyboard as soon as it is (the effect above).
      if (useObserve.getState().picked !== picked) return
      // With nothing picked it stays here: nothing is picked or followed before the first key (11.3; the walk, f).
      if (pickedAt === -1) return
      const to = scrollToShow(pickedAt, view())
      if (to !== el.scrollTop) el.scrollTop = to
      el.querySelector<HTMLElement>(`[data-index="${pickedAt}"]`)?.focus({ preventScroll: true })
      return
    }
    const line = lineOf(e.target)
    // A row the pointer pressed lets go of the keyboard when the click is over (the kit's rule 1): the click picks.
    if (!line || !byKeyboard(e.target)) return
    here.current = true
    if (!isPicked(line)) pick({ case: line.case, row: line.id })
  }

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    const el = scroller.current
    const to = e.relatedTarget
    if (el && to instanceof Node && el.contains(to)) return
    const from = e.target
    // A row that left the page while it had the keyboard did not give it up: the effect above puts it back.
    queueMicrotask(() => {
      if (from.isConnected && !(el && el.contains(document.activeElement))) here.current = false
    })
  }

  /*
   * The kit lets go of a control the pointer focused, and has Esc leave a control (docs/ui-kit.md, 2, rules 1
   * and 2). The rows keep both rules themselves as well, for an open row and a closed one alike: Esc here also
   * says that the keyboard has left the rows (`here`), so that the list does not take it back. (The kit once
   * left a row that says `aria-expanded="true"` alone, as a control whose own list is open; it no longer does.)
   */
  const release = () => {
    window.setTimeout(() => {
      const active = document.activeElement
      if (active instanceof HTMLElement && active.hasAttribute('data-row') && scroller.current?.contains(active) && !byKeyboard(active)) active.blur()
    }, 0)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.nativeEvent.isComposing) return
    const line = lineOf(e.target)
    // The keyboard is on a row, or on the rows as a whole: a key pressed anywhere else in the list is not the rows'.
    const whole = e.target === scroller.current
    if (!line && !whole) return
    if (e.key === 'Escape') {
      // The keyboard goes back to the stage. What is picked stays picked.
      e.preventDefault()
      e.stopPropagation()
      here.current = false
      if (e.target instanceof HTMLElement) (whole ? e.target : e.target.closest<HTMLElement>('[data-row]'))?.blur()
      return
    }
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      // The browser scrolls the list by a page: that is the person scrolling.
      quiet()
      return
    }
    if (e.key === ' ') {
      // Space is the stage's, as every key the table of 11.3 does not name: held, the pointer pans the view. The
      // stage leaves Space to whatever has the keyboard and a role, so the rows hand it on themselves; the
      // stage lets go of the view when the key comes up, wherever the keyboard is then. The list is not scrolled.
      e.preventDefault()
      if (!e.repeat) useUI.getState().setPanHeld(true)
      return
    }
    const act = KEYS[e.key]
    if (!act) return
    // Every other key goes on to the stage's hotkeys: P still plays.
    e.preventDefault()
    e.stopPropagation()
    here.current = true
    if (line) {
      // The keys speak of the picked row, and the row with the keyboard is the one they are pressed on.
      if (!isPicked(line)) pick({ case: line.case, row: line.id })
      act(inTrace, line)
      return
    }
    // On the rows as a whole. The arrows, Home and End pick as they do on a row: with nothing picked, Up and
    // Down pick the row the keyboard starts at. Enter, Right and Left act on that same row, picked first.
    let now = useObserve.getState().picked
    if (now === null && FROM_A_ROW.has(e.key)) {
      movePick(1)
      now = useObserve.getState().picked
    }
    const at = now === null ? undefined : places.get(inTrace ? now.row : workRowId(now.case))
    const target = lines[at ?? (pickedAt === -1 ? startsAt : pickedAt)]
    if (target) act(inTrace, target)
  }

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const line = lineOf(e.target)
    if (!line) return
    release()
    if (line.row && e.target instanceof Element && e.target.closest('[data-twist]')) {
      toggleRow(line.id)
      return
    }
    pick({ case: line.case, row: line.id })
  }

  const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    const line = lineOf(e.target)
    if (!line || (e.target instanceof Element && e.target.closest('[data-twist]'))) return
    if (!inTrace) {
      openTrace(line.case)
      return
    }
    // A double-click on a bar zooms to its row, and again zooms back.
    const el = scroller.current
    if (el && e.clientX >= el.getBoundingClientRect().left + barsLeft) {
      if (!isPicked(line)) pick({ case: line.case, row: line.id })
      zoomRow()
    }
  }

  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    const line = lineOf(e.target)
    if (!line) return
    e.preventDefault()
    if (!isPicked(line)) pick({ case: line.case, row: line.id })
    setMenu({ x: e.clientX, y: e.clientY })
  }

  const menuItems = (): MenuItem[] => {
    const item = (id: string, label: string, otherwise: () => void, can = true): MenuItem => {
      const command = getCommand(id)
      return {
        id,
        label,
        shortcut: workingChord(command?.keys),
        disabled: !can || (command ? !isEnabled(command) : false),
        onSelect: () => runOr(id, otherwise),
      }
    }
    const row = attempt(() => pickedRow(), null)
    return [
      item('observe.show', 'Show on the diagram', () => void showOnDiagram()),
      item('observe.properties', "Show the shape's properties", () => showProperties(), row !== null && row.station !== null),
      item('observe.zoomRow', 'Zoom to this', () => zoomRow()),
    ]
  }

  // The row with the keyboard is always in the page, however far the list is scrolled from it, and in its place
  // in the list's order: a row that changed places in the page would lose the keyboard for a moment, and giving
  // it back stops a glide of the list that has just begun. With nothing picked, the row the first key goes to is.
  const rendered = pageRows(page, pickedAt === -1 ? startsAt : pickedAt)

  /** Why a row's shape cannot be seen on the stage now, and how far the row steps back: its words and its bar alike (3.9, 3.10). */
  const steppedBack = (index: number): { away: string | null; faint: 0 | 60 | 40 } => {
    const line = lines[index]
    if (!line) return { away: null, faint: 0 }
    const away = line.row && !old ? awayFromStage(line.row, read.graph, stage) : null
    const waiting = line.work !== null && !allEntered && line.work.born > useRun.getState().time
    return { away, faint: old || away !== null ? 60 : waiting ? 40 : 0 }
  }

  const name = inTrace ? `Trace of ${lines[0]?.row?.title ?? 'one piece of work'}` : 'All work'

  return (
    <div
      ref={scroller}
      className={cx('observe-dock__rows', old && 'is-old')}
      role="treegrid"
      aria-label={name}
      aria-rowcount={total}
      aria-busy={old || undefined}
      // One Tab stop: the picked row, and while nothing is picked the rows as a whole.
      tabIndex={pickedAt === -1 ? 0 : -1}
      data-k-control=""
      data-observe-rows=""
      data-status-hint={ROWS_HINT}
      onScroll={(e) => {
        // Drawn before this frame is painted: a fast scroll never shows a part of the list without its rows.
        const top = e.currentTarget.scrollTop
        flushSync(() => setScrollTop(top))
      }}
      onTouchMove={quiet}
      onPointerDown={(e) => {
        // A press on the list itself and not on a row is a press on its scroll bar.
        if (e.target === e.currentTarget) quiet()
        // Wherever the press ends, the row it began on does not keep the keyboard.
        else window.addEventListener('pointerup', release, { once: true, capture: true })
      }}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      <div className="observe-dock__sizer" role="rowgroup" style={{ height: total * ROW_HEIGHT }}>
        <div className="observe-dock__bars" role="presentation" style={{ top: page.first * ROW_HEIGHT, height: page.count * ROW_HEIGHT }}>
          <Guarded key={listKey} name="Trace bars">
            <Bars
              rows={inTrace ? list.rows : list.work}
              first={page.first}
              count={page.count}
              rowHeight={ROW_HEIGHT}
              faint={Array.from({ length: page.count }, (_, at) => steppedBack(page.first + at).faint)}
            />
          </Guarded>
        </div>
        {rendered.map((index) => {
          const line = lines[index]
          const { away, faint } = steppedBack(index)
          return (
            <DockLine
              key={line.id}
              line={line}
              index={index}
              read={read}
              say={say}
              until={until}
              columns={columns}
              picked={index === pickedAt}
              tabStop={index === pickedAt}
              marked={marked.has(line.id)}
              playhead={index === playheadAt}
              faint={faint}
              away={away}
              open={line.row && line.row.depth > 0 && line.row.children.length > 0 ? isOpen(line.row, lines[index + 1]?.row ?? null) : null}
            />
          )
        })}
        {more === 1 && inWindow(lines.length - 1, page) && (
          <div className="observe-dock__more" role="row" style={{ top: lines.length * ROW_HEIGHT }} data-observe-more="">
            <span role="gridcell">{moreWords(list)}</span>
          </div>
        )}
      </div>
      <ContextMenu items={menu ? menuItems() : []} position={menu} onClose={() => setMenu(null)} label="Row" />
    </div>
  )
}

/** What the last line says of the rows that are left out because the bars show cost and they have none (3.4 f). */
function moreWords(list: Listing): string {
  return `${list.left} more with no cost`
}

/** Whether a row of the trace is open: as the view says, and until it does, by whether the row after it hangs under it. */
function isOpen(row: TraceRow, next: TraceRow | null): boolean {
  return attempt(() => rowIsOpen(row), next !== null && next.parent === row.id)
}

/** What each key does on the rows: the table of 11.3 and no more. Every one is an action of the view. */
const KEYS: Record<string, (inTrace: boolean, line: Line) => void> = {
  ArrowDown: () => movePick(1),
  ArrowUp: () => movePick(-1),
  Home: () => movePick('first'),
  End: () => movePick('last'),
  ArrowRight: () => openPicked(),
  ArrowLeft: () => closePicked(),
  Enter: (inTrace, line) => (inTrace ? void showOnDiagram() : openTrace(line.case)),
}

/** The keys that speak of one row: pressed on the rows as a whole with nothing picked, the row the keyboard starts at is picked first. */
const FROM_A_ROW: ReadonlySet<string> = new Set(['Enter', 'ArrowRight', 'ArrowLeft'])
