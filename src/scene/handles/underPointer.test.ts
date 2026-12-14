import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { innerOfZones, shapeBeforeZone, zonesRound } from './underPointer'

/** A box in a zone that stands in a larger zone, a zone beside them, and a box outside every zone. */
function nested(): ArchDocument {
  const doc = createDocument('t')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'inner', layerId, kind: 'zone', x: 0, z: 0, size: { width: 300, depth: 200 } }),
    createNode({ id: 'outer', layerId, kind: 'zone', x: 0, z: 0, size: { width: 800, depth: 600 } }),
    createNode({ id: 'beside', layerId, kind: 'zone', x: 900, z: 0, size: { width: 300, depth: 200 } }),
    createNode({ id: 'box', layerId, kind: 'box', x: 40, z: 20 }),
    createNode({ id: 'free', layerId, kind: 'box', x: 900, z: 500 }),
  ]) {
    doc.nodes[node.id] = node
  }
  return doc
}

const ids = (nodes: readonly NodeItem[]) => nodes.map((node) => node.id)

describe('the zones a shape stands in', () => {
  const doc = nested()

  it('are its own zone and every zone round that one, innermost first', () => {
    expect(ids(zonesRound(doc, doc.nodes.box))).toEqual(['inner', 'outer'])
    expect(ids(zonesRound(doc, doc.nodes.inner))).toEqual(['outer'])
  })

  it('are none for a shape outside every zone, and for the outermost zone', () => {
    expect(zonesRound(doc, doc.nodes.free)).toEqual([])
    expect(zonesRound(doc, doc.nodes.outer)).toEqual([])
  })
})

describe('of two zones under the pointer', () => {
  const doc = nested()

  it('the one that stands in the other is the inner one, whichever is asked first', () => {
    expect(innerOfZones(doc, doc.nodes.inner, doc.nodes.outer)).toBe(true)
    expect(innerOfZones(doc, doc.nodes.outer, doc.nodes.inner)).toBe(false)
  })

  it('neither is where they lie side by side, and no shape that is no zone is ever the inner one', () => {
    expect(innerOfZones(doc, doc.nodes.inner, doc.nodes.beside)).toBeNull()
    expect(innerOfZones(doc, doc.nodes.box, doc.nodes.free)).toBeNull()
    expect(innerOfZones(doc, doc.nodes.box, doc.nodes.inner)).toBeNull()
  })
})

describe('a shape before a zone', () => {
  const doc = nested()
  const all = Object.values(doc.nodes)

  it('asks among the shapes that are no zones first, and takes what is found there', () => {
    const asked: string[][] = []
    const found = shapeBeforeZone((among) => {
      asked.push(ids(all.filter(among)))
      return 'a shape'
    })
    expect(found).toBe('a shape')
    expect(asked).toEqual([['box', 'free']])
  })

  it('asks among the zones only where no shape is found, and says there that the shapes still stand in front', () => {
    const turns: Array<{ among: string[]; inFront: string[] }> = []
    const found = shapeBeforeZone((among, inFront) => {
      turns.push({ among: ids(all.filter(among)), inFront: ids(all.filter(inFront)) })
      return turns.length === 2 ? 'a zone' : null
    })
    expect(found).toBe('a zone')
    expect(turns).toEqual([
      { among: ['box', 'free'], inFront: [] },
      { among: ['inner', 'outer', 'beside'], inFront: ['box', 'free'] },
    ])
  })
})
