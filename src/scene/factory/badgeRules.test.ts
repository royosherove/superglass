import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { rotateLocal } from '../../model/geometry'
import { DOT_OFFSET_PX, DOT_RADIUS_PX } from '../interaction/dots'
import { captionBlock, footprintSouth } from '../nodes/labelLayout'
import { hardenWash } from './badgePaint'
import {
  BADGE_APART,
  BADGE_UNDER,
  BADGE_UNDER_DOTS,
  BADGES_MOST,
  DOT_REACH,
  KEPT_ROWS,
  badgeBox,
  badgeClears,
  badgeSpot,
  badgesToDraw,
  clearOfDots,
  keptApart,
  liesOn,
  markBox,
  markSpot,
  pinUnder,
} from './badgeRules'
import type { BadgeAsk } from './badgeRules'
import type { Box } from './plateLayout'

/** A line 80 px wide and 18 tall whose top left corner is at (x, y). */
function line(id: string, x: number, y: number, depth = 100, kept = false): BadgeAsk {
  return { id, box: { x, y, width: 80, height: 18 }, depth, kept }
}

describe('where the line under a shape hangs', () => {
  it('hangs from the middle of the south edge of a shape whose name is on its face', () => {
    const box = createNode({ layerId: 'l', kind: 'box', label: 'Coding agent' })
    expect(captionBlock(box)).toBeNull()
    expect(badgeSpot(box)).toEqual({ x: 0, z: box.size.depth / 2 })
    // The same whether or not names lie flat: this name is never under the shape.
    expect(badgeSpot(box, false)).toEqual(badgeSpot(box))
  })

  it('hangs under the name where the name lies under the shape', () => {
    const person = createNode({ layerId: 'l', kind: 'person', label: 'Reviewer' })
    const name = captionBlock(person)!
    expect(name.depth).toBeGreaterThan(0)
    expect(badgeSpot(person)).toEqual({ x: 0, z: footprintSouth(person) + name.gap + name.depth })
    // A name of two lines pushes the line further down by one more line of the name.
    const long = { ...person, label: 'The reviewer of every pull request of the month' }
    expect(captionBlock(long)!.depth).toBeGreaterThan(name.depth)
    expect(badgeSpot(long).z - badgeSpot(person).z).toBeCloseTo(captionBlock(long)!.depth - name.depth, 6)
  })

  it('hangs from the shape itself while names stand up, and when the shape has no name', () => {
    const person = createNode({ layerId: 'l', kind: 'person', label: 'Reviewer' })
    expect(badgeSpot(person, false)).toEqual({ x: 0, z: footprintSouth(person) })
    expect(badgeSpot({ ...person, label: '' })).toEqual({ x: 0, z: footprintSouth(person) })
  })

  it('turns with a turned shape: the spot is in the shape’s own frame', () => {
    const person = createNode({ layerId: 'l', kind: 'person', label: 'Reviewer' })
    const spot = badgeSpot(person)
    const upright = rotateLocal(person, spot.x, spot.z)
    expect(upright.x).toBeCloseTo(0, 6)
    expect(upright.z).toBeCloseTo(spot.z, 6)
    // Turned a quarter: what was south of the shape is beside it, as far out as it was down.
    const turned = { ...person, rotation: 90 }
    expect(badgeSpot(turned)).toEqual(spot)
    const aside = rotateLocal(turned, spot.x, spot.z)
    expect(Math.abs(aside.x)).toBeCloseTo(spot.z, 6)
    expect(aside.z).toBeCloseTo(0, 6)
    // Half round: north of where the shape stands.
    const round = rotateLocal({ ...person, rotation: 180 }, spot.x, spot.z)
    expect(round.x).toBeCloseTo(0, 6)
    expect(round.z).toBeCloseTo(-spot.z, 6)
  })

  it('stands under every corner of the shape, and of the name where the name lies under it', () => {
    const person = createNode({ layerId: 'l', kind: 'person', label: 'Reviewer' })
    const name = captionBlock(person)!
    const east = person.size.width / 2
    const north = -person.size.depth / 2
    const south = footprintSouth(person)
    const end = south + name.gap + name.depth
    expect(badgeClears(person)).toEqual([
      { x: -east, z: north },
      { x: east, z: north },
      { x: east, z: south },
      { x: -east, z: south },
      { x: -name.width / 2, z: end },
      { x: name.width / 2, z: end },
    ])
    // The south of the name is level with the spot the line hangs from.
    expect(badgeClears(person)[5].z).toBe(badgeSpot(person).z)
    // With the name standing up over the shape, and for a name on the face, it is the shape alone that the line clears.
    expect(badgeClears(person, false)).toHaveLength(4)
    const box = createNode({ layerId: 'l', kind: 'box', label: 'Coding agent' })
    expect(badgeClears(box)).toEqual([
      { x: -box.size.width / 2, z: -box.size.depth / 2 },
      { x: box.size.width / 2, z: -box.size.depth / 2 },
      { x: box.size.width / 2, z: box.size.depth / 2 },
      { x: -box.size.width / 2, z: box.size.depth / 2 },
    ])
  })

  it('hangs as low as the lowest point of its shape and its name as they are seen', () => {
    // Seen from straight above the south of the name is level with the spot and the shape is over it: the pin is the spot.
    const above = [
      { x: 370, y: 240 },
      { x: 430, y: 240 },
      { x: 430, y: 280 },
      { x: 370, y: 280 },
      { x: 360, y: 300 },
      { x: 440, y: 300 },
    ]
    expect(pinUnder({ x: 400, y: 300 }, above)).toEqual({ x: 400, y: 300 })
    // In a turned view one end of the name is lower on screen: the line goes as low as that end, still under the spot.
    expect(pinUnder({ x: 400, y: 300 }, [{ x: 370, y: 288 }, { x: 430, y: 312 }])).toEqual({ x: 400, y: 312 })
    expect(pinUnder({ x: 400, y: 300 }, [{ x: 370, y: 312 }, { x: 430, y: 288 }])).toEqual({ x: 400, y: 312 })
    // The camera on the far side of the shape, or a shape turned half round: its north is the lowest, and the
    // line hangs under that, not on the name and the shape that are seen below the spot.
    const fromBehind = [
      { x: 430, y: 360 },
      { x: 370, y: 360 },
      { x: 370, y: 320 },
      { x: 430, y: 320 },
      { x: 440, y: 300 },
      { x: 360, y: 300 },
    ]
    expect(pinUnder({ x: 400, y: 300 }, fromBehind)).toEqual({ x: 400, y: 360 })
    // A point behind the camera is left out.
    expect(pinUnder({ x: 400, y: 300 }, [null, { x: 430, y: 291 }])).toEqual({ x: 400, y: 300 })
    expect(pinUnder({ x: 400, y: 300 }, [null, null])).toEqual({ x: 400, y: 300 })
    expect(pinUnder({ x: 400, y: 300 }, [])).toEqual({ x: 400, y: 300 })
  })

  it('clears a shape turned half round in the flat view: the line is under the shape, not on its name', () => {
    const person = { ...createNode({ layerId: 'l', kind: 'person', label: 'Reviewer' }), rotation: 180 }
    // Seen from straight above at one pixel a unit, the shape's middle at (400, 300): z is down the screen.
    const seen = (at: { x: number; z: number }): { x: number; y: number } => {
      const turned = rotateLocal(person, at.x, at.z)
      return { x: 400 + turned.x, y: 300 + turned.z }
    }
    const spot = seen(badgeSpot(person))
    // The name is over the shape now, and the spot over the name.
    expect(spot.y).toBeLessThan(300 - person.size.depth / 2)
    const pin = pinUnder(spot, badgeClears(person).map(seen))
    expect(pin.x).toBeCloseTo(400, 6)
    // Under the edge of the shape that is seen lowest: its own north.
    expect(pin.y).toBeCloseTo(300 + person.size.depth / 2, 6)
  })

  it('stands under the name where the name is: once the name of a lit shape lies 12 px further out at 78 per cent, the line hangs 12 px lower', () => {
    const person = createNode({ layerId: 'l', kind: 'person', label: 'Reviewers' })
    const name = captionBlock(person)!
    // The look's own numbers: at 78 per cent the name of a lit shape lies 12 px further from its shape.
    const zoom = 0.78
    const step = 12 / zoom
    const rest = badgeClears(person)
    const out = badgeClears(person, true, step)
    // The shape's corners are where they were; the name's two are the step further south.
    expect(out.slice(0, 4)).toEqual(rest.slice(0, 4))
    expect(out.slice(4)).toEqual([
      { x: -name.width / 2, z: rest[4].z + step },
      { x: name.width / 2, z: rest[5].z + step },
    ])
    // Seen from straight above, the shape's middle at (400, 300): z is down the screen.
    const seen = (at: { x: number; z: number }): { x: number; y: number } => ({ x: 400 + at.x * zoom, y: 300 + at.z * zoom })
    const spot = seen(badgeSpot(person))
    const pinAtRest = pinUnder(spot, rest.map(seen))
    const pin = pinUnder(spot, out.map(seen))
    expect(pinAtRest).toEqual(spot)
    expect(pin.x).toBe(spot.x)
    expect(pin.y - spot.y).toBeCloseTo(12, 9)
    // Its top is 6 px under the last row of the name, where the name lies now.
    expect(badgeBox(pin, { width: 96, height: 18 }).y).toBe(Math.round(300 + (rest[5].z + step) * zoom + BADGE_UNDER))
    // A name that stands up over its shape lies under nothing: the step moves no point.
    expect(badgeClears(person, false, step)).toEqual(badgeClears(person, false))
  })

  it('puts the mark on the north-east corner', () => {
    const box = createNode({ layerId: 'l', kind: 'box', label: 'CI pipeline' })
    expect(markSpot(box)).toEqual({ x: box.size.width / 2, z: -box.size.depth / 2 })
    const turned = rotateLocal({ ...box, rotation: 180 }, markSpot(box).x, markSpot(box).z)
    expect(turned.x).toBeCloseTo(-box.size.width / 2, 6)
    expect(turned.z).toBeCloseTo(box.size.depth / 2, 6)
  })

  it('stands just outside the corner where the chip of a diagram inside lies in it', () => {
    // Its lower left on the corner as it is seen, on whole pixels: nothing of it is over the shape's top.
    expect(markBox({ x: 200, y: 100 }, 14, true)).toEqual({ x: 200, y: 86, width: 14, height: 14 })
    expect(markBox({ x: 200.4, y: 99.7 }, 14, true)).toEqual({ x: 200, y: 86, width: 14, height: 14 })
    // A shape with no diagram inside keeps the mark's middle on its corner.
    expect(markBox({ x: 200, y: 100 }, 14, false)).toEqual(markBox({ x: 200, y: 100 }, 14))
  })

  it('hangs clear of the connection dots of a shape that shows them', () => {
    // Seen from straight above: the south dot's middle is 14 px under the south of the shape and its name, right
    // in the middle of a line whose top is 6 px under it.
    expect(DOT_REACH).toBe(DOT_RADIUS_PX + 1.75)
    expect(BADGE_UNDER_DOTS).toBe(21)
    const box = badgeBox({ x: 400, y: 300 }, { width: 80, height: 18 })
    const south = { x: 400, y: 300 + DOT_OFFSET_PX }
    const north = { x: 400, y: 180 }
    const east = { x: 470, y: 240 }
    const west = { x: 330, y: 240 }
    const clear = clearOfDots(box, [north, east, south, west])
    expect(clear).toEqual({ x: 360, y: 300 + BADGE_UNDER_DOTS, width: 80, height: 18 })
    // The dot and the ring round it end where the line begins.
    expect(south.y + DOT_REACH).toBeLessThanOrEqual(clear.y)
    // No dot on it: it stays 6 px under, the very box it was.
    expect(clearOfDots(box, [north, east, west])).toBe(box)
    expect(clearOfDots(box, [])).toBe(box)
    // A dot beside the line, and one that only touches its box, move nothing.
    expect(clearOfDots(box, [{ x: 360 - DOT_REACH, y: 314 }])).toBe(box)
    expect(clearOfDots(box, [{ x: 400, y: 306 - DOT_REACH }])).toBe(box)
    // A dot that is not seen is left out.
    expect(clearOfDots(box, [null, south, null])).toEqual(clear)
    // Two dots one under the other (a turned view): under both, whichever was given first.
    const lower = { x: 410, y: 330 }
    expect(clearOfDots(box, [lower, south]).y).toBe(Math.ceil(330 + DOT_REACH))
    expect(clearOfDots(box, [south, lower]).y).toBe(Math.ceil(330 + DOT_REACH))
    // No room under the dot (a bar of the interface stands there): beside it, to its right, on the row it was on.
    const beside = clearOfDots(box, [north, east, south, west], DOT_REACH, true)
    expect(beside).toEqual({ x: Math.ceil(400 + DOT_REACH), y: 306, width: 80, height: 18 })
    expect(south.x + DOT_REACH).toBeLessThanOrEqual(beside.x)
    expect(clearOfDots(box, [north, east, west], DOT_REACH, true)).toBe(box)
    // A dot between pixels: the line stays on whole pixels, under the ring and less than a pixel from it.
    const between = clearOfDots(box, [{ x: 400.4, y: 314.6 }])
    expect(Number.isInteger(between.y)).toBe(true)
    expect(between.y).toBeGreaterThanOrEqual(314.6 + DOT_REACH)
    expect(between.y - (314.6 + DOT_REACH)).toBeLessThan(1)
  })

  it('stands centred under where its pin is seen, six pixels below it', () => {
    expect(BADGE_UNDER).toBe(6)
    expect(badgeBox({ x: 400, y: 300 }, { width: 90, height: 18 })).toEqual({ x: 355, y: 306, width: 90, height: 18 })
  })

  it('hangs six pixels under a readable name that stands under its shape: picture, name, line', () => {
    // What `StationBadges` hands `pinUnder` beside the corners of the shape and of its small name: the two lower
    // corners of the readable name's box, in pixels of the stage (`readableNameBox` of the scene's names).
    const name: Box = { x: 352, y: 304, width: 96, height: 14 }
    const lower = [
      { x: name.x, y: name.y + name.height },
      { x: name.x + name.width, y: name.y + name.height },
    ]
    const spot = { x: 400, y: 300 }
    const corners = [{ x: 370, y: 296 }, { x: 430, y: 300 }]
    const pin = pinUnder(spot, [...corners, ...lower])
    // Under the spot still, and as low as the name's lower edge.
    expect(pin).toEqual({ x: 400, y: 318 })
    const line = badgeBox(pin, { width: 80, height: 18 })
    expect(line).toEqual({ x: 360, y: name.y + name.height + BADGE_UNDER, width: 80, height: 18 })
    expect(liesOn(line, name)).toBe(false)
    // A readable name that stands higher than the shape's own corners changes nothing: the line hangs as it did.
    const beside: Box = { x: 452, y: 270, width: 96, height: 14 }
    expect(pinUnder(spot, [...corners, { x: beside.x, y: beside.y + beside.height }, { x: beside.x + beside.width, y: beside.y + beside.height }])).toEqual(pinUnder(spot, corners))
  })

  it('stands on whole pixels, never more than half a pixel from where it would', () => {
    // An odd width under a pin between pixels: the box starts on a pixel, and so do its words.
    expect(badgeBox({ x: 400.4, y: 300.6 }, { width: 69, height: 18 })).toEqual({ x: 366, y: 307, width: 69, height: 18 })
    expect(badgeBox({ x: 271.13, y: 164.75 }, { width: 62, height: 18 })).toEqual({ x: 240, y: 171, width: 62, height: 18 })
    for (const x of [100, 100.25, 100.5, 100.75]) {
      const box = badgeBox({ x, y: 50.3 }, { width: 77, height: 23 })
      expect(Number.isInteger(box.x) && Number.isInteger(box.y)).toBe(true)
      expect(Math.abs(box.x + 77 / 2 - x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(box.y - (50.3 + BADGE_UNDER))).toBeLessThanOrEqual(0.5)
    }
    // A mark: its middle on the corner, to the pixel.
    expect(markBox({ x: 200, y: 100 }, 14)).toEqual({ x: 193, y: 93, width: 14, height: 14 })
    expect(markBox({ x: 200.4, y: 99.7 }, 14)).toEqual({ x: 193, y: 93, width: 14, height: 14 })
    expect(markBox({ x: 200.6, y: 100.5 }, 14)).toEqual({ x: 194, y: 94, width: 14, height: 14 })
  })
})

describe('which lines are drawn', () => {
  it('draws every line that lies on nothing', () => {
    const drawn = badgesToDraw([line('a', 0, 0), line('b', 100, 0), line('c', 0, 40)], [])
    expect([...drawn].sort()).toEqual(['a', 'b', 'c'])
    expect(badgesToDraw([], []).size).toBe(0)
  })

  it('always draws a kept line: on a taken box, on another kept line, and under a nearer line', () => {
    const caption: Box = { x: 0, y: 0, width: 400, height: 60 }
    const drawn = badgesToDraw([line('near', 10, 10, 50), line('kept', 20, 14, 900, true), line('kept too', 30, 18, 950, true)], [caption])
    expect(drawn.has('kept')).toBe(true)
    expect(drawn.has('kept too')).toBe(true)
    // The one that is not kept lies on the caption, and on a kept line: it goes, nearer though it is.
    expect(drawn.has('near')).toBe(false)
  })

  it('takes out a line that lies on a taken box, and leaves the one beside it', () => {
    const plate: Box = { x: 100, y: 100, width: 240, height: 50 }
    const drawn = badgesToDraw([line('on the plate', 300, 140), line('beside it', 345, 140), line('far from it', 600, 400)], [plate])
    expect(drawn.has('on the plate')).toBe(false)
    expect(drawn.has('beside it')).toBe(true)
    expect(drawn.has('far from it')).toBe(true)
  })

  it('takes out a line that lies on a kept line', () => {
    const drawn = badgesToDraw([line('selected', 0, 0, 500, true), line('neighbour', 60, 6, 100)], [])
    expect([...drawn]).toEqual(['selected'])
  })

  it('of two that lie on each other draws the nearer, whichever was given first', () => {
    expect([...badgesToDraw([line('far', 0, 0, 900), line('near', 40, 4, 200)], [])]).toEqual(['near'])
    expect([...badgesToDraw([line('near', 40, 4, 200), line('far', 0, 0, 900)], [])]).toEqual(['near'])
    // At the same distance (the flat view): the one given first stays.
    expect([...badgesToDraw([line('first', 0, 0, 300), line('second', 40, 4, 300)], [])]).toEqual(['first'])
  })

  it('keeps a line whose only neighbour gave way to a nearer one', () => {
    // a and c do not touch; b lies on both. The nearest stays, b goes, and c then lies on nothing that is drawn.
    const drawn = badgesToDraw([line('a', 0, 0, 100), line('b', 70, 0, 200), line('c', 140, 0, 300)], [])
    expect([...drawn].sort()).toEqual(['a', 'c'])
  })

  it('draws two lines that touch, and takes out the farther of two whose boxes overlap', () => {
    const a = line('a', 0, 0)
    // Side by side with nothing between them, and one right under the other: both stand.
    expect([...badgesToDraw([a, line('b', 80, 0, 200)], [])].sort()).toEqual(['a', 'b'])
    expect([...badgesToDraw([a, line('b', 30, 18, 200)], [])].sort()).toEqual(['a', 'b'])
    // A pixel into each other: the farther goes.
    expect([...badgesToDraw([a, line('b', 79, 0, 200)], [])]).toEqual(['a'])
    expect([...badgesToDraw([a, line('b', 30, 17, 200)], [])]).toEqual(['a'])
    // The same toward a kept line: beside it stays, on it goes.
    expect([...badgesToDraw([line('kept', 0, 0, 500, true), line('beside', 80, 0, 100)], [])].sort()).toEqual(['beside', 'kept'])
    expect([...badgesToDraw([line('kept', 0, 0, 500, true), line('on it', 79, 0, 100)], [])]).toEqual(['kept'])
  })

  it('lets two lines of numbers meet by the empty rim of their washes, and no further', () => {
    const rimmed = (id: string, x: number, y: number, depth: number, rim = 3): BadgeAsk => ({ ...line(id, x, y, depth), rim })
    // The reference as it opens: the boxes overlap 4 px sideways and 3 px up and down, the words of neither are covered.
    expect([...badgesToDraw([rimmed('Month-end', 0, 0, 900), rimmed('Mail stream', 76, 15, 800)], [])].sort()).toEqual(['Mail stream', 'Month-end'])
    // Deep into each other one way and by the rim the other: still two lines, one right under the other.
    expect([...badgesToDraw([rimmed('a', 0, 0, 900), rimmed('b', 20, 15, 800)], [])].sort()).toEqual(['a', 'b'])
    // More than the rim both ways: words would be covered, and the farther goes.
    expect([...badgesToDraw([rimmed('far', 0, 0, 900), rimmed('near', 76, 14, 800)], [])]).toEqual(['near'])
    // A chip is its whole box: it meets nothing by a rim, a line of numbers included.
    expect([...badgesToDraw([line('chip', 0, 0, 900), rimmed('numbers', 76, 15, 800)], [])]).toEqual(['numbers'])
    expect([...badgesToDraw([line('far chip', 0, 0, 900), line('near chip', 76, 15, 800)], [])]).toEqual(['near chip'])
    // The same toward a kept line.
    expect([...badgesToDraw([{ ...rimmed('kept', 0, 0, 900), kept: true }, rimmed('beside', 76, 15, 800)], [])].sort()).toEqual(['beside', 'kept'])
    expect([...badgesToDraw([{ ...rimmed('kept', 0, 0, 900), kept: true }, rimmed('on it', 70, 10, 800)], [])]).toEqual(['kept'])
    // Toward another text of the run a rim counts for nothing: two pixels clear, as ever.
    expect(badgesToDraw([rimmed('a', 0, 0, 100)], [{ x: 81, y: 0, width: 240, height: 50 }]).size).toBe(0)
  })

  it('hangs the farther of two kept lines under the nearer where it would cover its words', () => {
    const kept = (id: string, x: number, y: number, depth: number): BadgeAsk => ({ ...line(id, x, y, depth, true), rim: 3 })
    // Story's fourth step on the reference, flat: both shapes are lit, their lines overlap 24 px on one row.
    const moved = keptApart([kept('Wait for documents', 335, 238, 500), kept('Classify documents', 387, 238, 500)])
    expect([...moved.keys()]).toEqual(['Classify documents'])
    expect(moved.get('Classify documents')).toEqual({ x: 387, y: 256, width: 80, height: 18 })
    // The nearer keeps its place, whichever was given first.
    expect([...keptApart([kept('far', 0, 0, 900), kept('near', 40, 0, 200)]).keys()]).toEqual(['far'])
    expect([...keptApart([kept('near', 40, 0, 200), kept('far', 0, 0, 900)]).keys()]).toEqual(['far'])
    // At the same distance to the last bits (one layer of the flat view): the earlier keeps its place.
    expect([...keptApart([kept('first', 0, 0, 300.0000001), kept('second', 40, 0, 300)]).keys()]).toEqual(['second'])
    // Lines that are not kept are none of its business, nor kept ones that only meet by their rims.
    expect(keptApart([line('a', 0, 0), line('b', 40, 0)]).size).toBe(0)
    expect(keptApart([kept('a', 0, 0, 100), line('b', 40, 0, 50)]).size).toBe(0)
    expect(keptApart([kept('a', 0, 0, 100), kept('b', 77, 15, 200)]).size).toBe(0)
    // Three on one row: the second hangs under the first, the third under the second.
    const three = keptApart([kept('a', 0, 0, 100), kept('b', 40, 0, 200), kept('c', 60, 0, 300)])
    expect(three.get('b')?.y).toBe(18)
    expect(three.get('c')?.y).toBe(36)
    expect(three.has('a')).toBe(false)
    // No free row within three lines: it stays where it was, and is still drawn.
    expect(KEPT_ROWS).toBe(3)
    const stack = [kept('r0', 0, 0, 100), kept('r1', 0, 18, 110), kept('r2', 0, 36, 120), kept('r3', 0, 54, 130), kept('last', 10, 0, 900)]
    expect(keptApart(stack).size).toBe(0)
    expect(badgesToDraw(stack, []).has('last')).toBe(true)
    // A line that is not kept gives way to a kept one where that one stands now.
    const pair = [kept('near', 0, 0, 100), kept('far', 40, 0, 200), { ...line('under', 40, 20, 50), rim: 3 }]
    for (const ask of pair) ask.box = keptApart(pair).get(ask.id) ?? ask.box
    expect([...badgesToDraw(pair, [])].sort()).toEqual(['far', 'near'])
  })

  it('keeps a line two pixels clear of the caption, a plate and the legend plate', () => {
    const a = line('a', 0, 0)
    expect(liesOn(a.box, { x: 80 + BADGE_APART - 1, y: 0, width: 80, height: 18 }, BADGE_APART)).toBe(true)
    expect(liesOn(a.box, { x: 80 + BADGE_APART, y: 0, width: 80, height: 18 }, BADGE_APART)).toBe(false)
    expect(liesOn(a.box, { x: 80, y: 0, width: 80, height: 18 })).toBe(false)
    const plate: Box = { x: 80, y: 0, width: 240, height: 50 }
    // It touches the plate, then is a pixel from it: it goes. Two pixels from it: it stays.
    expect(badgesToDraw([a], [plate]).size).toBe(0)
    expect(badgesToDraw([a], [{ ...plate, x: 81 }]).size).toBe(0)
    expect([...badgesToDraw([a], [{ ...plate, x: 82 }])]).toEqual(['a'])
  })

  it('draws sixty of sixty-one, leaving out the farthest', () => {
    expect(BADGES_MOST).toBe(60)
    const many: BadgeAsk[] = []
    // A grid of lines that touch nothing; the fortieth given is the farthest from the camera.
    for (let i = 0; i < 61; i++) many.push(line(`s${i}`, (i % 10) * 100, Math.floor(i / 10) * 30, i === 40 ? 5000 : 100 + i))
    const drawn = badgesToDraw(many, [])
    expect(drawn.size).toBe(60)
    expect(drawn.has('s40')).toBe(false)
    expect(badgesToDraw(many.slice(0, 60), []).size).toBe(60)
    expect(badgesToDraw(many, [], 12).size).toBe(12)
  })

  it('counts the kept lines among the sixty, and never drops one of them', () => {
    const many: BadgeAsk[] = []
    for (let i = 0; i < 61; i++) many.push(line(`s${i}`, (i % 10) * 100, Math.floor(i / 10) * 30, 100 + i, i >= 58))
    const drawn = badgesToDraw(many, [])
    expect(drawn.size).toBe(60)
    // The three kept ones are the farthest of all and stay; the farthest that is not kept goes.
    expect(['s58', 's59', 's60'].every((id) => drawn.has(id))).toBe(true)
    expect(drawn.has('s57')).toBe(false)
    // More kept than the stage carries: every one of them is drawn, and nothing else.
    const allKept = many.map((ask) => ({ ...ask, kept: true }))
    expect(badgesToDraw(allKept, [], 10).size).toBe(61)
    expect(badgesToDraw([...allKept, line('one more', 0, 400)], [], 10).has('one more')).toBe(false)
  })
})

describe('the wash round the words of a line', () => {
  it('is solid or nothing: no pixel in between for the graphics card to darken', () => {
    const pixels = new Uint8ClampedArray([15, 36, 64, 255, 10, 20, 30, 128, 10, 20, 30, 127, 0, 0, 0, 0])
    hardenWash(pixels, { r: 243, g: 245, b: 249 })
    expect([...pixels]).toEqual([243, 245, 249, 255, 243, 245, 249, 255, 0, 0, 0, 0, 0, 0, 0, 0])
  })
})
