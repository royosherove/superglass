import { useMemo } from 'react'
import { inkFor, selectionColor } from '../../model/colors'
import { GESTURE_SKETCH, gestureSketch, PAD, scrollSketch, scrollsShown, scrollStill, STILL } from './gestureSketch'
import type { GestureSketch, RowShown } from './gestureSketch'
import { usePlay } from './picturePlay'
import type { Play } from './picturePlay'
import { paintFaces, paintPointer, SCALE, trace } from './sketchPaint'
import { SKETCH_CANVAS } from './zoneWallSketch'

/** How long a play of one gesture or one scroll takes. */
const PLAY_MS = 3000

const INK = inkFor(SKETCH_CANVAS)
/** What is held, the box and the ring round what it caught: the colour of a selection on that canvas. */
const LIT = selectionColor(SKETCH_CANVAS)

/** The small mouse at the right of the drawing: its body, how far down its two buttons reach, its wheel between them, and the key under it. */
const MOUSE = { left: 134, top: 5, width: 30, height: 40, round: 13, buttons: 17 } as const
const WHEEL = { left: MOUSE.left + MOUSE.width / 2 - 2.5, top: MOUSE.top + 4.5, width: 5, height: 9, round: 2.5 } as const
/** How large a fingertip on the track pad is. */
const FINGERTIP = 3.5
const KEY = { left: 129, top: 50, width: 40, height: 17, round: 4 } as const
function paintMouse(context: CanvasRenderingContext2D, button: GestureSketch['button'], wheel: boolean): void {
  const { left, top, width, height, round, buttons } = MOUSE
  if (button) {
    context.fillStyle = LIT
    context.beginPath()
    context.roundRect(button === 'left' ? left : left + width / 2, top, width / 2, buttons, button === 'left' ? [round, 0, 0, 0] : [0, round, 0, 0])
    context.fill()
  }
  context.strokeStyle = INK
  context.lineWidth = 1.5
  context.beginPath()
  context.roundRect(left, top, width, height, round)
  context.moveTo(left, top + buttons)
  context.lineTo(left + width, top + buttons)
  context.moveTo(left + width / 2, top)
  context.lineTo(left + width / 2, top + buttons)
  context.stroke()
  // The wheel stands on the line between the two buttons: dark at rest, lit while a scroll turns it.
  context.fillStyle = wheel ? LIT : SKETCH_CANVAS
  context.beginPath()
  context.roundRect(WHEEL.left, WHEEL.top, WHEEL.width, WHEEL.height, WHEEL.round)
  context.fill()
  context.stroke()
}

function paintPad(context: CanvasRenderingContext2D, { tips, slides }: NonNullable<GestureSketch['pad']>): void {
  context.strokeStyle = INK
  context.lineWidth = 1.5
  context.beginPath()
  context.roundRect(PAD.left, PAD.top, PAD.width, PAD.height, PAD.round)
  context.stroke()
  context.fillStyle = slides ? LIT : SKETCH_CANVAS
  for (const [x, y] of tips) {
    context.beginPath()
    context.arc(x, y, FINGERTIP, 0, Math.PI * 2)
    context.fill()
    context.stroke()
  }
}

function paintKey(context: CanvasRenderingContext2D, key: NonNullable<GestureSketch['key']>, family: string): void {
  const { left, top, width, height, round } = KEY
  context.beginPath()
  context.roundRect(left, top, width, height, round)
  context.fillStyle = LIT
  context.strokeStyle = INK
  context.lineWidth = 1
  if (key.lit) context.fill()
  else context.stroke()
  context.fillStyle = key.lit ? SKETCH_CANVAS : INK
  context.font = `600 11px ${family}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(key.word, left + width / 2, top + height / 2 + 0.5)
}

function paint(context: CanvasRenderingContext2D, { faces, pointer, button, wheel, pad, key, box, ringed }: GestureSketch, family: string): void {
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  context.clearRect(0, 0, GESTURE_SKETCH.width, GESTURE_SKETCH.height)
  paintFaces(context, faces)
  context.strokeStyle = LIT
  context.lineWidth = 1.5
  for (const ring of ringed) {
    trace(context, ring)
    context.stroke()
  }
  if (box) {
    context.lineWidth = 1
    context.strokeRect(box.from[0], box.from[1], box.to[0] - box.from[0], box.to[1] - box.from[1])
    context.globalAlpha = 0.15
    context.fillStyle = LIT
    context.fillRect(box.from[0], box.from[1], box.to[0] - box.from[0], box.to[1] - box.from[1])
    context.globalAlpha = 1
  }
  if (pad) paintPad(context, pad)
  else paintMouse(context, button, wheel)
  if (key) paintKey(context, key, family)
  paintPointer(context, pointer)
}

/** The row in hand with what it has now, and: */
export type GesturePictureProps = RowShown & {
  /** The word of the key that a gesture may hold. */
  keyWord: string
  /** Whether the pointer is on the row: the picture then plays again and again. */
  pointed: boolean
  /** How often a person has come to a row: each coming plays. */
  comings: number
}

/** What the picture plays for a row: how long, where it stands still, and the painting of its sketch at a moment. */
function playOf(shown: RowShown, keyWord: string): Play {
  const paints = (at: (moment: number) => GestureSketch): Play['paints'] => (context, picture) => {
    const family = getComputedStyle(picture).fontFamily
    return (moment) => paint(context, at(moment), family)
  }
  if (shown.action === 'scroll') return { ms: PLAY_MS * scrollsShown(shown.gesture), still: scrollStill(shown.gesture), paints: paints((moment) => scrollSketch(shown.gesture, moment)) }
  return { ms: PLAY_MS, still: STILL, paints: paints((moment) => gestureSketch(shown.action, shown.gesture, moment, keyWord)) }
}

/**
 * A small drawing, a pointer and a mouse that play one row of "Mouse and track pad". For a gesture: the button
 * and the key that are held, and what the drag does to the drawing. For scrolling: the wheel that turns, or two
 * fingertips on a track pad, and whether the drawing grows about the pointer or slides. It plays as the pictures
 * of Settings do (./picturePlay.ts): only as an answer, and never as it is first drawn. It says nothing to a
 * screen reader: the row's choice names the gesture.
 */
export function GesturePicture({ action, gesture, keyWord, pointed, comings }: GesturePictureProps) {
  // The two were taken apart from one row and stand together again.
  const play = useMemo(() => playOf({ action, gesture } as RowShown, keyWord), [action, gesture, keyWord])
  const canvas = usePlay(`${action} ${gesture} ${comings}`, pointed, play)
  return (
    <canvas ref={canvas} className="settings__gesture" width={GESTURE_SKETCH.width * SCALE} height={GESTURE_SKETCH.height * SCALE} style={{ width: GESTURE_SKETCH.width, height: GESTURE_SKETCH.height, background: SKETCH_CANVAS }} data-action={action} data-gesture={gesture} aria-hidden="true" />
  )
}
