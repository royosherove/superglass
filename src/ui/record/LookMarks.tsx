import { useEffect, useRef } from 'react'
import { useLabelsTick, usePointerTick } from '../../export/dialog/recordingEntry'
import { drawLabel, holdsLabel, labelAt } from '../../export/filmLabel'
import type { LabelPen } from '../../export/filmLabel'
import { commandSaid } from '../../export/recording'
import { drawMark, holdsPointer, markAt } from '../../record/pointerMark'
import type { MarkPen } from '../../record/pointerMark'
import type { Take } from '../../record/take'
import { takeTime } from '../../record/takeSession'
import { bridge } from '../../scene/bridge'
import { loadPlateFonts } from '../../scene/factory/plate'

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
 */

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

export function LookMarks({ take }: { take: Take }) {
  const pointer = usePointerTick() === true
  const labels = useLabelsTick() === true
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const own = canvas.current
    const stage = bridge.root?.gl.domElement
    const pen = own?.getContext('2d')
    if (!own || !stage || !pen) return
    let frame = 0
    // A pen that is asked for letters which the page has not used yet writes in others: a label waits for its letters.
    let letters = !labels
    if (labels) void loadPlateFonts().then(() => void (letters = true))
    /** What was last drawn: the moment, the box and whether the letters were in. A frame that changes none of them draws nothing. */
    let drawn = ''
    const draw = (): void => {
      frame = requestAnimationFrame(draw)
      const box = stage.getBoundingClientRect()
      const scale = window.devicePixelRatio || 1
      const ms = takeTime()
      const now = [ms, box.left, box.top, box.width, box.height, scale, letters].join(' ')
      if (now === drawn) return
      drawn = now
      const size = { width: Math.round(box.width * scale), height: Math.round(box.height * scale) }
      if (own.width !== size.width || own.height !== size.height) Object.assign(own, size)
      Object.assign(own.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` })
      drawLookMarks(pen, take, ms, size, scale, { pointer, labels: labels && letters })
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [take, pointer, labels])

  return pointer || labels ? <canvas ref={canvas} className="record-look-marks" aria-hidden="true" /> : null
}
