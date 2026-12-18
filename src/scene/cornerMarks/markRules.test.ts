import { describe, expect, it } from 'vitest'
import { marksOf } from '../../cornerMark/worn'
import { roomForMarks, seatedMark } from '../../export/flat/symbols'
import { pointInOutline } from '../../geometry/outline'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { rotateLocal } from '../../model/geometry'
import type { NodeItem, ShapeKind, Size3 } from '../../model/types'
import { GLYPH_GONE_PIXELS } from '../factory/itemBuffers'
import { BADGE_LIFT, badgeSpot } from '../nodes/badgeLayout'
import { NAME_FLOOR } from '../names/nameRules'
import { hangs, MARK_LEAST_PIXELS, markMiddle, markSeen, seatOnStage } from './markRules'
import type { MarkStands } from './markRules'

/** The mark of a state, as a shape wears it. */
const WORN = marksOf({ state: 'planned' })[0]
const sized = (width: number, depth: number): Size3 => ({ width, depth, height: 24 })
const seatOf = (width: number, depth: number) => seatOnStage(WORN.corner, 'box', sized(width, depth))
const RESTS: MarkStands = { x: 0, y: 0, z: 0, turn: 0, growth: 1, solid: 1 }

/** Footprints from the smallest that wears a mark in a file to a wide zone. */
const WITH_ROOM = [
  [28, 28],
  [40, 90],
  [60, 60],
  [160, 80],
  [72, 300],
  [400, 240],
] as const
const WITHOUT_ROOM = [
  [10, 10],
  [26, 200],
  [120, 20],
] as const

describe('the size of a mark on the stage', () => {
  it.each(WITH_ROOM)('is the size a file draws it at on a shape of %i by %i', (width, depth) => {
    expect(seatOf(width, depth).across).toBeCloseTo(seatedMark(WORN, 'box', width, depth).radius * 2, 9)
  })

  it.each(WITH_ROOM)('at a pixel a unit a shape of %i by %i wears its mark, as in a file', (width, depth) => {
    expect(roomForMarks(width, depth)).toBe(true)
    expect(markSeen(seatOf(width, depth), 1).strength).toBe(1)
  })

  it('a shape too narrow for a mark in a file wears one on the stage while its shorter side holds 14 pixels, and none under that', () => {
    for (const [width, depth] of WITHOUT_ROOM) expect(roomForMarks(width, depth)).toBe(false)
    expect(WITHOUT_ROOM.map(([width, depth]) => markSeen(seatOf(width, depth), 1).strength)).toEqual([0, 1, 1])
  })

  it('is at its own size never wider than half the shorter side of its shape, and may grow from its corner to the shorter side, a gap left at the far edge', () => {
    for (const [width, depth] of [...WITH_ROOM, ...WITHOUT_ROOM]) {
      const seat = seatOf(width, depth)
      const shorter = Math.min(width, depth)
      expect(seat.across).toBeLessThanOrEqual(shorter / 2)
      expect(seat.room).toBeGreaterThanOrEqual(seat.across)
      expect(seat.room).toBeLessThan(shorter)
      expect(seat.room).toBeGreaterThan(shorter * 0.7)
    }
  })
})

describe('a mark as the view is zoomed', () => {
  const seat = seatOf(160, 80)

  it('is as wide as it is in the drawing where that is 14 pixels or more, however far the view is zoomed in', () => {
    expect(markSeen(seat, 1)).toEqual({ across: 20, strength: 1 })
    expect(markSeen(seat, 3)).toEqual({ across: 60, strength: 1 })
  })

  it('stays 14 pixels wide as the view is zoomed out, while its corner has that room', () => {
    expect(markSeen(seat, 0.5)).toEqual({ across: MARK_LEAST_PIXELS, strength: 1 })
    expect(markSeen(seat, 0.35)).toEqual({ across: MARK_LEAST_PIXELS, strength: 1 })
  })

  it('is gone where its corner has a pixel less, and fades over that pixel', () => {
    expect(markSeen(seat, 13.5 / seat.room).strength).toBeCloseTo(0.5, 9)
    expect(markSeen(seat, 13 / seat.room).strength).toBe(0)
    expect(markSeen(seat, 0.1).strength).toBe(0)
  })

  it('is never a dot: at every zoom it is drawn at 13 pixels or more, or not at all', () => {
    for (const [width, depth] of [...WITH_ROOM, ...WITHOUT_ROOM]) {
      for (let pixels = 0.02; pixels < 4; pixels *= 1.07) {
        const seen = markSeen(seatOf(width, depth), pixels)
        if (seen.strength > 0) expect(seen.across).toBeGreaterThan(GLYPH_GONE_PIXELS)
      }
    }
  })

  it('a small shape wears its mark while its shorter side holds 14 pixels: over its middle where half of it does not', () => {
    const small = seatOf(20, 20)
    expect(markSeen(small, 0.7).strength).toBe(0)
    expect(markSeen(small, 1)).toEqual({ across: MARK_LEAST_PIXELS, strength: 1 })
    expect(markSeen(small, 2)).toEqual({ across: 20, strength: 1 })
  })
})

describe('the seat of a mark on the stage', () => {
  it('is the bottom left corner of the top face, inside it, above what lies on the face', () => {
    const size = sized(160, 80)
    const seat = seatOnStage(WORN.corner, 'box', size)
    expect(seat.towardX).toBe(-1)
    expect(seat.towardZ).toBe(1)
    expect(seat.x).toBeGreaterThan(-80)
    expect(seat.x).toBeLessThan(-80 + seat.across / 4)
    expect(seat.z).toBeLessThan(40)
    expect(seat.z).toBeGreaterThan(40 - seat.across / 4)
    expect(seat.y).toBe(outlineHeight('box', size) + BADGE_LIFT)
  })

  it('a mark at the top right lies in the other corner', () => {
    const seat = seatOnStage('top-right', 'box', sized(160, 80))
    const mirrored = seatOf(160, 80)
    expect([seat.x, seat.z, seat.towardX, seat.towardZ]).toEqual([-mirrored.x, -mirrored.z, 1, -1])
  })

  it('a mark grows from its corner into the face and stays on it up to its room', () => {
    const seat = seatOf(160, 80)
    const tucked = markMiddle(seat, RESTS, 0)
    for (const across of [seat.across, seat.room]) {
      const middle = markMiddle(seat, RESTS, across)
      expect(middle.x - across / 2).toBeCloseTo(tucked.x, 9)
      expect(middle.z + across / 2).toBeCloseTo(tucked.z, 9)
      expect(middle.x + across / 2).toBeLessThanOrEqual(80)
      expect(middle.z - across / 2).toBeGreaterThanOrEqual(-40)
    }
  })

  it('turns with its shape as every point of the shape does', () => {
    const seat = seatOf(160, 80)
    const stands: MarkStands = { x: 300, y: 48, z: -120, turn: (30 * Math.PI) / 180, growth: 1, solid: 1 }
    const flat = markMiddle(seat, RESTS, seat.across)
    const turned = rotateLocal({ rotation: 30 } as NodeItem, flat.x, flat.z)
    const middle = markMiddle(seat, stands, seat.across)
    expect(middle.x).toBeCloseTo(300 + turned.x, 9)
    expect(middle.z).toBeCloseTo(-120 + turned.z, 9)
    expect(middle.y).toBeCloseTo(48 + seat.y, 9)
  })

  it('comes in toward the middle of its shape as the shape is drawn smaller', () => {
    const seat = seatOf(160, 80)
    const whole = markMiddle(seat, RESTS, seat.across)
    const half = markMiddle(seat, { ...RESTS, growth: 0.5 }, seat.across)
    expect([half.x, half.y, half.z]).toEqual([whole.x / 2, whole.y / 2, whole.z / 2])
  })
})

describe('the seat of a mark on a face that does not reach the corners of its footprint', () => {
  const NO_CORNER: ShapeKind[] = ['diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'pipe', 'person']
  const size: Size3 = { width: 160, depth: 100, height: 40 }

  it.each(NO_CORNER)('on a %s the mark is as wide as on a box, and its plate lies on the face at every size it grows to', (kind) => {
    const seat = seatOnStage(WORN.corner, kind, size)
    expect(seat.across).toBe(seatOnStage(WORN.corner, 'box', size).across)
    expect(seat.room).toBeGreaterThanOrEqual(seat.across)
    expect({ x: seat.towardX, z: seat.towardZ }).toEqual({ x: -1, z: 1 })
    // A pipe is round across: seen from above its face is its whole footprint.
    const face = bodyOutlines(kind, size.width, size.depth).at(-1) ?? []
    for (const across of [seat.across, (seat.across + seat.room) / 2, seat.room]) {
      const middle = markMiddle(seat, RESTS, across)
      for (let k = 0; k < 16; k++) {
        const turn = (k * Math.PI) / 8
        expect(pointInOutline(face, { x: middle.x + (across / 2) * Math.cos(turn), z: middle.z + (across / 2) * Math.sin(turn) })).toBe(true)
      }
    }
  })

  it('is the place that the seat of the chip of a diagram inside gives at that corner for a thing as wide as the mark', () => {
    const seat = seatOnStage(WORN.corner, 'diamond', size)
    const spot = badgeSpot('diamond', size, null, WORN.corner, () => seat.across / 2)
    expect(seat).toMatchObject({ x: spot.x - spot.half, y: spot.y, z: spot.z + spot.half, room: spot.room })
  })

  it('beside a standing figure the mark lies at the corner of the footprint, level with the plinth: the figure covers its plinth from above', () => {
    const seat = seatOnStage(WORN.corner, 'actor', size)
    expect({ x: seat.x, z: seat.z }).toEqual({ x: -80, z: 50 })
    expect(seat.y).toBe(outlineHeight('actor', size) + BADGE_LIFT)
    expect(seat.y).toBeLessThan(size.height / 2)
  })

  it('a picture hands its outline and the top of its relief: the mark lies inside the one, level with the other', () => {
    const disc = Array.from({ length: 48 }, (_, k) => ({ x: 40 * Math.cos((k * Math.PI) / 24), z: 40 * Math.sin((k * Math.PI) / 24) }))
    const seat = seatOnStage(WORN.corner, 'art', { width: 96, depth: 96, height: 24 }, { footprint: disc, top: 31 })
    const middle = markMiddle(seat, RESTS, seat.across)
    expect(seat.y).toBeCloseTo(31 + BADGE_LIFT, 6)
    expect(Math.hypot(middle.x, middle.z) + seat.across / 2).toBeLessThan(40)
  })

  it('a face too small to hold a mark out of its middle has no room: nothing is drawn on it at any zoom', () => {
    const seat = seatOnStage(WORN.corner, 'diamond', { width: 10, depth: 10, height: 10 })
    expect(seat.room).toBe(0)
    for (const pixels of [0.5, 1, 4, 40]) expect(markSeen(seat, pixels).strength).toBe(0)
  })
})

describe('a picture that stands before a title hangs by its top where the title is read from its readable name', () => {
  // Letters of three sizes, each seen a little under and exactly at the size at which a name turns readable.
  it.each([14, 24, 48])('letters of %i units: it hangs while they are seen under the floor of readable names, and stands from the floor on', (letters) => {
    expect(hangs(letters, (NAME_FLOOR - 0.5) / letters)).toBe(true)
    expect(hangs(letters, 0.05)).toBe(true)
    expect(hangs(letters, NAME_FLOOR / letters)).toBe(false)
    expect(hangs(letters, 2)).toBe(false)
  })

  it('letters that the drawing writes under that floor are small only once they are seen under their own size', () => {
    expect(hangs(8, 0.9)).toBe(true)
    expect(hangs(8, 1)).toBe(false)
    expect(hangs(8, 1.3)).toBe(false)
  })

  it('a picture that is said no letters never hangs', () => {
    for (const pixels of [0.01, 0.5, 1, 4]) expect(hangs(0, pixels)).toBe(false)
  })
})
