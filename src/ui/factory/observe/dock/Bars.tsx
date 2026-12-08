import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useRun } from '../../../../factory'
import type { TraceRow } from '../../../../factory/observe/trace'
import type { WorkRow } from '../../../../factory/observe/work'
import { workKind } from '../../../../model/factory'
import type { WorkKindId } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useObserve } from '../store'
import { barAxis, layoutBars, xOf } from './layout'
import { followPlayhead, paintBars, paintedAround, readBarColors, useElementSize, useForcedColors, usePageTheme, usePixelRatio } from './paint'
import type { PaintedRows } from './paint'
import { followBars, noteBarsDrawn, noteBarsFor } from './zoom'
import './bars.css'

export interface BarsProps {
  /** Everything the dock lists: the rows of a trace, or the pieces of work of the list. */
  rows: readonly TraceRow[] | readonly WorkRow[]
  /** The first row in view, and how many are. */
  first: number
  count: number
  rowHeight: number
  /**
   * How far each row in view has stepped back, one entry a row (entry `i` is row `first + i`): 0 as it is, 60 or
   * 40 when the row's words are at 60% or at 40% (3.9: the run is old, the row's shape is not on the stage;
   * 3.10: a piece of work that has not entered yet). Its bar steps back with it. Absent: no row has.
   */
  faint?: readonly number[]
}

/** The most pixels of its own the canvas is given: on a dense screen in a tall dock, fewer rows are painted beyond those in view. */
const MOST_PIXELS = 12_000_000

/** What the bars are drawn for: the measure, and the list or the piece of work. Another one starts at fit. */
function drawnFor(rows: BarsProps['rows'], bars: string): string {
  const top = rows[0]
  return `${bars}:${top === undefined ? '' : 'id' in top ? top.id : 'all'}`
}

/**
 * The waterfall of the Trace dock (docs/design/ai-factory-observe.md, 3.4 "Bars"). Fills its parent, draws the
 * rows `first` to `first + count - 1` from its top, and takes no pointer events: the rows above it do.
 *
 * One canvas, painted again when the rows, the size, the zoom, the measure, the kinds of work or the theme
 * change, and when the list is scrolled further than the rows the canvas has on it (it has a few more than are
 * in view, and is only moved until then). It is not painted when the playhead moves, nor when a row steps back:
 *
 * - The playhead is a line of its own, moved with a transform on every frame while the run plays.
 * - While the run plays (3.10), what has not happened yet is at 40% under a veil that moves with the line, and
 *   a bar the line is inside ends at the line: the rest of its row is under a cover that moves with the line too.
 * - A row that has stepped back (`faint`) has a veil of its own over its bar.
 *
 * By cost there is no playhead: the axis is not time.
 */
export function Bars({ rows, first, count, rowHeight, faint }: BarsProps) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const veil = useRef<HTMLDivElement>(null)
  const ends = useRef<HTMLDivElement>(null)
  /** How many times the canvas has been painted: it must not go up while a run plays. */
  const paints = useRef(0)

  const bars = useObserve((s) => s.bars)
  const zoom = useObserve((s) => s.zoom)
  const offset = useObserve((s) => s.offset)
  const ended = useRun((s) => s.run?.ended ?? 0)
  const playing = useRun((s) => s.playing)
  const kinds = useDoc((s) => s.doc.factory?.kinds)
  const { width } = useElementSize(root)
  const ratio = usePixelRatio()
  const forced = useForcedColors()
  const theme = usePageTheme()

  // The rows the canvas has on it. They change only when the rows in view are no longer among them, so a list
  // that scrolls a row at a time (as it does after the playhead) moves the canvas and does not paint it.
  const most = width > 0 && rowHeight > 0 ? Math.floor(MOST_PIXELS / (width * ratio * rowHeight * ratio)) : Infinity
  const [kept, setKept] = useState<PaintedRows>(() => paintedAround(first, count, most))
  let painted = kept
  if (first < kept.first || first + count > kept.first + kept.count) {
    painted = paintedAround(first, count, most)
    setKept(painted)
  }

  const layout = useMemo(
    () => layoutBars(rows, { bars, zoom, offset, width, ended, first: painted.first, count: painted.count }),
    [rows, bars, zoom, offset, width, ended, painted],
  )

  // The commands zoom for the column that is on the screen, the ruler is as wide as it, and another list or measure starts at fit.
  const drawn = drawnFor(rows, bars)
  useEffect(() => {
    if (width > 0) noteBarsDrawn(width)
  }, [width])
  useEffect(() => () => noteBarsDrawn(null), [])
  useEffect(() => {
    noteBarsFor(drawn)
  }, [drawn])

  useLayoutEffect(() => {
    const element = canvas.current
    const height = painted.count * rowHeight
    if (!element || !(width > 0) || !(height > 0)) return
    const pixelsWide = Math.max(1, Math.round(width * ratio))
    const pixelsHigh = Math.max(1, Math.round(height * ratio))
    if (element.width !== pixelsWide) element.width = pixelsWide
    if (element.height !== pixelsHigh) element.height = pixelsHigh
    const context = element.getContext('2d')
    if (!context) return
    const { doc } = useDoc.getState()
    const colors = readBarColors(element, (id: WorkKindId) => workKind(doc, id).color, forced)
    paintBars(context, layout, { first: painted.first, rowHeight, width, height, ratio }, colors)
    paints.current += 1
    element.dataset.paints = String(paints.current)
    // `kinds` and `theme` are what the colours are read from: when either changes, the same layout is painted again.
  }, [layout, painted, rowHeight, width, ratio, forced, theme, kinds])

  const byTime = layout.measure === 'time'
  // Before the screen is drawn: a list that has scrolled a row has its covers on the right rows in the same frame.
  useLayoutEffect(() => {
    if (!byTime) return
    const axis = barAxis(rows, 'time', ended)
    return followPlayhead((time) => {
      const x = xOf(layout, time)
      const at = Math.round(x * ratio) / ratio
      const out = at < 0 || at > layout.width
      // Zoomed in, the bars turn the page after a playhead that has left them while the run plays: the draw that
      // follows puts the line where it is.
      if (out && useRun.getState().playing && followBars(time)) return
      if (line.current) {
        line.current.style.transform = `translateX(${at}px)`
        line.current.style.visibility = out ? 'hidden' : 'visible'
      }
      const edge = `translateX(${Math.min(Math.max(at, 0), layout.width)}px)`
      if (veil.current) veil.current.style.transform = edge
      const covers = ends.current
      if (!covers) return
      covers.style.transform = edge
      // A row whose bar the playhead is inside has its cover on: from the line on, its bar is not there yet.
      for (let i = 0; i < covers.children.length; i++) {
        const cover = covers.children[i] as HTMLElement
        const row = first + i
        const inside = row < rows.length && axis.at[row * 2] < time && time < axis.at[row * 2 + 1]
        const display = inside ? 'block' : ''
        if (cover.style.display !== display) cover.style.display = display
      }
    })
  }, [byTime, layout, ratio, rows, ended, first, count])

  const stepped = faint ?? NONE
  const lines = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0))

  return (
    <div ref={root} className="observe-bars" data-measure={layout.measure} data-playing={byTime && playing ? '' : undefined} aria-hidden="true">
      <canvas
        ref={canvas}
        className="observe-bars__canvas"
        data-first={painted.first}
        style={{ top: (painted.first - first) * rowHeight, height: painted.count * rowHeight }}
      />
      {stepped.map((value, index) =>
        (value === 60 || value === 40) && index < lines ? (
          <div key={index} className="observe-bars__faint" data-faint={value} style={{ top: index * rowHeight, height: rowHeight }} />
        ) : null,
      )}
      {byTime && (
        <div ref={ends} className="observe-bars__ends" data-on={playing ? '' : undefined}>
          {Array.from({ length: lines }, (_, index) => (
            <div key={index} className="observe-bars__end" style={{ top: index * rowHeight, height: rowHeight }} />
          ))}
        </div>
      )}
      {byTime && <div ref={veil} className="observe-bars__veil" data-on={playing ? '' : undefined} />}
      {byTime && <div ref={line} className="observe-bars__playhead" />}
    </div>
  )
}

const NONE: readonly number[] = Object.freeze([])
