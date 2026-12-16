import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument, ID } from '../../../model/types'
import { nameRoom } from '../../nodes/labelLayout'
import { FIT_PADDING, FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MIN_SCALE } from '../constants'
import { distanceForScale, orbitOffset, viewBasis, viewProjector } from '../math'
import type { Framing, Placement, StagePart } from '../math'
import { inSight, largestScale, leastMove, leastMoveForArrivals, leastMoveInto, roomToKeepIn, sameEye, scaleOnGround, shapesToKeep, takenCorners } from './keep'
import type { Keeping } from './keep'

const VIEWPORT = { width: 1000, height: 800 }
/** The stage less a strip of 56 px at the top and at the foot. */
const ROOM: StagePart = { x: 0, y: 56, width: 1000, height: 688 }
/** The view buttons' corner of the 3D view: 276 x 100 px at the foot, on the right. */
const CORNER: StagePart = { x: 724, y: 700, width: 276, height: 100 }
/** The legend's corner on this stage, as its title's line makes it: 178 px from the left edge, from 104 px above the foot down. */
const LEGEND: StagePart = { x: 0, y: 696, width: 178, height: 104 }
/** The view cube's corner of the 3D view: 120 x 120 px at the top, on the right. */
const CUBE: StagePart = { x: 880, y: 0, width: 120, height: 120 }

/** How far inside the room's edge the reveal's slide through a lens may leave a shape, in pixels. */
const SLIDE_SHORT = 40

/** Boxes 100 wide, 60 deep and 20 tall on the ground, their names on their faces. */
function docWith(nodes: Array<{ id: string; x: number; z: number; kind?: 'person' }>): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  for (const { id, x, z, kind } of nodes) {
    doc.nodes[id] = createNode({ id, layerId: 'base', kind: kind ?? 'box', x, z, size: kind ? undefined : { width: 100, depth: 60, height: 20 } })
  }
  return doc
}

/** Straight down, north up: a point (x, z) is drawn `scale` pixels a unit from the middle of the stage. */
function flat(x: number, z: number, scale = 1): Placement {
  return { target: new THREE.Vector3(x, 0, z), azimuth: 0, polar: 0, scale }
}

/** The 3D view as it opens: over the south-east corner, looking north-west. */
function tilted(x: number, z: number, scale = 1): Placement {
  return { target: new THREE.Vector3(x, 0, z), azimuth: ISO_AZIMUTH, polar: ISO_POLAR, scale }
}

function ask(doc: ArchDocument, ids: readonly ID[], view: Placement, more: Partial<Keeping> = {}): Keeping {
  return { doc, ids, view, viewport: VIEWPORT, tanHalf: null, room: ROOM, takenCorners: [], ...more }
}

/** Where a view draws a shape of the fixture, its name under it included, as a box of the stage. */
function drawn(doc: ArchDocument, id: ID, view: Placement, tanHalf: number | null) {
  const node = doc.nodes[id]
  const project = viewProjector(view, VIEWPORT, tanHalf)
  const name = nameRoom(node)
  const south = name ? name.bottom : node.size.depth / 2
  const half = Math.max(node.size.width / 2, name?.halfWidth ?? 0)
  const xs: number[] = []
  const ys: number[] = []
  for (const dx of [-half, half]) {
    for (const dz of [-node.size.depth / 2, south]) {
      for (const y of [0, node.size.height]) {
        const at = project(new THREE.Vector3(node.position.x + dx, y, node.position.z + dz))
        if (!at) throw new Error('behind the lens')
        xs.push(at.x)
        ys.push(at.y)
      }
    }
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

/** The view a framing gives: the angle is kept. */
function after(view: Placement, framing: Framing | null): Placement {
  if (!framing) throw new Error('a move was expected')
  return { ...view, target: framing.target, scale: framing.scale }
}

/** How high the eye of a lens stands over the ground. */
function eyeHeight(view: Placement): number {
  return orbitOffset(view.azimuth, view.polar).multiplyScalar(distanceForScale(view.scale, VIEWPORT.height, FULL_TAN)).add(view.target).y
}

describe('the room shapes are kept in', () => {
  const stage = { width: 932, height: 614 }
  /** What a fit of everything leaves free at each side of a room: 6 % of what it frames. */
  const air = (width: number) => (width - width / (1 + 2 * FIT_PADDING.content)) / 2

  it('is the stage less the bars’ strip at the top and the foot, and less the air a fit leaves at the sides', () => {
    const room = roomToKeepIn(stage, null, 56)
    expect(room.y).toBe(56)
    expect(room.height).toBe(502)
    expect(room.x).toBeCloseTo(air(932), 9)
    expect(room.width).toBeCloseTo(932 / 1.12, 9)
    // 49.9 px a side: a shape never ends on the stage's very edge
    expect(room.x).toBeCloseTo(49.93, 2)
  })

  it('is the free part beside a view’s card, with the same air kept from the card as from the stage’s edge', () => {
    const room = roomToKeepIn(stage, { x: 352, y: 0, width: 580, height: 564 }, 56)
    expect(room.x).toBeCloseTo(352 + air(580), 9)
    expect(room.width).toBeCloseTo(580 / 1.12, 9)
    expect([room.y, room.height]).toEqual([56, 502])
  })

  it('keeps no strip at the top and the foot with the interface hidden, where no bar floats', () => {
    const room = roomToKeepIn(stage, null, 0)
    expect([room.y, room.height]).toEqual([0, 614])
  })
})

describe('which shapes are kept in view', () => {
  it('keeps every shape on the stage while the framing is the automatic one, the named ones first', () => {
    expect(shapesToKeep(['c'], ['a', 'b', 'c'], true)).toEqual(['c', 'a', 'b'])
  })

  it('keeps the shapes named and no other for a camera a person placed', () => {
    expect(shapesToKeep(['c', 'a'], ['a', 'b', 'c'], false)).toEqual(['c', 'a'])
  })

  it('leaves out a shape that is not on the stage, and names none twice', () => {
    expect(shapesToKeep(['gone', 'b', 'b'], ['a', 'b'], false)).toEqual(['b'])
    expect(shapesToKeep(['gone'], ['a', 'b'], true)).toEqual(['a', 'b'])
  })
})

describe('the least move that keeps shapes in view, without a lens', () => {
  const doc = docWith([
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 700, z: 0 },
    { id: 'far', x: 2000, z: 0 },
  ])

  it('moves nothing where the view holds them already', () => {
    expect(leastMove(ask(doc, ['a'], flat(0, 0)))).toBeNull()
  })

  it('pans at the zoom in hand until the far edge is on the room’s edge', () => {
    const view = flat(0, 0)
    const to = after(view, leastMove(ask(doc, ['b'], view)))
    expect(to.scale).toBe(1)
    expect(drawn(doc, 'b', to, null).right).toBeCloseTo(1000, 6)
    // no further than it must: nothing moved down the stage
    expect(to.target.z).toBe(0)
  })

  it('pans up the stage for a shape under the bars’ strip, and no further than the strip', () => {
    const low = docWith([{ id: 'low', x: 0, z: 380 }])
    const view = flat(0, 0)
    const to = after(view, leastMove(ask(low, ['low'], view)))
    expect(drawn(low, 'low', to, null).bottom).toBeCloseTo(744, 6)
    expect(to.target.x).toBe(0)
  })

  it('counts the name under a shape: it is where the text field opens', () => {
    const named = docWith([{ id: 'p', x: 0, z: 0, kind: 'person' }])
    const room = nameRoom(named.nodes.p)
    if (!room) throw new Error('a person has its name underneath')
    // The person stands just above the strip at the foot, and its name reaches into it.
    const view = flat(0, named.nodes.p.size.depth / 2 - 344 + 2)
    expect(drawn(named, 'p', view, null).bottom).toBeGreaterThan(744)
    const to = after(view, leastMove(ask(named, ['p'], view)))
    expect(drawn(named, 'p', to, null).bottom).toBeCloseTo(744, 6)
  })

  it('backs off just far enough where the room cannot hold them at that zoom, and fills the room one way', () => {
    const view = flat(0, 0)
    const to = after(view, leastMove(ask(doc, ['far', 'a'], view)))
    // from the west edge of `a` to the east edge of `far` is 2100 units, in a room 1000 px wide
    expect(to.scale).toBeGreaterThan(1000 / 2100 - 1e-6)
    expect(to.scale).toBeLessThan(1000.03 / 2100)
    expect(drawn(doc, 'a', to, null).left).toBeGreaterThan(-0.02)
    expect(drawn(doc, 'far', to, null).right).toBeLessThan(1000.02)
    // the other way nothing had to move: both stand in the middle of the room, down the stage, as they did
    expect(drawn(doc, 'a', to, null).top).toBeGreaterThan(56)
    expect(drawn(doc, 'a', to, null).bottom).toBeLessThan(744)
  })

  it('never closes in: a view that is further off than it need be stays there', () => {
    const view = flat(5000, 0, 0.25)
    const to = after(view, leastMove(ask(doc, ['a', 'b'], view)))
    expect(to.scale).toBe(0.25)
  })

  it('holds the earlier shape where even the smallest scale cannot hold them all', () => {
    const wide = docWith([
      { id: 'new', x: 0, z: 0 },
      { id: 'beside', x: 60000, z: 0 },
    ])
    expect(60100 * MIN_SCALE).toBeGreaterThan(ROOM.width + 2)
    const view = flat(30000, 0)
    const to = after(view, leastMove(ask(wide, ['new', 'beside'], view)))
    expect(to.scale).toBe(1)
    expect(drawn(wide, 'new', to, null).left).toBeCloseTo(0, 6)
    expect(drawn(wide, 'beside', to, null).left).toBeGreaterThan(1000)
  })

  it('leaves out a shape the document does not have', () => {
    expect(leastMove(ask(doc, ['gone'], flat(0, 0)))).toBeNull()
    expect(leastMove(ask(doc, ['gone', 'a'], flat(0, 0)))).toBeNull()
  })
})

describe('the least move through a lens', () => {
  const doc = docWith([
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 900, z: 0 },
    { id: 'far', x: 4000, z: 0 },
  ])
  const lens = { tanHalf: FULL_TAN }

  it('moves nothing where the view holds them already', () => {
    expect(leastMove(ask(doc, ['a'], tilted(0, 0), lens))).toBeNull()
  })

  it('slides over the ground: the camera keeps its height, its distance and its angle', () => {
    const view = tilted(0, 0)
    const to = after(view, leastMove(ask(doc, ['b'], view, lens)))
    expect(to.scale).toBe(1)
    expect(to.target.y).toBe(0)
    expect(eyeHeight(to)).toBeCloseTo(eyeHeight(view), 9)
    const box = drawn(doc, 'b', to, FULL_TAN)
    expect(box.left).toBeGreaterThan(-1)
    expect(box.right).toBeLessThan(1001)
    expect(box.top).toBeGreaterThan(55)
    expect(box.bottom).toBeLessThan(745)
    // and hardly further than it must: an edge of the shape is at an edge of the room (the reveal's slide may end
    // a few pixels inside it, where the shape is drawn smaller for being further off)
    const fromEdge = Math.min(...[box.right - 1000, box.left, box.top - 56, box.bottom - 744].map(Math.abs))
    expect(fromEdge).toBeLessThan(SLIDE_SHORT)
  })

  it('backs off just far enough where the room cannot hold them at that zoom, and never turns', () => {
    const view = tilted(0, 0)
    const to = after(view, leastMove(ask(doc, ['far', 'a'], view, lens)))
    expect(to.scale).toBeLessThan(1)
    expect(eyeHeight(to)).toBeGreaterThan(eyeHeight(view))
    for (const id of ['a', 'far']) {
      const box = drawn(doc, id, to, FULL_TAN)
      expect(box.left).toBeGreaterThan(-1.5)
      expect(box.right).toBeLessThan(1001.5)
      expect(box.top).toBeGreaterThan(54.5)
      expect(box.bottom).toBeLessThan(745.5)
    }
    // just far enough: a hair closer and the room no longer holds them, whatever the slide
    const closer = { ...to, scale: to.scale * 1.02 }
    const again = after(closer, leastMove(ask(doc, ['far', 'a'], closer, lens)))
    expect(again.scale).toBeLessThan(closer.scale)
    expect(Math.abs(again.scale / to.scale - 1)).toBeLessThan(0.02)
  })
})

describe('the view buttons’ corner of the 3D view', () => {
  const doc = docWith([{ id: 'a', x: 0, z: 0 }])
  const spatial = { takenCorners: [CORNER] }
  /** A view from straight above that draws the shape with its far corner inside the buttons’ corner. */
  const inCorner = flat(-400, -310)

  it('is not in the room: a shape that stands in it is moved out by the shorter way, at the same zoom', () => {
    const before = drawn(doc, 'a', inCorner, null)
    expect(before.right).toBeGreaterThan(CORNER.x)
    expect(before.bottom).toBeGreaterThan(CORNER.y)
    const to = after(inCorner, leastMove(ask(doc, ['a'], inCorner, spatial)))
    expect(to.scale).toBe(1)
    const box = drawn(doc, 'a', to, null)
    expect(box.bottom).toBeCloseTo(CORNER.y, 6)
    expect(box.right).toBeCloseTo(before.right, 6)
  })

  it('moves it sideways where that is the shorter way', () => {
    // 6 px into the corner from its side, 40 px into it from above
    const view = flat(-180, -310)
    const to = after(view, leastMove(ask(doc, ['a'], view, spatial)))
    const box = drawn(doc, 'a', to, null)
    expect(box.right).toBeCloseTo(CORNER.x, 6)
    expect(box.bottom).toBeCloseTo(740, 6)
  })

  it('counts for nothing in the flat view, where no buttons stand there', () => {
    expect(leastMove(ask(doc, ['a'], inCorner))).toBeNull()
  })

  it('leaves a shape alone that stands beside it or above it', () => {
    expect(leastMove(ask(doc, ['a'], flat(-170, -310), spatial))).toBeNull()
    expect(leastMove(ask(doc, ['a'], flat(-400, -200), spatial))).toBeNull()
  })
})

describe('the legend’s corner at the foot of the stage, for a view a person placed', () => {
  const doc = docWith([{ id: 'a', x: 0, z: 0 }])
  const placed = { takenCorners: [LEGEND] }
  /** A view from straight above that draws the shape low on the left: 128 px into the legend’s corner from its side, 44 px into it from above. */
  const inCorner = flat(400, -310)

  it('is not in the room: a shape that stands in it is moved out by the shorter way, at the same zoom', () => {
    const before = drawn(doc, 'a', inCorner, null)
    expect([before.left, before.bottom]).toEqual([50, 740])
    const to = after(inCorner, leastMove(ask(doc, ['a'], inCorner, placed)))
    expect(to.scale).toBe(1)
    const box = drawn(doc, 'a', to, null)
    expect(box.bottom).toBeCloseTo(LEGEND.y, 6)
    expect(box.left).toBeCloseTo(before.left, 6)
  })

  it('moves it sideways where that is the shorter way', () => {
    // 6 px into the corner from its side, 40 px into it from above
    const view = flat(278, -306)
    const to = after(view, leastMove(ask(doc, ['a'], view, placed)))
    const box = drawn(doc, 'a', to, null)
    expect(box.left).toBeCloseTo(LEGEND.x + LEGEND.width, 6)
    expect(box.bottom).toBeCloseTo(736, 6)
  })

  it('leaves a shape alone that stands beside it or above it', () => {
    expect(leastMove(ask(doc, ['a'], flat(272, -310), placed))).toBeNull()
    expect(leastMove(ask(doc, ['a'], flat(400, -266), placed))).toBeNull()
  })

  it('counts for nothing where the caller gives none: the automatic framing, whose fit gives the legend no room', () => {
    expect(leastMove(ask(doc, ['a'], inCorner))).toBeNull()
  })

  it('through a lens the shape is slid out of it: the camera keeps its height, its distance and its angle', () => {
    // drawn from 92 to 246 px across and down to 724 px: 28 px into the corner from above, 86 px from its side
    const view = tilted(0, -440)
    const before = drawn(doc, 'a', view, FULL_TAN)
    expect(before.left).toBeLessThan(LEGEND.x + LEGEND.width)
    expect(before.bottom).toBeGreaterThan(LEGEND.y)
    expect(before.bottom).toBeLessThan(744)
    const to = after(view, leastMove(ask(doc, ['a'], view, { tanHalf: FULL_TAN, ...placed })))
    expect(to.scale).toBe(1)
    expect(to.target.y).toBe(0)
    expect(eyeHeight(to)).toBeCloseTo(eyeHeight(view), 9)
    // out by the shorter way, up the stage, and hardly further than it must (the reveal's slide may end a few pixels inside the edge it aims at)
    const box = drawn(doc, 'a', to, FULL_TAN)
    expect(box.bottom).toBeLessThan(LEGEND.y + 1)
    expect(box.bottom).toBeGreaterThan(LEGEND.y - SLIDE_SHORT)
  })
})

describe('the view cube’s corner at the top of the stage, for a view a person placed', () => {
  const doc = docWith([{ id: 'a', x: 0, z: 0 }])
  const placed = { takenCorners: [CUBE] }
  /** A view from straight above that draws the shape high on the right: 90 px into the cube’s corner from its side, 50 px into it from below. */
  const inCorner = flat(-420, 300)

  it('is not in the room: a shape that stands in it is moved out by the shorter way, at the same zoom', () => {
    const before = drawn(doc, 'a', inCorner, null)
    expect([before.right, before.top]).toEqual([970, 70])
    const to = after(inCorner, leastMove(ask(doc, ['a'], inCorner, placed)))
    expect(to.scale).toBe(1)
    const box = drawn(doc, 'a', to, null)
    expect(box.top).toBeCloseTo(CUBE.y + CUBE.height, 6)
    expect(box.right).toBeCloseTo(before.right, 6)
  })

  it('moves it sideways where that is the shorter way', () => {
    // 6 px into the corner from its side, 40 px into it from below
    const view = flat(-336, 290)
    const to = after(view, leastMove(ask(doc, ['a'], view, placed)))
    const box = drawn(doc, 'a', to, null)
    expect(box.right).toBeCloseTo(CUBE.x, 6)
    expect(box.top).toBeCloseTo(80, 6)
  })

  it('leaves a shape alone that stands beside it or below it, however far below: it is a corner and no column', () => {
    expect(leastMove(ask(doc, ['a'], flat(-330, 300), placed))).toBeNull()
    expect(leastMove(ask(doc, ['a'], flat(-420, 250), placed))).toBeNull()
    expect(leastMove(ask(doc, ['a'], flat(-420, -310), placed))).toBeNull()
  })

  it('counts for nothing where the caller gives none: the automatic framing, whose fit gives the cube no room', () => {
    expect(leastMove(ask(doc, ['a'], inCorner))).toBeNull()
  })

  it('through a lens the shape is slid out of it: the camera keeps its height, its distance and its angle', () => {
    // drawn from 906 to 992 px across and from 103 px down: 112 px into the corner from its side, 17 px into it from below
    const view = tilted(-140, 920)
    const before = drawn(doc, 'a', view, FULL_TAN)
    expect(before.right).toBeGreaterThan(CUBE.x)
    expect(before.top).toBeLessThan(CUBE.y + CUBE.height)
    expect(before.top).toBeGreaterThan(ROOM.y)
    const to = after(view, leastMove(ask(doc, ['a'], view, { tanHalf: FULL_TAN, ...placed })))
    expect(to.scale).toBe(1)
    expect(to.target.y).toBe(0)
    expect(eyeHeight(to)).toBeCloseTo(eyeHeight(view), 9)
    // out by the shorter way, down the stage, and hardly further than it must (the reveal's slide may end a few pixels inside the edge it aims at)
    const box = drawn(doc, 'a', to, FULL_TAN)
    expect(box.top).toBeGreaterThan(CUBE.y + CUBE.height - 1)
    expect(box.top).toBeLessThan(CUBE.y + CUBE.height + SLIDE_SHORT)
  })
})

describe('the corners of the stage that shapes are kept out of', () => {
  it('are the view buttons’ where they stand, 276 x 100 px at the foot on the right', () => {
    expect(takenCorners(VIEWPORT, true, [])).toEqual([CORNER])
    expect(takenCorners(VIEWPORT, false, [])).toEqual([])
  })

  it('and the ones the caller gives, the legend’s at the foot and the view cube’s at the top: one that is not there is left out', () => {
    expect(takenCorners(VIEWPORT, true, [LEGEND, CUBE])).toEqual([CORNER, LEGEND, CUBE])
    expect(takenCorners(VIEWPORT, false, [LEGEND, null])).toEqual([LEGEND])
    expect(takenCorners(VIEWPORT, false, [null, CUBE])).toEqual([CUBE])
  })

  it('are kept clear at once: two shapes asked for, one in each corner at the foot, go above both where the room between the corners cannot hold the two', () => {
    const two = docWith([
      { id: 'l', x: -400, z: 0 },
      { id: 'r', x: 400, z: 0 },
    ])
    const view = flat(0, -310)
    const to = after(view, leastMove(ask(two, ['l', 'r'], view, { takenCorners: takenCorners(VIEWPORT, true, [LEGEND]) })))
    expect(to.scale).toBe(1)
    expect(to.target.x).toBe(0)
    expect(drawn(two, 'l', to, null).bottom).toBeCloseTo(LEGEND.y, 6)
    expect(drawn(two, 'r', to, null).bottom).toBeLessThanOrEqual(CORNER.y)
  })

  it('one at the top and one at the foot are kept clear at once: two shapes asked for go beside both where the room between them cannot hold the two', () => {
    const two = docWith([
      { id: 'high', x: 0, z: -300 },
      { id: 'low', x: 0, z: 300 },
    ])
    // drawn one over the other from 870 to 970 px across, the upper one under the cube from 70 px down, the lower one on the view buttons down to 730 px
    const view = flat(-420, 0)
    const to = after(view, leastMove(ask(two, ['high', 'low'], view, { takenCorners: [CORNER, CUBE] })))
    expect(to.scale).toBe(1)
    expect(to.target.z).toBe(0)
    expect(drawn(two, 'high', to, null).right).toBeCloseTo(CORNER.x, 6)
    expect(drawn(two, 'low', to, null).right).toBeCloseTo(CORNER.x, 6)
  })

  it('cost a shape in the view buttons’ corner nothing more for the legend and the cube: it goes where it went without them', () => {
    const doc = docWith([{ id: 'a', x: 0, z: 0 }])
    for (const view of [flat(-400, -310), flat(-180, -310)]) {
      const without = after(view, leastMove(ask(doc, ['a'], view, { takenCorners: [CORNER] })))
      const beside = after(view, leastMove(ask(doc, ['a'], view, { takenCorners: [CORNER, LEGEND, CUBE] })))
      expect(beside.target.toArray()).toEqual(without.target.toArray())
      expect(beside.scale).toBe(without.scale)
    }
  })
})

describe('a shape that a dialog marks: the least move into the part of the stage the dialog leaves free', () => {
  /** A dialog hangs over the right-hand 400 px of the stage: the room ends at its left edge. */
  const BESIDE: StagePart = { x: 0, y: 56, width: 600, height: 688 }
  /** Drawn at 200, 800 and 850 px across by `flat(0, 0)`: the first stands clear, the other two under the dialog. */
  const doc = docWith([
    { id: 'clear', x: -300, z: 0 },
    { id: 'under', x: 300, z: 0 },
    { id: 'underToo', x: 350, z: 200 },
  ])
  const ALL = ['clear', 'under', 'underToo']
  const inRoom = (id: ID, view: Placement): boolean => {
    const box = drawn(doc, id, view, null)
    return box.left >= BESIDE.x - 0.5 && box.right <= BESIDE.x + BESIDE.width + 0.5
  }

  it('moves nothing for a marked shape that stands clear of the dialog, though other shapes stand under it', () => {
    expect(inRoom('under', flat(0, 0))).toBe(false)
    expect(leastMoveInto(ask(doc, ALL, flat(0, 0), { room: BESIDE }), ['clear'])).toBeNull()
  })

  it('with the automatic framing brings the marked shape out from under the dialog and the rest of the drawing with it: no later row costs a move', () => {
    const keeping = ask(doc, ['under', 'clear', 'underToo'], flat(0, 0), { room: BESIDE })
    const view = after(flat(0, 0), leastMoveInto(keeping, ['under']))
    expect(view.scale).toBeLessThan(1)
    for (const id of ALL) {
      expect(inRoom(id, view)).toBe(true)
      expect(leastMoveInto({ ...keeping, view }, [id])).toBeNull()
    }
  })

  it('for a camera a person placed brings the marked shape alone, at the zoom in hand: its far edge on the room’s edge', () => {
    const view = after(flat(0, 0), leastMoveInto(ask(doc, ['under'], flat(0, 0), { room: BESIDE }), ['under']))
    expect(view.scale).toBe(1)
    expect(drawn(doc, 'under', view, null).right).toBeCloseTo(BESIDE.x + BESIDE.width, 1)
    expect(inRoom('underToo', view)).toBe(false)
  })
})

describe('what stands in sight', () => {
  const doc = docWith([
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 300, z: 0 },
    { id: 'cut', x: 480, z: 0 },
    { id: 'above', x: 0, z: -330 },
  ])
  const ALL = ['b', 'a', 'cut', 'above']

  it('is every shape that the view draws whole in the room, in the order given: one that is cut by its edge or stands under a strip at the top is none', () => {
    expect(inSight(ask(doc, ALL, flat(0, 0)))).toEqual(['b', 'a'])
  })

  it('where the view draws none whole, is the shape drawn over the middle of the room', () => {
    expect(inSight(ask(doc, ALL, flat(0, 0, 12)))).toEqual(['a'])
  })

  it('is nothing where none is whole and the middle of the room is empty paper', () => {
    expect(inSight(ask(doc, ALL, flat(150, 0, 12)))).toEqual([])
  })
})

describe('the least move for shapes that are being drawn in: they first, then what stood in sight', () => {
  const doc = docWith([
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 300, z: 0 },
    { id: 'new', x: 700, z: 0 },
    { id: 'newToo', x: 1100, z: 0 },
    { id: 'above', x: 350, z: -280 },
    { id: 'outOfReach', x: 100_000, z: 0 },
  ])
  const ON_STAGE = Object.keys(doc.nodes)
  const inRoom = (id: ID, view: Placement, room = ROOM, tanHalf: number | null = null) => {
    const box = drawn(doc, id, view, tanHalf)
    return box.left >= room.x - 1 && box.right <= room.x + room.width + 1 && box.top >= room.y - 1 && box.bottom <= room.y + room.height + 1
  }
  /** The move for shapes that came, for a view a person placed: they are the shapes named and kept. */
  const moveFor = (came: readonly ID[], view: Placement, more: Partial<Keeping> = {}) => leastMoveForArrivals(ask(doc, came, view, more), came, inSight(ask(doc, ON_STAGE, view, more)))

  it('moves nothing where the view holds everything that comes, whatever else of the drawing stands outside it', () => {
    const view = flat(350, 0)
    expect(inRoom('new', view)).toBe(true)
    expect(inRoom('newToo', view)).toBe(false)
    expect(moveFor(['new'], view)).toBeNull()
  })

  it('slides at the zoom in hand where a slide is enough, and what stood in sight is still in sight', () => {
    const from = flat(150, 0)
    expect(['a', 'b', 'new'].map((id) => inRoom(id, from))).toEqual([true, true, false])
    const view = after(from, moveFor(['new'], from))
    expect(view.scale).toBe(1)
    expect(['a', 'b', 'new'].map((id) => inRoom(id, view))).toEqual([true, true, true])
  })

  it('steps back, just far enough, where what comes is larger than the room at the zoom in hand', () => {
    const from = flat(0, 0, 3)
    const view = after(from, moveFor(['new', 'newToo'], from))
    expect(view.scale).toBeLessThan(3)
    expect(view.scale).toBeGreaterThan(0.6)
    expect(['new', 'newToo', 'a'].map((id) => inRoom(id, view))).toEqual([true, true, true])
  })

  it('steps back where what comes is too far for a slide to hold it beside what stood in sight: both are held', () => {
    const from = flat(0, 0, 2)
    expect(inSight(ask(doc, ON_STAGE, from))).toEqual(['a'])
    const view = after(from, moveFor(['new'], from))
    expect(view.scale).toBeLessThan(2)
    expect(view.scale).toBeGreaterThan(1)
    expect(['new', 'a'].map((id) => inRoom(id, view))).toEqual([true, true])
  })

  it('lets what stood in sight go where the smallest scale cannot hold both: what comes is brought in by a slide at the zoom in hand', () => {
    const from = flat(0, 0)
    const view = after(from, moveFor(['outOfReach'], from))
    expect(view.scale).toBe(1)
    expect(['outOfReach', 'a'].map((id) => inRoom(id, view))).toEqual([true, false])
  })

  it('a strip that is taken at the top of the room: a shape under it did not stand in sight, makes no move and is not held by one', () => {
    const under: StagePart = { x: 0, y: 150, width: 1000, height: 594 }
    const from = flat(350, 0)
    expect(inRoom('above', from)).toBe(true)
    expect(inRoom('above', from, under)).toBe(false)
    expect(moveFor(['new'], from, { room: under })).toBeNull()
    const further = flat(150, 0)
    const view = after(further, moveFor(['new'], further, { room: under }))
    expect(view.target.z).toBe(0)
    expect(['a', 'b', 'new'].map((id) => inRoom(id, view, under))).toEqual([true, true, true])
  })

  it('through a lens slides over the ground: the camera keeps its height and its zoom, and what comes stands in the room', () => {
    const from = tilted(0, 0)
    expect(inRoom('new', from, ROOM, FULL_TAN)).toBe(false)
    const view = after(from, moveFor(['new'], from, { tanHalf: FULL_TAN }))
    expect(view.scale).toBe(1)
    expect(eyeHeight(view)).toBeCloseTo(eyeHeight(from), 6)
    expect(inRoom('new', view, ROOM, FULL_TAN)).toBe(true)
  })

  it('while the framing is the automatic one keeps the whole drawing that is kept, and moves nothing where what comes is in view', () => {
    const kept = ['new', 'a', 'b', 'newToo']
    expect(leastMoveForArrivals(ask(doc, kept, flat(350, 0)), ['new'], ['a'])).toBeNull()
    const view = after(flat(150, 0), leastMoveForArrivals(ask(doc, kept, flat(150, 0)), ['new'], ['a']))
    expect(kept.map((id) => inRoom(id, view))).toEqual([true, true, true, true])
  })

  it('holds what the caller saw in sight in the air beside the room: it is brought into the room with what comes', () => {
    const narrow: StagePart = { x: 100, y: 56, width: 800, height: 688 }
    const from = flat(390, 0)
    expect([inRoom('a', from), inRoom('a', from, narrow)]).toEqual([true, false])
    const view = after(from, leastMoveForArrivals(ask(doc, ['newToo'], from, { room: narrow }), ['newToo'], inSight(ask(doc, ON_STAGE, from))))
    expect(['a', 'newToo'].map((id) => inRoom(id, view, narrow))).toEqual([true, true])
  })

  it('never comes closer: from every zoom the scale after a move is at most the scale before it', () => {
    for (const scale of [0.05, 0.3, 1, 2, 3, 8, 16]) {
      for (const came of [['new'], ['new', 'newToo'], ['outOfReach'], ['b']]) {
        for (const tanHalf of [null, FULL_TAN]) {
          const from = tanHalf === null ? flat(0, 0, scale) : tilted(0, 0, scale)
          const framing = moveFor(came, from, { tanHalf })
          if (framing) expect(framing.scale, `${came.join(' ')} at ${scale}`).toBeLessThanOrEqual(scale)
        }
      }
    }
  })
})

describe('how large the ground is drawn where the camera looks', () => {
  it('is the scale of a view without a lens', () => {
    expect(scaleOnGround(flat(0, 0, 0.784), 614, null, 0)).toBe(0.784)
  })

  it('says one number for two views with the eye in one place, whatever point of the line of sight each looks at', () => {
    // The camera 790 from the ground along its line of sight, 453 above it, on a stage 614 px tall: the read-out
    // said 123.3 per cent with the point looked at on the ground, and 112.5 with it 75.5 further along.
    const height = 614
    const onGround: Placement = { target: new THREE.Vector3(0, 0, 0), azimuth: ISO_AZIMUTH, polar: ISO_POLAR, scale: height / (2 * 790 * FULL_TAN) }
    const { forward } = viewBasis(ISO_AZIMUTH, ISO_POLAR)
    const beyond: Placement = { ...onGround, target: forward.clone().multiplyScalar(75.5), scale: height / (2 * 865.5 * FULL_TAN) }
    expect(onGround.scale).toBeCloseTo(1.2325, 3)
    expect(beyond.scale).toBeCloseTo(1.125, 3)
    expect(scaleOnGround(onGround, height, FULL_TAN, 0)).toBeCloseTo(1.2325, 3)
    expect(scaleOnGround(beyond, height, FULL_TAN, 0)).toBeCloseTo(scaleOnGround(onGround, height, FULL_TAN, 0), 9)
  })

  it('is less for a camera that stands higher over the ground', () => {
    const near = tilted(0, 0, 1)
    const lifted: Placement = { ...near, target: new THREE.Vector3(0, 300, 0) }
    expect(scaleOnGround(lifted, 800, FULL_TAN, 0)).toBeLessThan(scaleOnGround(near, 800, FULL_TAN, 0))
    expect(scaleOnGround(lifted, 800, FULL_TAN, 300)).toBeCloseTo(1, 9)
  })

  it('is the view’s own scale where the line of sight is level', () => {
    expect(scaleOnGround({ ...tilted(0, 0, 0.5), polar: Math.PI / 2 }, 800, FULL_TAN, 0)).toBe(0.5)
  })
})

describe('the same picture, looked at another depth (where a hand left the camera says the read-out’s number)', () => {
  const POINTS = [new THREE.Vector3(-400, 0, 120), new THREE.Vector3(260, 0, -80), new THREE.Vector3(90, 40, 300)]

  it('through a lens draws every point where the view drew it, and says the scale it is given', () => {
    const view = tilted(136, 230, 0.58)
    const same = sameEye(view, 0.597, 614, FULL_TAN)
    expect(same.scale).toBe(0.597)
    expect(same.target.distanceTo(view.target)).toBeGreaterThan(10)
    const [was, now] = [view, same].map((at) => viewProjector(at, { width: 932, height: 614 }, FULL_TAN))
    for (const point of POINTS) {
      expect(now(point)?.x).toBeCloseTo(was(point)?.x ?? NaN, 6)
      expect(now(point)?.y).toBeCloseTo(was(point)?.y ?? NaN, 6)
    }
  })

  it('without a lens is the view itself: a parallel view has one scale', () => {
    const view = tilted(136, 230, 0.58)
    expect(sameEye(view, 0.597, 614, null)).toBe(view)
  })
})

describe('the largest scale that a test says yes to', () => {
  it('is the upper end where that is one', () => {
    expect(largestScale(0.02, 2, (scale) => scale <= 5)).toBe(2)
  })

  it('is found between the two ends, from below', () => {
    const found = largestScale(0.02, 2, (scale) => scale <= 0.7)
    expect(found).toBeLessThanOrEqual(0.7)
    expect(found).toBeCloseTo(0.7, 5)
  })
})
