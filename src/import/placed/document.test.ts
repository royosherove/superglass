import { describe, expect, it } from 'vitest'
import { saysNoWork } from '../../model/saysNoWork'
import { markOf, withMarksThatGo } from '../../model/testing/unseenMarks'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { IMPORT_LIMITS } from '../limits'
import type { LeftOut, Refused } from '../result'
import { placedDocument } from './document'
import type { Placed, PlacedConnector, PlacedShape } from './document'

/** A box of 160 by 80 with its middle at the place given. */
const box = (label: string, x: number, z: number, more: Partial<PlacedShape> = {}): PlacedShape => ({ kind: 'box', label, x, z, width: 160, depth: 80, ...more })

const line = (from: number | null, to: number | null, more: Partial<PlacedConnector> = {}): PlacedConnector => ({ from, to, ...more })

const drawing = (shapes: readonly PlacedShape[], connectors: readonly PlacedConnector[] = [], more: Partial<Placed> = {}): Placed => ({ shapes, connectors, centre: false, ...more })

/** The diagram of a drawing that is opened, with what was left out. */
function opened(placed: Placed, fileName = 'plan.file'): { doc: ArchDocument; leftOut: LeftOut[]; nodes: NodeItem[] } {
  const answer = placedDocument(fileName, placed)
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  return { ...answer, nodes: Object.values(answer.doc.nodes) }
}

function refused(placed: Placed): Refused {
  const answer = placedDocument('plan.file', placed)
  if (!('refused' in answer)) throw new Error('opened')
  return answer.refused
}

/** A list that says a length and lets nothing of it be read. */
const unread = <T>(length: number): readonly T[] =>
  new Proxy<T[]>([], {
    get: (_, key) => {
      if (key === 'length') return length
      throw new Error('read')
    },
  })

const kinds = (nodes: readonly NodeItem[]): string[] => nodes.map((node) => node.kind)

describe('the diagram of a drawing that says its places', () => {
  it('stands two boxes where they are given, of their size, with the connector between them', () => {
    const { doc, nodes, leftOut } = opened(drawing([box('Order', -200, 40), box('Ship', 300, -60, { width: 120, depth: 50 })], [line(0, 1, { label: 'then' })]))
    expect(nodes.map(({ id, kind, label, position, size }) => ({ id, kind, label, position, width: size.width, depth: size.depth }))).toEqual([
      { id: 'n1', kind: 'box', label: 'Order', position: { x: -200, z: 40 }, width: 160, depth: 80 },
      { id: 'n2', kind: 'box', label: 'Ship', position: { x: 300, z: -60 }, width: 120, depth: 50 },
    ])
    expect(Object.values(doc.edges).map(({ id, source, target, label }) => [id, source.nodeId, target.nodeId, label])).toEqual([['e1', 'n1', 'n2', 'then']])
    expect(leftOut).toEqual([])
  })

  it('names the diagram as the file without its ending, and nothing in it says how work runs', () => {
    const { doc } = opened(drawing([box('A', 0, 0)]), 'Our plan.v2.file')
    expect([doc.name, saysNoWork(doc)]).toEqual(['Our plan.v2', true])
  })

  it('carries the routing, the heads and the dash of a connector', () => {
    const { doc } = opened(drawing([box('A', 0, 0), box('B', 300, 0)], [line(0, 1, { routing: 'curved', style: { arrowStart: 'dot', arrowEnd: 'none', dash: 'dashed' } })]))
    const { routing, style } = doc.edges.e1
    expect([routing, style.arrowStart, style.arrowEnd, style.dash]).toEqual(['curved', 'dot', 'none', 'dashed'])
  })

  it('makes a box that holds two boxes a zone at its place, of its size, under its label', () => {
    const { nodes } = opened(drawing([box('Billing', 0, 0, { width: 500, depth: 300 }), box('Invoice', -120, 0), box('Pay', 120, 0)]))
    expect(kinds(nodes)).toEqual(['zone', 'box', 'box'])
    expect([nodes[0].label, nodes[0].position, nodes[0].size.width, nodes[0].size.depth]).toEqual(['Billing', { x: 0, z: 0 }, 500, 300])
  })

  it('leaves a box that another only overlaps a box', () => {
    expect(kinds(opened(drawing([box('Wide', 0, 0, { width: 500, depth: 300 }), box('Edge', 240, 0)])).nodes)).toEqual(['box', 'box'])
  })

  it('makes a frame with nothing in it a zone, and never a shape that says it is none', () => {
    const { nodes } = opened(drawing([box('Frame', 0, 0, { zone: true }), box('Card', 1000, 0, { width: 500, depth: 300, zone: false }), box('On it', 1000, 0)]))
    expect(kinds(nodes)).toEqual(['zone', 'box', 'box'])
  })

  it('makes a box that holds another on a different layer no zone', () => {
    const layers = [{ name: 'Below' }, { name: 'Above' }]
    expect(kinds(opened(drawing([box('Wide', 0, 0, { width: 500, depth: 300 }), box('Above it', 0, 0, { layer: 1 })], [], { layers })).nodes)).toEqual(['box', 'box'])
  })

  it('ties a loose end 5 units from one box to it', () => {
    const { doc, leftOut } = opened(drawing([box('A', 0, 0), box('B', 400, 0)], [line(0, null, { toAt: { x: 315, z: 0 } }), line(null, 1, { fromAt: { x: 0, z: 45 } })]))
    expect(Object.values(doc.edges).map(({ source, target }) => [source.nodeId, target.nodeId])).toEqual([['n1', 'n2'], ['n1', 'n2']])
    expect(leftOut).toEqual([])
  })

  it('leaves out a line whose loose end lies near two boxes, in a zone near no shape, or nowhere', () => {
    const shapes = [box('A', 0, 0), box('B', 170, 0), box('Frame', 0, 600, { width: 500, depth: 300, zone: true })]
    const lines = [line(0, null, { toAt: { x: 85, z: 0 } }), line(0, null, { toAt: { x: 0, z: 600 } }), line(0, null), line(null, 1, { fromAt: { x: Number.NaN, z: 0 } })]
    const { doc, leftOut } = opened(drawing(shapes, lines))
    expect(Object.keys(doc.edges)).toEqual([])
    expect(leftOut).toEqual([{ kind: 'looseConnectors', count: 4 }])
  })

  it('keeps a loop that the file ties to one shape at both ends, and leaves out a line that only lies near one shape at both ends', () => {
    const tied = opened(drawing([box('A', 0, 0)], [line(0, 0)]))
    expect([Object.values(tied.doc.edges).map(({ source, target }) => [source.nodeId, target.nodeId]), tied.leftOut]).toEqual([[['n1', 'n1']], []])
    const near = opened(drawing([box('A', 0, 0)], [line(null, null, { fromAt: { x: -85, z: 0 }, toAt: { x: 85, z: 0 } }), line(0, null, { toAt: { x: 85, z: 0 } })]))
    expect([Object.keys(near.doc.edges), near.leftOut]).toEqual([[], [{ kind: 'looseConnectors', count: 2 }]])
  })

  it('ties a loose end whose place is no finite number to nothing, though one shape alone stands there', () => {
    const { doc, leftOut } = opened(drawing([box('A', 0, 0)], [line(0, null, { toAt: { x: Number.NaN, z: 0 } }), line(null, 0, { fromAt: { x: 0, z: Number.POSITIVE_INFINITY } })]))
    expect([Object.keys(doc.edges), leftOut]).toEqual([[], [{ kind: 'looseConnectors', count: 2 }]])
  })

  it('leaves out a line whose end names no shape, and numbers the lines that are kept in their order', () => {
    const { doc, leftOut } = opened(drawing([box('A', 0, 0), box('B', 300, 0)], [line(0, 2), line(-1, 1), line(0.5, 1), line(1, 0)]))
    expect(Object.values(doc.edges).map(({ id, source, target }) => [id, source.nodeId, target.nodeId])).toEqual([['e1', 'n2', 'n1']])
    expect(leftOut).toEqual([{ kind: 'looseConnectors', count: 3 }])
  })

  it('lays the layers in their order, the lowest first, hidden and locked as given, each shape on its own', () => {
    const layers = [{ name: 'Ground' }, { name: 'Drafts', hidden: true }, { name: '', locked: true }]
    const { doc, nodes } = opened(drawing([box('A', 0, 0), box('B', 300, 0, { layer: 1 }), box('C', 600, 0, { layer: 2 })], [], { layers }))
    expect(doc.layers.map(({ id, name, visible, locked }) => ({ id, name, visible, locked }))).toEqual([
      { id: 'l1', name: 'Ground', visible: true, locked: false },
      { id: 'l2', name: 'Drafts', visible: false, locked: false },
      { id: 'l3', name: 'Layer 3', visible: true, locked: true },
    ])
    expect([doc.groundLayerId, ...nodes.map((node) => node.layerId)]).toEqual(['l1', 'l1', 'l2', 'l3'])
  })

  it('lays one layer where none is given, and stands a shape whose layer is not there on the first, counted', () => {
    const { doc, nodes, leftOut } = opened(drawing([box('A', 0, 0), box('B', 300, 0, { layer: 4 })]))
    expect([doc.layers.map((layer) => layer.name), nodes.map((node) => node.layerId)]).toEqual([['Layer 1'], ['l1', 'l1']])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('stands what lies past the last layer that a diagram may have on that layer, each such layer counted as merged', () => {
    const layers = Array.from({ length: IMPORT_LIMITS.layers + 2 }, (_, at) => ({ name: `L${at}` }))
    const { doc, nodes, leftOut } = opened(drawing([box('A', 0, 0, { layer: IMPORT_LIMITS.layers + 1 })], [], { layers }))
    expect([doc.layers.length, nodes[0].layerId]).toEqual([IMPORT_LIMITS.layers, `l${IMPORT_LIMITS.layers}`])
    expect(leftOut).toEqual([{ kind: 'merged', count: 2 }])
  })

  it('keeps a turn of a degree or more, drops a smaller one, and never turns a zone', () => {
    const { nodes, leftOut } = opened(drawing([box('A', 0, 0, { rotation: 30 }), box('B', 300, 0, { rotation: 0.5 }), box('C', 600, 0, { rotation: -90 }), box('Frame', 0, 600, { zone: true, rotation: 30 })]))
    expect(nodes.map((node) => node.rotation)).toEqual([30, 0, 270, 0])
    expect(leftOut).toEqual([])
  })

  it('leaves a turned box that holds another a box', () => {
    expect(kinds(opened(drawing([box('Wide', 0, 0, { width: 500, depth: 500, rotation: 45 }), box('In it', 0, 0, { width: 20, depth: 20 })])).nodes)).toEqual(['box', 'box'])
  })

  it('gives the shapes of one group one word of its own make, and a shape alone in its group none', () => {
    const { nodes } = opened(drawing([box('A', 0, 0, { group: 7 }), box('B', 300, 0, { group: 3 }), box('C', 600, 0, { group: 7 }), box('D', 900, 0, { group: 5 }), box('E', 1200, 0, { group: 5 })]))
    expect(nodes.map((node) => node.groupId)).toEqual(['g1', undefined, 'g1', 'g2', 'g2'])
  })

  it('moves the whole drawing round the middle where that is asked, and ties its loose ends where the file says them', () => {
    const { nodes, doc } = opened(drawing([box('A', 5000, 7000), box('B', 5400, 7200)], [line(0, null, { toAt: { x: 5400, z: 7200 } })], { centre: true }))
    expect(nodes.map((node) => node.position)).toEqual([{ x: -200, z: -100 }, { x: 200, z: 100 }])
    expect(Object.keys(doc.edges)).toEqual(['e1'])
  })

  it('makes the same diagram of the same drawing twice, but for its id, and the parser repairs nothing of it', () => {
    const placed = drawing(
      [box('Billing', 0, 0, { width: 500, depth: 300 }), box('Invoice', -120, 0, { group: 1, rotation: 12 }), box('Pay', 120, 0, { group: 1 }), { kind: 'text', label: 'Note', x: 0, z: 400, width: 90, depth: 24, layer: 1 }],
      [line(1, 2, { label: 'then', routing: 'straight', style: { dash: 'dotted' } }), line(2, null, { toAt: { x: 0, z: 395 } })],
      { layers: [{ name: 'Ground' }, { name: 'Notes', locked: true }], centre: true },
    )
    const first = opened(placed)
    const again = opened(placed)
    expect({ ...again.doc, id: '' }).toEqual({ ...first.doc, id: '' })
    expect(again.doc.id).not.toBe(first.doc.id)
    const back = parseDocument(JSON.parse(JSON.stringify(first.doc)))
    expect([back.repairs, back.warnings]).toEqual([0, []])
    expect(back.doc).toEqual(first.doc)
  })
})

describe('a drawing that a diagram cannot hold as it is written', () => {
  it('refuses 1,001 shapes before one of them is read', () => {
    expect(refused(drawing(unread(IMPORT_LIMITS.ofEach + 1), [line(0, 1)]))).toEqual({ kind: 'tooMany', shapes: 1001, connectors: 1, most: 1000 })
  })

  it('refuses 1,001 connectors before one of them is read', () => {
    expect(refused(drawing(unread(3), unread(IMPORT_LIMITS.ofEach + 1)))).toEqual({ kind: 'tooMany', shapes: 3, connectors: 1001, most: 1000 })
  })

  it('refuses a drawing with no shape as one with nothing drawn', () => {
    expect(refused(drawing([], [line(null, null)]))).toEqual({ kind: 'nothingDrawn' })
  })

  it('opens 1,000 shapes and 1,000 connectors', () => {
    const shapes = Array.from({ length: IMPORT_LIMITS.ofEach }, (_, at) => box(`S${at}`, (at % 40) * 200, Math.floor(at / 40) * 120))
    const lines = Array.from({ length: IMPORT_LIMITS.ofEach }, (_, at) => line(at, null, { toAt: { x: (((at + 1) % 1000) % 40) * 200, z: Math.floor(((at + 1) % 1000) / 40) * 120 } }))
    const { doc, nodes, leftOut } = opened(drawing(shapes, lines))
    expect([nodes.length, Object.keys(doc.edges).length, leftOut]).toEqual([1000, 1000, []])
  })

  it('gives a shape whose side is no finite number the usual size of its kind, counted once', () => {
    const { nodes, leftOut } = opened(drawing([box('A', 0, 0, { width: Number('1e999'), depth: Number.NaN }), box('B', 300, 0)]))
    expect([nodes[0].size.width, nodes[0].size.depth]).toEqual([160, 80])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('holds a side within the least and the most that a shape measures', () => {
    const { nodes, leftOut } = opened(drawing([box('A', 0, 0, { width: 0, depth: -5 }), box('B', 0, 500, { width: IMPORT_LIMITS.mostSide + 1 })]))
    expect(nodes.map((node) => [node.size.width, node.size.depth])).toEqual([[160, 80], [IMPORT_LIMITS.mostSide, 80]])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('stands a shape whose place is no finite number at the middle, and one past the bound at the bound, each counted', () => {
    const { nodes, leftOut } = opened(drawing([box('A', Number.NaN, Number.POSITIVE_INFINITY), box('B', IMPORT_LIMITS.place + 5, -IMPORT_LIMITS.place - 5), box('C', 10, 20)]))
    expect(nodes.map((node) => node.position)).toEqual([{ x: 0, z: 0 }, { x: IMPORT_LIMITS.place, z: -IMPORT_LIMITS.place }, { x: 10, z: 20 }])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('gives a shape whose turn is no finite number no turn, counted', () => {
    const { nodes, leftOut } = opened(drawing([box('A', 0, 0, { rotation: Number.NaN })]))
    expect([nodes[0].rotation, leftOut]).toEqual([0, [{ kind: 'notRead', count: 1 }]])
  })

  it('cuts a label to the characters that a diagram keeps of one, counted', () => {
    const { nodes, doc, leftOut } = opened(drawing([box('x'.repeat(IMPORT_LIMITS.labelCharacters + 1), 0, 0), box('B', 300, 0)], [line(0, 1, { label: 'y'.repeat(IMPORT_LIMITS.labelCharacters + 1) })]))
    expect([nodes[0].label.length, doc.edges.e1.label.length]).toEqual([IMPORT_LIMITS.labelCharacters, IMPORT_LIMITS.labelCharacters])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 2 }])
  })

  it('keeps a million characters of all the labels of a file together: a later label is empty, counted', () => {
    const full = 'x'.repeat(IMPORT_LIMITS.labelCharacters)
    const shapes = Array.from({ length: IMPORT_LIMITS.labelCharactersInAll / IMPORT_LIMITS.labelCharacters + 1 }, (_, at) => box(full, at * 200, 0))
    const { nodes, leftOut } = opened(drawing(shapes))
    expect([nodes[99].label.length, nodes[100].label]).toEqual([IMPORT_LIMITS.labelCharacters, ''])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('cuts a label, the name of the diagram and the name of a layer at a whole letter: none ends in half of one', () => {
    const face = markOf(0x1f600)
    /** No first half of a pair without its second, and no second without its first. */
    const wellFormed = (text: string): boolean => !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(text)
    const label = `${'x'.repeat(IMPORT_LIMITS.labelCharacters - 1)}${face}`
    const name = `${'n'.repeat(IMPORT_LIMITS.name - 1)}${face}`
    const { nodes, doc } = opened(drawing([box(label, 0, 0)], [], { layers: [{ name }] }), `${name}.file`)
    expect([nodes[0].label, doc.name, doc.layers[0].name]).toEqual(['x'.repeat(IMPORT_LIMITS.labelCharacters - 1), 'n'.repeat(IMPORT_LIMITS.name - 1), 'n'.repeat(IMPORT_LIMITS.name - 1)])
    expect([nodes[0].label, doc.name, doc.layers[0].name].every(wellFormed)).toBe(true)
  })

  it('hands on a label of a shape and of a connector and the name of a layer with none of the marks that a text of the model loses, uncounted, and the parser repairs nothing of it', () => {
    const { nodes, doc, leftOut } = opened(drawing([box(withMarksThatGo('North', 'wind'), 0, 0), box('B', 300, 0)], [line(0, 1, { label: withMarksThatGo('to the', ' ledger') })], { layers: [{ name: withMarksThatGo('Ground', ' floor') }] }))
    expect([nodes[0].label, doc.edges.e1.label, doc.layers[0].name]).toEqual(['Northwind', 'to the ledger', 'Ground floor'])
    expect(leftOut).toEqual([])
    const back = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect([back.repairs, back.warnings]).toEqual([0, []])
  })

  it('names the diagram with none of the marks that a name of the model loses, one blank where control signs stood, and the parser repairs nothing of it', () => {
    const { doc } = opened(drawing([box('A', 0, 0)]), `${withMarksThatGo('North', 'wind')}.file`)
    expect(doc.name).toBe('North wind')
    const back = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect([back.repairs, back.warnings]).toEqual([0, []])
  })

  it('cuts the name of the diagram and of a layer to the characters of a name, the layer counted', () => {
    const long = 'n'.repeat(IMPORT_LIMITS.name + 1)
    const { doc, leftOut } = opened(drawing([box('A', 0, 0)], [], { layers: [{ name: long }] }), `${long}.file`)
    expect([doc.name.length, doc.layers[0].name.length]).toEqual([IMPORT_LIMITS.name, IMPORT_LIMITS.name])
    expect(leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })
})
