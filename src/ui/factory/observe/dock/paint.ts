import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { playhead, useRun } from '../../../../factory'
import { TONE_COLORS } from '../../../../model/factory'
import type { RunSpan, Seconds, WorkKindId } from '../../../../model/types'
import { REASON_GLYPHS } from '../../../../scene/factory/itemBuffers'
import { strokeGlyph } from '../../../../scene/factory/itemMeshes'
import { CAP, DIAMOND, GLYPH_FROM, MIN_BAR } from './layout'
import type { BarLayout, BarPiece } from './layout'

/**
 * Draws the bars of the Trace dock on a canvas (docs/design/ai-factory-observe.md, 3.4, the table "Bars"), at
 * the screen's pixel ratio and only for the rows in view and a few beyond them, and holds what the bars and the ruler both need of
 * the screen: its pixel ratio, its theme, whether colours are forced, the size of an element, and the playhead
 * as it moves.
 *
 * | What | Drawn as |
 * |---|---|
 * | Working | Solid, in the colour of the kind of work, 10 px high. |
 * | Working with a call out | The same colour at 45%. |
 * | In line | The same colour hatched, on a 30% tint. |
 * | Held | A dotted outline, with the reason's glyph at its start when it is 16 px or wider. |
 * | No time at all | A 5 px diamond. |
 * | A shape with a diagram inside | A 2 px bracket over the whole stay, with a tick at each end. |
 * | How it ended | A 3 px cap after the right end in the tone's colour; none for plain. |
 *
 * In forced colours the bars are outlines with the same hatching, in the text colour the system gives.
 */

/** How high a bar is, in pixels. */
export const BAR_HEIGHT = 10
/** How far the cap stands out above and below its bar. */
const CAP_REACH = 2
/** How far apart the lines of the hatching are. */
const HATCH = 4
/** How far down the two ticks of a bracket go. */
const BRACKET_TICK = 6
/** A glyph is drawn on a 24-unit grid with a stroke of 2: a little heavier here, as on the stage's tiles. */
const GLYPH_GRID = 24
const GLYPH_STROKE = 2.3

/**
 * Strokes the mark of a reason a bar is held for on a 24-unit grid at the origin, with the context's own stroke.
 * The marks are the stage's own (`REASON_GLYPHS`), which are the table's of 11.3: hourglass (an answer, a timer),
 * plug (a machine), moon (closed), puzzle piece (the other parts), stack (a batch), coins (the budget), bolt (a
 * crash). So a reason looks the same on a tile of the stage and on a bar of the dock.
 */
export function strokeReason(context: CanvasRenderingContext2D, reason: NonNullable<RunSpan['reason']>): void {
  strokeGlyph(context, REASON_GLYPHS[reason])
}

export interface BarColors {
  /** The colour of a kind of work. */
  kind: (id: WorkKindId) => string
  /** The colour of what is not a kind's: a reason's glyph, a bar's hairline; in forced colours, everything. */
  ink: string
  /** Colours are forced: outlines only. */
  forced: boolean
}

export interface BarsWindow {
  /** The first row in view: it is drawn at the canvas's top. */
  first: number
  rowHeight: number
  /** The size of the canvas in CSS pixels, and how many of its own pixels each is. */
  width: number
  height: number
  ratio: number
}

/** The colours the bars are drawn in, read from the element they are drawn on: again whenever the theme changes. */
export function readBarColors(element: Element, kind: (id: WorkKindId) => string, forced: boolean): BarColors {
  const ink = typeof getComputedStyle === 'function' ? getComputedStyle(element).color : ''
  return { kind, ink: ink || '#8a94a6', forced }
}

/** Draws the rows of a layout that are in view. The canvas is `view.width` × `view.height` CSS pixels. */
export function paintBars(context: CanvasRenderingContext2D, layout: BarLayout, view: BarsWindow, colors: BarColors): void {
  const { ratio, rowHeight } = view
  const snap = (value: number): number => Math.round(value * ratio) / ratio
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, view.width, view.height)
  context.lineJoin = 'miter'
  context.lineCap = 'butt'

  for (let i = 0; i < layout.rows.length; i++) {
    const top = (layout.first + i - view.first) * rowHeight
    if (top + rowHeight <= 0 || top >= view.height) continue
    const row = layout.rows[i]
    const y = snap(top + (rowHeight - BAR_HEIGHT) / 2)
    const color = colors.forced ? colors.ink : colors.kind(row.kind)
    for (const piece of row.pieces) paintPiece(context, piece, y, color, colors, snap)
    if (row.cap) {
      context.globalAlpha = 1
      context.fillStyle = colors.forced ? colors.ink : TONE_COLORS[row.cap.tone]
      context.fillRect(snap(row.cap.x), y - CAP_REACH, CAP, BAR_HEIGHT + CAP_REACH * 2)
    }
  }
  context.globalAlpha = 1
  context.setLineDash([])
}

function paintPiece(context: CanvasRenderingContext2D, piece: BarPiece, y: number, color: string, colors: BarColors, snap: (value: number) => number): void {
  context.globalAlpha = 1
  context.fillStyle = color
  context.strokeStyle = color
  context.lineWidth = 1
  context.setLineDash([])

  if (piece.kind === 'none') {
    const half = DIAMOND / 2
    const x = snap(piece.x)
    const middle = y + BAR_HEIGHT / 2
    context.beginPath()
    context.moveTo(x, middle - half)
    context.lineTo(x + half, middle)
    context.lineTo(x, middle + half)
    context.lineTo(x - half, middle)
    context.closePath()
    if (colors.forced) context.stroke()
    else context.fill()
    return
  }

  const left = snap(piece.x)
  const width = Math.max(MIN_BAR, snap(piece.x + piece.w) - left)

  if (piece.kind === 'inside') {
    // A bracket: a line over the whole stay, and a tick down at each end.
    const line = y + 1
    context.fillRect(left, line, width, 2)
    context.fillRect(left, line, 2, BRACKET_TICK)
    context.fillRect(left + width - 2, line, 2, BRACKET_TICK)
    return
  }

  if (piece.kind === 'hold') {
    // Held: a dotted outline, and why at its start.
    if (width > 2) {
      context.setLineDash([2, 2])
      context.strokeRect(left + 0.5, y + 0.5, width - 1, BAR_HEIGHT - 1)
      context.setLineDash([])
    } else {
      context.globalAlpha = 0.6
      context.fillRect(left, y, width, BAR_HEIGHT)
      context.globalAlpha = 1
    }
    if (piece.reason !== undefined && width >= GLYPH_FROM) {
      const scale = BAR_HEIGHT / GLYPH_GRID
      context.save()
      // The start of a bar that begins off the left edge is the edge: its reason stays in view.
      context.translate(Math.max(left, 0) + 3, y)
      context.scale(scale, scale)
      context.strokeStyle = colors.ink
      context.lineWidth = GLYPH_STROKE
      context.lineCap = 'round'
      context.lineJoin = 'round'
      strokeReason(context, piece.reason)
      context.restore()
    }
    return
  }

  if (colors.forced) {
    // Outlines: a heavier one for work, a light one while a call is out, and the same hatching in line.
    const weight = piece.kind === 'work' ? 2 : 1
    if (width > weight * 2) {
      context.lineWidth = weight
      context.strokeRect(left + weight / 2, y + weight / 2, width - weight, BAR_HEIGHT - weight)
    } else {
      context.fillRect(left, y, width, BAR_HEIGHT)
    }
    if (piece.kind === 'wait') hatch(context, left, y, width)
    return
  }

  if (piece.kind === 'wait') {
    // In line: hatched, on a tint.
    context.globalAlpha = 0.3
    context.fillRect(left, y, width, BAR_HEIGHT)
    context.globalAlpha = 1
    hatch(context, left, y, width)
    return
  }

  // Working: solid. With a call out: the same colour at 45%.
  context.globalAlpha = piece.kind === 'out' ? 0.45 : 1
  context.fillRect(left, y, width, BAR_HEIGHT)
  // A hairline along its top and its bottom, so that a pale kind of work shows on a pale theme. None at its ends:
  // the visits of one piece of work, one after the other, read as one strip.
  context.globalAlpha = piece.kind === 'out' ? 0.12 : 0.22
  context.fillStyle = colors.ink
  context.fillRect(left, y, width, 1)
  context.fillRect(left, y + BAR_HEIGHT - 1, width, 1)
  context.globalAlpha = 1
}

/** Diagonal lines over a bar, in the stroke the context has. They are where they would be on one sheet behind all the bars. */
function hatch(context: CanvasRenderingContext2D, left: number, y: number, width: number): void {
  context.save()
  context.beginPath()
  context.rect(left, y, width, BAR_HEIGHT)
  context.clip()
  context.beginPath()
  const from = Math.floor((left - BAR_HEIGHT) / HATCH) * HATCH
  for (let x = from; x < left + width; x += HATCH) {
    context.moveTo(x, y + BAR_HEIGHT)
    context.lineTo(x + BAR_HEIGHT, y)
  }
  context.lineWidth = 1
  context.stroke()
  context.restore()
}

/** How many rows are painted beyond the rows in view, above and below: the list scrolls that far before the canvas is painted again. */
export const PAINT_MARGIN = 24
/** The rows the canvas has on it: from `first`, `count` of them. */
export interface PaintedRows {
  first: number
  count: number
}

/**
 * The rows to paint for the rows in view: those, and `PAINT_MARGIN` more above and below, or as many as `most`
 * allows. Past the end of the list there is nothing to paint, and the rows a list gains later are painted there
 * without another count.
 */
export function paintedAround(first: number, count: number, most = Infinity): PaintedRows {
  const from = Math.max(0, Math.floor(Number.isFinite(first) ? first : 0))
  const shown = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0))
  const margin = shown === 0 ? 0 : Math.max(0, Math.min(PAINT_MARGIN, Math.floor((most - shown) / 2)))
  const start = Math.max(0, from - margin)
  return { first: start, count: from + shown + margin - start }
}

/* ------------------------------------------------------------ what is read of the screen */

/**
 * The size of an element in CSS pixels, kept up to date as it is resized. 0 × 0 until it is measured. With
 * `parent`, the size of the element it stands in: the room it has, whatever width it has been given itself.
 */
export function useElementSize(ref: RefObject<HTMLElement | null>, parent = false): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = parent ? ref.current?.parentElement : ref.current
    if (!element) return
    const measure = (): void => {
      const rect = element.getBoundingClientRect()
      setSize((before) => (before.width === rect.width && before.height === rect.height ? before : { width: rect.width, height: rect.height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, parent])
  return size
}

function subscribeRatio(notify: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  let query: MediaQueryList | null = null
  const changed = (): void => {
    listen()
    notify()
  }
  // The question is about one ratio: once it is no longer the screen's, it is asked again about the new one.
  const listen = (): void => {
    query?.removeEventListener('change', changed)
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    query.addEventListener('change', changed)
  }
  listen()
  return () => query?.removeEventListener('change', changed)
}

/** How many of the screen's pixels a CSS pixel is: 2 on a dense screen. Follows the window to another screen, and the browser's zoom. */
export function usePixelRatio(): number {
  return useSyncExternalStore(
    subscribeRatio,
    () => window.devicePixelRatio || 1,
    () => 1,
  )
}

const FORCED = '(forced-colors: active)'

function subscribeForced(notify: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(FORCED)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

/** True while the system forces its own colours (Windows High Contrast). */
export function useForcedColors(): boolean {
  return useSyncExternalStore(
    subscribeForced,
    () => typeof window.matchMedia === 'function' && window.matchMedia(FORCED).matches,
    () => false,
  )
}

function subscribeTheme(notify: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}

/** The theme the page is drawn in, as the page itself says it: it changes when the tokens have. */
export function usePageTheme(): string {
  return useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.dataset.theme ?? '',
    () => '',
  )
}

/* ------------------------------------------------------------------- the playhead */

/**
 * Calls `move` with this frame's playhead: once now, on every frame while the run plays, and once after
 * anything else moves it (a step, a seek, a pick). What it moves is an element of its own, so nothing is
 * painted again. Returns a function that stops.
 */
export function followPlayhead(move: (time: Seconds) => void): () => void {
  // Where there are no frames to wait for (a page without a screen), it is followed as the store says it.
  if (typeof requestAnimationFrame !== 'function') {
    move(playhead().time)
    return useRun.subscribe(() => move(playhead().time))
  }
  let frame = 0
  const tick = (): void => {
    frame = 0
    move(playhead().time)
    if (useRun.getState().playing) frame = requestAnimationFrame(tick)
  }
  const stop = useRun.subscribe(() => {
    if (frame === 0) frame = requestAnimationFrame(tick)
  })
  move(playhead().time)
  if (useRun.getState().playing) frame = requestAnimationFrame(tick)
  return () => {
    stop()
    if (frame !== 0) cancelAnimationFrame(frame)
  }
}
