import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nodeFootprint } from '../../geometry/outline'
import { ROUTE_METRICS } from '../../geometry/routing'
import { createDocument, createNode } from '../../model/defaults'
import { nodeBaseY, rotateLocal } from '../../model/geometry'
import type { ArchDocument, EdgeEnd, Vec3 } from '../../model/types'
import { nameRoom } from '../nodes/labelLayout'
import { endFor, sameEnd, standsOnDot } from './attach'
import type { Attachment } from './attach'
import type { Ray3 } from './axisMath'
import { findLanding, rayEntry } from './dropTarget'
import type { LandingOptions } from './dropTarget'

/**
 * The height of an end let go on the wall of a shape that stands tall (ARCHITECTURE.md 4.14): what the ray
 * answers, what the rule makes of it, and the end that is written. Every camera is far off, with one world
 * unit for a pixel across the view.
 */

function toward(from: Vec3, to: Vec3): Ray3 {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
  const len = Math.hypot(d.x, d.y, d.z)
  return { origin: from, direction: { x: d.x / len, y: d.y / len, z: d.z / len } }
}

function down(x: number, z: number): Ray3 {
  return { origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } }
}

type Kind = Parameters<typeof createNode>[0]

/** A drawing with one shape "wall" at the middle of the stage, and a low box "far" away from it. */
function drawing(wall: Partial<Kind> = {}): ArchDocument {
  const doc = createDocument('t')
  const layerId = doc.layers[0].id
  doc.nodes.wall = createNode({ id: 'wall', layerId, kind: 'box', x: 0, z: 0, size: { width: 200, depth: 120, height: 120 }, ...wall })
  doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: -600, z: 0 })
  return doc
}

const CAMERAS = {
  /** The wall before the eye. */
  before: { out: 540, aside: 0, up: 240 },
  /** The wall at the side of the eye. */
  aside: { out: 380, aside: 380, up: 240 },
} as const

/**
 * The pointer's ray to the south wall of "wall", `along` world units from its middle, `height` over its base.
 * It is aimed a hair inside the wall, so that no rounding puts it beside the shape.
 */
function onWall(doc: ArchDocument, height: number, camera: keyof typeof CAMERAS = 'before', along = 0): Ray3 {
  const node = doc.nodes.wall
  const { out, aside, up } = CAMERAS[camera]
  const at = rotateLocal(node, along, node.size.depth / 2 - 0.01)
  const eye = rotateLocal(node, along + aside, node.size.depth / 2 + out)
  const base = nodeBaseY(doc, node)
  return toward({ x: node.position.x + eye.x, y: base + height + up, z: node.position.z + eye.z }, { x: node.position.x + at.x, y: base + height, z: node.position.z + at.z })
}

function landing(doc: ArchDocument, ray: Ray3, patch: Partial<LandingOptions> = {}): Attachment | undefined {
  return findLanding(doc, ray, { accept: () => true, otherId: 'far', snap: true, scaleAt: () => 1, ...patch })?.attachment
}

/** The rise that a landing says: a number, or 'none' where it has no such word. */
function rise(found: Attachment | undefined): number | 'none' {
  if (!found || found.side === 'auto') return 'none'
  return found.rise ?? 'none'
}

describe('where a ray comes into a shape, and how high', () => {
  const doc = drawing()
  const node = doc.nodes.wall

  it('through a wall it says how high over the base of the shape', () => {
    expect(rayEntry(onWall(doc, 40), node, 0)?.height).toBeCloseTo(40, 1)
    expect(rayEntry(onWall(doc, 100, 'aside', 60), node, 0)?.height).toBeCloseTo(100, 1)
  })

  it('through the top face it says the top; from straight above and from below it says no height', () => {
    const topFace = toward({ x: 0, y: 600, z: 500 }, { x: 0, y: 120, z: 20 })
    expect(rayEntry(topFace, node, 0)).toMatchObject({ local: { x: 0 } })
    expect(rayEntry(topFace, node, 0)?.height).toBeCloseTo(120, 5)
    expect(rayEntry(down(30, 10), node, 0)?.height).toBeUndefined()
    // The flat view looks down with the tilt of a millionth that its camera keeps.
    expect(rayEntry(toward({ x: 30, y: 5000, z: 10 }, { x: 30.005, y: 0, z: 10 }), node, 0)?.height).toBeUndefined()
    expect(rayEntry(toward({ x: 0, y: -300, z: 20 }, { x: 0, y: 0, z: 10 }), node, 0)?.height).toBeUndefined()
  })
})

describe('an end let go on the wall of a shape that stands tall stays at that height', () => {
  for (const camera of ['before', 'aside'] as const) {
    describe(`a box 120 high, the wall ${camera} the eye`, () => {
      const doc = drawing()

      it('a third of the way up it says a third', () => {
        expect(landing(doc, onWall(doc, 40, camera))).toMatchObject({ side: 's', rise: 0.333 })
      })

      it('close to the middle of the wall it stands on the middle', () => {
        expect(rise(landing(doc, onWall(doc, 66, camera)))).toBe(0.5)
        expect(rise(landing(doc, onWall(doc, 55, camera)))).toBe(0.5)
      })

      it('close to the top of the wall it stands on the top', () => {
        expect(rise(landing(doc, onWall(doc, 112, camera)))).toBe(1)
      })

      it('close to the foot and under it it says the foot, and the end is written without a rise, also one that had one there', () => {
        const had: EdgeEnd = { nodeId: 'wall', side: 's', offset: 0.4, rise: 0.7 }
        for (const height of [18, 12, 4]) {
          const found = landing(doc, onWall(doc, height, camera, 40))!
          expect(rise(found)).toBe(0)
          const end = endFor(doc.nodes.wall, found, had)
          expect('rise' in end).toBe(true)
          expect(end.rise).toBeUndefined()
        }
      })

      it('with the snap off no place holds: the end stays at the very height', () => {
        expect(rise(landing(doc, onWall(doc, 66, camera), { snap: false }))).toBe(0.55)
        expect(rise(landing(doc, onWall(doc, 112, camera), { snap: false }))).toBe(0.933)
        expect(rise(landing(doc, onWall(doc, 18, camera), { snap: false }))).toBe(0.15)
      })
    })
  }

  it('the place along the side is found as it is without a height: a corner of the wall at its top is the end of the side and the top', () => {
    const doc = drawing()
    expect(landing(doc, onWall(doc, 114, 'before', 95))).toEqual({ side: 's', offset: 1, rise: 1 })
    expect(landing(doc, onWall(doc, 40, 'before', 40))).toEqual({ side: 's', offset: 0.408, rise: 0.333 })
  })

  it('on a wall 40 high an end let go between the middle and the top stays where it was let go', () => {
    const doc = drawing({ size: { width: 200, depth: 120, height: 40 } })
    expect(rise(landing(doc, onWall(doc, 30)))).toBe(0.75)
    expect(rise(landing(doc, onWall(doc, 23)))).toBe(0.5)
    expect(rise(landing(doc, onWall(doc, 36)))).toBe(1)
  })

  for (const [name, shape] of [
    ['a database', { kind: 'cylinder' }],
    ['a box turned by 30 degrees', { rotation: Math.PI / 6 }],
  ] as const) {
    it(`${name}: a third of the way up a third, close to the middle the middle, close to the top the top`, () => {
      const doc = drawing({ ...shape, size: { width: 160, depth: 160, height: 120 } })
      expect(rise(landing(doc, onWall(doc, 40)))).toBe(0.333)
      expect(rise(landing(doc, onWall(doc, 64)))).toBe(0.5)
      expect(rise(landing(doc, onWall(doc, 113)))).toBe(1)
    })
  }
})

describe('through the south wall of a tall shape that has its name written underneath', () => {
  it('under the height at which a line meets the shape it says the foot, and higher up the height of the pointer', () => {
    const doc = createDocument('t')
    const layerId = doc.layers[0].id
    const picture = createNode({ id: 'wall', layerId, artSvg: readFileSync(fileURLToPath(new URL('../../art/testing/robot.svg', import.meta.url)), 'utf8'), x: 60, z: 0, label: 'Robot' })
    picture.size = { ...picture.size, height: 120 }
    doc.nodes.wall = picture
    doc.nodes.far = createNode({ id: 'far', layerId, kind: 'box', x: -320, z: 0 })
    expect(nameRoom(picture, ROUTE_METRICS.captionClear)).not.toBeNull()
    const south = Math.max(...nodeFootprint(picture).map((p) => p.z))
    /** The ray of a camera in the south-east that meets the south wall at world x 65, `height` above the layer. */
    const atWall = (height: number) => toward({ x: 65 + 0.9 * 300, y: height + 300, z: south + 1.4 * 300 }, { x: 65, y: height, z: south - 0.01 })

    const low = landing(doc, atWall(4), { snap: false })!
    expect(low).toMatchObject({ side: 's', rise: 0 })
    expect(endFor(picture, low, { nodeId: 'wall', side: 's', offset: 0.2, rise: 0.7 }).rise).toBeUndefined()
    expect(landing(doc, atWall(60), { snap: false })).toMatchObject({ side: 's', rise: 0.5 })
  })
})

describe('where the pointer says no height', () => {
  it('on the wall of a shape 32 high and of a zone', () => {
    const low = drawing({ size: { width: 200, depth: 120, height: 32 } })
    expect(landing(low, onWall(low, 20))).toMatchObject({ side: 's' })
    expect(rise(landing(low, onWall(low, 20)))).toBe('none')
    const zone = drawing({ kind: 'zone', size: { width: 200, depth: 120, height: 120 } })
    expect(rise(landing(zone, onWall(zone, 60)))).toBe('none')
  })

  it('from straight above, all over a tall shape and just off it', () => {
    const doc = drawing()
    let landed = 0
    for (let x = -108; x <= 108; x += 12) {
      for (let z = -68; z <= 68; z += 8) {
        const found = landing(doc, down(x, z))
        if (found) landed++
        expect(rise(found)).toBe('none')
      }
    }
    expect(landed).toBeGreaterThan(300)
  })

  it('on the top face of a shape 32 high, and over the middle of the top face of a tall one, where the end attaches automatically', () => {
    const low = drawing({ size: { width: 200, depth: 120, height: 32 } })
    expect(landing(low, toward({ x: 40, y: 600, z: 500 }, { x: 40, y: 32, z: 56 }))).toEqual({ side: 's', offset: 0.408 })
    const doc = drawing()
    expect(landing(doc, toward({ x: 0, y: 600, z: 500 }, { x: 5, y: 120, z: 5 }))).toEqual({ side: 'auto' })
  })
})

describe('the top edge of a tall wall', () => {
  /** The pointer on the top face of "wall", 40 world units east of its middle and `inside` units behind its south edge. */
  const onTopFace = (inside: number) => toward({ x: 40, y: 600, z: 500 }, { x: 40, y: 120, z: 60 - inside })

  it('an end let go just under the edge, on the wall, and just over it, on the top face, stands at the top at the same place', () => {
    const doc = drawing()
    const top = { side: 's', offset: 0.408, rise: 1 }
    expect(landing(doc, onWall(doc, 116, 'before', 40))).toEqual(top)
    expect(landing(doc, onTopFace(4))).toEqual(top)
    expect(landing(doc, onTopFace(4), { snap: false })).toEqual(top)
  })

  it('anywhere on the top face off its middle the end stands at the top of the side beside the pointer', () => {
    const doc = drawing()
    expect(landing(doc, onTopFace(104))).toMatchObject({ side: 'n', rise: 1 })
  })
})

describe('the end that an attachment makes spells its height out', () => {
  const doc = drawing()
  const node = doc.nodes.wall
  const had: EdgeEnd = { nodeId: 'wall', side: 's', offset: 0.4, rise: 0.7 }

  it('where the attachment says a height, that one', () => {
    expect(endFor(node, { side: 'e', offset: 0.2, rise: 0.5 }, had)).toEqual({ nodeId: 'wall', side: 'e', offset: 0.2, rise: 0.5 })
  })

  it('where it says none, an end of the same shape keeps the height it had, and an end of another shape has none', () => {
    expect(endFor(node, { side: 'n', offset: 0.3 }, had).rise).toBe(0.7)
    expect(endFor(node, { side: 'auto' }, had).rise).toBe(0.7)
    const other: EdgeEnd = { ...had, nodeId: 'far' }
    for (const end of [endFor(node, { side: 'n', offset: 0.3 }, other), endFor(node, { side: 'n', offset: 0.3 })]) {
      expect('rise' in end).toBe(true)
      expect(end.rise).toBeUndefined()
    }
  })

  it('on the middle of a side, where the dot holds an end, it is at the foot whatever it had', () => {
    expect(standsOnDot({ side: 'n', offset: 0 })).toBe(true)
    expect(endFor(node, { side: 'n', offset: 0 }, had).rise).toBeUndefined()
  })

  it('an attachment on the middle of a side at a height stands on no dot', () => {
    expect(standsOnDot({ side: 'n', offset: 0, rise: 0.5 })).toBe(false)
    expect(standsOnDot({ side: 'n', offset: 0, rise: 0 })).toBe(true)
    expect(standsOnDot({ side: 'n', offset: 0.3 })).toBe(false)
    expect(standsOnDot({ side: 'auto' })).toBe(false)
  })

  it('two ends at the same place are the same end only at the same height', () => {
    const low: EdgeEnd = { nodeId: 'wall', side: 's', offset: 0.4 }
    expect(sameEnd(had, { ...had })).toBe(true)
    expect(sameEnd(had, low)).toBe(false)
    expect(sameEnd(had, { ...had, rise: 0.5 })).toBe(false)
    expect(sameEnd(low, { ...low, rise: undefined })).toBe(true)
  })
})
