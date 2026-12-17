import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { pointInFootprint } from '../model/geometry'
import { matchShapes } from '../model/shapeFilter'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { applyOps } from './ops'

// The walks of a drawing for one id or label, and the shapes that a moving zone is asked about, are watched; both are the real ones.
vi.mock('../model/shapeFilter', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/shapeFilter')>()
  return { ...real, matchShapes: vi.fn(real.matchShapes) }
})
vi.mock('../model/geometry', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/geometry')>()
  return { ...real, pointInFootprint: vi.fn(real.pointInFootprint) }
})

/** A drawing of so many shapes f0, f1, … labelled F0, F1, …, in rows of 200, each row a little further right than the one before. */
function rows(count: number): ArchDocument {
  const doc = createDocument('Rows')
  const first = createNode({ id: 'f0', layerId: doc.layers[0].id, x: 0, z: 0, label: 'F0' })
  for (let at = 0; at < count; at++) {
    doc.nodes[`f${at}`] = { ...structuredClone(first), id: `f${at}`, label: `F${at}`, position: { x: (at % 200) * 300 + Math.floor(at / 200), z: Math.floor(at / 200) * 300 + (at % 200) } }
  }
  return doc
}

const times = <T>(count: number, entry: T): T[] => Array.from({ length: count }, () => entry)
const labels = (doc: ArchDocument): string[] => Object.values(doc.nodes).map((node) => node.label)

describe('what alignShapes costs at the door, by counts', () => {
  it('10,000 shapes named by their 10,000 labels walk the drawing for none of them, and land where the same list by ids lands them', () => {
    const drawing = rows(10_000)
    const walks = vi.mocked(matchShapes)
    const byIds = applyOps(drawing, [{ op: 'alignShapes', shapes: Object.keys(drawing.nodes), how: 'left' }])
    walks.mockClear()
    const byLabels = applyOps(drawing, [{ op: 'alignShapes', shapes: labels(drawing), how: 'left' }])
    expect(walks).not.toHaveBeenCalled()
    expect(byLabels.results[0]).toMatchObject({ say: 'Moved 9,999 of the 10,000 shapes into line.' })
    expect(byLabels).toEqual(byIds)
  })

  it('one name written 10,000 times is looked for once', () => {
    const drawing = rows(400)
    const walks = vi.mocked(matchShapes)
    walks.mockClear()
    const { results } = applyOps(drawing, [{ op: 'alignShapes', shapes: [...times(10_000, ' f0 '), ...times(10_000, 'F1'), 'f2'], how: 'top' }])
    // The label to the letter is read with the labels of the drawing; the id with spaces round it and the bare id are asked once each.
    expect(walks).toHaveBeenCalledTimes(2)
    expect(results[0]).toMatchObject({ say: 'Moved 2 of the 3 shapes into line.' })
  })

  it('a drawing of as many shapes as a file holds, with every shape named, is lined up and spaced', () => {
    const drawing = rows(LIMITS.nodes)
    const all = Object.keys(drawing.nodes)
    const { doc, results } = applyOps(drawing, [
      { op: 'alignShapes', shapes: all, how: 'spreadAcross' },
      { op: 'alignShapes', shapes: all, how: 'left' },
    ])
    expect(results[0].ids?.length).toBeGreaterThan(LIMITS.nodes - 400)
    expect(results[1]).toMatchObject({ say: 'Moved 19,999 of the 20,000 shapes into line.' })
    expect(new Set(Object.values(doc.nodes).map((node) => node.position.x))).toEqual(new Set([drawing.nodes.f0.position.x]))
  }, 120_000)

  it('asks, for each zone that moves, about no more shapes than the drawing has: 50 zones that carry four shapes each among 1,000 others', () => {
    const drawing = rows(1_000)
    const layerId = drawing.layers[0].id
    const zones = Array.from({ length: 50 }, (_, at) => `z${at}`)
    zones.forEach((id, at) => {
      const x = 100_000 + at * 1_000
      const z = at * 37
      drawing.nodes[id] = createNode({ id, layerId, kind: 'zone', x, z, size: { width: 800, depth: 600 } })
      for (let inside = 0; inside < 4; inside++) drawing.nodes[`${id}s${inside}`] = createNode({ id: `${id}s${inside}`, layerId, x: x - 300 + inside * 200, z })
    })
    const asked = vi.mocked(pointInFootprint)
    asked.mockClear()
    const { results } = applyOps(drawing, [{ op: 'alignShapes', shapes: zones, how: 'top' }])
    const moved = 49
    expect(results[0]).toMatchObject({ say: `Moved ${moved} of the 50 shapes into line, and the 196 shapes inside the zones moved with them.` })
    expect(results[0].ids).toHaveLength(moved * 5)
    // Every moving zone is asked about each smaller shape of its layer once: the 1,000 others and the 200 that stand in zones.
    expect(asked).toHaveBeenCalledTimes(moved * 1_200)
    expect(asked.mock.calls.length).toBeLessThanOrEqual(moved * Object.keys(drawing.nodes).length)
  })
})
