import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { layoutDiagram, ZonesTooDeep } from './layout'
import { nested } from './testing/pastAFile'

// Every question whether a place lies in a zone is counted; the answer is the real one.
const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('../model/geometry', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/geometry')>()
  const pointInFootprint: typeof real.pointInFootprint = (node, point) => {
    asked.times++
    return real.pointInFootprint(node, point)
  }
  return { ...real, pointInFootprint }
})

const arrange = (doc: ArchDocument) => layoutDiagram(doc, { layerIds: [doc.layers[0].id], grid: doc.settings.gridSize })

/** So many zones side by side, none in another, and one shape in each. */
function sideBySide(zones: number): ArchDocument {
  const doc = createDocument('Side by side')
  const layerId = doc.layers[0].id
  for (let at = 0; at < zones; at++) {
    doc.nodes[`z${at}`] = createNode({ id: `z${at}`, layerId, kind: 'zone', x: at * 600, z: 0, label: `Z${at}`, size: { width: 400, depth: 400 } })
    doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId, x: at * 600, z: 0, label: `S${at}` })
  }
  return doc
}

describe('what an arrangement asks of the zones of a layer', () => {
  beforeEach(() => {
    asked.times = 0
  })

  it('ends at zones that stand too deep inside one another after a walk over the zones alone: a few questions a zone, whatever stands in them', () => {
    const deep = nested(3000, 100)
    expect(() => arrange(deep)).toThrow(ZonesTooDeep)
    expect(asked.times).toBeLessThanOrEqual(2 * 3000)
  })

  it('asks no more of zones side by side than holding every shape against every zone once would', () => {
    const doc = sideBySide(300)
    const everyShapeAgainstEveryZone = 600 * 300
    expect(arrange(doc).moved).toHaveLength(600)
    expect(asked.times).toBeLessThanOrEqual(everyShapeAgainstEveryZone)
  })
})
