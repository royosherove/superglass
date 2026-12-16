import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { shapeIntoLook } from './palette'

// The shapes that are laid into a look one by one are counted; the look does what it does.
vi.mock('./palette', async (original) => {
  const real = await original<typeof import('./palette')>()
  return { ...real, shapeIntoLook: vi.fn(real.shapeIntoLook) }
})

/** 200 boxes, in a look or in none. */
function drawing(look?: 'dark' | 'neon'): ArchDocument {
  const doc = createDocument('Two hundred')
  for (let index = 0; index < 200; index += 1) doc.nodes[`n${index}`] = createNode({ id: `n${index}`, kind: 'box', layerId: doc.groundLayerId, x: index % 20, z: Math.floor(index / 20) })
  return look ? applyOps(doc, [{ op: 'setSettings', palette: look }]).doc : doc
}

const ADDS = [
  { op: 'addShape', id: 'box', kind: 'box', label: 'Box' },
  { op: 'addShape', id: 'data', concept: 'database', label: 'Data' },
  { op: 'addShape', id: 'zone', kind: 'zone', label: 'Zone' },
  { op: 'wrapShapes', shapes: ['n0', 'n1'], id: 'wrap', label: 'Wrap' },
]

const laid = vi.mocked(shapeIntoLook)
beforeEach(() => {
  laid.mockClear()
})

describe('how many shapes a step lays into the look when it adds shapes to a drawing of 200', () => {
  it('none in a drawing in no look, by operations and by steps of the store', () => {
    applyOps(drawing(), ADDS)
    useDoc.getState().setDocument(drawing())
    useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.groundLayerId, x: 900, z: 900 })
    useDoc.getState().wrapNodes(['n0', 'n1'], { kind: 'roundedBox', label: 'Wrap' })
    expect(laid).not.toHaveBeenCalled()
  })

  it.each(['dark', 'neon'] as const)('in %s each new shape once and no other: four by four operations, two by two steps of the store', (look) => {
    applyOps(drawing(look), ADDS)
    expect(laid.mock.calls.map(([node]) => node.id)).toEqual(['box', 'data', 'zone', 'wrap'])
    laid.mockClear()
    useDoc.getState().setDocument(drawing(look))
    const added = useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.groundLayerId, x: 900, z: 900 })
    const wrap = useDoc.getState().wrapNodes(['n0', 'n1'], { kind: 'roundedBox', label: 'Wrap' })
    expect(laid.mock.calls.map(([node]) => node.id)).toEqual([added, wrap])
  })
})
