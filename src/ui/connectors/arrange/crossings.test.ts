import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { countCrossings, cutsBetween, drawnConnectors, legsCut, planLegs } from './crossings'

const leg = (ax: number, az: number, bx: number, bz: number) => ({ ax, az, bx, bz })

/** Four shapes at the corners of a square, and the two diagonals as straight connectors: one crossing. */
function cross(): ArchDocument {
  const doc = createDocument('Cross')
  const layer = doc.layers[0].id
  for (const [id, x, z] of [['a', 0, 0], ['b', 600, 400], ['c', 600, 0], ['d', 0, 400]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', routing: 'straight' })
  doc.edges.cd = createEdge({ id: 'cd', source: 'c', target: 'd', routing: 'straight' })
  return doc
}

describe('a crossing: two legs of two connectors that cut each other on the plan', () => {
  it('counts legs that cut, and not legs that touch, share an end or run side by side', () => {
    expect(legsCut(leg(0, 0, 10, 0), leg(5, -5, 5, 5))).toBe(true)
    expect(legsCut(leg(0, 0, 10, 10), leg(0, 10, 10, 0))).toBe(true)
    // An end that lies on the other leg touches it.
    expect(legsCut(leg(0, 0, 10, 0), leg(5, 0, 5, 5))).toBe(false)
    // A shared end.
    expect(legsCut(leg(0, 0, 10, 0), leg(10, 0, 10, 10))).toBe(false)
    // Side by side, and along one line.
    expect(legsCut(leg(0, 0, 10, 0), leg(0, 3, 10, 3))).toBe(false)
    expect(legsCut(leg(0, 0, 10, 0), leg(5, 0, 15, 0))).toBe(false)
    // Apart.
    expect(legsCut(leg(0, 0, 10, 0), leg(20, -5, 20, 5))).toBe(false)
    expect(cutsBetween([leg(0, 0, 10, 0), leg(10, 0, 10, 10)], [leg(5, -5, 5, 5), leg(5, 5, 15, 5)])).toBe(2)
  })

  it('reads a route from its corner points: the part that rises between two layers has no length on the plan', () => {
    const points = [
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
      { x: 100, y: 120, z: 0 },
      { x: 100, y: 120, z: 80 },
    ]
    expect(planLegs(points)).toEqual([leg(0, 0, 100, 0), leg(100, 0, 100, 80)])
  })

  it('counts one crossing where two connectors cross once, in one layer and across two layers alike', () => {
    const doc = cross()
    expect(countCrossings(doc)).toBe(1)
    // The same drawing with one connector on a layer of its own: the flat view overlays the layers.
    const upper = createLayer('Upper', 1, 'upper')
    doc.layers.push(upper)
    doc.nodes.c.layerId = 'upper'
    doc.nodes.d.layerId = 'upper'
    expect(countCrossings(structuredClone(doc))).toBe(1)
  })

  it('counts among the connectors that are drawn: a hidden layer takes its connectors with it', () => {
    const doc = cross()
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    doc.nodes.c.layerId = 'upper'
    doc.nodes.d.layerId = 'upper'
    doc.layers[1].visible = false
    expect(drawnConnectors(doc).map((edge) => edge.id)).toEqual(['ab'])
    expect(countCrossings(doc)).toBe(0)
  })
})
