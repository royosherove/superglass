import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement } from 'react'
import { spaceGoesOn } from '../../../../commands/registry'
import { formatClock, playhead, runReader, useRun } from '../../../../factory'
import type { Beat } from '../../../../factory/engine/types'
import type { TraceRow } from '../../../../factory/observe/trace'
import type { WorkRow } from '../../../../factory/observe/work'
import { TONE_COLORS } from '../../../../model/factory'
import type { Tone } from '../../../../model/factory'
import type { RunMark, Seconds } from '../../../../model/types'
import { caseInHand, problems } from '../reading'
import { useObserve } from '../store'
import { layoutBars, valueAt, xOf } from './layout'
import { followPlayhead, useElementSize } from './paint'
import { barsDrawnWidth, onBarsWheel, subscribeBarsDrawn } from './zoom'
import './bars.css'

export interface RulerProps {
  /** Everything the dock lists: the rows of a trace, or the pieces of work of the list. */
  rows: readonly TraceRow[] | readonly WorkRow[]
}

/** What a mark of a run is drawn in. What went wrong is red whatever its kind: those are the problems. */
const MARK_TONES: Record<RunMark['kind'], Tone> = { change: 'plain', budget: 'warn', crash: 'bad', problem: 'bad' }

interface Mark {
  key: string
  time: Seconds
  tone: Tone
  say: string
}

const NO_BEATS: readonly Beat[] = Object.freeze([])

/** Two marks of one tone closer together than this, in pixels, are drawn as one; and two numbered steps closer than that. */
const MARK_GAP = 4
const STEP_GAP = 14

/** About how wide a character of the ruler's type is, in pixels, and how far a label and a number stand from their lines. */
const CHARACTER = 6.6
const LABEL_PAD = 4
const STEP_PAD = 4
/** Two labels are at least this far apart, in pixels. */
const LABEL_GAP = 6

/** About how much room a label takes beside its line, in pixels. */
function roomFor(text: string, pad: number): number {
  return pad + text.length * CHARACTER
}

/** The place of a label that is left of its line: its right edge on the line. */
function before(x: number): string {
  return `translateX(calc(${x}px - 100% + 1px))`
}

const noWidth = (): null => null

/** The keys a slider owns: the others go on to the stage. */
const STEP_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

/**
 * The ruler over the bars of the Trace dock (docs/design/ai-factory-observe.md, 3.4, the Header row and "The
 * ruler is not a second scrubber"). As wide as the bars.
 *
 * It is the trace's own axis: the ticks, the playhead's handle, a small triangle for each mark of the run in
 * its tone and a red one for each thing that went wrong, and in a told scenario a numbered tick where each step
 * begins. By time it is a slider, the dock's second Tab stop: Left and Right go to the previous and the next
 * thing that happens to the piece of work in hand, Home and End to the start and the end of the run, and a
 * click, a drag or a click on a mark moves the shared playhead (`useRun.seek`) and does nothing else. By cost
 * it shows ticks only: the axis is money, and there is no moment to go to.
 *
 * Its axis is laid out for the width the bars have on the screen, so that the two agree to the pixel also where
 * the list's scroll bar takes room beside the bars. A label or a number that would cross the right edge stands
 * to the left of its line. A playhead outside what is in view keeps its handle, fainter, at the edge it left by.
 * The wheel does over the ruler what it does over the bars.
 */
export function Ruler({ rows }: RulerProps) {
  const root = useRef<HTMLDivElement>(null)
  const handle = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const bars = useObserve((s) => s.bars)
  const zoom = useObserve((s) => s.zoom)
  const offset = useObserve((s) => s.offset)
  // Goes up when what the view reads of the run may have changed: what went wrong and the steps are asked again.
  useObserve((s) => s.revision)
  const run = useRun((s) => s.run)
  const ended = useRun((s) => s.run?.ended ?? 0)
  const time = useRun((s) => s.time)
  // The room the ruler has, and the width of the bars under it: the lesser is the axis.
  const room = useElementSize(root, true).width
  const drawn = useSyncExternalStore(subscribeBarsDrawn, barsDrawnWidth, noWidth)
  const width = drawn === null ? room : Math.min(room, drawn)

  const clock = run?.scenario.clock
  const layout = useMemo(
    () => layoutBars(rows, { bars, zoom, offset, width, ended, clock, first: 0, count: 0 }),
    [rows, bars, zoom, offset, width, ended, clock],
  )
  const byTime = layout.measure === 'time'

  // What went wrong is the view's reading of the run, remembered there: the same list for as long as nothing has changed.
  const wrong = problems()
  const marks = useMemo(() => {
    const list: Mark[] = []
    if (!run) return list
    const taken = new Set<Seconds>()
    wrong.forEach((problem, index) => {
      taken.add(problem.time)
      list.push({ key: `p${index}`, time: problem.time, tone: 'bad', say: problem.say })
    })
    run.marks.forEach((mark, index) => {
      // A mark that is one of the problems is already there, in red.
      if (!taken.has(mark.time)) list.push({ key: `m${index}`, time: mark.time, tone: MARK_TONES[mark.kind] ?? 'plain', say: mark.say })
    })
    return list.sort((a, b) => a.time - b.time)
  }, [run, wrong])
  /** The marks in view. Marks of one tone that would stand on one another are one: the first of them. */
  const shownMarks = useMemo(() => {
    const shown: Array<Mark & { x: number }> = []
    const last: Partial<Record<Tone, number>> = {}
    for (const mark of marks) {
      const x = xOf(layout, mark.time)
      if (x < -MARK_GAP || x > layout.width + MARK_GAP) continue
      const before = last[mark.tone]
      if (before !== undefined && x - before < MARK_GAP) continue
      last[mark.tone] = x
      shown.push({ ...mark, x })
    }
    return shown
  }, [marks, layout])

  /** In a told scenario: where each step begins, and its number. The reader remembers its beats. */
  const beats = run && run.scenario.steps.length > 0 ? (runReader()?.beats() ?? NO_BEATS) : NO_BEATS
  /** The steps in view. Where several begin too close together for their numbers to be read, the first has the tick. */
  const shownSteps = useMemo(() => {
    const shown: Array<{ index: number; time: Seconds; say: string; x: number; need: number; left: boolean }> = []
    let last = -Infinity
    for (const beat of beats) {
      if (beat.step === undefined) continue
      const x = xOf(layout, beat.start)
      if (x < -STEP_GAP || x > layout.width || x - last < STEP_GAP) continue
      const need = roomFor(String(beat.index + 1), STEP_PAD)
      // A number that would cross the right edge stands to the left of its line. A story's last step often begins
      // where the run ends: it keeps its number, and a number that is in its way gives way.
      const left = x + need > layout.width
      if (left) {
        for (let prior = shown[shown.length - 1]; prior && (prior.left ? prior.x : prior.x + prior.need) > x - need; prior = shown[shown.length - 1]) shown.pop()
      }
      last = x
      shown.push({ index: beat.index, time: beat.start, say: beat.title, x, need, left })
    }
    return shown
  }, [beats, layout])

  useEffect(() => {
    if (!byTime) return
    return followPlayhead((now) => {
      const element = handle.current
      if (!element) return
      const x = xOf(layout, now)
      // A playhead outside what is in view keeps its handle at the edge it left by: a slider is never without one.
      const edge = x < -1 ? 'before' : x > layout.width + 1 ? 'after' : null
      element.style.transform = `translateX(${Math.min(Math.max(x, 0), Math.max(0, layout.width - 1))}px)`
      if (edge) element.dataset.edge = edge
      else delete element.dataset.edge
    })
  }, [byTime, layout])

  // The wheel over the ruler is the wheel over the bars: Ctrl or Cmd zooms about the pointer, Shift or a sideways scroll moves along.
  useEffect(() => {
    const element = root.current
    if (!element) return
    const onWheel = (e: WheelEvent): void => {
      if (onBarsWheel(e, element.getBoundingClientRect())) e.preventDefault()
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  const ticks: ReactElement[] = []
  /** Where the last label that is shown ends, in pixels. */
  let labelled = -Infinity
  for (const tick of layout.ticks) {
    const need = roomFor(tick.label, LABEL_PAD)
    // A label that would cross the right edge stands to the left of its line, where there is room for it; where
    // there is none the line stands alone.
    const side = tick.x + need <= layout.width ? 'after' : tick.x - need >= Math.max(0, labelled + LABEL_GAP) ? 'before' : 'none'
    if (side !== 'none') labelled = side === 'after' ? tick.x + need : tick.x
    ticks.push(
      <span
        key={tick.value}
        className="observe-bars-ruler__tick"
        data-side={side === 'after' ? undefined : side}
        style={{ transform: side === 'before' ? before(tick.x) : `translateX(${tick.x}px)` }}
      >
        {side === 'none' ? null : tick.label}
      </span>,
    )
  }

  /** As wide as the bars, where they are narrower than the place the ruler stands in. */
  const fitted = width > 0 && width < room ? { width } : undefined

  if (!byTime || !run) {
    return (
      <div ref={root} className="observe-bars-ruler" data-measure={layout.measure} style={fitted}>
        {ticks}
      </div>
    )
  }

  const seekTo = (clientX: number): void => {
    const rect = root.current?.getBoundingClientRect()
    if (!rect) return
    useRun.getState().seek(Math.min(Math.max(valueAt(layout, clientX - rect.left), 0), run.ended))
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = true
    // A press on a mark goes to its moment exactly; anywhere else, to the moment under the pointer.
    const mark = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-time]') : null
    const at = mark ? Number(mark.dataset.time) : Number.NaN
    if (Number.isFinite(at)) useRun.getState().seek(at)
    else seekTo(e.clientX)
  }
  const endDrag = (): void => {
    dragging.current = false
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || !STEP_KEYS.has(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    const state = useRun.getState()
    if (e.key === 'Home') state.seek(0)
    else if (e.key === 'End') state.seek(run.ended)
    else {
      const direction = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1
      const stop = runReader()?.nextStop(playhead().time, direction, caseInHand() ?? undefined) ?? null
      if (stop !== null) state.seek(stop)
    }
  }

  return (
    <div
      ref={root}
      className="observe-bars-ruler"
      data-measure="time"
      data-told={shownSteps.length > 0 ? '' : undefined}
      style={fitted}
      role="slider"
      tabIndex={0}
      // One of the kit's controls as far as the keyboard goes: Esc hands it back to the stage (docs/ui-kit.md, 2).
      data-k-control=""
      // A slider has no use for Space: with the keyboard here it plays, as from the rows under the ruler.
      {...spaceGoesOn}
      aria-label="Time in the run"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.round(run.ended)}
      aria-valuenow={Math.round(Math.min(Math.max(time, 0), run.ended))}
      aria-valuetext={formatClock(run, time)}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => {
        if (dragging.current) seekTo(e.clientX)
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyDown={onKeyDown}
    >
      {ticks}
      {shownSteps.map((step) => (
        <span
          key={`s${step.index}`}
          className="observe-bars-ruler__step"
          data-side={step.left ? 'before' : undefined}
          data-time={step.time}
          title={step.say}
          style={{ transform: step.left ? before(step.x) : `translateX(${step.x}px)` }}
        >
          {step.index + 1}
        </span>
      ))}
      {shownMarks.map((mark) => (
        <span
          key={mark.key}
          className="observe-bars-ruler__mark"
          data-tone={mark.tone}
          data-time={mark.time}
          title={`${formatClock(run, mark.time)}. ${mark.say}`}
          style={{ '--observe-bars-x': `${mark.x}px`, '--observe-bars-tone': TONE_COLORS[mark.tone] } as CSSProperties}
        />
      ))}
      <div ref={handle} className="observe-bars-ruler__handle" />
    </div>
  )
}
