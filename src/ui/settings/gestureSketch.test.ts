import { describe, expect, it } from 'vitest'
import { ACTIONS, offered } from '../../pointer/gestures'
import type { Action, Gesture } from '../../pointer/gestures'
import { SCROLLS } from '../../pointer/scroll'
import type { Scroll } from '../../pointer/scroll'
import { GESTURE_SKETCH, gestureSketch, PAD, scrollSketch, scrollStill, STILL } from './gestureSketch'
import type { GestureSketch } from './gestureSketch'
import type { Spot } from './zoneWallSketch'

/** The sketch of a gesture that Settings paints under the three rows of the mouse: who is lit, what moves and what does not, moment by moment. */

/** Moments of a play: before the press, as the drag begins, the still moment, as the drag ends, after the letting go, at rest. */
const [COMES, BEGINS, ENDS, LET_GO, RESTS] = [0.1, 0.28, 0.75, 0.85, 0.98]
const PAIRS = ACTIONS.flatMap((action) => offered(action).map((gesture) => [action, gesture] as [Action, Gesture]))
const at = (action: Action, moment: number, gesture: Gesture = 'drag') => gestureSketch(action, gesture, moment, 'Ctrl')
const corners = (action: Action, moment: number): Spot[] => at(action, moment).faces.flatMap((face) => face.corners)
/** The middle of the floor on the picture. */
const floorMiddle = (action: Action, moment: number): Spot => {
  const floor = at(action, moment).faces[0].corners
  return [floor.reduce((sum, [x]) => sum + x, 0) / 4, floor.reduce((sum, [, y]) => sum + y, 0) / 4]
}
const way = (from: Spot, to: Spot): Spot => [to[0] - from[0], to[1] - from[1]]
/** Whether a place lies inside a face (its corners go one way round). */
const inside = ([px, py]: Spot, face: readonly Spot[]): boolean => {
  const sides = face.map(([x, y], k) => {
    const [nx, ny] = face[(k + 1) % face.length]
    return (nx - x) * (py - y) - (ny - y) * (px - x)
  })
  return sides.every((side) => side > 0) || sides.every((side) => side < 0)
}

describe('the sketch of a gesture', () => {
  it('offers eight pairs of an action and a gesture', () => {
    expect(PAIRS).toHaveLength(8)
  })

  it.each(PAIRS)('%s by %s: the right button is lit for a right-drag and the left one else, while it is held; the word of the key stands only where the gesture holds a key, lit with the button', (action, gesture) => {
    const held = gestureSketch(action, gesture, STILL, 'Cmd')
    expect(held.button).toBe(gesture === 'rightDrag' ? 'right' : 'left')
    expect(held.key).toEqual(gesture === 'modDrag' ? { word: 'Cmd', lit: true } : null)
    for (const moment of [0, COMES, LET_GO, RESTS]) {
      const free = gestureSketch(action, gesture, moment, 'Cmd')
      expect(free.button, `at ${moment}`).toBeNull()
      expect(free.key, `at ${moment}`).toEqual(gesture === 'modDrag' ? { word: 'Cmd', lit: false } : null)
    }
  })

  it('paints a floor, then two shapes of the catalogue', () => {
    for (const action of ACTIONS) expect(at(action, STILL).faces.map((face) => face.of)).toEqual(['floor', 'shape', 'shape', 'shape', 'shape', 'shape', 'shape'])
  })

  it('the pan: everything slides by the way of the pointer and nothing turns', () => {
    const pointerWent = way(at('pan', BEGINS).pointer, at('pan', ENDS).pointer)
    expect(Math.hypot(...pointerWent)).toBeGreaterThan(12)
    const [before, after] = [corners('pan', BEGINS), corners('pan', ENDS)]
    before.forEach((corner, k) => {
      const went = way(corner, after[k])
      expect(went[0]).toBeCloseTo(pointerWent[0], 6)
      expect(went[1]).toBeCloseTo(pointerWent[1], 6)
    })
    expect(at('pan', STILL).box).toBeNull()
    expect(at('pan', STILL).ringed).toEqual([])
  })

  it('the rotation: the pointer goes sideways, the drawing turns round its middle and nothing slides', () => {
    const pointerWent = way(at('orbit', BEGINS).pointer, at('orbit', ENDS).pointer)
    expect(pointerWent[0]).toBeGreaterThan(12)
    expect(pointerWent[1]).toBe(0)
    const [before, after] = [floorMiddle('orbit', BEGINS), floorMiddle('orbit', ENDS)]
    expect(after[0]).toBeCloseTo(before[0], 6)
    expect(after[1]).toBeCloseTo(before[1], 6)
    expect(corners('orbit', ENDS)).not.toEqual(corners('orbit', BEGINS))
    expect(at('orbit', STILL).box).toBeNull()
    expect(at('orbit', STILL).ringed).toEqual([])
  })

  it('the box: it grows from the press to the pointer, a shape is ringed from the moment the box reaches it, and nothing slides or turns', () => {
    const press = at('box', BEGINS).pointer
    const ringedAt: number[] = []
    for (let moment = BEGINS; moment <= ENDS; moment += 0.01) {
      const { box, pointer, ringed, faces } = at('box', moment)
      expect(box).toEqual({ from: press, to: pointer })
      expect(faces).toEqual(at('box', 0).faces)
      // A ring never goes while the box grows.
      expect(ringed.length).toBeGreaterThanOrEqual(ringedAt[ringedAt.length - 1] ?? 0)
      ringedAt.push(ringed.length)
    }
    expect([ringedAt[0], ringedAt[ringedAt.length - 1]]).toEqual([0, 2])
    // The still moment shows the gesture whole: the box has caught one shape and is on its way to the other.
    expect(at('box', STILL).ringed).toHaveLength(1)
    // The ring goes along the outline of the shape, six corners of its faces, so that it is not taken for a second box.
    const [ring] = at('box', STILL).ringed
    expect(ring).toHaveLength(6)
    for (const corner of ring) expect(at('box', STILL).faces.flatMap((face) => face.corners)).toContainEqual(corner)
    expect([at('box', STILL - 0.05).ringed.length, at('box', STILL + 0.05).ringed.length]).toEqual([1, 1])
    expect(at('box', COMES).box).toBeNull()
    expect(at('box', LET_GO).box).toBeNull()
  })

  it.each(ACTIONS)('%s: the press lands on bare canvas, beside the floor and the shapes', (action) => {
    const pressed = at(action, BEGINS)
    expect(pressed.button).toBe('left')
    expect(pressed.faces.filter((face) => inside(pressed.pointer, face.corners))).toEqual([])
  })

  it.each(ACTIONS)('%s: the still moment has the button lit and the drag half made', (action) => {
    const [begins, still, ends] = [at(action, BEGINS).pointer, at(action, STILL).pointer, at(action, ENDS).pointer]
    expect(at(action, STILL).button).toBe('left')
    expect(still[0]).toBeCloseTo((begins[0] + ends[0]) / 2, 6)
    expect(still[1]).toBeCloseTo((begins[1] + ends[1]) / 2, 6)
  })

  it.each(PAIRS)('%s by %s: a play ends where it began, and stays within the picture at every moment', (action, gesture) => {
    expect(gestureSketch(action, gesture, 1, 'Ctrl')).toEqual(gestureSketch(action, gesture, 0, 'Ctrl'))
    for (let moment = 0; moment <= 1; moment += 0.02) {
      const { faces, pointer } = gestureSketch(action, gesture, moment, 'Ctrl')
      for (const [x, y] of [...faces.flatMap((face) => face.corners), pointer]) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(GESTURE_SKETCH.width)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(GESTURE_SKETCH.height)
      }
    }
  })
})

/** Every fiftieth of a play, from its beginning to its end. */
const MOMENTS = Array.from({ length: 51 }, (_, k) => k / 50)
const floorOf = (sketch: GestureSketch): readonly Spot[] => sketch.faces[0].corners
const allCorners = (sketch: GestureSketch): Spot[] => sketch.faces.flatMap((face) => face.corners)
/** How far the corners of a sketch lie from its first corner, summed: larger when the drawing is. */
const spread = (sketch: GestureSketch): number => allCorners(sketch).reduce((sum, corner) => sum + Math.hypot(...way(allCorners(sketch)[0], corner)), 0)
/** Whether the drawing of a sketch is that of another, slid by one way and no larger. */
function slidOnly(sketch: GestureSketch, from: GestureSketch): Spot {
  const by = way(floorOf(from)[0], floorOf(sketch)[0])
  allCorners(sketch).forEach((corner, k) => {
    expect(corner[0] - allCorners(from)[k][0]).toBeCloseTo(by[0], 6)
    expect(corner[1] - allCorners(from)[k][1]).toBeCloseTo(by[1], 6)
  })
  return by
}
/** Whether the drawing of a sketch is that of another, grown about the tip of the pointer: the place under the tip stays. */
function grownAboutTheTip(sketch: GestureSketch, from: GestureSketch): number {
  const tip = sketch.pointer
  const grown = Math.hypot(...way(tip, floorOf(sketch)[0])) / Math.hypot(...way(tip, floorOf(from)[0]))
  allCorners(sketch).forEach((corner, k) => {
    expect(corner[0] - tip[0]).toBeCloseTo((allCorners(from)[k][0] - tip[0]) * grown, 6)
    expect(corner[1] - tip[1]).toBeCloseTo((allCorners(from)[k][1] - tip[1]) * grown, 6)
  })
  return grown
}

describe('the sketch of what scrolling does', () => {
  it.each(SCROLLS)('%s: no button is lit and no key is said at any moment, the pointer rests on the drawing, and a play ends where it began within the picture', (choice) => {
    expect(scrollSketch(choice, 1)).toEqual(scrollSketch(choice, 0))
    for (const moment of MOMENTS) {
      const { button, key, box, ringed, pointer, faces } = scrollSketch(choice, moment)
      expect([button, key, box, ringed], `at ${moment}`).toEqual([null, null, null, []])
      expect(pointer).toEqual(scrollSketch(choice, 0).pointer)
      expect(inside(pointer, faces[0].corners), `at ${moment}`).toBe(true)
      for (const [x, y] of faces.flatMap((face) => face.corners)) {
        // Grown, the drawing may leave the picture at its left; it never comes under the mouse or the track pad.
        expect(x).toBeLessThanOrEqual(PAD.left)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(GESTURE_SKETCH.height)
      }
    }
  })

  it.each(['zoom', 'pan'] as Scroll[])('%s: the wheel of the mouse is lit only while it turns, which is while the drawing moves; at the still moment it is lit and the move is half made', (choice) => {
    const moves = (moment: number): boolean => Math.hypot(...way(floorOf(scrollSketch(choice, moment))[0], floorOf(scrollSketch(choice, moment + 0.001))[0])) > 1e-9
    for (const moment of MOMENTS.slice(0, -1)) {
      const { wheel, pad } = scrollSketch(choice, moment + 0.01)
      expect(pad).toBeNull()
      expect(wheel, `at ${moment + 0.01}`).toBe(moves(moment + 0.01))
    }
    expect(MOMENTS.filter((moment) => scrollSketch(choice, moment).wheel).length).toBeGreaterThan(10)
    expect(scrollSketch(choice, scrollStill(choice)).wheel).toBe(true)
    const corner = (moment: number): Spot => floorOf(scrollSketch(choice, moment))[0]
    const [begins, still, most] = [corner(0), corner(scrollStill(choice)), corner(0.5)]
    expect(still[1]).toBeCloseTo((begins[1] + most[1]) / 2, 6)
  })

  it('zoom: the drawing grows about the tip of the pointer and comes back: the place under the tip stays, and the floor is larger at the still moment than at the beginning', () => {
    const begins = scrollSketch('zoom', 0)
    const grownAt = MOMENTS.map((moment) => grownAboutTheTip(scrollSketch('zoom', moment), begins))
    expect(Math.min(...grownAt)).toBeCloseTo(1, 6)
    expect(Math.max(...grownAt)).toBeGreaterThan(1.3)
    expect(grownAboutTheTip(scrollSketch('zoom', scrollStill('zoom')), begins)).toBeGreaterThan(1.15)
    expect(spread(scrollSketch('zoom', scrollStill('zoom')))).toBeGreaterThan(spread(begins) * 1.15)
  })

  it('pan: the drawing slides up and comes back: every corner goes by the same way and nothing grows', () => {
    const begins = scrollSketch('pan', 0)
    const slid = MOMENTS.map((moment) => slidOnly(scrollSketch('pan', moment), begins))
    expect(slid.every(([x]) => x === 0)).toBe(true)
    expect(Math.max(...slid.map(([, y]) => y))).toBeCloseTo(0, 6)
    expect(Math.min(...slid.map(([, y]) => y))).toBeLessThan(-8)
    expect(slidOnly(scrollSketch('pan', scrollStill('pan')), begins)[1]).toBeLessThan(-4)
  })

  it('byDevice: its first half answers as the zoom with the mouse and its second as the pan with a track pad in the place of the mouse: two fingertips that slide with the drawing, and no wheel', () => {
    for (const moment of MOMENTS.slice(0, -1)) {
      expect(scrollSketch('byDevice', moment / 2)).toEqual(scrollSketch('zoom', moment))
      const [second, pan] = [scrollSketch('byDevice', 0.5 + moment / 2), scrollSketch('pan', moment)]
      const { pad } = second
      expect(Math.hypot(...slidOnly(second, pan))).toBeCloseTo(0, 6)
      expect([second.wheel, second.button, second.key, second.pointer, pan.pad]).toEqual([false, null, null, pan.pointer, null])
      expect(pad?.tips).toHaveLength(2)
      expect(pad?.slides, `at ${moment}`).toBe(pan.wheel)
      // The fingertips go up by the way of the drawing.
      const [rests, slid] = [scrollSketch('byDevice', 0.5).pad!.tips, slidOnly(scrollSketch('pan', moment), scrollSketch('pan', 0))]
      pad!.tips.forEach(([x, y], k) => expect([x, y - rests[k][1]]).toEqual([rests[k][0], expect.closeTo(slid[1], 6)]))
    }
    expect(scrollStill('byDevice')).toBeCloseTo(scrollStill('zoom') / 2, 9)
    expect(scrollSketch('byDevice', scrollStill('byDevice')).wheel).toBe(true)
  })

  it('the three rows of gestures keep the mouse with its wheel dark', () => {
    for (const [action, gesture] of PAIRS) for (const moment of MOMENTS) expect([at(action, moment, gesture).wheel, at(action, moment, gesture).pad]).toEqual([false, null])
  })
})
