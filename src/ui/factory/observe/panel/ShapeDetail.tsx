import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { connectorLook, formatClock, outcomeWords, stageScope, stationLook, useRun } from '../../../../factory'
import { countOf, logOf, sayShape, timesWords, tookOf, visitsAt } from '../../../../factory/observe'
import type { LogLine, ShapeVisit } from '../../../../factory/observe'
import type { ID, StationId } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Switch, Tooltip } from '../../../kit'
import { followVisit } from '../actions'
import { reading } from '../reading'
import type { Reading } from '../reading'
import { useObserve } from '../store'
import {
  lineFailed,
  linesInView,
  logTitle,
  logToSecond,
  logWords,
  nowWords,
  outcomeParts,
  overTimeWords,
  shapeFacts,
  shapeName,
  spansDays,
  sparkSlices,
  stationOnStage,
  visitKinds,
  visitOfLine,
  visitsWords,
} from './facts'
import { Facts } from './LookTable'

/** How many slices the small chart of a shape over the run has. */
const SLICES = 40
/** The height of a line of the log when the page does not say (a DOM without styles). */
const LINE = 24
/**
 * How many letters of how a visit ended, of how long it took and of the name of its piece of work a line of the
 * log has room for in the tab at its narrowest (measured in the app at 296 px: "approved" fills its column,
 * "Pull request 13" has room; "9.6 min" fits the column of the time, "11 min so far" does not).
 */
const ENDED_FITS = 8
const TOOK_FITS = 8
const WORK_FITS = 16

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/** The diagram on the stage as the run names it: its own, or the whole of a run of the open diagram alone. */
function scopeOnStage(): StationId {
  return useRun.getState().alone ? '' : stageScope()
}

/**
 * A selection on the stage in the tab's third section (docs/design/ai-factory-spec.md, 11.4; the view's own
 * design, 3.5 c): for a shape, what it is, what the run came to there (with what was caught there, when any
 * flawed work was), what is there at the playhead, and the log of its visits with its switch "Failed only"; for
 * a connector, what it is and how often it was travelled so far. With several selected, the first.
 */
export function ShapeDetail() {
  useObserve((s) => s.revision)
  const selection = useUI((s) => s.selection)
  useDoc((s) => s.doc.openDiagramId ?? null)
  const read = reading()
  if (!read) return null

  const nodeId = selection.nodeIds[0]
  const edgeId = selection.edgeIds[0]
  const shapes = selection.nodeIds.length
  const connectors = selection.edgeIds.length
  const several =
    shapes > 1
      ? `${countOf(shapes, 'shape', 'shapes')} are selected. This is the first of them.`
      : shapes === 0 && connectors > 1
        ? `${countOf(connectors, 'connector', 'connectors')} are selected. This is the first of them.`
        : null

  return (
    <div className="observe-panel__block" data-testid="observe-shape-detail">
      {several !== null && <p className="observe-panel__small">{several}</p>}
      {nodeId !== undefined ? (
        <ShapeBody key={nodeId} nodeId={nodeId} read={read} />
      ) : edgeId !== undefined ? (
        <ConnectorBody key={edgeId} edgeId={edgeId} read={read} />
      ) : null}
    </div>
  )
}

function ShapeBody({ nodeId, read }: { nodeId: ID; read: Reading }) {
  const stationId = stationOnStage(scopeOnStage(), nodeId)
  const station = read.graph.stations.get(stationId)
  // One pass over the record for this shape: again only when the run is read again, or another shape is selected.
  const visits = useMemo(() => (station ? visitsAt(read.run, read.graph, stationId) : []), [read, station, stationId])
  // The log's lines are the pure half's (11.5): one for each of those visits, the latest first.
  const lines = useMemo(() => (station ? logOf(read.run, read.reader, stationId, read.graph) : []), [read, station, stationId])
  const kinds = useMemo(() => visitKinds(visits, read.run, read.doc), [visits, read])

  if (!station) return <p className="observe-panel__muted">This shape is not part of the run on the stage.</p>
  const what = sayShape(station, read.say)
  if (station.role === 'none') return <p className="observe-panel__muted">{what}</p>

  const totals = read.reader.station(stationId)
  if (totals.arrived === 0 && visits.length === 0) {
    return (
      <>
        <p className="observe-panel__muted">{what}</p>
        <p>No work came here in this run.</p>
        <Now nodeId={nodeId} />
      </>
    )
  }

  const parts = outcomeParts(visits)
  const allCalls = visits.length > 0 && visits.every((visit) => visit.call)
  return (
    <>
      <p className="observe-panel__muted">{what}</p>
      <div className="observe-panel__block">
        <h4 className="observe-panel__subhead">In this run</h4>
        {visits.length > 0 && <Facts facts={[{ name: 'Visits', value: visitsWords(visits.length, parts, kinds, allCalls) }]} />}
        {parts.length > 0 && (
          <div className="observe-panel__split" aria-hidden="true">
            {parts.map((part) => (
              <span key={part.outcome} data-tone={part.tone} style={{ width: `${part.share * 100}%` }} />
            ))}
          </div>
        )}
        <Facts
          facts={[...(kinds !== null && !allCalls ? [{ name: 'Calls', value: kinds }] : []), ...shapeFacts(totals, tookOf(visits), station.workers, read.run)]}
        />
        <OverTime stationId={stationId} read={read} />
      </div>
      <Now nodeId={nodeId} />
      <Log visits={visits} lines={lines} read={read} inUse={Math.max(0, totals.arrived - visits.length)} />
    </>
  )
}

/** The two bands of a shape over the run: how many were being worked on, and how many waited on top of them. */
function OverTime({ stationId, read }: { stationId: StationId; read: Reading }) {
  const label = useId()
  const spark = useMemo(
    () => sparkSlices(read.reader.series('working', stationId, SLICES), read.reader.series('waiting', stationId, SLICES)),
    [read, stationId],
  )
  if (!spark) return null
  return (
    <div className="observe-panel__overtime">
      <span className="observe-panel__muted" id={label}>
        Over time
      </span>
      <div className="observe-panel__spark" role="img" aria-labelledby={label} aria-description={`Working and in line over the run: ${overTimeWords(spark.most)}.`}>
        {spark.slices.map((slice, index) => (
          <span key={index}>
            <i data-band="working" style={{ height: `${slice.working * 100}%` }} />
            <i data-band="waiting" style={{ height: `${slice.waiting * 100}%` }} />
          </span>
        ))}
      </div>
    </div>
  )
}

/** What is at the shape at the playhead. Reads the stage's own picture, when the playhead is published: ten times a second, never every frame. */
function Now({ nodeId }: { nodeId: ID }) {
  const time = useRun((s) => s.time)
  const run = useRun((s) => s.run)
  if (!run) return null
  const now = stationLook(nodeId).now
  return (
    <div className="observe-panel__block" data-testid="observe-now">
      <h4 className="observe-panel__subhead observe-panel__figures">Now, {formatClock(run, time)}</h4>
      <p className="observe-panel__now">{now ? nowWords(now, run, time) : 'Nothing of the run is here.'}</p>
    </div>
  )
}

/** What scrolls a part of the page: its nearest ancestor that does. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement) {
    const overflow = getComputedStyle(at).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return at
  }
  return null
}

/**
 * The log of a shape (11.4): its visits, the latest first, one line each (`logOf`: when, which piece of work,
 * how long, how it ended). Only the lines in view in the page are in it, however many visits there are. It is
 * one Tab stop: the arrow keys, Home and End go from line to line, Enter follows that piece of work to that
 * visit (`visits`, of `visitsAt`, has the visit each line is the line of).
 */
function Log({ visits, lines, read, inUse }: { visits: readonly ShapeVisit[]; lines: readonly LogLine[]; read: Reading; inUse: number }) {
  const [failedOnly, setFailedOnly] = useState(false)
  const [view, setView] = useState({ first: 0, end: 30, line: LINE })
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const wantsFocus = useRef(false)

  /** The lines to show, the latest first, each with its place in the whole log: that is how its visit is found. */
  const shown = useMemo(() => {
    const all = lines.map((line, at) => ({ line, at }))
    return failedOnly ? all.filter(({ line }) => lineFailed(line)) : all
  }, [lines, failedOnly])
  const count = shown.length
  const empty = count === 0
  const withDay = useMemo(() => spansDays(read.run), [read])
  // Visits of seconds are told apart by the second; the precision is the shape's, whichever lines are shown.
  const toSecond = useMemo(() => !withDay && logToSecond(visits), [withDay, visits])

  /** What scrolls the page the log is in, found once; and the height of a line, as the tokens set it. */
  const page = useRef<{ scroller: HTMLElement | null; line: number } | null>(null)
  const pageOf = (el: HTMLElement): { scroller: HTMLElement | null; line: number } => {
    page.current ??= { scroller: scrollerOf(el), line: Number.parseFloat(getComputedStyle(el).getPropertyValue('--control-h-sm')) || LINE }
    return page.current
  }

  const measure = (): void => {
    const el = list.current
    if (!el) return
    const { scroller, line } = pageOf(el)
    const top = scroller ? scroller.getBoundingClientRect().top : 0
    const height = scroller ? scroller.clientHeight : window.innerHeight
    const next = linesInView(count, line, top - el.getBoundingClientRect().top, height)
    setView((was) => (was.first === next.first && was.end === next.end && was.line === line ? was : { ...next, line }))
  }
  const measureNow = useRef(measure)

  // Where the log is in the page changes with what is above it: looked at again whenever it is drawn.
  useLayoutEffect(() => {
    measureNow.current = measure
    measure()
  })
  useEffect(() => {
    const el = list.current
    if (!el) return
    const { scroller } = pageOf(el)
    const target: HTMLElement | Window = scroller ?? window
    const again = (): void => measureNow.current()
    const resized = (): void => {
      page.current = null
      again()
    }
    target.addEventListener('scroll', again, { passive: true })
    window.addEventListener('resize', resized)
    const watch = typeof ResizeObserver === 'function' && scroller ? new ResizeObserver(again) : null
    if (scroller) watch?.observe(scroller)
    return () => {
      target.removeEventListener('scroll', again)
      window.removeEventListener('resize', resized)
      watch?.disconnect()
    }
    // The list is in the page only while it has lines: the listeners are set when it comes and goes.
  }, [empty])

  useEffect(() => {
    if (!wantsFocus.current) return
    wantsFocus.current = false
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.focus({ preventScroll: true })
  })

  const at = Math.min(active, Math.max(0, count - 1))

  const goTo = (index: number): void => {
    const el = list.current
    if (!el || count === 0) return
    const to = Math.max(0, Math.min(count - 1, index))
    // Bring the line into view in what scrolls the page, then put the keyboard on it once it is drawn.
    const { scroller } = pageOf(el)
    if (scroller) {
      const frame = scroller.getBoundingClientRect()
      const top = el.getBoundingClientRect().top + to * view.line - frame.top
      if (top < 0) scroller.scrollTop += top
      else if (top + view.line > scroller.clientHeight) scroller.scrollTop += top + view.line - scroller.clientHeight
    }
    wantsFocus.current = true
    setActive(to)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    const page = Math.max(1, view.end - view.first - 16)
    const to =
      e.key === 'ArrowDown'
        ? at + 1
        : e.key === 'ArrowUp'
          ? at - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? count - 1
              : e.key === 'PageDown'
                ? at + page
                : e.key === 'PageUp'
                  ? at - page
                  : null
    if (to === null) return
    e.preventDefault()
    e.stopPropagation()
    goTo(to)
  }

  const indexes: number[] = []
  for (let index = view.first; index < Math.min(view.end, count); index++) indexes.push(index)
  // The line that has the keyboard stays in the page while it is scrolled out of view.
  if (count > 0 && (at < view.first || at >= view.end)) indexes.push(at)

  return (
    <div className="observe-panel__block" data-testid="observe-log">
      <div className="observe-panel__loghead">
        <h4 className="observe-panel__subhead observe-panel__figures">
          {logTitle(count, lines.length, failedOnly)}
        </h4>
        {/* A switch, as 11.4 has it: it takes effect at once. */}
        {lines.length > 0 && <Switch checked={failedOnly} onChange={setFailedOnly} label="Failed only" />}
      </div>
      {inUse > 0 && (
        <p className="observe-panel__muted">
          It was in use {timesWords(inUse)}: each is a row under the visit that held it, in the trace.
        </p>
      )}
      {count === 0 ? (
        lines.length > 0 && <p className="observe-panel__muted">No visit here failed.</p>
      ) : (
        <div
          ref={list}
          className="observe-panel__log"
          role="group"
          aria-label={`Log, ${countOf(count, 'visit', 'visits')}, the latest first`}
          style={{ height: count * view.line }}
          onKeyDown={onKeyDown}
        >
          {indexes.map((index) => {
            const { line, at: place } = shown[index]
            const visit = visitOfLine(line, place, visits)
            const said = logWords(line, visit, read, withDay, toSecond)
            // A line whose words are cut (an outcome said in several words, a time "so far", a long name) says them whole in its tooltip.
            const cut = said.ended.length > ENDED_FITS || said.took.length > TOOK_FITS || said.work.length > WORK_FITS
            return (
              <Tooltip key={`${line.case}:${line.time}:${place}`} content={cut ? `${said.when}, ${said.work}, ${said.took}, ${said.ended}` : ''} side="left">
                <button
                  type="button"
                  className="observe-panel__logline"
                  data-k-control=""
                  data-index={index}
                  tabIndex={index === at ? 0 : -1}
                  style={{ top: index * view.line }}
                  onFocus={() => setActive(index)}
                  onClick={() => visit && followVisit(visit)}
                >
                  <span className="observe-panel__logwhen">{said.when}</span>
                  <span className="observe-panel__logwork">
                    <bdi>{said.work}</bdi>
                  </span>
                  <span className="observe-panel__logtook">{said.took}</span>
                  <span className="observe-panel__logend" data-tone={said.tone}>
                    <span>{said.ended}</span>
                  </span>
                </button>
              </Tooltip>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** What a connector is in a run, in one line, by the names of its ends. */
function connectorWords(station: (id: StationId) => string, link: { role: string; on: string; from: StationId; to: StationId }): string {
  const from = station(link.from)
  const to = station(link.to)
  if (link.role === 'call') return `A call from ${from} to ${to}, and its answer back.`
  if (link.role === 'uses') return `${capitalized(from)} holds a unit of ${to} while it works.`
  if (link.role === 'link') return `A relation between ${from} and ${to}: nothing travels along it.`
  return `A hand-off from ${from} to ${to}${link.on ? `, taken when a visit ends ${outcomeWords(link.on)}` : ''}.`
}

function ConnectorBody({ edgeId, read }: { edgeId: ID; read: Reading }) {
  const time = useRun((s) => s.time)
  const link = read.graph.links.get(stationOnStage(scopeOnStage(), edgeId))
  if (!link) return <p className="observe-panel__muted">This connector is not part of the run on the stage.</p>
  // What is written on it, when that is more than the outcome it is taken on: the section's title is the names of its ends.
  const label = useDoc.getState().doc.edges[edgeId]?.label.trim() ?? ''
  const said = label !== '' && label.toLowerCase() !== outcomeWords(link.on) ? ` It is labelled "${label}".` : ''
  const what = `${connectorWords((id) => shapeName(read.graph, id), link)}${said}`
  if (link.role === 'link') return <p className="observe-panel__muted">{what}</p>
  const now = connectorLook(edgeId).now
  const clock = formatClock(read.run, time)
  const passed = now?.passed ?? 0
  const holding = now?.holding ?? 0
  // Nothing travels along a connector that lends a unit: what it has is how many are held through it.
  const so =
    link.role === 'uses'
      ? holding > 0
        ? `${countOf(holding, 'unit is', 'units are')} held through it now, ${clock}.`
        : `No unit is held through it now, ${clock}.`
      : passed > 0
        ? `Travelled ${timesWords(passed)} so far, ${clock}.`
        : `Nothing has travelled it so far, ${clock}.`
  return (
    <>
      <p className="observe-panel__muted">{what}</p>
      <p className="observe-panel__figures" data-testid="observe-connector-passed">
        {so}
      </p>
    </>
  )
}
