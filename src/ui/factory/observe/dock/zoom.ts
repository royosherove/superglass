import { useRun } from '../../../../factory'
import type { Seconds } from '../../../../model/types'
import { listing, pickedRow } from '../reading'
import { useObserve } from '../store'
import { barAxis, BARS_INSET } from './layout'
import type { BarAxis } from './layout'

/**
 * Zooming and scrolling along the bars of the Trace dock (docs/design/ai-factory-observe.md, 3.4 "Zoom and
 * scroll"): the arithmetic, the two commands, and what the wheel does over the bars' column.
 *
 * The bars are looked at through a `BarsView`: `zoom` (1 = everything listed fits the width) and `offset` (how
 * far along they are scrolled, in the axis's unit, from where what is listed begins). Both live in the view's
 * store (`useObserve`), where the bars and the ruler read them.
 *
 * - Fit is zoom 1.
 * - The wheel and a pinch stop where the shortest bar is 8 px wide: closer than that there is nothing more to see.
 * - Zooming to a row makes that row fill the width, however short it is; from there the wheel only zooms out.
 * - While a run plays and the bars are zoomed, they turn the page to keep the playhead in view, but not for
 *   three seconds after the person zooms or moves along them (3.10 says the same of the list).
 */

export interface BarsView {
  zoom: number
  offset: number
}

/** What zooming needs to know of the bars: how long their axis is, how short its shortest bar, how wide the column. */
export interface BarsFrame {
  /** From where what is listed begins to where it ends, in the axis's unit. */
  span: number
  /** The shortest bar that has a length, in the same unit; 0 when none has. */
  shortest: number
  /** The width of the bars' column, in pixels. */
  width: number
}

/** Zooming with the wheel stops where the shortest bar is this wide, in pixels. */
export const SHORTEST_BAR = 8
/** No arithmetic is asked to go further than this, whatever the bars. */
const ZOOM_CEILING = 1e9
/** One notch of a wheel never zooms by more than this power of e. */
const WHEEL_REACH = 0.5
/** How far in from the left edge the playhead is put when the bars turn the page to follow it: a share of the width. */
export const PAGE_LEAD = 0.1
/** For this long after the person zooms or moves along the bars they do not go after the playhead, in milliseconds. */
export const FOLLOW_QUIET_MS = 3000
/** While the playhead cannot be brought into view (it is outside what is listed), it is asked again this often. */
const FOLLOW_AGAIN_MS = 250

const FIT: BarsView = Object.freeze({ zoom: 1, offset: 0 })

/* ---------------------------------------------------------------- the arithmetic */

function finite(value: number, otherwise: number): number {
  return Number.isFinite(value) ? value : otherwise
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

/** The pixels the axis has at zoom 1: the column less the room kept clear at its two ends. */
function innerOf(frame: BarsFrame): number {
  return Math.max(1, finite(frame.width, 0) - BARS_INSET.left - BARS_INSET.right)
}

/** The zoom at which the shortest bar is 8 px wide: as far as the wheel goes. 1 when nothing has a length. */
export function zoomStop(frame: BarsFrame): number {
  if (!(frame.span > 0) || !(frame.shortest > 0)) return 1
  return clamp((SHORTEST_BAR * frame.span) / (frame.shortest * innerOf(frame)), 1, ZOOM_CEILING)
}

/** A view the bars can show: a zoom of at least 1, and an offset that leaves no gap at either end. */
export function clampView(view: BarsView, frame: BarsFrame): BarsView {
  if (!(frame.span > 0)) return FIT
  const zoom = clamp(finite(view.zoom, 1), 1, ZOOM_CEILING)
  const offset = clamp(finite(view.offset, 0), 0, frame.span * (1 - 1 / zoom))
  return { zoom, offset }
}

/**
 * Zooms by a factor about a point of the bars (`at`: 0 at their left edge, 1 at their right): what is under
 * that point stays under it. In stops at `zoomStop`; a view that is already closer than that (after zooming to
 * a row) stays as close and only zooms out.
 */
export function zoomedAbout(view: BarsView, factor: number, at: number, frame: BarsFrame): BarsView {
  const from = clampView(view, frame)
  if (!(frame.span > 0) || !(factor > 0) || !Number.isFinite(factor)) return from
  const zoom = clamp(from.zoom * factor, 1, Math.max(zoomStop(frame), from.zoom))
  const inner = innerOf(frame)
  /** The point, in pixels from where the axis begins at offset 0. */
  const point = clamp(finite(at, 0.5), 0, 1) * frame.width - BARS_INSET.left
  const under = from.offset + (point * frame.span) / (inner * from.zoom)
  return clampView({ zoom, offset: under - (point * frame.span) / (inner * zoom) }, frame)
}

/** Moves along the bars by a share of the column's width: 0.5 is half a screen on, -1 a whole one back. */
export function scrolledBy(view: BarsView, by: number, frame: BarsFrame): BarsView {
  const from = clampView(view, frame)
  if (!(frame.span > 0) || !Number.isFinite(by)) return from
  const perPixel = frame.span / (innerOf(frame) * from.zoom)
  return clampView({ zoom: from.zoom, offset: from.offset + by * frame.width * perPixel }, frame)
}

/**
 * The view in which a stretch of the axis fills the width (`from` and `to` are measured from where what is
 * listed begins). A stretch of no length cannot fill anything: it is put in the middle, as close as the wheel goes.
 */
export function zoomedTo(from: number, to: number, frame: BarsFrame): BarsView {
  if (!(frame.span > 0)) return FIT
  const start = clamp(finite(Math.min(from, to), 0), 0, frame.span)
  const end = clamp(finite(Math.max(from, to), start), start, frame.span)
  const length = end - start
  if (length > 0) return clampView({ zoom: frame.span / length, offset: start }, frame)
  const zoom = zoomStop(frame)
  return clampView({ zoom, offset: start - frame.span / zoom / 2 }, frame)
}

/**
 * The view that has a place of the axis in view (`at`: measured from where what is listed begins). The same view
 * when it is in view already; else the page is turned: the place is a tenth of the width in from the left edge
 * and what comes after it is in view. At fit nothing can be turned, and a place outside what is listed stays out.
 */
export function pagedTo(view: BarsView, at: number, frame: BarsFrame): BarsView {
  const from = clampView(view, frame)
  if (!(frame.span > 0) || !Number.isFinite(at)) return from
  const perPixel = frame.span / (innerOf(frame) * from.zoom)
  const x = BARS_INSET.left + (at - from.offset) / perPixel
  if (x >= 0 && x <= frame.width) return from
  return clampView({ zoom: from.zoom, offset: at - (PAGE_LEAD * frame.width - BARS_INSET.left) * perPixel }, frame)
}

function sameView(a: BarsView, b: BarsView): boolean {
  return Math.abs(a.zoom - b.zoom) <= 1e-9 * Math.max(1, a.zoom, b.zoom) && Math.abs(a.offset - b.offset) <= 1e-9 * Math.max(1, Math.abs(a.offset), Math.abs(b.offset))
}

/**
 * How a wheel event over the bars reads: Ctrl or Cmd with the wheel, or a pinch (which arrives as a wheel with
 * Ctrl), zooms; Shift with the wheel, or a scroll that goes more sideways than down, moves along; anything
 * else is the list's own scroll.
 */
export function wheelIntent(event: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): { zoom: number } | { scroll: number } | null {
  /** A wheel that counts in lines or pages, in pixels. */
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1
  const dx = finite(event.deltaX, 0) * unit
  const dy = finite(event.deltaY, 0) * unit
  if (event.ctrlKey || event.metaKey) {
    const delta = dy !== 0 ? dy : dx
    if (delta === 0) return null
    return { zoom: Math.exp(clamp(-delta / 100, -WHEEL_REACH, WHEEL_REACH)) }
  }
  // With Shift some browsers already turn the wheel sideways and some do not: either way it is the larger of the two.
  if (event.shiftKey) {
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy
    return delta === 0 ? null : { scroll: delta }
  }
  if (Math.abs(dx) > Math.abs(dy)) return { scroll: dx }
  return null
}

/* ------------------------------------------------------------ on the view's store */

/** The width of the bars' column as it was last drawn, in pixels: the least it can be until it has been. */
let columnWidth = 240

/** Said by the bars when they are measured, so that a command zooms for the column that is on the screen. */
export function noteBarsWidth(width: number): void {
  if (Number.isFinite(width) && width > 0) columnWidth = width
}

/** The width of the bars that are on the screen now, in pixels; null while none are. */
let drawnWidth: number | null = null
const drawnListeners = new Set<() => void>()

/**
 * Said by the bars with their width when they come onto the screen and whenever it changes, and with null when
 * they leave it. The ruler lays its axis out for this width, so that it is as wide as the bars also where the
 * list's scroll bar takes room beside them.
 */
export function noteBarsDrawn(width: number | null): void {
  const next = width !== null && Number.isFinite(width) && width > 0 ? width : null
  if (next !== null) columnWidth = next
  if (next === drawnWidth) return
  drawnWidth = next
  for (const listener of [...drawnListeners]) listener()
}

/** The width `noteBarsDrawn` was last told; null while no bars are on the screen. */
export function barsDrawnWidth(): number | null {
  return drawnWidth
}

/** Calls `listener` whenever the width of the bars on the screen changes. Returns a function that stops. */
export function subscribeBarsDrawn(listener: () => void): () => void {
  drawnListeners.add(listener)
  return () => {
    drawnListeners.delete(listener)
  }
}

/** Until when the bars do not go after the playhead: the person has just zoomed or moved along them. */
let quietUntil = 0
/** When the bars may next be asked to go after a playhead they could not bring into view. */
let followAgain = 0

/** The person zoomed or moved along the bars: for three seconds they stay where they were put. */
function quiet(): void {
  quietUntil = Date.now() + FOLLOW_QUIET_MS
}

/** What "again" goes back to after zooming to a row: the view before, the view it made, and for which row. */
let back: { key: string; before: BarsView; after: BarsView } | null = null

/** What the bars were last drawn for: another piece of work or another measure starts at fit. */
let drawnFor: string | null = null

/**
 * Said by the bars with what they draw (the measure, and the list or the piece of work): when that is no longer
 * what it was, the zoom of the one is not the zoom of the other, and the bars are fitted again.
 */
export function noteBarsFor(key: string): void {
  if (drawnFor === key) return
  const first = drawnFor === null
  drawnFor = key
  if (!first) zoomFit()
}

interface Now {
  axis: BarAxis
  frame: BarsFrame
  view: BarsView
  /** Where the picked row's bar begins and ends, from where what is listed begins; null when no listed row is picked. */
  picked: { key: string; from: number; to: number } | null
}

/** The bars as the dock lists them now. Null when there is no run. */
function now(): Now | null {
  const listed = listing()
  const { run } = useRun.getState()
  if (!listed || !run) return null
  const state = useObserve.getState()
  const rows = listed.scope === 'one' ? listed.rows : listed.work
  const axis = barAxis(rows, state.bars, run.ended)
  const frame: BarsFrame = { span: axis.hi - axis.lo, shortest: axis.shortest, width: columnWidth }

  let picked: Now['picked'] = null
  if (state.picked) {
    let index = -1
    let id = state.picked.row
    if (listed.scope === 'all') {
      const caseId = state.picked.case
      index = listed.work.findIndex((row) => row.case === caseId)
    } else {
      index = listed.rows.findIndex((row) => row.id === id)
      if (index < 0) {
        // Folded away: the fold that stands for it is the row that is listed.
        const shown = pickedRow()
        if (shown) {
          id = shown.id
          index = listed.rows.findIndex((row) => row.id === id)
        }
      }
    }
    if (index >= 0) {
      picked = {
        key: `${state.bars}:${listed.scope}:${state.picked.case}:${id}`,
        from: axis.at[index * 2] - axis.lo,
        to: axis.at[index * 2 + 1] - axis.lo,
      }
    }
  }
  return { axis, frame, view: { zoom: state.zoom, offset: state.offset }, picked }
}

function show(view: BarsView): void {
  const state = useObserve.getState()
  if (state.zoom === view.zoom && state.offset === view.offset) return
  useObserve.setState({ zoom: view.zoom, offset: view.offset })
}

/** Fit: the whole of what is listed fills the bars' width. */
export function zoomFit(): void {
  back = null
  quiet()
  show(FIT)
}

/** The picked row fills the width; again, back to what it was. */
export function zoomRow(): void {
  const at = now()
  if (!at || !at.picked) return
  quiet()
  const view = clampView(at.view, at.frame)
  if (back && back.key === at.picked.key && sameView(view, back.after)) {
    const before = clampView(back.before, at.frame)
    back = null
    show(before)
    return
  }
  const after = zoomedTo(at.picked.from, at.picked.to, at.frame)
  back = { key: at.picked.key, before: view, after }
  show(after)
}

/** Zooms by a factor about a point of the bars: `at` is 0 at their left edge and 1 at their right. */
export function zoomAbout(factor: number, at: number): void {
  const bars = now()
  if (!bars) return
  quiet()
  show(zoomedAbout(bars.view, factor, at, bars.frame))
}

/** Moves along the bars by a share of their width: 0.5 is half a screen on, -1 a whole one back. */
export function scrollBars(by: number): void {
  const bars = now()
  if (!bars) return
  quiet()
  show(scrolledBy(bars.view, by, bars.frame))
}

/**
 * Keeps the playhead in view while a run plays and the bars are zoomed (3.10: "the playhead line crosses the
 * bars"): called by the bars with a playhead that has left their column, it turns the page to it. Not by cost,
 * not at fit (there is no page to turn), and not for three seconds after the person zooms or moves along the
 * bars. True when the bars moved.
 */
export function followBars(time: Seconds): boolean {
  const state = useObserve.getState()
  if (state.bars !== 'time' || !(state.zoom > 1)) return false
  const at = Date.now()
  if (at < quietUntil || at < followAgain) return false
  const bars = now()
  if (!bars) return false
  const from = clampView(bars.view, bars.frame)
  const to = pagedTo(from, time - bars.axis.lo, bars.frame)
  if (sameView(from, to)) {
    followAgain = at + FOLLOW_AGAIN_MS
    return false
  }
  show(to)
  return true
}

/**
 * A wheel over the bars' column. True when it took the event (the caller cancels it): Ctrl or Cmd with the
 * wheel, or a pinch, zooms about the pointer; Shift with the wheel or a sideways scroll moves along.
 */
export function onBarsWheel(event: WheelEvent, column: DOMRect): boolean {
  const intent = wheelIntent(event)
  if (!intent) return false
  if (column.width > 0) noteBarsWidth(column.width)
  if ('zoom' in intent) zoomAbout(intent.zoom, column.width > 0 ? (event.clientX - column.left) / column.width : 0.5)
  else scrollBars(column.width > 0 ? intent.scroll / column.width : 0)
  return true
}
