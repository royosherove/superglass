import { describe, expect, it } from 'vitest'
import { intendedFact } from '../factory/advice/read'
import { changedInCopy, keysChangedHere, levelsOfCopy, MEANT_FACT, noteCopy, OUTERMOST } from './copyNote'
import { readPrint } from './copyPrint'
import { conceptById, createDocument, createEdge, createNode, KINDS } from './defaults'
import type { ArchDocument, EdgeItem, NodeItem, ShapeKind, SubDiagram } from './types'
import { parseDocument, serializeDocument } from './validate'

/** A drawing with a shape "a" that opens a diagram of two shapes and a connector, noted as a copy of "bakery". */
function town(): { doc: ArchDocument; copy: SubDiagram } {
  const doc = createDocument('Town')
  const inside = createDocument('Bakery')
  const layerId = inside.groundLayerId
  const oven: NodeItem = { ...createNode({ kind: 'box', layerId }), id: 'oven', label: 'Oven' }
  const till: NodeItem = { ...createNode({ kind: 'box', layerId }), id: 'till', label: 'Till' }
  const loaves: EdgeItem = { ...createEdge({ source: 'oven', target: 'till' }), id: 'loaves' }
  const copy: SubDiagram = { id: 'g1', name: 'Bakery', layers: inside.layers, groundLayerId: layerId, views: [], nodes: { oven, till }, edges: { loaves } }
  doc.nodes.a = { ...createNode({ kind: 'box', layerId: doc.groundLayerId }), id: 'a', explodesTo: 'g1' }
  doc.diagrams = { g1: copy }
  noteCopy(doc, new Map([[OUTERMOST, copy]]), { of: 'bakery', named: false })
  return { doc, copy }
}
const NONE = { shapes: 0, connectors: 0, others: 0 }
const changed = (turn: (copy: SubDiagram, doc: ArchDocument) => void) => {
  const { doc, copy } = town()
  turn(copy, doc)
  return changedInCopy(doc, copy)
}

describe('what a copy remembers', () => {
  it('nothing is changed in a new copy, nor in one that was written to a file and read again', () => {
    const { doc, copy } = town()
    expect(changedInCopy(doc, copy)).toEqual(NONE)
    const again = parseDocument(serializeDocument(doc)).doc
    expect(changedInCopy(again, again.diagrams!.g1)).toEqual(NONE)
  })

  it.each<[string, (oven: NodeItem) => void]>([
    ['its place', (oven) => (oven.position = { x: 900, z: -40 })],
    ['its size', (oven) => (oven.size = { width: 9, height: 9, depth: 9 })],
    ['its turn', (oven) => (oven.rotation = 90)],
    ['its lift', (oven) => (oven.lift = 40)],
    ['its colour', (oven) => (oven.style = { ...oven.style, fill: '#123456' })],
    ['its lock', (oven) => (oven.locked = true)],
    ['its group', (oven) => (oven.groupId = 'h1')],
    ['what is meant', (oven) => (oven.factory = { facts: { [intendedFact('no-exit')]: 'yes' } })],
  ])('%s is no change of a shape', (_, turn) => expect(changed(({ nodes }) => turn(nodes.oven))).toEqual(NONE))

  it.each<[string, (oven: NodeItem) => void]>([
    ['its words', (oven) => (oven.label = 'Stove')],
    ['its concept', (oven) => (oven.concept = 'database')],
    ['its outline', (oven) => (oven.kind = 'cylinder')],
    ['its state', (oven) => (oven.state = 'broken')],
    ['its facts', (oven) => (oven.factory = { facts: { heat: 'high' } })],
    ['its picture', (oven) => (oven.imageSrc = 'data:image/png;base64,AAAA')],
    ['its layer', (oven) => (oven.layerId = 'l_other')],
    ['what it opens', (oven) => (oven.explodesTo = 'g9')],
  ])('%s is one', (_, turn) => expect(changed(({ nodes }) => turn(nodes.oven))).toEqual({ ...NONE, shapes: 1 }))

  it('a connector is changed by its words and its ends, and not by its look or its way', () => {
    expect(changed(({ edges }) => Object.assign(edges.loaves, { style: { ...edges.loaves.style, color: '#ff0000' }, waypoints: [{ x: 1, z: 2 }], labelAlong: 0.2 }))).toEqual(NONE)
    expect(changed(({ edges }) => (edges.loaves.source = { ...edges.loaves.source, side: 'w' }))).toEqual(NONE)
    expect(changed(({ edges }) => (edges.loaves.label = 'rolls'))).toEqual({ ...NONE, connectors: 1 })
    expect(changed(({ edges }) => (edges.loaves.target = { ...edges.loaves.target, nodeId: 'oven' }))).toEqual({ ...NONE, connectors: 1 })
  })

  it('what is added and what is taken out counts, and a name counts as another thing', () => {
    expect(changed(({ nodes }) => delete nodes.till)).toEqual({ ...NONE, shapes: 1 })
    expect(changed((copy) => (copy.nodes.sink = { ...createNode({ kind: 'box', layerId: copy.groundLayerId }), id: 'sink' }))).toEqual({ ...NONE, shapes: 1 })
    expect(changed((copy) => (copy.name = 'Corner bakery'))).toEqual({ ...NONE, others: 1 })
  })

  it('without a print nothing is told', () => expect(changed((copy) => delete copy.copyPrint)).toBeUndefined())

  it('a chain of a thousand levels that opens itself again is walked once', () => {
    const { doc, copy } = town()
    let last = copy
    for (let i = 0; i < 1_000; i += 1) {
      const next: SubDiagram = { ...structuredClone(copy), id: `h${i}`, copyLevel: `h${i}` }
      delete next.copyOf
      last.nodes.oven.explodesTo = next.id
      doc.diagrams![next.id] = next
      last = next
    }
    last.nodes.oven.explodesTo = copy.id
    expect(levelsOfCopy(doc, copy).size).toBe(1_001)
  })

  it('a fact that says what is meant begins as the check writes it', () => expect(intendedFact('')).toBe(MEANT_FACT))

  it('a layer that was only here or only there is no change of its own', () => {
    const was = readPrint('l:base=0f1e2d3c n:oven=0f1e2d3c')!
    expect(keysChangedHere(was, readPrint('n:oven=0f1e2d3c l:other=0f1e2d3c')!)).toEqual([])
    expect(keysChangedHere(was, readPrint('l:base=ffffffff')!).sort()).toEqual(['l:base', 'n:oven'])
  })

  it('every kind of shape gives one print before and after a file', () => {
    const { doc, copy } = town()
    const kinds = (Object.keys(KINDS) as ShapeKind[]).filter((kind) => kind !== 'art')
    kinds.forEach((kind, i) => (copy.nodes[`k${i}`] = { ...createNode({ kind, layerId: copy.groundLayerId }), id: `k${i}` }))
    for (const id of ['database', 'agent', 'gateway', 'queue']) copy.nodes[id] = { ...createNode({ kind: conceptById(id)?.kind ?? 'box', layerId: copy.groundLayerId }), id, concept: id }
    noteCopy(doc, new Map([[OUTERMOST, copy]]), { of: 'bakery', named: false })
    const again = parseDocument(serializeDocument(doc)).doc
    expect(changedInCopy(again, again.diagrams!.g1)).toEqual(NONE)
  })
})
