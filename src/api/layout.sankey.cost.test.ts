import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { layoutDiagram } from './layout'
import { applyOps } from './ops'

// Every reading of the Sankeys of a diagram is counted; the answer is the real one.
const read = vi.hoisted(() => ({ times: 0 }))
vi.mock('../model/sankey', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/sankey')>()
  const readSankeys: typeof real.readSankeys = (content) => {
    read.times++
    return real.readSankeys(content)
  }
  return { ...real, readSankeys }
})

/** A Sankey of three bars beside a chain of four plain shapes, and on a second layer two shapes that are joined to each other and each to an end of the chain. */
function drawing(): ArchDocument {
  return applyOps(createDocument('The cost of a layout beside a Sankey'), [
    { op: 'setSankey', at: { x: 0, z: 0 }, links: [{ from: 'Wells', to: 'Plant', value: 9 }, { from: 'Plant', to: 'Town', value: 8 }] },
    { op: 'addLayer', name: 'Second' },
    ...['A', 'B', 'C', 'D'].map((label) => ({ op: 'addShape', label, layer: 'Layer 1', position: { x: 0, z: 400 } })),
    ...['X', 'Y'].map((label) => ({ op: 'addShape', label, layer: 'Second', position: { x: 0, z: 800 } })),
    ...['AB', 'BC', 'CD', 'XY', 'XA', 'YD'].map(([from, to]) => ({ op: 'connect', from, to })),
  ]).doc
}

describe('what a layout asks of the Sankeys of a diagram', () => {
  beforeEach(() => {
    read.times = 0
  })

  it('reads them once, whatever it arranges: with no count, and with a count that makes it try two arrangements on copies', () => {
    const options = (doc: ArchDocument) => ({ layerIds: doc.layers.map((layer) => layer.id), grid: doc.settings.gridSize })
    const plain = drawing()
    read.times = 0
    layoutDiagram(plain, options(plain))
    expect(read.times).toBe(1)

    const counted = drawing()
    const tried: number[] = []
    read.times = 0
    layoutDiagram(counted, options(counted), (_arranged, moved) => tried.push(moved.length))
    expect([read.times, tried.length]).toEqual([1, 2])
  })
})
