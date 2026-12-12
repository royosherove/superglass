import { useEffect, useRef } from 'react'
import { inkFor, selectionColor } from '../../model/colors'
import type { Action, Gesture } from '../../pointer/gestures'
import { GESTURE_SKETCH, gestureSketch, STILL } from './gestureSketch'
import type { GestureSketch } from './gestureSketch'
import { useInSight } from './inSight'
import { useLessMotionAsked } from './lessMotion'
import { SKETCH_CANVAS } from './zoneWallSketch'
import type { Spot } from './zoneWallSketch'

/** The picture is painted this many pixels a pixel of the page: clear on a screen a room looks at. */
const SCALE = 2
/** How long a play takes, and the rest before the next, as a part of a play. */
const PLAY_MS = 3000
const REST = 0.2

const INK = inkFor(SKETCH_CANVAS)
/** What is held, the box and the ring round what it caught: the colour of a selection on that canvas. */
const LIT = selectionColor(SKETCH_CANVAS)

/** The small mouse at the right of the drawing: its body, how far down its two buttons reach, and the key under it. */
const MOUSE = { left: 134, top: 5, width: 30, height: 40, round: 13, buttons: 17 } as const
const KEY = { left: 129, top: 50, width: 40, height: 17, round: 4 } as const
/** The pointer's arrow, from its tip. */
const ARROW: readonly Spot[] = [[0, 0], [0, 12], [3.2, 9.2], [5.4, 14], [7.4, 13.1], [5.2, 8.4], [9.2, 8.4]]

function trace(context: CanvasRenderingContext2D, corners: readonly Spot[]): void {
  context.beginPath()
  corners.forEach(([x, y], k) => (k ? context.lineTo(x, y) : context.moveTo(x, y)))
  context.closePath()
}

function paintMouse(context: CanvasRenderingContext2D, button: GestureSketch['button']): void {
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

function paint(context: CanvasRenderingContext2D, { faces, pointer, button, key, box, ringed }: GestureSketch, family: string): void {
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  context.clearRect(0, 0, GESTURE_SKETCH.width, GESTURE_SKETCH.height)
  for (const { corners, colour } of faces) {
    context.fillStyle = colour
    trace(context, corners)
    context.fill()
  }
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
  paintMouse(context, button)
  if (key) paintKey(context, key, family)
  context.fillStyle = INK
  context.strokeStyle = SKETCH_CANVAS
  context.lineWidth = 1
  trace(context, ARROW.map(([x, y]): Spot => [pointer[0] + x, pointer[1] + y]))
  context.fill()
  context.stroke()
}

export interface GesturePictureProps {
  /** The row in hand and the gesture that it has now. */
  action: Action
  gesture: Gesture
  /** The word of the key that a gesture may hold. */
  keyWord: string
  /** Whether the pointer is on the row: the picture then plays again and again. */
  pointed: boolean
  /** How often a person has come to a row: each coming plays. */
  comings: number
}

/**
 * A small drawing, a pointer and a mouse that play the gesture of one row of "Mouse and track pad": the button
 * and the key that are held, and what the drag does to the drawing. It moves only as an answer: again and again
 * while the pointer is on the row, once when a person comes to a row or the row's gesture changes; never as it
 * is first drawn. A play begins at its beginning; after the last one the picture plays on to the still moment
 * and stands there, asking the browser for no frame. Where the system asks for less motion it shows the still
 * moment and never moves. While nobody sees it, it rests. It says nothing to a screen reader: the row's choice
 * names the gesture.
 */
export function GesturePicture({ action, gesture, keyWord, pointed, comings }: GesturePictureProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const seen = useInSight(canvas)
  const lessMotion = useLessMotionAsked()
  /** Read at the end of each play: whether another follows. */
  const again = useRef(pointed)
  useEffect(() => {
    again.current = pointed
  }, [pointed])
  /** What was shown last: a play is an answer to a change of it. */
  const shown = useRef({ action, gesture, comings })
  useEffect(() => {
    const picture = canvas.current
    if (!picture) return
    const was = shown.current
    shown.current = { action, gesture, comings }
    picture.dataset.plays = 'no'
    const context = seen ? picture.getContext('2d') : null
    if (!context) return
    const family = getComputedStyle(picture).fontFamily
    const paintAt = (moment: number): void => paint(context, gestureSketch(action, gesture, moment, keyWord), family)
    const answers = was.action !== action || was.gesture !== gesture || was.comings !== comings
    if (!answers || lessMotion) return paintAt(STILL)

    let frame = 0
    let began: number | null = null
    /** Whether the last play is over and the picture is on its way to the still moment. */
    let ending = false
    const draw = (now: number): void => {
      began ??= now
      let moment = (now - began) / PLAY_MS
      if (!ending && moment >= (again.current ? 1 + REST : 1)) {
        began = now
        moment = 0
        ending = !again.current
      }
      if (ending && moment >= STILL) {
        paintAt(STILL)
        picture.dataset.plays = 'no'
        return
      }
      paintAt(Math.min(moment, 1))
      frame = requestAnimationFrame(draw)
    }
    picture.dataset.plays = 'yes'
    paintAt(0)
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [action, gesture, comings, keyWord, seen, lessMotion])
  return (
    <canvas ref={canvas} className="settings__gesture" width={GESTURE_SKETCH.width * SCALE} height={GESTURE_SKETCH.height * SCALE} style={{ width: GESTURE_SKETCH.width, height: GESTURE_SKETCH.height, background: SKETCH_CANVAS }} data-action={action} data-gesture={gesture} aria-hidden="true" />
  )
}
