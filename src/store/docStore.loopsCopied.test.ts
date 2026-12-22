import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, HomeLoop } from '../model/types'
import { useDoc } from './docStore'

/**
 * Copies of shapes of the drawing bring the loops between them: a fragment that says nothing of loops is a copy
 * of shapes that stand in the drawing, and one that says its loops, even none, brings what it says.
 */

const s = () => useDoc.getState()
const loops = () => homeLoopsOf(s().doc)

/** From the pier to the buoy and back. */
const TIDE: HomeLoop = { id: 'w1', home: 'pier', end: 'buoy', color: '#ff9d5c', wide: 0.3, backLabel: 'ebb' }

/** Three shapes in a row, `TIDE` between the first two. */
function harbour(): ArchDocument {
  const doc = createDocument('Harbour')
  ;['pier', 'buoy', 'crane'].forEach((id, at) => (doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: at * 240, z: 0, label: id })))
  doc.loops = { w1: TIDE }
  return doc
}

const shapes = (...ids: string[]) => ids.map((id) => s().doc.nodes[id])
const beside = () => ({ offset: { x: 0, z: 240 }, fallbackLayerId: s().doc.layers[0].id })

describe('copies of shapes of the drawing', () => {
  beforeEach(() => s().setDocument(harbour()))

  it('bring the loop between them under a new id, with no word of loops handed', () => {
    const created = s().insertFragment({ nodes: shapes('pier', 'buoy'), edges: [] }, beside())
    const [pier, buoy] = created.nodeIds
    expect(created.homeLoopIds).toHaveLength(1)
    expect(created.homeLoopIds?.[0]).not.toBe('w1')
    expect(loops()).toEqual([TIDE, { ...TIDE, id: created.homeLoopIds?.[0], home: pier, end: buoy }])
  })

  it('bring none where one shape of the pair is copied alone', () => {
    const created = s().insertFragment({ nodes: shapes('pier', 'crane'), edges: [] }, beside())
    expect(created.homeLoopIds).toBeUndefined()
    expect(loops()).toEqual([TIDE])
  })

  it('are taken with their loop by one Undo and brought back by Redo', () => {
    const created = s().insertFragment({ nodes: shapes('pier', 'buoy'), edges: [] }, beside())
    s().undo()
    expect(Object.keys(s().doc.nodes)).toEqual(['pier', 'buoy', 'crane'])
    expect(loops()).toEqual([TIDE])
    s().redo()
    expect(Object.keys(s().doc.nodes)).toHaveLength(5)
    expect(loops().map((loop) => loop.id)).toEqual(['w1', created.homeLoopIds?.[0]])
  })
})

describe('a fragment that says its loops', () => {
  beforeEach(() => s().setDocument(harbour()))

  it('brings none where it says none, although its shapes bear the ids of shapes of the drawing with a loop', () => {
    const created = s().insertFragment({ nodes: shapes('pier', 'buoy'), edges: [], homeLoops: {} }, beside())
    expect(created.nodeIds).toHaveLength(2)
    expect(created.homeLoopIds).toBeUndefined()
    expect(loops()).toEqual([TIDE])
  })

  it('brings the loops that it says and not the loop of the drawing between shapes of those ids', () => {
    const swell: HomeLoop = { id: 'w1', home: 'buoy', end: 'pier', color: '#41e0ff' }
    const created = s().insertFragment({ nodes: shapes('pier', 'buoy'), edges: [], homeLoops: { w1: swell } }, beside())
    const [pier, buoy] = created.nodeIds
    expect(loops()).toEqual([TIDE, { ...swell, id: created.homeLoopIds?.[0], home: buoy, end: pier }])
  })
})
