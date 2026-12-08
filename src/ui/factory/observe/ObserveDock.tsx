import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { factoryGraph, formatCount, stageScope, useRun } from '../../../factory'
import { countOf, hasRecordKeeper, listRows, LOOKS, workRowId } from '../../../factory/observe'
import type { Look, LookContext, Trace, TraceRow } from '../../../factory/observe'
import type { Selection } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Button, cx, EmptyState, StatusLine } from '../../kit'
import { takeDrops } from '../traces/drop'
import { runOr, useShellCommand } from '../useShellCommand'
import { pick, setLook } from './actions'
import { Header } from './dock/Header'
import { STOP_HIGHLIGHTING } from './lookWords'
import { Rows } from './dock/Rows'
import { DockToolbar } from './dock/Toolbar'
import type { RowsAt } from './dock/Toolbar'
import { dockColumns, HEADER_HEIGHT, NARROW_DOCK, ROW_HEIGHT, stepAmong, TOKENS_FROM, TOOLBAR_HEIGHT } from './dock/window'
import { caseInHand, listing, reading, rowIsOpen, traceInHand } from './reading'
import type { Listing, Reading } from './reading'
import { useObserve } from './store'
import type { BarsShow } from './store'
import { TraceDoor } from './panel/RecordedRun'
import './dock/dock.css'

type Vars = CSSProperties & Record<`--${string}`, string | number>

/**
 * The Trace dock of the Observe view (docs/design/ai-factory-spec.md, 11.3; the view's own design, 3.4): where
 * you are, the list of all work as the engine lists it, and the trace of one piece of work as rows that open and
 * close, by the keyboard alone and by the pointer alone. The bars and the ruler are the two components of
 * `dock/Bars.tsx` and `dock/Ruler.tsx`.
 *
 * It keeps nothing of the run itself: it draws what `listing()` lists, again whenever the view's store says that
 * what is read of the run may have changed, and every key and click is one of the view's actions.
 */
export function ObserveDock() {
  const root = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  // What is read of the run may have changed: everything below is asked again.
  useObserve((s) => s.revision)
  const picked = useObserve((s) => s.picked)
  const look = useObserve((s) => s.look)
  const bars = useObserve((s) => s.bars)
  const status = useRun((s) => s.status)
  const alone = useRun((s) => s.alone)
  const selection = useUI((s) => s.selection)
  const openDiagramId = useDoc((s) => s.doc.openDiagramId)

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // A trace file let go on the dock is opened as a recorded run (docs/traces.md): the dock is where a person aims.
  useLayoutEffect(() => (root.current ? takeDrops(root.current) : undefined), [])

  const read = reading()
  const list = read ? listing() : null
  const inHand = list && list.scope === 'one' ? caseInHand() : null
  const columns = dockColumns(width, list?.scope ?? 'all')

  const pickedId = picked ? (list?.scope === 'all' ? workRowId(picked.case) : picked.row) : null
  // The whole trace in hand: the rows at a selected shape are counted in it, listed or under a closed row.
  const trace = list && list.scope === 'one' ? traceInHand() : null
  const at = useMemo(
    () => (read && list ? rowsAt(read, list, trace, selection, alone ? '' : stageScope(), pickedId, look, bars) : null),
    // The diagram on the stage is part of what a selected shape is called in a run.
    // oxlint-disable-next-line react/exhaustive-deps
    [read, list, trace, selection, alone, openDiagramId, pickedId, look, bars],
  )

  // A zone, a note or a title takes no part in a run: a drawing of those alone has nothing to trace.
  const graph = read?.graph ?? factoryGraph()
  const takesPart = useMemo(() => [...graph.stations.values()].some((station) => station.role !== 'none'), [graph])

  // Under "Blind spots" every piece of work is kept, so the list of all work is never empty: a factory with
  // nowhere to record what it does says so there too, as the trace of one piece of work does (3.9).
  const nowhere = read && list && list.scope === 'all' && look === 'blind' && !hasRecordKeeper(read.graph) ? LOOKS.blind.empty : null
  const empty = list?.empty ?? nowhere

  let body: ReactNode
  if (!takesPart) {
    body = <NothingToTrace />
  } else if (!read || !list) {
    body = status === 'working' ? <StatusLine busy>Working the run out</StatusLine> : <NoRunYet />
  } else if (read.cases.length === 0 && status !== 'working') {
    body = <NoWork />
  } else if (empty) {
    body = <LookKeepsNothing title={empty.title} hint={empty.hint} />
  } else {
    body = (
      <>
        <Header list={list} columns={columns} />
        {status === 'working' && (
          <StatusLine busy className="observe-dock__working">
            Working the run out
          </StatusLine>
        )}
        <Rows list={list} read={read} columns={columns} marked={at?.ids ?? NONE} old={status === 'old'} />
      </>
    )
  }

  const style: Vars = {
    '--observe-toolbar': `${TOOLBAR_HEIGHT}px`,
    '--observe-header': `${HEADER_HEIGHT}px`,
    '--observe-row': `${ROW_HEIGHT}px`,
    '--observe-name': `${columns.name}px`,
    '--observe-ended': `${columns.ended}px`,
    '--observe-took': `${columns.took}px`,
    '--observe-cost': `${columns.cost}px`,
    '--observe-tokens': `${columns.tokens}px`,
    '--observe-left': `${columns.left}px`,
    // The least it can be drawn in, and no more: asking for the width it has now would keep it from ever getting
    // narrower with its place (the window made smaller, the side panel made wider).
    minWidth: columns.least,
  }

  return (
    <div
      ref={root}
      className={cx('observe-dock', width > 0 && width < NARROW_DOCK && 'observe-dock--narrow')}
      style={style}
      data-observe-dock=""
      data-scope={list?.scope}
      data-status={status}
    >
      <DockToolbar list={list} read={read} inHand={inHand} at={at} wide={width >= TOKENS_FROM} />
      {body}
    </div>
  )
}

const NONE: ReadonlySet<string> = new Set()

/** Every row of a trace is listed when every row is open. */
const everyRow = (): boolean => true

/**
 * The rows that are at the shape or the connector selected on the stage (docs/design/ai-factory-spec.md, 11.6
 * "The link both ways"), and what the toolbar says of them.
 *
 * In a trace they are counted in the whole trace in hand, also under a row that is closed (a call under a visit
 * that has not been opened is still a row at that shape): such a row is marked on the nearest listed row it is
 * under, and previous and next open the way to it. Only a row that opening rows can bring into the list is
 * counted: not one the look in use leaves out, nor, while the bars show cost, one that cost nothing. In the list
 * of all work a piece of work is at the shape it ended at, or is at while it is open.
 */
function rowsAt(
  read: Reading,
  list: Listing,
  trace: Trace | null,
  selection: Selection,
  scope: string,
  pickedId: string | null,
  look: Look,
  bars: BarsShow,
): (RowsAt & { ids: ReadonlySet<string> }) | null {
  const inside = scope === '' ? '' : `${scope}/`
  const nodeId = selection.nodeIds[0]
  const edgeId = selection.edgeIds[0]
  /** `on`: the listed row that carries the marker. `place`: where the row is among all that could be stepped to. */
  const found: Array<{ case: number; row: string; on: string; place: number }> = []
  let name: string
  let say: (count: number) => string
  let from = -1

  /** Counts the rows of the trace in hand that `is` holds for: every one that is listed, or under a closed row that is. */
  const inTrace = (is: (row: TraceRow) => boolean): void => {
    const listed = new Set(list.rows.map((row) => row.id))
    // Every row there would be with every row open: what the look keeps of the whole record, as the list asks it.
    const context: LookContext = { doc: read.doc, run: read.run, graph: read.graph, reader: read.reader, work: read.work, trace, until: read.run.ended }
    const all = trace
      ? listRows(trace, everyRow, (row) => LOOKS[look].keepsRow(row, context)).filter((row) => bars !== 'cost' || row.costAll > 0)
      : list.rows
    /** The listed row a row is drawn on: itself, or the nearest listed row above it when that one is closed. */
    const drawnOn = (row: TraceRow): TraceRow | null => {
      if (listed.has(row.id) || !trace) return listed.has(row.id) ? row : null
      for (let up = row.parent === null ? undefined : trace.rows.get(row.parent); up; up = up.parent === null ? undefined : trace.rows.get(up.parent)) {
        if (listed.has(up.id)) return rowIsOpen(up) ? null : up
      }
      return null
    }
    all.forEach((row, place) => {
      if (row.id === pickedId) from = place
      if (!is(row)) return
      const on = drawnOn(row)
      if (on) found.push({ case: row.case, row: row.id, on: on.id, place })
    })
  }
  const rowsWords = (count: number): string => (count === 0 ? 'No rows' : countOf(count, 'row', 'rows'))

  if (nodeId !== undefined) {
    const station = read.graph.stations.get(`${inside}${nodeId}`)
    if (!station) return null
    name = station.label || 'this shape'
    if (list.scope === 'one') {
      inTrace((row) => row.station === station.id)
      say = (count) => `${rowsWords(count)} at ${name}`
    } else {
      // A piece of work has one place in the list: where it ended, or where it is while it is still open.
      const within = `${station.id}/`
      let open = false
      list.cases.forEach((work, place) => {
        const id = workRowId(work.case)
        if (id === pickedId) from = place
        if (work.at !== station.id && !work.at.startsWith(within)) return
        found.push({ case: work.case, row: id, on: id, place })
        if (work.fate === 'open') open = true
      })
      // "Ended at" is said only when every one of them has ended: work that is still open is at the shape.
      say = (count) => `${count === 0 ? 'None' : formatCount(count)} ${open ? 'at' : 'ended at'} ${name}`
    }
  } else if (edgeId !== undefined && list.scope === 'one') {
    const link = read.graph.links.get(`${inside}${edgeId}`)
    if (!link) return null
    name = link.label || `the connector to ${read.graph.stations.get(link.to)?.label ?? 'the next shape'}`
    inTrace((row) => row.cameBy === link.id)
    say = (count) => `${rowsWords(count)} came by ${name}`
  } else {
    return null
  }

  const places = found.map((entry) => entry.place)
  return {
    say: say(found.length),
    name,
    count: found.length,
    ids: new Set(found.map((entry) => entry.on)),
    step: (by) => {
      const to = found.find((entry) => entry.place === stepAmong(places, from, by))
      // In a trace the rows above it open, so that the row itself is listed and picked. In the list the list stays.
      if (to) pick({ case: to.case, row: to.row }, list.scope === 'one' ? { reveal: true } : undefined)
    },
  }
}

/* ------------------------------------------------------------------ the states */

/** The diagram has no shape that takes part in a run (3.9). */
function NothingToTrace() {
  const build = useShellCommand('factory.view.build')
  return (
    <EmptyState
      title="Nothing to trace yet."
      hint="Draw a factory in Build."
      action={
        <>
          <Button size="sm" shortcut={build.chord} disabled={!build.enabled} onClick={() => runOr('factory.view.build', () => useUI.getState().setFactoryView('build'))}>
            Go to Build
          </Button>{' '}
          <TraceDoor />
        </>
      }
    />
  )
}

/** There is a factory and no run of it on the stage: the scenario has not been played. */
function NoRunYet() {
  const play = useShellCommand('run.toggle')
  return (
    <EmptyState
      title="Nothing to trace yet."
      hint="There is no run yet."
      action={
        <>
          <Button size="sm" shortcut={play.chord} disabled={!play.enabled} onClick={() => runOr('run.toggle', () => useRun.getState().play())}>
            Play the scenario
          </Button>{' '}
          <TraceDoor />
        </>
      }
    />
  )
}

/** A run with no work in it (3.9). */
function NoWork() {
  const send = useShellCommand('run.sendOne')
  return (
    <EmptyState
      title="No work entered the factory in this run."
      hint="Nothing starts work in this scenario."
      action={
        <>
          <Button size="sm" shortcut={send.chord} disabled={!send.enabled} onClick={() => runOr('run.sendOne', () => useRun.getState().sendOne())}>
            Send one piece of work
          </Button>{' '}
          <TraceDoor />
        </>
      }
    />
  )
}

/** The look that is on keeps nothing of this run (3.9): what it says, and the way back to everything. */
function LookKeepsNothing({ title, hint }: { title: string; hint: string }) {
  const everything = useShellCommand('observe.look.all')
  return (
    <EmptyState
      title={title}
      hint={hint}
      action={
        <Button size="sm" shortcut={everything.chord} disabled={!everything.enabled} onClick={() => runOr('observe.look.all', () => setLook('all'))}>
          {STOP_HIGHLIGHTING}
        </Button>
      }
    />
  )
}
