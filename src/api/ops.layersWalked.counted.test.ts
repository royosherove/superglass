import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

// Every count of the things on a diagram's layers is watched, with how many shapes it walked; the counts themselves are the real ones.
const walked = vi.hoisted(() => [] as number[])
vi.mock('../model/layersLeft', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/layersLeft')>()
  const thingsOnLayers: typeof real.thingsOnLayers = (nodes) => {
    walked.push(Object.keys(nodes).length)
    return real.thingsOnLayers(nodes)
  }
  const layersLeftEmpty: typeof real.layersLeftEmpty = (before, after) => {
    walked.push(Object.keys(after.nodes).length)
    return real.layersLeftEmpty(before, after)
  }
  return { ...real, thingsOnLayers, layersLeftEmpty }
})

const at = (place: number) => ({ x: (place % 64) * 220, z: Math.floor(place / 64) * 140 })

/** A drawing of so many shapes on one page, s0 and up, made in memory. */
function page(shapes: number): ArchDocument {
  const doc = applyOps(createDocument('Large'), [{ op: 'addShape', id: 's0', label: 'Step 0', position: at(0) }]).doc
  for (let place = 1; place < shapes; place++) doc.nodes[`s${place}`] = { ...structuredClone(doc.nodes.s0), id: `s${place}`, label: `Step ${place}`, position: at(place) }
  return doc
}

/** Four shapes and a zone on the page, on two layers, and two shapes in the diagram inside the shape Holder. */
const SMALL: ArchDocument = applyOps(createDocument('Small'), [
  { op: 'addLayer', id: 'top', name: 'Top' },
  { op: 'addShape', id: 'a', label: 'A' },
  { op: 'addShape', id: 'b', label: 'B' },
  { op: 'addShape', id: 'c', label: 'C', layer: 'top' },
  { op: 'addShape', id: 'zone', label: 'Zone', kind: 'zone' },
  { op: 'addShape', id: 'holder', label: 'Holder' },
  { op: 'createSubDiagram', shape: 'holder', name: 'Inside' },
  { op: 'addShape', id: 'in1', label: 'In 1', diagram: 'Inside' },
  { op: 'addShape', id: 'in2', label: 'In 2', diagram: 'Inside' },
]).doc
/** The page and the diagram inside, each counted before an operation and after it. */
const BOTH_TWICE = [5, 2, 5, 2]

/** How many shapes each count of one batch walked, one figure a count. */
function walkedBy(doc: ArchDocument, ops: Array<Record<string, unknown>>): number[] {
  walked.length = 0
  applyOps(doc, ops)
  return [...walked]
}

describe('how often a batch counts the things on the layers', () => {
  beforeEach(() => {
    walked.length = 0
  })

  it('4,096 updateShape that name no layer and no zone, on a drawing of 4,096 shapes, count none', () => {
    const doc = page(4_096)
    expect(walkedBy(doc, Array.from({ length: 4_096 }, (_, place) => ({ op: 'updateShape', shape: `s${place}`, state: 'ready' })))).toEqual([])
    expect(walkedBy(doc, [{ op: 'updateShape', shapes: 'all', style: { fill: '#336699' } }])).toEqual([])
  })

  it('500 addShape and 499 connect count none', () => {
    const adds = Array.from({ length: 500 }, (_, place) => ({ op: 'addShape', id: `s${place}`, label: `Step ${place}`, position: at(place) }))
    const chain = Array.from({ length: 499 }, (_, place) => ({ op: 'connect', from: `s${place}`, to: `s${place + 1}` }))
    expect(walkedBy(createDocument('Empty'), [...adds, ...chain])).toEqual([])
  })

  it('200 copyShapes, one of them into the diagram inside and one that adds a layer there for a storey, count none', () => {
    const beside = Array.from({ length: 198 }, (_, nth) => ({ op: 'copyShapes', shapes: [nth % 2 === 0 ? 'a' : 'c'] }))
    walked.length = 0
    const { doc, results } = applyOps(SMALL, [...beside, { op: 'copyShapes', shapes: ['b'], into: 'Inside' }, { op: 'copyShapes', shapes: ['a', 'c'], into: 'Inside' }])
    expect(walked).toEqual([])
    expect(Object.keys(doc.nodes)).toHaveLength(5 + 198)
    const [inside] = Object.values(doc.diagrams ?? {})
    expect(Object.keys(inside.nodes)).toHaveLength(2 + 3)
    // The copy of the shape of the upper layer stands a storey up in the diagram inside, on a layer that came for it.
    expect(inside.layers).toHaveLength(2)
    expect(results[199].say).toContain('to keep the copies on the storeys of their originals')
  })

  it('an updateShape that names a layer or a zone, also as null, counts every diagram before it and after it', () => {
    for (const named of [{ layer: 'top' }, { layer: null }, { in: 'Zone' }, { in: null }]) {
      expect(walkedBy(SMALL, [{ op: 'updateShape', shape: 'a', ...named }]), JSON.stringify(named)).toEqual(BOTH_TWICE)
    }
  })

  it('an operation that can take a shape off a layer, or that nobody listed, counts every diagram before it and after it', () => {
    for (const op of [{ op: 'moveToLayer', shapes: ['a'], layer: 'top' }, { op: 'updateWhere', shapes: { label: 'A' }, set: { state: 'ready' } }, { op: 'setSettings', showGrid: false }]) {
      expect(walkedBy(SMALL, [op]), op.op).toEqual(BOTH_TWICE)
    }
    // The shape goes before the second count.
    expect(walkedBy(SMALL, [{ op: 'removeShape', shape: 'a' }])).toEqual([5, 2, 4, 2])
  })

  it('updateConnector, a setSankey that names no "replace" and markIntended count none; a setSankey that names "replace" counts every diagram before it and after it', () => {
    // "Mill race": the small drawing with a connector on its page and a Sankey of two bars beside it.
    const doc = applyOps(SMALL, [
      { op: 'connect', id: 'ab', from: 'a', to: 'b' },
      { op: 'setSankey', id: 'race', links: [{ from: 'Sluice', to: 'Wheel pit', value: 4 }] },
    ]).doc
    const widened = { op: 'setSankey', sankey: 'race', links: [{ from: 'Sluice', to: 'Tail water', value: 1 }] }
    expect(walkedBy(doc, [{ op: 'updateConnector', connector: 'ab', label: 'fed' }, widened, { op: 'markIntended' }, { op: 'updateConnector', connector: 'ab', reverse: true }])).toEqual([])
    const onPage = Object.keys(doc.nodes).length
    for (const replace of [true, false]) {
      const again = { op: 'setSankey', sankey: 'race', links: [{ from: 'Sluice', to: 'Wheel pit', value: 5 }], replace }
      expect(walkedBy(doc, [again]), `replace ${replace}`).toEqual([onPage, 2, onPage, 2])
    }
  })

  it('the answer of an updateShape that takes the last shape off a layer says that the layer went', () => {
    const { results, doc } = applyOps(SMALL, [{ op: 'updateShape', shape: 'c', layer: SMALL.groundLayerId }])
    expect(results[0].say).toBe('The layer “Top” had nothing left on it and was removed. Undo brings it back.')
    expect(doc.layers.map((layer) => layer.id)).toEqual([SMALL.groundLayerId])
  })
})
