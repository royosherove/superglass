import { inkFor, mix } from '../../model/colors'
import type { Action, Gesture } from '../../pointer/gestures'
import type { Scroll } from '../../pointer/scroll'
import { eye, ring, shapeFaces, SKETCH_CANVAS } from './zoneWallSketch'
import type { Face, Spot } from './zoneWallSketch'

/**
 * A row of Settings' part "Mouse and track pad" at one moment of its play: what the small picture under its
 * three rows of gestures paints (./GesturePicture.tsx). A floor with two shapes of the catalogue, seen as the
 * walls' picture sees its zone (./zoneWallSketch.ts), a pointer, and what the row does to the drawing: a gesture
 * as the table of gestures has it (src/pointer/gestures.ts), a scroll as a person chose it
 * (src/pointer/scroll.ts). Pure: the moment is handed in.
 */

/** A row that the picture shows: an action of the table of gestures, or what scrolling does. */
export type MouseRow = Action | 'scroll'

/** A row with what it has now: the gesture of an action, or the choice of scrolling. */
export type RowShown = { action: Action; gesture: Gesture } | { action: 'scroll'; gesture: Scroll }

/** The picture's size on the page. */
export const GESTURE_SKETCH = { width: 176, height: 72 } as const

/**
 * A play runs from moment 0 to 1 and ends where it began: the pointer comes, presses, drags, holds, lets go, goes
 * back with the drawing and rests.
 */
const [PRESSES, DRAGS, HOLDS, LETS_GO, RESTS] = [0.2, 0.28, 0.72, 0.8, 0.95]

/** The moment at which the picture stands when it does not play: the button lit, the drag half made. */
export const STILL = (DRAGS + HOLDS) / 2

/** Where the pointer comes from and where it presses: bare canvas at the left of the floor, for a box over its far corner. */
const COMES_FROM: Spot = [3, 46]
const PRESS: Record<Action, Spot> = { pan: [16, 58], orbit: [16, 58], box: [8, 6] }
/** How far the pointer drags, on the picture: a rotation goes sideways, a box across both shapes, the first of them caught by half the way. */
const DRAG: Record<Action, Spot> = { pan: [26, -12], orbit: [34, 0], box: [84, 36] }
/** How far round a rotation turns the drawing from the one end of its drag to the other. */
const SWING = 0.8

/** The floor, and where the two shapes stand on it, from its middle. */
const FLOOR = { x: 200, z: 115 }
const SHAPES: ReadonlyArray<{ x: number; z: number }> = [
  { x: -95, z: -45 },
  { x: 95, z: 50 },
]
/** Where the middle of the floor lies on the picture and how it is turned while nothing moves it; pixels a unit of the drawing. */
const MIDDLE: Spot = [62, 36]
const TURN = -0.45
const UNIT = 0.21
const FLOOR_COLOUR = mix(SKETCH_CANVAS, inkFor(SKETCH_CANVAS), 0.16)

/**
 * A scroll turns the wheel, rests and turns it back: the drawing goes and comes back. The moment at which its
 * picture stands when it does not play: the wheel lit, the first turn half made.
 */
const [TURNS, TURNED, TURNS_BACK, BACK] = [0.15, 0.45, 0.55, 0.85]
const SCROLL_STILL = (TURNS + TURNED) / 2
/** Where the pointer rests while a scroll plays: on the drawing, on the nearer of its two shapes. */
const RESTS_ON: Spot = [64, 38]
/** How many times larger a zoom makes the drawing, and how far a pan slides it up. */
const GROWS = 1.4
const SLIDES = 12
/** The track pad that stands in the place of the mouse, and where its two fingertips rest on it. */
export const PAD = { left: 130, top: 10, width: 38, height: 30, round: 5 } as const
const TIPS: readonly Spot[] = [[PAD.left + 14, PAD.top + 21], [PAD.left + 23, PAD.top + 19]]

export interface GestureSketch {
  /** The small drawing in painting order: its floor, then its shapes, the farthest first. */
  faces: Face[]
  /** Where the tip of the pointer is. */
  pointer: Spot
  /** The button of the mouse that is held, or none. */
  button: 'left' | 'right' | null
  /** Whether the wheel of the mouse is lit: a scroll turns it. */
  wheel: boolean
  /** The track pad that stands in the place of the mouse: its two fingertips, lit while they slide. None: the mouse stands. */
  pad: { tips: Spot[]; slides: boolean } | null
  /** The word of the key that the gesture holds, lit while the button is; none where it holds no key. */
  key: { word: string; lit: boolean } | null
  /** The box that a drag draws, from the press to the pointer, or none. */
  box: { from: Spot; to: Spot } | null
  /** The shapes that the box has reached, each by its outline on the picture: the corners that a ring goes through. */
  ringed: Spot[][]
}

/** A glide from 0 to 1 that starts and ends gently. */
const eased = (part: number): number => part * part * (3 - 2 * part)
/** How far a moment is through a stretch of the play, from 0 to 1. */
const through = (moment: number, from: number, to: number): number => eased(Math.min(1, Math.max(0, (moment - from) / (to - from))))
const between = (from: Spot, to: Spot, part: number): Spot => [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]

/**
 * The small drawing as a picture sees it: its floor, then its two shapes, the farthest first. `middle`: where the
 * middle of the floor lies on the picture; `turn`: how far round it is turned; `grown`: how many times its usual size.
 */
export function smallDrawing(middle: Spot = MIDDLE, turn = TURN, grown = 1): { floor: Face; shapes: Face[][] } {
  const sight = eye(turn, UNIT * grown, middle)
  return {
    floor: { of: 'floor', corners: ring(FLOOR, 0, 0).map(sight.spot), colour: FLOOR_COLOUR, strength: 1 },
    shapes: [...SHAPES].sort((a, b) => sight.near(a.x, a.z) - sight.near(b.x, b.z)).map((at) => shapeFaces(at, sight)),
  }
}

/** The outline of a shape on the picture: the outermost corners of its faces, in their order round it. */
export function outline(faces: readonly Face[]): Spot[] {
  const corners = faces.flatMap((face) => face.corners).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const bends = (from: Spot, by: Spot, to: Spot): number => (by[0] - from[0]) * (to[1] - from[1]) - (by[1] - from[1]) * (to[0] - from[0])
  /** The one side of the outline, from its first corner to the one before its last. */
  const side = (along: readonly Spot[]): Spot[] => {
    const kept: Spot[] = []
    for (const corner of along) {
      while (kept.length > 1 && bends(kept[kept.length - 2], kept[kept.length - 1], corner) <= 0) kept.pop()
      kept.push(corner)
    }
    return kept.slice(0, -1)
  }
  return [...side(corners), ...side([...corners].reverse())]
}

/** Whether a line can be laid along a side of `one` with `one` and `other` on different sides of it. */
function apart(one: readonly Spot[], other: readonly Spot[]): boolean {
  return one.some(([x, y], k) => {
    const [nextX, nextY] = one[(k + 1) % one.length]
    const across = (spot: Spot): number => spot[0] * (nextY - y) - spot[1] * (nextX - x)
    return Math.max(...one.map(across)) < Math.min(...other.map(across)) || Math.max(...other.map(across)) < Math.min(...one.map(across))
  })
}

/** Whether the box from the press to the pointer has reached an outline. */
function reaches({ from, to }: { from: Spot; to: Spot }, ring: readonly Spot[]): boolean {
  const box: Spot[] = [from, [to[0], from[1]], to, [from[0], to[1]]]
  return !apart(box, ring) && !apart(ring, box)
}

/**
 * What the picture shows of an action on a gesture at a moment of its play. The left button is held for a drag
 * with or without the key (`keyWord` names it), the right one for a right-drag. A pan slides the drawing by the
 * way of the pointer, a rotation turns it round its middle, a box grows from the press and rings what it reaches.
 */
export function gestureSketch(action: Action, gesture: Gesture, moment: number, keyWord: string): GestureSketch {
  const held = moment >= PRESSES && moment < LETS_GO
  const press = PRESS[action]
  const end: Spot = [press[0] + DRAG[action][0], press[1] + DRAG[action][1]]
  /** How far the drag is made: it grows while the pointer drags and comes back with the pointer after the letting go. */
  const dragged = through(moment, DRAGS, HOLDS) - through(moment, LETS_GO, RESTS)
  const pointer = moment < PRESSES ? between(COMES_FROM, press, through(moment, 0, PRESSES)) : moment < LETS_GO ? between(press, end, dragged) : between(end, COMES_FROM, through(moment, LETS_GO, RESTS))

  // The drawing is as the stage opens at the still moment: a drag carries it from the one side of that to the other.
  const [slideX, slideY] = action === 'pan' ? [DRAG.pan[0] * (dragged - 0.5), DRAG.pan[1] * (dragged - 0.5)] : [0, 0]
  const { floor, shapes } = smallDrawing([MIDDLE[0] + slideX, MIDDLE[1] + slideY], action === 'orbit' ? TURN + SWING * (dragged - 0.5) : TURN)

  const box = action === 'box' && held && moment >= DRAGS ? { from: press, to: pointer } : null
  // What a box caught stays ringed after the letting go, until the pointer has gone back.
  const reach = action === 'box' && moment >= DRAGS && moment < RESTS ? { from: press, to: box ? pointer : end } : null
  return {
    faces: [floor, ...shapes.flat()],
    pointer,
    button: held ? (gesture === 'rightDrag' ? 'right' : 'left') : null,
    wheel: false,
    pad: null,
    key: gesture === 'modDrag' ? { word: keyWord, lit: held } : null,
    box,
    ringed: reach ? shapes.map(outline).filter((one) => reaches(reach, one)) : [],
  }
}

/**
 * One scroll at a moment of its play: the pointer rests on the drawing and holds nothing. A zoom makes the
 * drawing larger about the tip of the pointer, so that the place under the tip stays under it; a pan slides it
 * up. `onPad`: two fingertips on a track pad make it, and slide with the drawing; else the wheel of the mouse.
 */
function oneScroll(does: 'zoom' | 'pan', moment: number, onPad: boolean): GestureSketch {
  const turning = (moment >= TURNS && moment < TURNED) || (moment >= TURNS_BACK && moment < BACK)
  /** How far the scroll is made: it grows while the wheel turns and comes back while it turns back. */
  const made = through(moment, TURNS, TURNED) - through(moment, TURNS_BACK, BACK)
  const grown = does === 'zoom' ? 1 + (GROWS - 1) * made : 1
  const slid = does === 'pan' ? SLIDES * made : 0
  const { floor, shapes } = smallDrawing([RESTS_ON[0] + (MIDDLE[0] - RESTS_ON[0]) * grown, RESTS_ON[1] + (MIDDLE[1] - RESTS_ON[1]) * grown - slid], TURN, grown)
  return {
    faces: [floor, ...shapes.flat()],
    pointer: RESTS_ON,
    button: null,
    wheel: turning && !onPad,
    pad: onPad ? { tips: TIPS.map(([x, y]): Spot => [x, y - slid]), slides: turning } : null,
    key: null,
    box: null,
    ringed: [],
  }
}

/**
 * What the picture shows of scrolling as a person chose it, at a moment of its play: every scroll zooms, every
 * scroll pans, or, by the device, two halves in one play: the wheel of a mouse zooms, then two fingers on a
 * track pad pan.
 */
export function scrollSketch(choice: Scroll, moment: number): GestureSketch {
  if (choice !== 'byDevice') return oneScroll(choice, moment, false)
  // The play ends where it began: with the mouse.
  return moment < 0.5 || moment >= 1 ? oneScroll('zoom', (moment * 2) % 2, false) : oneScroll('pan', moment * 2 - 1, true)
}

/** How many scrolls a play of a choice shows, one after the other. */
export const scrollsShown = (choice: Scroll): number => (choice === 'byDevice' ? 2 : 1)

/** The moment at which the picture of a choice stands when it does not play: that of its first scroll. */
export const scrollStill = (choice: Scroll): number => SCROLL_STILL / scrollsShown(choice)
