import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, Vec3 } from '../../model/types'
import { slideToReveal } from './reveal'
import type { RevealView } from './reveal'

function docWith(nodes: Array<{ id: string; x: number; z: number; kind?: 'box' | 'person' }>): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  for (const { id, x, z, kind } of nodes) {
    doc.nodes[id] = createNode({ id, layerId: 'base', kind: kind ?? 'box', x, z, size: kind ? undefined : { width: 100, depth: 60, height: 20 } })
  }
  return doc
}

const ROOM = { left: 0, right: 1000, top: 0, bottom: 800 }

/** Looking straight down, one pixel to the unit: a world point (x, z) is drawn at (x, z). */
const flat: RevealView = {
  project: (p) => ({ x: p.x, y: p.z }),
  onPlane: (at, planeY) => ({ x: at.x, y: planeY, z: at.y }),
  room: ROOM,
}

/**
 * A lens looking north from the south, 600 above the ground: what is further away is drawn smaller and higher
 * up the screen, and what is south of the camera is behind it.
 */
const EYE: Vec3 = { x: 500, y: 600, z: 1400 }
const FOCAL = 900
const lens: RevealView = {
  project: (p) => {
    const depth = EYE.z - p.z
    if (depth <= 1) return null
    return { x: 500 + ((p.x - EYE.x) * FOCAL) / depth, y: 100 + ((EYE.y - p.y) * FOCAL) / depth }
  },
  onPlane: (at, planeY) => {
    const drop = at.y - 100
    if (drop <= 0) return null
    const depth = ((EYE.y - planeY) * FOCAL) / drop
    return { x: EYE.x + ((at.x - 500) * depth) / FOCAL, y: planeY, z: EYE.z - depth }
  },
  room: ROOM,
}

/** Where the shape is drawn once the camera has slid. */
function drawn(view: RevealView, doc: ArchDocument, id: string, slide: { x: number; z: number }) {
  const n = doc.nodes[id]
  const xs: number[] = []
  const ys: number[] = []
  for (const dx of [-n.size.width / 2, n.size.width / 2]) {
    for (const dz of [-n.size.depth / 2, n.size.depth / 2]) {
      for (const y of [0, n.size.height]) {
        const p = view.project({ x: n.position.x + dx - slide.x, y, z: n.position.z + dz - slide.z })!
        xs.push(p.x)
        ys.push(p.y)
      }
    }
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

describe('sliding the view to bring a shape in', () => {
  it('does not move for a shape that is in view already', () => {
    const doc = docWith([{ id: 'a', x: 500, z: 400 }])
    expect(slideToReveal(doc, flat, ['a'])).toEqual({ x: 0, z: 0 })
  })

  it('slides just far enough for a shape off one side', () => {
    const doc = docWith([{ id: 'a', x: 1200, z: 400 }])
    // Its east edge is at 1250: the camera slides 250 east, and no way north or south.
    const slide = slideToReveal(doc, flat, ['a'])!
    expect(slide.x).toBeCloseTo(250)
    expect(slide.z).toBeCloseTo(0)
  })

  it('slides both ways for a shape off a corner', () => {
    const doc = docWith([{ id: 'a', x: -100, z: 900 }])
    const slide = slideToReveal(doc, flat, ['a'])!
    expect(slide.x).toBeCloseTo(-150)
    expect(slide.z).toBeCloseTo(130)
  })

  it('makes room for the name under the shape too', () => {
    const doc = docWith([{ id: 'p', x: 500, z: 760, kind: 'person' }])
    const person = doc.nodes.p
    // The shape itself ends at 796, inside the room; its name runs on below it.
    expect(760 + person.size.depth / 2).toBeLessThan(800)
    expect(slideToReveal(doc, flat, ['p'])!.z).toBeGreaterThan(4)
  })

  it('through a lens, brings the shape inside the room without changing what the camera is', () => {
    // Far to the east, and far to the north where things are drawn small and high.
    for (const [x, z] of [
      [2600, 300],
      [500, -4000],
      [-900, 1150],
    ]) {
      const doc = docWith([{ id: 'a', x, z }])
      const slide = slideToReveal(doc, lens, ['a'])!
      const box = drawn(lens, doc, 'a', slide)
      expect(box.left).toBeGreaterThanOrEqual(ROOM.left - 1)
      expect(box.right).toBeLessThanOrEqual(ROOM.right + 1)
      expect(box.top).toBeGreaterThanOrEqual(ROOM.top - 1)
      expect(box.bottom).toBeLessThanOrEqual(ROOM.bottom + 1)
    }
  })

  it('starts from the shape it was added beside when the new one is behind the camera', () => {
    // The new shape is south of the camera: it cannot be drawn at all from here.
    const doc = docWith([
      { id: 'source', x: 500, z: 1000 },
      { id: 'new', x: 500, z: 1500 },
    ])
    expect(lens.project({ x: 500, y: 0, z: 1500 })).toBeNull()
    expect(slideToReveal(doc, lens, ['new'])).toBeNull()
    const slide = slideToReveal(doc, lens, ['new'], 'source')!
    const box = drawn(lens, doc, 'new', slide)
    expect(box.bottom).toBeLessThanOrEqual(ROOM.bottom + 1)
    expect(box.top).toBeGreaterThanOrEqual(ROOM.top - 1)
  })

  it('has no answer for shapes that are not there', () => {
    expect(slideToReveal(docWith([]), flat, ['gone'])).toBeNull()
  })
})
