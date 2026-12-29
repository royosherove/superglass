import { useLayoutEffect, useRef } from 'react'
import { useHoverTick, useLabelsTick, usePointerTick } from '../../export/dialog/recordingEntry'
import { drawLabel, holdsLabel, labelAt } from '../../export/filmLabel'
import type { LabelPen } from '../../export/filmLabel'
import { commandSaid } from '../../export/recording'
import { layersLaid } from '../../export/viewOut'
import { drawMark, holdsPointer, markAt } from '../../record/pointerMark'
import type { MarkPen } from '../../record/pointerMark'
import type { Take } from '../../record/take'
import { takeTime } from '../../record/takeSession'
import { bridge } from '../../scene/bridge'
import { loadPlateFonts } from '../../scene/factory/plate'
import { namesBegin } from '../../scene/names'
import { useReducedMotion } from '../tutorials/useReducedMotion'
import { hoverInLook } from './hoverInLook'

/**
 * The marks of a take that is looked at: the arrow of the recorded pointer, with its ring at a press, and the
 * label of the phase and of a chosen command, as a film of the take draws them (../../record/pointerMark.ts,
 * ../../export/filmLabel.ts). They are drawn on a canvas of the page that lies over the canvas of the stage, of
 * its box, at every frame of the look: so at every moment that the take runs to and that it is pulled to. The
 * canvas takes no press, and it is no part of the stage: no picture and no film holds it.
 *
 * WHICH MARKS: the two ticks of the Export window as they stand for the take in hand, Pointer and the tick of
 * the labels: as ticked in that window, before that as the last video was saved, and off until a person turns
 * one on. A take that holds no pointer has no arrow, and one that says no label has none.
 *
 * The same frames show what the pointer did by the tick Hover, which is on until a person turns it off: the
 * highlight, the card and the dots (./hoverInLook.ts). They are of the stage and of the page, and need no canvas.
 * Whatever is ticked, the layers are as strong as they were on the screen (../../export/viewOut.ts).
 */

/** A look that goes back to so early a moment, in milliseconds, runs from the press again. */
const FROM_THE_PRESS = 100

/** What the marks are drawn with: the part of the 2D context of a canvas that they need. */
export type LookPen = MarkPen & LabelPen & Pick<CanvasRenderingContext2D, 'clearRect'>

/** Which marks are shown. */
export interface LookTicks {
  pointer: boolean
  labels: boolean
}

/**
 * Draws the marks of `take` at `ms` after its press into a box of the pen that lies over the stage: the box is
 * cleared, the label is drawn, and the arrow over it, its tip at the shares of the box where the pointer was.
 * `scale`: how many pixels of the pen one pixel of the screen is. The pen is not touched where no tick is on,
 * or the take holds nothing that a tick shows.
 */
// oxlint-disable-next-line react/only-export-components -- the drawing is asked beside the one canvas that it draws on
export function drawLookMarks(pen: LookPen, take: Take, ms: number, box: { width: number; height: number }, scale: number, ticks: LookTicks): void {
  const pointer = ticks.pointer && holdsPointer(take)
  const labels = ticks.labels && holdsLabel(take, commandSaid)
  if (!pointer && !labels) return
  pen.clearRect(0, 0, box.width, box.height)
  if (labels) drawLabel(pen, labelAt(take, ms, commandSaid), box)
  const mark = pointer ? markAt(take, ms) : null
  if (mark) drawMark(pen, mark.ring, mark.x * box.width, mark.y * box.height, scale)
}

/** Draws the marks of `take` on the canvas `own` over the canvas of the stage; null where one of the two is not there. */
function marksOver(own: HTMLCanvasElement | null, take: Take, ticks: LookTicks): ((ms: number) => void) | null {
  const stage = bridge.root?.gl.domElement
  const pen = own?.getContext('2d')
  if (!own || !stage || !pen) return null
  // A pen that is asked for letters which the page has not used yet writes in others: a label waits for its letters.
  let letters = !ticks.labels
  if (ticks.labels) void loadPlateFonts().then(() => void (letters = true))
  /** What was last drawn: the moment, the box and whether the letters were in. A frame that changes none of them draws nothing. */
  let drawn = ''
  return (ms) => {
    const box = stage.getBoundingClientRect()
    const scale = window.devicePixelRatio || 1
    const now = [ms, box.left, box.top, box.width, box.height, scale, letters].join(' ')
    if (now === drawn) return
    drawn = now
    const size = { width: Math.round(box.width * scale), height: Math.round(box.height * scale) }
    if (own.width !== size.width || own.height !== size.height) Object.assign(own, size)
    Object.assign(own.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` })
    drawLookMarks(pen, take, ms, size, scale, { pointer: ticks.pointer, labels: ticks.labels && letters })
  }
}

export function LookMarks({ take }: { take: Take }) {
  const hover = useHoverTick() === true
  const pointer = usePointerTick() === true
  const labels = useLabelsTick() === true
  const lessMotion = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null)

  /** The moment that the last frame of the look showed. */
  const last = useRef(0)

  // The names of the shapes begin with the look as they begin in a video.
  useLayoutEffect(namesBegin, [take])

  // A layout effect: what was laid of the hover is taken back before the page is painted without the look.
  useLayoutEffect(() => {
    const marks = marksOver(canvas.current, take, { pointer, labels })
    const hovered = hover ? hoverInLook(take, { arrow: pointer, lessMotion }) : null
    const layers = layersLaid(take)
    if (!marks && !hovered && !layers) return
    let frame = 0
    const draw = (): void => {
      frame = requestAnimationFrame(draw)
      const ms = takeTime()
      // And again where it runs from the press again.
      if (ms < last.current && ms < FROM_THE_PRESS) namesBegin()
      last.current = ms
      layers?.at(ms)
      hovered?.at(ms)
      marks?.(ms)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      hovered?.back()
      layers?.back()
    }
  }, [take, hover, pointer, labels, lessMotion])

  return pointer || labels ? <canvas ref={canvas} className="record-look-marks" aria-hidden="true" /> : null
}
