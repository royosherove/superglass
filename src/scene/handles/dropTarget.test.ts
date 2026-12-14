import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { artworkFor, buildRelief } from '../../art'
import { nodeFootprint } from '../../geometry/outline'
import { ROUTE_METRICS } from '../../geometry/routing'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { edgeAttachY } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec2, Vec3 } from '../../model/types'
import { DOT_SIDES } from '../interaction/dots'
import type { DotSide } from '../interaction/dots'
import { nameRoom } from '../nodes/labelLayout'
import type { NameRoom } from '../nodes/labelLayout'
import type { Ray3 } from './axisMath'
import { ATTACH_PX, attachmentPoint } from './attach'
import { findLanding, findSlide, pickAimedHit, pickDropHit, pickDropTarget, rayEntry, rayExits, rayReachesNode, standingHeight } from './dropTarget'
import type { DotsAsked, LandingOptions } from './dropTarget'

const ROBOT = readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8')

/** A ray straight down onto the plan point (x, z), as in the 2D view. */
function down(x: number, z: number): Ray3 {
  return { origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } }
}

function toward(from: Vec3, to: Vec3): Ray3 {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
  const len = Math.hypot(d.x, d.y, d.z)
  return { origin: from, direction: { x: d.x / len, y: d.y / len, z: d.z / len } }
}

function sample(): ArchDocument {
  const doc = createDocument('t')
  const base = doc.layers[0].id
  const upper = createLayer('Upper', 1, 'upper')
  doc.layers.push(upper)
  for (const n of [
    createNode({ id: 'zone', layerId: base, kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } }),
    createNode({ id: 'box', layerId: base, kind: 'box', x: 0, z: 0 }),
    createNode({ id: 'diamond', layerId: base, kind: 'diamond', x: 200, z: 0 }),
    createNode({ id: 'text', layerId: base, kind: 'text', x: -200, z: 100 }),
    createNode({ id: 'above', layerId: upper.id, kind: 'box', x: 0, z: 0, size: { width: 60, depth: 40 } }),
  ]) {
    doc.nodes[n.id] = n
  }
  return doc
}

const any = () => true

describe('hitting one shape', () => {
  it('hits inside the footprint and misses outside it', () => {
    const box = createNode({ layerId: 'l', kind: 'box', x: 100, z: 50 })
    expect(rayReachesNode(down(100, 50), box, 0)).not.toBeNull()
    expect(rayReachesNode(down(179, 89), box, 0)).not.toBeNull()
    expect(rayReachesNode(down(181, 50), box, 0)).toBeNull()
    expect(rayReachesNode(down(100, 91), box, 0)).toBeNull()
  })

  it('follows the silhouette, not the bounding box', () => {
    const diamond = createNode({ layerId: 'l', kind: 'diamond', x: 0, z: 0 })
    expect(rayReachesNode(down(0, 0), diamond, 0)).not.toBeNull()
    // In the corner of the bounding box, outside the diamond itself.
    expect(rayReachesNode(down(65, 45), diamond, 0)).toBeNull()
  })

  it('respects rotation', () => {
    const turned = createNode({ layerId: 'l', kind: 'box', x: 0, z: 0, rotation: 90 })
    expect(rayReachesNode(down(0, 70), turned, 0)).not.toBeNull()
    expect(rayReachesNode(down(70, 0), turned, 0)).toBeNull()
  })

  it('gives shapes without height something to hit', () => {
    const text = createNode({ layerId: 'l', kind: 'text', x: 0, z: 0 })
    expect(rayReachesNode(down(10, 5), text, 0)).not.toBeNull()
  })

  it('is hit through its side in a low 3D view', () => {
    const box = createNode({ layerId: 'l', kind: 'box', x: 0, z: 0 })
    const eye = { x: 0, y: 40, z: 600 }
    expect(rayReachesNode(toward(eye, { x: 0, y: 14, z: 40 }), box, 0)).not.toBeNull()
    expect(rayReachesNode(toward(eye, { x: 0, y: 60, z: 40 }), box, 0)).toBeNull()
    // Behind the camera does not count.
    expect(rayReachesNode(toward(eye, { x: 0, y: 40, z: 900 }), box, 0)).toBeNull()
  })

  it('accounts for the layer and the lift the shape sits at', () => {
    const lifted = createNode({ layerId: 'l', kind: 'box', x: 0, z: 0, lift: 100 })
    const eye = { x: 0, y: 114, z: 600 }
    expect(rayReachesNode(toward(eye, { x: 0, y: 114, z: 0 }), lifted, 100)).not.toBeNull()
    expect(rayReachesNode(toward(eye, { x: 0, y: 114, z: 0 }), lifted, 0)).toBeNull()
  })
})

describe('hitting artwork', () => {
  // 96 × 96 on a base 24 tall: a body with rounded corners under an antenna, with a face standing on top of it.
  const robot = createNode({ layerId: 'l', artSvg: ROBOT, x: 0, z: 0 })

  it('goes by the outline of the picture, not by the square it is drawn in', () => {
    expect(rayReachesNode(down(0, 10), robot, 0)).not.toBeNull()
    // The top of the antenna, far above the body…
    expect(rayReachesNode(down(0, -40), robot, 0)).not.toBeNull()
    // …and the empty corner of the square beside it.
    expect(rayReachesNode(down(-44, -44), robot, 0)).toBeNull()
    expect(rayReachesNode(down(44, -44), robot, 0)).toBeNull()
  })

  it('turns with the shape', () => {
    const turned = createNode({ layerId: 'l', artSvg: ROBOT, x: 0, z: 0, rotation: 90 })
    // A quarter turn clockwise puts the antenna on the east side.
    expect(rayReachesNode(down(40, 0), turned, 0)).not.toBeNull()
    expect(rayReachesNode(down(0, -44), turned, 0)).toBeNull()
  })

  it('stands as tall as its relief, which rises above the base height', () => {
    const art = artworkFor(robot)!
    expect(standingHeight(robot)).toBe(buildRelief(art, robot.size).height)
    expect(standingHeight(robot)).toBeGreaterThan(robot.size.height)
    const box = createNode({ layerId: 'l', kind: 'box', x: 0, z: 0, size: { width: 96, depth: 96, height: 24 } })
    expect(standingHeight(box)).toBe(24)

    // Level with the raised face, above the base: on the artwork, over the top of a box of the same height.
    const level = (robot.size.height + standingHeight(robot)) / 2
    const skim = toward({ x: 0, y: level, z: 600 }, { x: 0, y: level, z: 0 })
    expect(rayReachesNode(skim, robot, 0)).not.toBeNull()
    expect(rayReachesNode(skim, box, 0)).toBeNull()
    const over = standingHeight(robot) + 4
    expect(rayReachesNode(toward({ x: 0, y: over, z: 600 }, { x: 0, y: over, z: 0 }), robot, 0)).toBeNull()
  })

  it('follows the shape as it is resized', () => {
    const taller = { ...robot, size: { ...robot.size, height: 60 } }
    expect(standingHeight(taller)).toBeGreaterThan(60)
    expect(standingHeight(robot)).toBeLessThan(60)
  })
})

describe('choosing the drop target', () => {
  it('is the shape under the pointer, or nothing over empty space', () => {
    const doc = sample()
    expect(pickDropTarget(doc, down(200, 0), any)?.id).toBe('diamond')
    expect(pickDropTarget(doc, down(900, 900), any)).toBeNull()
  })

  it('prefers the nearer shape: an upper layer covers a lower one', () => {
    const doc = sample()
    expect(pickDropTarget(doc, down(0, 0), any)?.id).toBe('above')
    expect(pickDropTarget(doc, down(70, 0), any)?.id).toBe('box')
  })

  it('takes whatever is nearest, zones included, unless the caller rules them out', () => {
    const doc = sample()
    expect(pickDropTarget(doc, down(-250, -150), any)?.id).toBe('zone')
    expect(pickDropTarget(doc, down(-250, -150), (n) => n.kind !== 'zone')).toBeNull()
    // The box stands taller than the zone it sits in, so it is nearer to a camera looking down.
    expect(pickDropTarget(doc, down(70, 0), any)?.id).toBe('box')
  })

  it('skips shapes the caller rules out and shapes on hidden layers', () => {
    const doc = sample()
    expect(pickDropTarget(doc, down(0, 0), (n) => n.id !== 'above')?.id).toBe('box')
    doc.layers[1].visible = false
    expect(pickDropTarget(doc, down(0, 0), any)?.id).toBe('box')
  })
})

describe('where a ray comes into a shape', () => {
  // 160 x 80 and 24 tall, centred on the origin: edges at x ±80 and z ±40.
  const box = createNode({ layerId: 'l', kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80, height: 24 } })

  it('from straight above: the point under the pointer', () => {
    expect(rayEntry(down(30, -12), box, 0)?.local).toEqual({ x: 30, z: -12 })
    expect(rayEntry(down(90, 0), box, 0)).toBeNull()
  })

  it('through the top face: the point of the top face under the pointer', () => {
    const eye = { x: 0, y: 300, z: 600 }
    const local = rayEntry(toward(eye, { x: 30, y: 24, z: -36 }), box, 0)!.local
    expect(local.x).toBeCloseTo(30, 6)
    expect(local.z).toBeCloseTo(-36, 6)
  })

  it('through a wall: the point of the outline where it comes in', () => {
    const eye = { x: 0, y: 300, z: 600 }
    // Aimed at the south wall, half way up it.
    const south = rayEntry(toward(eye, { x: 20, y: 12, z: 40 }), box, 0)!.local
    expect(south.z).toBeCloseTo(40, 6)
    expect(south.x).toBeCloseTo(20, 6)
    // From the east, at the east wall.
    const east = rayEntry(toward({ x: 700, y: 200, z: 0 }, { x: 80, y: 6, z: -15 }), box, 0)!.local
    expect(east.x).toBeCloseTo(80, 6)
    expect(east.z).toBeCloseTo(-15, 6)
  })

  it('in the shape\'s own frame: a turned shape is entered through its own sides', () => {
    // A quarter turn clockwise: its own north side faces east.
    const turned = { ...box, rotation: 90 }
    const local = rayEntry(toward({ x: 700, y: 200, z: 0 }, { x: 40, y: 6, z: 25 }), turned, 0)!.local
    expect(local.z).toBeCloseTo(-40, 6)
    expect(local.x).toBeCloseTo(25, 6)
  })

  it('pickDropHit reports the shape in front with that point', () => {
    const doc = sample()
    const hit = pickDropHit(doc, down(60, 10), any)
    expect(hit?.node.id).toBe('box')
    expect(hit?.local).toEqual({ x: 60, z: 10 })
    expect(pickDropHit(doc, down(900, 900), any)).toBeNull()
  })
})

describe('where a dragged end lands', () => {
  const noZones = (n: NodeItem) => n.kind !== 'zone'
  const options = (patch: Partial<LandingOptions> = {}): LandingOptions => ({
    accept: noZones,
    otherId: 'text',
    snap: true,
    scaleAt: () => 1,
    ...patch,
  })
  /** The sample without the small box on the upper layer, which covers the middle of the box below it. */
  function ground(): ArchDocument {
    const doc = sample()
    doc.layers[1].visible = false
    return doc
  }

  it('on a shape: over its middle automatically, anywhere else that side at that point', () => {
    const doc = ground()
    const north = findLanding(doc, down(40, -35), options())
    expect(north?.node.id).toBe('box')
    expect(north?.attachment).toEqual({ side: 'n', offset: 0.51 })
    // 18 in from the north edge (more than the old band of 14) is still that side, at that point.
    expect(findLanding(doc, down(40, -22), options())?.attachment).toEqual({ side: 'n', offset: 0.51 })
    expect(findLanding(doc, down(0, 0), options())?.attachment).toEqual({ side: 'auto' })
    expect(findLanding(doc, down(-75, -14), options())?.attachment).toEqual({ side: 'w', offset: -0.357 })
    // Near the middle of a side it snaps to the middle, unless snapping is off.
    expect(findLanding(doc, down(75, 5), options())?.attachment).toEqual({ side: 'e', offset: 0 })
    expect(findLanding(doc, down(75, 5), options({ snap: false }))?.attachment).toEqual({ side: 'e', offset: 0.128 })
  })

  it('works on the shape the end is already on: it is a shape like any other', () => {
    const doc = ground()
    // Nothing here knows which shape the end started on; only the shape at the other end is ruled out.
    expect(findLanding(doc, down(40, -35), options({ otherId: 'diamond' }))?.node.id).toBe('box')
    expect(findLanding(doc, down(200, 0), options({ otherId: 'box' }))?.node.id).toBe('diamond')
  })

  it('never lands on the shape at the other end, which still hides what is behind it', () => {
    const doc = sample()
    expect(findLanding(doc, down(0, 0), options({ otherId: 'above' }))).toBeNull()
    expect(findLanding(doc, down(0, 0), options())?.node.id).toBe('above')
    // Beside the small box above it, the box below is in plain view.
    expect(findLanding(doc, down(70, 20), options({ otherId: 'above' }))?.node.id).toBe('box')
    // Nor does a near miss of the other end catch its edge.
    expect(findLanding(ground(), down(40, -45), options({ otherId: 'box' }))).toBeNull()
  })

  describe('with zones let through', () => {
    const withZones = (patch: Partial<LandingOptions> = {}): LandingOptions => options({ accept: any, ...patch })

    it('a shape comes first, by everything it has: a zone under it or round it changes no landing on a shape', () => {
      const doc = ground()
      // On the box: its middle, its sides. Just off it. On the diamond beside it.
      for (const [x, z] of [[0, 0], [40, -35], [40, -22], [-75, -14], [75, 5], [40, -45], [84, 10], [200, 0], [230, 10]]) {
        const onShape = findLanding(doc, down(x, z), options())
        expect(onShape, `at ${x}, ${z}`).not.toBeNull()
        expect(findLanding(doc, down(x, z), withZones()), `at ${x}, ${z}`).toEqual(onShape)
      }
    })

    it('only where no shape is found the zone takes the end: over its middle automatically, elsewhere on the frame beside the pointer', () => {
      const doc = ground()
      expect(findLanding(doc, down(-120, -70), withZones())).toEqual({ node: doc.nodes.zone, attachment: { side: 'auto' } })
      // On its ground near the west frame, and just off that frame: the west side, level with the pointer.
      for (const x of [-280, -306]) {
        const found = findLanding(doc, down(x, -150), withZones({ snap: false }))
        expect(found?.node.id).toBe('zone')
        expect(found?.attachment.side).toBe('w')
        const at = found!.attachment.side === 'auto' ? null : attachmentPoint(doc.nodes.zone, found!.attachment.side, found!.attachment.offset)
        expect(at?.x).toBeCloseTo(-300, 0)
        expect(at?.z).toBeCloseTo(-150, 0)
      }
      // Farther off the frame than the catch reaches: empty space.
      expect(findLanding(doc, down(-330, -150), withZones())).toBeNull()
    })

    it('of zones that lie in each other the innermost under the pointer takes the end, whichever was made first', () => {
      const inner = () => createNode({ id: 'inner', layerId: 'l', kind: 'zone', x: -200, z: -110, size: { width: 140, depth: 120 } })
      const first = ground()
      const last = ground()
      first.nodes = { inner: { ...inner(), layerId: first.nodes.zone.layerId }, ...first.nodes }
      last.nodes = { ...last.nodes, inner: { ...inner(), layerId: last.nodes.zone.layerId } }
      for (const doc of [first, last]) {
        expect(findLanding(doc, down(-200, -110), withZones())?.node.id).toBe('inner')
        expect(pickDropTarget(doc, down(-200, -110), any)?.id).toBe('inner')
      }
    })

    it('the shape at the other end still hides what is behind it: a zone under it takes nothing', () => {
      const doc = sample()
      expect(findLanding(doc, down(0, 0), withZones({ otherId: 'above' }))).toBeNull()
      expect(findLanding(ground(), down(0, 0), withZones({ otherId: 'box' }))).toBeNull()
      // Beside the box at the other end the zone is in plain view.
      expect(findLanding(ground(), down(-120, -70), withZones({ otherId: 'box' }))?.node.id).toBe('zone')
    })

    it('a zone at the other end takes no end on its own ground, and a shape that stands in it still does', () => {
      const doc = ground()
      expect(findLanding(doc, down(-120, -70), withZones({ otherId: 'zone' }))).toBeNull()
      expect(findLanding(doc, down(40, -35), withZones({ otherId: 'zone' }))?.node.id).toBe('box')
    })

    it('in the 3D view a shape seen through the foot of the near wall of its zone is still the shape', () => {
      const doc = ground()
      // From low in front of the zone: the ray comes in through its south side, under its top, on its way to the box.
      const low = toward({ x: 0, y: 3, z: 1000 }, { x: 0, y: 1, z: 40 })
      expect(pickDropTarget(doc, low, any)?.id).toBe('zone')
      expect(pickAimedHit(doc, low, any)?.node.id).toBe('box')
      expect(findLanding(doc, low, withZones())?.node.id).toBe('box')
    })
  })

  it('goes through what the caller rules out: a zone is empty space', () => {
    const doc = ground()
    expect(findLanding(doc, down(-250, -150), options())).toBeNull()
    expect(findLanding(doc, down(-250, -150), options({ accept: () => true }))?.node.id).toBe('zone')
    // A shape that is ruled out (hidden by "show only", on a layer that does not respond) is not there either.
    expect(findLanding(doc, down(0, 0), options({ accept: (n) => noZones(n) && n.id !== 'box' }))).toBeNull()
  })

  it('just off a shape still catches its edge; further off is empty space', () => {
    const doc = ground()
    const off = findLanding(doc, down(40, -46), options())
    expect(off?.node.id).toBe('box')
    expect(off?.attachment).toEqual({ side: 'n', offset: 0.51 })
    // The catch outside a shape is 12 pixels: 11 off is on the edge, 14 off is empty space.
    expect(ATTACH_PX.outside).toBe(12)
    expect(findLanding(doc, down(40, -51), options())?.attachment).toEqual({ side: 'n', offset: 0.51 })
    expect(findLanding(doc, down(40, -54), options())).toBeNull()
    // "Just off" is in pixels: zoomed out so a pixel covers two units, 22 units off is 11 pixels.
    expect(findLanding(doc, down(40, -62), options({ scaleAt: () => 2 }))?.attachment).toEqual({ side: 'n', offset: 0.51 })
    // Zoomed in so a pixel covers half a unit, 8 units off is 16 pixels.
    expect(findLanding(doc, down(40, -48), options({ scaleAt: () => 0.5 }))).toBeNull()
    // Off the west tip of the diamond: the tip itself.
    const tip = findLanding(doc, down(119, 1), options())
    expect(tip?.node.id).toBe('diamond')
    expect(tip?.attachment).toEqual({ side: 'w', offset: 0 })
  })

  it('catches the corner of a rounded box from 12 px outside its arc: the catch is measured to the outline itself', () => {
    const doc = ground()
    doc.nodes.round = createNode({ id: 'round', layerId: doc.layers[0].id, kind: 'roundedBox', x: 0, z: 300 })
    // The corner of the frame (80, 260) is 6.6 units off the arc, whose centre is (64, 276).
    const corner = findLanding(doc, down(80, 260), options())
    expect(corner?.node.id).toBe('round')
    expect(corner?.attachment.side).not.toBe('auto')
    // Zoomed in to 1.34 pixels a unit, as the tiny example opens, that corner is 8.9 px off the arc: caught, and
    // so is a point 6 px above the frame and 4 px in from its corner (11.1 px off the arc). 14.6 px off is not.
    const tiny = options({ scaleAt: () => 1 / 1.3422 })
    expect(findLanding(doc, down(80, 260), tiny)?.node.id).toBe('round')
    expect(findLanding(doc, down(80 - 4 / 1.3422, 260 - 6 / 1.3422), tiny)?.node.id).toBe('round')
    expect(findLanding(doc, down(83, 257), tiny)).toBeNull()
  })

  it('takes the nearer outline when the pointer is just off two shapes', () => {
    const doc = ground()
    doc.nodes.near = createNode({ id: 'near', layerId: doc.layers[0].id, kind: 'box', x: 0, z: -92, size: { width: 160, depth: 80 } })
    // Between the two boxes (a gap from z -52 to -40): 3 from the upper one, 9 from the lower one.
    expect(findLanding(doc, down(40, -49), options())?.node.id).toBe('near')
    expect(findLanding(doc, down(40, -43), options())?.node.id).toBe('box')
  })

  it('in the 3D view: through a wall is on that side, through the top face it is the middle or the edge beside the pointer', () => {
    const doc = ground()
    const eye = { x: 0, y: 300, z: 600 }
    const height = doc.nodes.box.size.height
    const wall = findLanding(doc, toward(eye, { x: 20, y: height / 2, z: 40 }), options())
    expect(wall?.node.id).toBe('box')
    expect(wall?.attachment).toEqual({ side: 's', offset: 0.255 })
    const farEdge = findLanding(doc, toward(eye, { x: 30, y: height, z: -36 }), options())
    expect(farEdge?.attachment).toEqual({ side: 'n', offset: 0.383 })
    // 15 in from the far edge of the top face: still that edge, straight beyond the pointer.
    expect(findLanding(doc, toward(eye, { x: 30, y: height, z: -25 }), options())?.attachment).toEqual({ side: 'n', offset: 0.383 })
    expect(findLanding(doc, toward(eye, { x: 0, y: height, z: 0 }), options())?.attachment).toEqual({ side: 'auto' })
    // Just beyond the far edge of the top face, over the layer behind the shape: still that edge.
    const beyond = findLanding(doc, toward(eye, { x: 30, y: height, z: -45 }), options())
    expect(beyond?.node.id).toBe('box')
    expect(beyond?.attachment.side).toBe('n')
    // Far beyond it (40 units, which the eye sees as 15 pixels from that edge): empty space.
    expect(findLanding(doc, toward(eye, { x: 30, y: height, z: -80 }), options())).toBeNull()
  })

  it('asks for the scale where the pointer meets the shape', () => {
    const doc = ground()
    const asked: Vec3[] = []
    findLanding(doc, down(40, -35), options({ scaleAt: (p) => (asked.push(p), 1) }))
    expect(asked).toEqual([{ x: 40, y: doc.nodes.box.size.height, z: -35 }])
  })
})

describe('a dot takes the end where it is drawn', () => {
  const options = (patch: Partial<LandingOptions> = {}): LandingOptions => ({
    accept: (n) => n.kind !== 'zone',
    otherId: 'text',
    snap: true,
    scaleAt: () => 1,
    ...patch,
  })
  const OUT = { n: { x: 0, z: -1 }, e: { x: 1, z: 0 }, s: { x: 0, z: 1 }, w: { x: -1, z: 0 } } as const
  /** How far `p` is from the stretch between `a` and `b`. */
  const fromStretch = (p: Vec2, a: Vec2, b: Vec2): number => {
    const along = ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)
    const t = Math.max(0, Math.min(1, along))
    return Math.hypot(p.x - a.x - (b.x - a.x) * t, p.z - a.z - (b.z - a.z) * t)
  }
  /**
   * The dots as the flat view draws them at one pixel a unit: 14 outside the middle of each side (the south one
   * `southOut` outside it, as under a name), and taken hold of within `reach` of their centre (10 for a mouse,
   * 16 for a finger). The way to a dot is as wide as its reach, from the middle of the shape.
   */
  const dots = (upId: string | null, reach = 10, southOut = 14): DotsAsked => {
    const dotAt = (node: NodeItem, side: DotSide): Vec2 => {
      const middle = attachmentPoint(node, side, 0)
      const out = side === 's' ? southOut : 14
      return { x: middle.x + out * OUT[side].x, z: middle.z + out * OUT[side].z }
    }
    return {
      upId,
      nearness: (node, side, ray) => {
        const dot = dotAt(node, side)
        const away = Math.hypot(ray.origin.x - dot.x, ray.origin.z - dot.z)
        return away <= reach ? away / reach : null
      },
      onWay: (node, ray) => DOT_SIDES.some((side) => fromStretch(ray.origin, node.position, dotAt(node, side)) <= reach),
    }
  }
  /** The sample's box (x -80 … 80) with its east dot at (94, 0), and the diamond whose west dot is at (111, 0). */
  function ground(): ArchDocument {
    const doc = sample()
    doc.layers[1].visible = false
    return doc
  }
  /** A box 20 units east of the first in the diamond's place: the first one's east dot lies 6 from its edge. */
  function crowded(): ArchDocument {
    const doc = ground()
    delete doc.nodes.diamond
    doc.nodes.near = createNode({ id: 'near', layerId: doc.layers[0].id, kind: 'box', x: 180, z: 0 })
    return doc
  }
  const landing = (found: ReturnType<typeof findLanding>) => found && { id: found.node.id, ...found.attachment }

  it('the outline alone does not find a dot: it is drawn 14 px outside the shape, beyond the catch', () => {
    expect(findLanding(ground(), down(94, 3), options())).toBeNull()
  })

  it('with a shape\'s dots up, a ray within reach of one of them puts the end on that dot\'s point', () => {
    expect(landing(findLanding(ground(), down(94, 3), options({ dots: dots('box') })))).toEqual({ id: 'box', side: 'e', offset: 0 })
    expect(landing(findLanding(ground(), down(3, -60), options({ dots: dots('box') })))).toEqual({ id: 'box', side: 'n', offset: 0 })
    // Beyond the reach of every dot, and of the outline: nothing.
    expect(findLanding(ground(), down(94, 20), options({ dots: dots('box') }))).toBeNull()
  })

  it('the shape whose dots are up keeps the end on its dots, also where a neighbour\'s outline is nearer', () => {
    const doc = crowded()
    // (96, 4) is 4 from the neighbour's west edge and 16 from the box's east edge; the box's east dot is at (94, 0).
    expect(landing(findLanding(doc, down(96, 4), options()))?.id).toBe('near')
    expect(landing(findLanding(doc, down(96, 4), options({ dots: dots('box') })))).toEqual({ id: 'box', side: 'e', offset: 0 })
    // With the neighbour's dots up its own west dot (86, 0) is out of reach there: the neighbour's edge has it.
    expect(landing(findLanding(doc, down(96, 4), options({ dots: dots('near') })))?.id).toBe('near')
  })

  it('and also where another shape lies under the pointer: a dot is asked before the shape, as it is pressed', () => {
    const doc = ground()
    // A wide neighbour that the box's east dot (94, 0) lies on.
    doc.nodes.under = createNode({ id: 'under', layerId: doc.layers[0].id, kind: 'box', x: 170, z: 100, size: { width: 160, depth: 220 } })
    expect(landing(findLanding(doc, down(94, 0), options()))?.id).toBe('under')
    expect(landing(findLanding(doc, down(94, 0), options({ dots: dots('box') })))).toEqual({ id: 'box', side: 'e', offset: 0 })
    expect(landing(findLanding(doc, down(94, 0), options({ dots: dots(null) })))?.id).toBe('under')
  })

  it('over the middle of another shape that shape has the end, also within reach of a dot of the shape whose dots are up', () => {
    const doc = ground()
    // A small neighbour (x 88 … 112) that the box's east dot (94, 0) is drawn on: its middle is x 94 … 106.
    doc.nodes.small = createNode({ id: 'small', layerId: doc.layers[0].id, kind: 'box', x: 100, z: 0, size: { width: 24, depth: 24 } })
    // On its edge the dot holds, as it is pressed.
    expect(landing(findLanding(doc, down(91, 0), options({ dots: dots('box') })))).toEqual({ id: 'box', side: 'e', offset: 0 })
    // Over its middle, 4.5 px from the dot's centre: the neighbour as a whole, where a quick drop goes.
    expect(landing(findLanding(doc, down(98, 2), options({ dots: dots('box') })))).toEqual({ id: 'small', side: 'auto' })
  })

  it('on the way to a dot of the shape whose dots are up a neighbour takes the end only where the pointer is on it: not from outside its outline, nor by a dot of its own', () => {
    const doc = ground()
    delete doc.nodes.diamond
    // The box's south dot as under a name, 40 below its south edge at (0, 80): 6 inside a box below, whose
    // north edge is at z 74 and whose own north dot is at (0, 60).
    doc.nodes.below = createNode({ id: 'below', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 114, size: { width: 160, depth: 80 } })
    const none = options({ dots: dots(null, 10, 40) })
    const boxUp = options({ dots: dots('box', 10, 40) })
    // (0, 66) is 8 above the box below and 14 from the dot. With no dots up the box below catches it; on the
    // way to the dot it waits, and so does its north dot, which is not drawn meanwhile.
    expect(landing(findLanding(doc, down(0, 66), none))).toEqual({ id: 'below', side: 'n', offset: 0 })
    expect(findLanding(doc, down(0, 66), boxUp)).toBeNull()
    expect(landing(findLanding(doc, down(0, 60), none))).toEqual({ id: 'below', side: 'n', offset: 0 })
    expect(findLanding(doc, down(0, 60), boxUp)).toBeNull()
    // Within reach the dot holds, also on the edge of the box below.
    expect(landing(findLanding(doc, down(0, 72), boxUp))).toEqual({ id: 'box', side: 's', offset: 0 })
    expect(landing(findLanding(doc, down(0, 76), boxUp))).toEqual({ id: 'box', side: 's', offset: 0 })
    // With Mod held no dot holds, so nothing is on its way to one: the nearer outline has the end, as ever.
    expect(landing(findLanding(doc, down(0, 66), options({ snap: false, dots: dots('box', 10, 40) })))?.id).toBe('below')
  })

  it('beside the way to its dots the rule is the one with no dots up: just outside a neighbour, or on a dot of it, the end lands there', () => {
    const doc = crowded()
    // (97, 12) is 3 from the neighbour's west edge, 17 from the box's east edge and 12.4 from the box's east
    // dot (94, 0): beside the way to it. The neighbour's edge catches it, whichever shape's dots are up.
    expect(landing(findLanding(doc, down(97, 12), options({ dots: dots(null) })))?.id).toBe('near')
    expect(landing(findLanding(doc, down(97, 12), options({ dots: dots('box') })))?.id).toBe('near')
    // The diamond's west dot (111, 0) takes an end let go on it, though the box's dots are the ones drawn.
    expect(landing(findLanding(ground(), down(111, 8), options({ dots: dots(null) })))).toEqual({ id: 'diamond', side: 'w', offset: 0 })
    expect(landing(findLanding(ground(), down(111, 8), options({ dots: dots('box') })))).toEqual({ id: 'diamond', side: 'w', offset: 0 })
    // Beside the way to the south dot of the test above, 14 px east of it, the box below has the end.
    const below = ground()
    below.nodes.below = createNode({ id: 'below', layerId: below.layers[0].id, kind: 'box', x: 0, z: 114, size: { width: 160, depth: 80 } })
    expect(landing(findLanding(below, down(14, 66), options({ dots: dots('box', 10, 40) })))).toMatchObject({ id: 'below', side: 'n' })
  })

  it('from empty stage, where no shape is found: the nearest dot of any shape that takes the end holds', () => {
    const doc = ground()
    expect(landing(findLanding(doc, down(94, 3), options({ dots: dots(null) })))).toEqual({ id: 'box', side: 'e', offset: 0 })
    // Between the box's east dot (9 away) and the diamond's west dot (8 away): the nearer one.
    expect(landing(findLanding(doc, down(103, 0), options({ dots: dots(null) })))).toEqual({ id: 'diamond', side: 'w', offset: 0 })
    // The dots of the shape at the connector's other end take nothing, nor do those of a shape that is ruled out.
    expect(findLanding(doc, down(94, 3), options({ dots: dots(null), otherId: 'box' }))).toBeNull()
    expect(findLanding(doc, down(94, 3), options({ dots: dots(null), accept: (n) => n.kind !== 'zone' && n.id !== 'box' }))).toBeNull()
  })

  it('a finger reaches further: 16 px from the dot\'s centre holds, where a mouse holds within 10', () => {
    const doc = ground()
    expect(findLanding(doc, down(94, 15), options({ dots: dots(null) }))).toBeNull()
    expect(landing(findLanding(doc, down(94, 15), options({ dots: dots(null, 16) })))).toEqual({ id: 'box', side: 'e', offset: 0 })
  })

  it('with the snap off (Mod held) no dot holds, and the shape is found as ever', () => {
    const doc = ground()
    expect(findLanding(doc, down(94, 3), options({ snap: false, dots: dots('box') }))).toBeNull()
    // 6 off the east edge, 3 below its middle: a place of its own on that edge, not the dot's point.
    expect(landing(findLanding(doc, down(86, 3), options({ snap: false, dots: dots('box') })))).toEqual({ id: 'box', side: 'e', offset: 0.077 })
  })
})

describe('an end on a wall at the back of its shape', () => {
  // The camera of the 3D view as it opens: 35 degrees above the layer, looking from the south-east.
  const eye: Vec3 = { x: 600, y: 733, z: 857 }
  const slide = { snap: false, scaleAt: () => 1 }

  /** The box of the sample (160 x 80 x 28 at the origin) and where an end sits on a side of it. */
  function scene(side: 'n' | 'e' | 's' | 'w', offset: number) {
    const doc = sample()
    doc.layers[1].visible = false
    const box = doc.nodes.box
    const at = attachmentPoint(box, side, offset)
    const y = edgeAttachY(doc, box)
    return { doc, box, y, handle: { x: at.x, y, z: at.z } }
  }

  it('the ray leaves the shape through the walls at the back, never from straight above', () => {
    const { doc, box, handle } = scene('n', 0.3)
    const out = rayExits(toward(eye, handle), box, 0)
    expect(out).toHaveLength(1)
    expect(out[0].x).toBeCloseTo(handle.x, 6)
    expect(out[0].z).toBeCloseTo(-40, 6)
    // Through a wall in front the ray comes in, and leaves through the base.
    const front = scene('s', 0.3)
    expect(rayExits(toward(eye, front.handle), front.box, 0)).toEqual([])
    // Over the middle of the top face it leaves through the base too.
    expect(rayExits(toward(eye, { x: 0, y: 28, z: 20 }), box, 0)).toEqual([])
    expect(rayExits(down(0, 0), box, 0)).toEqual([])
    expect(rayExits(down(79, -39), box, 0)).toEqual([])
    void doc
  })

  it('what the pointer is on there is another part of the shape: the top face', () => {
    const { doc, handle } = scene('n', 0.3)
    const options: LandingOptions = { accept: (n) => n.kind !== 'zone', otherId: 'text', snap: false, scaleAt: () => 1 }
    // The fault that was found: the plain rule reads the handle's own place as a place of the top face it is
    // seen through, 13 units further along the north side than the end stands (0.3).
    expect(findLanding(doc, toward(eye, handle), options)?.attachment).toEqual({ side: 'n', offset: 0.463 })
  })

  it('the handle is where the end is: pointing at it finds the place the end has', () => {
    for (const [side, offset] of [['n', 0.3], ['n', -0.8], ['w', 0.3], ['w', -0.5]] as const) {
      const { doc, box, y, handle } = scene(side, offset)
      const found = findSlide(doc, toward(eye, handle), box, y, slide)
      expect(found?.node.id).toBe('box')
      expect(found?.attachment.side).toBe(side)
      expect(found?.attachment.side === 'auto' ? NaN : found?.attachment.offset).toBeCloseTo(offset, 2)
    }
  })

  it('a small move along the wall moves the end that far along it', () => {
    const { doc, box, y, handle } = scene('n', 0.3)
    const found = findSlide(doc, toward(eye, { ...handle, x: handle.x + 6 }), box, y, slide)
    const at = found && found.attachment.side !== 'auto' ? attachmentPoint(box, found.attachment.side, found.attachment.offset) : null
    expect(found?.attachment.side).toBe('n')
    expect(at?.x).toBeCloseTo(handle.x + 6, 1)
    expect(at?.z).toBeCloseTo(-40, 6)
  })

  it('a little above or below the line it stays under the pointer; off the line the wall lets go', () => {
    const { doc, box, y, handle } = scene('n', 0.3)
    // The wall under the pointer, 8 higher up than where connectors attach: the same place along the side.
    const higher = findSlide(doc, toward(eye, { ...handle, y: handle.y + 8 }), box, y, slide)
    expect(higher?.attachment).toEqual({ side: 'n', offset: 0.3 })
    // Zoomed in until a unit is four pixels, 8 units is 26 pixels on screen: off the line.
    expect(findSlide(doc, toward(eye, { ...handle, y: handle.y + 8 }), box, y, { ...slide, scaleAt: () => 0.25 })).toBeNull()
    // Over the nearer half of the top face the ray leaves through the base: no wall at the back there.
    expect(findSlide(doc, toward(eye, { x: 0, y: 28, z: 20 }), box, y, slide)).toBeNull()
    // In front of the shape, and from straight above.
    const front = scene('s', 0.3)
    expect(findSlide(front.doc, toward(eye, front.handle), front.box, front.y, slide)).toBeNull()
    expect(findSlide(doc, down(handle.x, handle.z), box, y, slide)).toBeNull()
  })

  it('snaps to the middle of the side like any other end, and Mod turns that off', () => {
    const { doc, box, y, handle } = scene('n', 0.05)
    expect(findSlide(doc, toward(eye, handle), box, y, { ...slide, snap: true })?.attachment).toEqual({ side: 'n', offset: 0 })
    expect(findSlide(doc, toward(eye, handle), box, y, slide)?.attachment).toEqual({ side: 'n', offset: 0.05 })
  })

  it('works on a turned shape and on a round one', () => {
    const doc = sample()
    doc.layers[1].visible = false
    doc.nodes.box.rotation = 30
    doc.nodes.round = createNode({ id: 'round', layerId: doc.layers[0].id, kind: 'cylinder', x: -300, z: -200 })
    // Of the box as it stands, turned, the north side east of its middle and the west side north of its middle are walls at the back.
    for (const [id, side, offset] of [['box', 'n', 0.3], ['box', 'w', -0.3], ['round', 'n', 0.3], ['round', 'w', 0.3]] as const) {
      const node = doc.nodes[id]
      const at = attachmentPoint(node, side, offset)
      const y = edgeAttachY(doc, node)
      const found = findSlide(doc, toward(eye, { x: at.x, y, z: at.z }), node, y, { ...slide, current: { nodeId: id, side } })
      expect(found?.attachment.side).toBe(side)
      expect(found?.attachment.side === 'auto' ? NaN : found?.attachment.offset).toBeCloseTo(offset, 2)
    }
  })
})

describe('an end that is being moved stays on the side it is on', () => {
  it('on a round shape, where the same point belongs to two sides', () => {
    const doc = createDocument('t')
    const round = createNode({ id: 'round', layerId: doc.layers[0].id, kind: 'cylinder', x: 0, z: 0 })
    doc.nodes.round = round
    const options = (side: 'e' | 's'): LandingOptions => ({
      accept: () => true,
      otherId: 'none',
      snap: false,
      scaleAt: () => 1,
      current: { nodeId: 'round', side },
    })
    const at = attachmentPoint(round, 'e', 0.4)
    expect(findLanding(doc, down(at.x - 0.5, at.z), options('e'))?.attachment.side).toBe('e')
    expect(findLanding(doc, down(at.x - 0.5, at.z), options('s'))?.attachment.side).toBe('s')
    // Just off the shape too, half way between the two sides, where neither is nearer.
    const off = 63 * Math.SQRT1_2
    expect(findLanding(doc, down(off, off), options('e'))?.attachment.side).toBe('e')
    expect(findLanding(doc, down(off, off), options('s'))?.attachment.side).toBe('s')
    // Off the shape next to the east side, the east side is nearer whichever side the end was on.
    expect(findLanding(doc, down(at.x + 3, at.z + 1), options('s'))?.attachment.side).toBe('e')
    // An end that comes from another shape has no side to keep here.
    const other = { ...options('s'), current: { nodeId: 'elsewhere', side: 's' as const } }
    expect(findLanding(doc, down(at.x - 0.5, at.z), other)?.attachment).toEqual(
      findLanding(doc, down(at.x - 0.5, at.z), { ...other, current: undefined })?.attachment,
    )
  })
})

describe('an end over the name written under a shape', () => {
  const options = (patch: Partial<LandingOptions> = {}): LandingOptions => ({
    accept: (n) => n.kind !== 'zone',
    otherId: 'far',
    snap: false,
    scaleAt: () => 1,
    ...patch,
  })
  /** A picture at (60, 0) with its name underneath, and a box far to the west. */
  function named(): { doc: ArchDocument; robot: NodeItem; name: NameRoom } {
    const doc = createDocument('t')
    const layerId = doc.layers[0].id
    const robot = createNode({ id: 'robot', layerId, artSvg: ROBOT, x: 60, z: 0, label: 'Robot' })
    doc.nodes[robot.id] = robot
    doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: -320, z: 0 })
    return { doc, robot, name: nameRoom(robot, ROUTE_METRICS.captionClear)! }
  }
  /** The point of the layer plane an attachment to the picture stands for. */
  const placeX = (robot: NodeItem, landing: ReturnType<typeof findLanding>): number => {
    if (!landing || landing.attachment.side === 'auto') throw new Error('expected a side')
    return attachmentPoint(robot, landing.attachment.side, landing.attachment.offset).x
  }

  it('where the line ends, just below the name, is the south side, level with the pointer', () => {
    const { doc, robot, name } = named()
    // Far further from the outline than "just off the shape" reaches.
    expect(name.bottom - name.top).toBeGreaterThan(ATTACH_PX.outside)
    for (const x of [-15, -4, 9, 20]) {
      const landing = findLanding(doc, down(60 + x, name.bottom), options())
      expect(landing?.node.id).toBe('robot')
      expect(landing?.attachment.side).toBe('s')
      expect(placeX(robot, landing)).toBeCloseTo(60 + x, 0)
    }
  })

  it('on the name itself, and within a few pixels above and below it', () => {
    const { doc, name } = named()
    const middle = (name.top + name.bottom) / 2
    expect(findLanding(doc, down(70, middle), options())?.attachment.side).toBe('s')
    // The catch under a name is the catch outside a shape: 11 pixels below it is the south side, 14 is empty.
    expect(findLanding(doc, down(70, name.bottom + 11), options())?.attachment.side).toBe('s')
    expect(findLanding(doc, down(70, name.bottom + 14), options())).toBeNull()
    // In pixels: zoomed out to half size the margin is twice as many units.
    expect(findLanding(doc, down(70, name.bottom + 22), options({ scaleAt: () => 2 }))?.attachment.side).toBe('s')
    expect(findLanding(doc, down(70, name.bottom + 8), options({ scaleAt: () => 0.5 }))).toBeNull()
  })

  it('past the end of a short name, as far as the shape is wide, it is still the south side', () => {
    const { doc, robot, name } = named()
    let east = -Infinity
    for (const p of nodeFootprint(robot)) east = Math.max(east, p.x)
    expect(east).toBeGreaterThan(name.halfWidth + 4)
    const x = (name.halfWidth + east) / 2
    const landing = findLanding(doc, down(60 + x, name.bottom), options())
    expect(landing?.attachment.side).toBe('s')
    expect(placeX(robot, landing)).toBeCloseTo(60 + x, 0)
    // Well past the shape (beyond the 12 pixels of the catch) it is empty space.
    expect(findLanding(doc, down(60 + east + 16, name.bottom), options())).toBeNull()
  })

  it('snaps to the middle of the side when close, unless snapping is off', () => {
    const { doc, name } = named()
    expect(findLanding(doc, down(63, name.bottom), options({ snap: true }))?.attachment).toEqual({ side: 's', offset: 0 })
    // The snap under a name reads the same number as on the outline: 11 pixels from the middle snaps, 13 stays.
    expect(findLanding(doc, down(71, name.bottom), options({ snap: true }))?.attachment).toEqual({ side: 's', offset: 0 })
    expect(findLanding(doc, down(73, name.bottom), options({ snap: true }))?.attachment).not.toEqual({ side: 's', offset: 0 })
    const free = findLanding(doc, down(63, name.bottom), options())?.attachment
    expect(free?.side).toBe('s')
    expect(free).not.toEqual({ side: 's', offset: 0 })
  })

  it('is seen from the side as well: the pointer ray is met where the line ends, on the level connectors attach at', () => {
    const { doc, robot, name } = named()
    const y = edgeAttachY(doc, robot)
    const eye = { x: 400, y: 500, z: 600 }
    const landing = findLanding(doc, toward(eye, { x: 72, y, z: name.bottom }), options())
    expect(landing?.attachment.side).toBe('s')
    expect(placeX(robot, landing)).toBeCloseTo(72, 0)
  })

  it('from the outline down to the name there is no strip of empty space, however far the view is zoomed in', () => {
    const { doc, robot, name } = named()
    const outline = nodeFootprint(robot)
    const south = Math.max(...outline.map((p) => p.z))
    // Zoomed in four times the name starts well below the picture: further than the two "few pixels" margins
    // (the catch outside the outline, the catch above the name) reach between them.
    const zoomedIn = 0.25
    expect(name.top - south).toBeGreaterThan(2 * ATTACH_PX.outside * zoomedIn)
    for (const scale of [1, zoomedIn]) {
      for (let z = south + 0.5; z < name.top; z += 1) {
        const landing = findLanding(doc, down(72, z), options({ scaleAt: () => scale }))
        expect(landing?.node.id, `z ${z} at scale ${scale}`).toBe('robot')
        expect(landing?.attachment.side, `z ${z} at scale ${scale}`).toBe('s')
        expect(placeX(robot, landing)).toBeCloseTo(72, 0)
      }
    }
    // Where the picture's outline lies further north than its southernmost point, the strip starts there.
    const lowest = outline.find((p) => p.z === south)!
    const higher = outline.find((p) => p.z > 0 && p.z < south - 6 && Math.abs(p.x - lowest.x) > 6)
    expect(higher).toBeDefined()
    // Zoomed in ten times, so that "just off the shape" is out of reach there.
    const under = findLanding(doc, down(60 + higher!.x, south - 1), options({ scaleAt: () => 0.1 }))
    expect(under?.node.id).toBe('robot')
    expect(under?.attachment.side).toBe('s')
  })

  it('beside the shape is not under it: level with the picture, past its side, is empty space', () => {
    const { doc, robot, name } = named()
    const outline = nodeFootprint(robot)
    const east = Math.max(...outline.map((p) => p.x))
    const south = Math.max(...outline.map((p) => p.z))
    // Zoomed in, so that "just off the shape" is out of reach: 1.5 units (10 px) past the east side, above its
    // south end, where the nearest point an end can stand on is further off than the 12 px of the catch.
    const beside = options({ scaleAt: () => 0.15 })
    expect(findLanding(doc, down(60 + east + 1.5, south - 6), beside)).toBeNull()
    // Diagonally below that corner it is under the shape (within the few pixels the band has to each side).
    expect(findLanding(doc, down(60 + east + 1.5, (south + name.top) / 2), beside)?.attachment.side).toBe('s')
  })

  it('in the 3D view the place is taken on the level connectors attach at, also where the ray passes the outline', () => {
    const { doc, robot, name } = named()
    const y = edgeAttachY(doc, robot)
    const south = Math.max(...nodeFootprint(robot).map((p) => p.z))
    // A low camera in the south-east: on its way down to the layer the ray moves west and north, so a ray
    // through the name passes the picture's outline at the base, well to the west of where it crosses the name.
    const through = (onLevel: Vec3): Ray3 =>
      toward(
        { x: onLevel.x + 0.9 * 300, y: y + 300, z: onLevel.z + 1.4 * 300 },
        { x: onLevel.x - 0.9 * y, y: 0, z: onLevel.z - 1.4 * y },
      )
    const onName = { x: 72, y, z: name.top + 2 }
    // At the base that ray is just below the picture's outline (within reach of it), 0.9 * y to the west.
    const atBaseZ = onName.z - 1.4 * y
    expect(atBaseZ).toBeGreaterThan(south)
    expect(atBaseZ).toBeLessThan(south + ATTACH_PX.outside)
    expect(0.9 * y).toBeGreaterThan(5)
    // The ray misses the picture itself.
    expect(pickDropHit(doc, through(onName), (n) => n.id === 'robot')).toBeNull()
    const landing = findLanding(doc, through(onName), options())
    expect(landing?.node.id).toBe('robot')
    expect(landing?.attachment.side).toBe('s')
    expect(placeX(robot, landing)).toBeCloseTo(72, 0)
    // The same a little higher, between the name and the outline: level with the pointer there too.
    const above = { x: 72, y, z: name.top - 1 }
    expect(pickDropHit(doc, through(above), (n) => n.id === 'robot')).toBeNull()
    const higher = findLanding(doc, through(above), options())
    expect(higher?.attachment.side).toBe('s')
    expect(placeX(robot, higher)).toBeCloseTo(72, 0)
  })

  it('in the 3D view the place does not jump at the foot of the south wall: below the attach level it is taken on that level', () => {
    const { doc, robot } = named()
    const y = edgeAttachY(doc, robot)
    const south = Math.max(...nodeFootprint(robot).map((p) => p.z))
    /** The ray of a camera in the south-east that meets the south wall at world x 65, `height` above the layer. */
    const atWall = (height: number): Ray3 =>
      toward({ x: 65 + 0.9 * 300, y: height + 300, z: south + 1.4 * 300 }, { x: 65, y: height, z: south })
    // It is the picture that is pointed at, through its wall.
    expect(pickDropHit(doc, atWall(4), (n) => n.id === 'robot')?.local.z).toBeCloseTo(south, 1)
    // Lower down than connectors attach, the ray is on that level 0.9 east of the wall for every unit below it.
    for (const height of [0.5, 4, 9]) {
      const low = findLanding(doc, atWall(height), options())
      expect(low?.attachment.side).toBe('s')
      expect(placeX(robot, low)).toBeCloseTo(65 + 0.9 * (y - height), 0)
    }
    // At that level the two are the same place, and higher up the wall it is where the ray meets the wall.
    expect(placeX(robot, findLanding(doc, atWall(y), options()))).toBeCloseTo(65, 0)
    expect(placeX(robot, findLanding(doc, atWall(y + 6), options()))).toBeCloseTo(65, 0)
    // Just in front of the foot of the wall, on the layer, it goes on from there without a jump.
    const front = findLanding(doc, toward({ x: 65 + 270, y: 300, z: south + 0.4 + 420 }, { x: 65, y: 0, z: south + 0.4 }), options())
    expect(front?.attachment.side).toBe('s')
    expect(placeX(robot, front)).toBeCloseTo(65 + 0.9 * y, 0)
  })

  it('the readable name under a shape is its name too: on it, and within the catch of it, the south side, level with the pointer', () => {
    const { doc, robot, name } = named()
    // The readable name as the stage draws it: a box 90 wide from the top of the small name to 30 below its
    // room, where the small name's own band (12 px) has long ended.
    const box = { west: 15, east: 105, top: name.top, bottom: name.bottom + 30 }
    const readableName = (node: NodeItem, ray: Ray3): number | null =>
      node.id === 'robot'
        ? Math.hypot(
            Math.max(box.west - ray.origin.x, 0, ray.origin.x - box.east),
            Math.max(box.top - ray.origin.z, 0, ray.origin.z - box.bottom),
          )
        : null
    const foot = name.bottom + 28
    expect(findLanding(doc, down(70, foot), options())).toBeNull()
    for (const x of [-15, 9, 40]) {
      const found = findLanding(doc, down(60 + x, foot), options({ readableName }))
      expect(found?.node.id).toBe('robot')
      expect(found?.attachment.side).toBe('s')
    }
    expect(placeX(robot, findLanding(doc, down(51, foot), options({ readableName })))).toBeCloseTo(51, 0)
    // The catch round it is the catch outside a shape: 11 px below its foot is under the shape, 14 is empty.
    expect(findLanding(doc, down(70, box.bottom + 11), options({ readableName }))?.attachment.side).toBe('s')
    expect(findLanding(doc, down(70, box.bottom + 14), options({ readableName }))).toBeNull()
    // Beside the shape is not under it, as with the small name: level with the picture and past its side
    // (zoomed in, so that the outline is out of reach) a readable name that reaches there gives empty space.
    const outline = nodeFootprint(robot)
    const beside = down(60 + Math.max(...outline.map((p) => p.x)) + 1.5, Math.max(...outline.map((p) => p.z)) - 6)
    expect(findLanding(doc, beside, options({ scaleAt: () => 0.15, readableName: () => 0 }))).toBeNull()
    // The name of the shape at the other end is empty space, and another shape's outline within reach comes first.
    expect(findLanding(doc, down(70, foot), options({ readableName, otherId: 'robot' }))).toBeNull()
    doc.nodes.close = createNode({ id: 'close', layerId: doc.layers[0].id, kind: 'box', x: 60, z: foot + 4 + 40, size: { width: 80, depth: 80, height: 24 } })
    expect(findLanding(doc, down(70, foot), options({ readableName }))?.node.id).toBe('close')
  })

  it('between two names the nearer has the end: on the letters of one, within the catch of its neighbour\'s, it is the first', () => {
    const { doc, name } = named()
    // A second picture to the east, later in the drawing: its readable name begins 6 px from the end of the first one's.
    doc.nodes.second = createNode({ id: 'second', layerId: doc.layers[0].id, artSvg: ROBOT, x: 200, z: 0, label: 'Second' })
    const boxes: Record<string, { west: number; east: number }> = { robot: { west: 15, east: 127 }, second: { west: 133, east: 245 } }
    const readableName = (node: NodeItem, ray: Ray3): number | null => {
      const box = boxes[node.id]
      if (!box) return null
      const beside = Math.max(box.west - ray.origin.x, 0, ray.origin.x - box.east)
      return Math.hypot(beside, Math.max(name.top - ray.origin.z, 0, ray.origin.z - name.bottom - 30))
    }
    // Below both small names' bands, 4 px inside the end of one readable name and 10 px from the other.
    const foot = name.bottom + 28
    expect(findLanding(doc, down(123, foot), options({ readableName }))?.node.id).toBe('robot')
    expect(findLanding(doc, down(137, foot), options({ readableName }))?.node.id).toBe('second')
  })

  it('on the way to a dot of another shape whose dots are up its name takes nothing; on the picture itself the end is the picture\'s', () => {
    const { doc, name } = named()
    // The dots of the box far to the west are up, and the pointer is, or is not, on its way to one of them.
    const wayTo = (onWay: boolean): LandingOptions =>
      options({ snap: true, otherId: 'none', dots: { upId: 'far', nearness: () => null, onWay: () => onWay } })
    expect(findLanding(doc, down(70, name.bottom), wayTo(false))?.node.id).toBe('robot')
    expect(findLanding(doc, down(70, name.bottom), wayTo(true))).toBeNull()
    expect(findLanding(doc, down(60, 0), wayTo(true))?.node.id).toBe('robot')
  })

  it('another shape whose outline is within reach comes before the name', () => {
    const { doc, name } = named()
    const layerId = doc.layers[0].id
    const middle = (name.top + name.bottom) / 2
    // A box whose north edge lies 4 units below the middle of the name.
    doc.nodes.close = createNode({ id: 'close', layerId, kind: 'box', x: 60, z: middle + 4 + 40, size: { width: 80, depth: 80, height: 24 } })
    const landing = findLanding(doc, down(70, middle), options())
    expect(landing?.node.id).toBe('close')
    expect(landing?.attachment.side).toBe('n')
  })

  it('the name of the shape at the other end, and of a shape that is ruled out, is empty space', () => {
    const { doc, name } = named()
    expect(findLanding(doc, down(70, name.bottom), options({ otherId: 'robot' }))).toBeNull()
    expect(findLanding(doc, down(70, name.bottom), options({ accept: (n) => n.id !== 'robot' }))).toBeNull()
  })

  it('a shape that stands on the name is what is pointed at', () => {
    const { doc, name } = named()
    const layerId = doc.layers[0].id
    doc.nodes.onName = createNode({ id: 'onName', layerId, kind: 'box', x: 60, z: name.bottom + 30, size: { width: 80, depth: 80, height: 24 } })
    expect(findLanding(doc, down(70, name.bottom), options())?.node.id).toBe('onName')
  })

  it('a shape with its name on its face has nothing under it', () => {
    const doc = sample()
    doc.nodes.box.label = 'Service'
    // 30 below the south edge of the box (its footprint is 160 by 80).
    expect(findLanding(doc, down(0, 70), options({ otherId: 'text' }))).toBeNull()
  })
})
