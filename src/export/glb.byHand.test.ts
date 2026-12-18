import type * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { linePasses } from '../scene/edges/byHand'
import { buildModel } from './glb'

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

/** Two boxes 600 apart and a third below, with a solid and a dashed connector, under a set. */
function drawing(theme: string): ArchDocument {
  const doc = createDocument('Lines')
  doc.settings.shapeTheme = theme
  const layerId = doc.layers[0].id
  for (const [id, x, z] of [['n-a', 0, 0], ['n-b', 600, 0], ['n-c', 600, 400]] as const) doc.nodes[id] = createNode({ id, kind: 'box', layerId, x, z, label: id })
  doc.edges['e-solid'] = createEdge({ id: 'e-solid', source: 'n-a', target: 'n-c' })
  doc.edges['e-dashed'] = createEdge({ id: 'e-dashed', source: 'n-a', target: 'n-b', style: { dash: 'dashed' } })
  return doc
}

/** Every place of every solid of the connectors of the 3D model of a drawing. */
function connectorPlaces(doc: ArchDocument): number[][] {
  const { root, dispose } = buildModel(doc, { labels: false })
  const places: number[][] = []
  root.getObjectByName('Connectors')?.traverse((object) => {
    const position = (object as THREE.Mesh).geometry?.getAttribute('position')
    if (position) places.push(Array.from(position.array))
  })
  dispose()
  return places
}

describe('the 3D model file of a drawing whose lines are drawn by hand', () => {
  it('gets the exact line of every connector: the very solids of the same drawing under a set of exact lines', () => {
    expect(linePasses(drawing('quill'))).toBe(2)
    const byHand = connectorPlaces(drawing('quill'))
    expect(byHand.length).toBeGreaterThanOrEqual(2)
    expect(byHand).toEqual(connectorPlaces(drawing(CLASSIC_THEME)))
  })
})
