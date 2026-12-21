import { beforeEach, describe, expect, it } from 'vitest'
import { joinsLook } from '../look/joins'
import { LOOKS } from '../look/palette'
import type { LookAsked } from '../look/palette'
import type { Block, InsertAt } from '../model/block'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { NewNodeInput } from '../model/defaults'
import { CONNECTOR_DRAWN, SHAPE_DRAWN } from '../model/drawn'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { useDoc } from './docStore'

/** A block that is inserted while the drawing is in a look: what lands, what the look laid again leaves, and what "As drawn" gives. */

const s = () => useDoc.getState()
const doc = () => s().doc
const steps = () => s().past.length
const lay = (look: LookAsked) => s().setDrawingLook(look)

/** Two colours that a person gave a connector and that do not read on a dark canvas. */
const INK_OF_THE_DRAWING = '#1d2b22'
const INK_OF_THE_BLOCK = '#16233b'

const handOff = (edge: EdgeItem): EdgeItem => ({ ...edge, factory: { role: 'flow' } })

function shapesOf(made: ArchDocument, shapes: Array<[id: ID, input: Partial<NewNodeInput>]>): void {
  for (const [id, input] of shapes) made.nodes[id] = createNode({ id, layerId: made.groundLayerId, ...input })
}

/** A drawing of two boxes and one hand-off in a colour of its own: made once, so that each copy of it has the same layers. */
const PARCELS = ((): ArchDocument => {
  const made = createDocument('Parcels')
  shapesOf(made, [
    ['desk', { kind: 'box', label: 'Front desk', x: 0, z: 0 }],
    ['shelf', { kind: 'box', label: 'Shelf', x: 1200, z: 0 }],
  ])
  made.edges.carry = handOff(createEdge({ id: 'carry', source: 'desk', target: 'shelf', style: { color: INK_OF_THE_DRAWING } }))
  return made
})()
const parcels = (): ArchDocument => structuredClone(PARCELS)

/** A block of one of each sort of shape, two hand-offs of its own (the first in a colour of its own, the second automatic) and an outcome that sends work back. */
function sorting(): Block {
  const made = createDocument('Sorting')
  shapesOf(made, [
    ['weigh', { kind: 'box', label: 'Weigh', x: 0, z: 0 }],
    ['ledger', { concept: 'database', label: 'Ledger', x: 300, z: 0 }],
    ['memo', { kind: 'note', label: 'Fragile first', x: 0, z: 220 }],
    ['bay', { kind: 'zone', label: 'Bay', x: 300, z: 220 }],
    ['sign', { kind: 'text', label: 'Sorting', x: 0, z: -220 }],
  ])
  made.edges.dim = handOff(createEdge({ id: 'dim', source: 'weigh', target: 'ledger', style: { color: INK_OF_THE_BLOCK } }))
  made.edges.plain = handOff(createEdge({ id: 'plain', source: 'ledger', target: 'memo' }))
  return { name: 'Sorting', doc: made, ways: { in: 'weigh', outs: [{ from: 'ledger' }], backs: [{ from: 'weigh', on: 'Too heavy' }] } }
}

/** A block of one box and no hand-off of its own: its wires are drawn as the connector that it lands on. */
function stamp(): Block {
  const made = createDocument('Stamp')
  shapesOf(made, [['stamp', { kind: 'box', label: 'Stamp', x: 0, z: 0 }]])
  return { name: 'Stamp', doc: made, ways: { in: 'stamp', outs: [{ from: 'stamp' }], backs: [{ from: 'stamp', on: 'No address' }] } }
}

const WAYS_IN: Array<[name: string, at: InsertAt]> = [
  ['on a connector', { on: 'carry' }],
  ['after a shape', { after: 'shelf' }],
  ['in free room', { around: { x: 0, z: 900 } }],
]

const insert = (block: Block, at: InsertAt): ID[] => s().insertBlock(block, at) ?? []

/** A connector by what a person sees of it: the made id of a wire aside. */
const seen = ({ id: _id, ...rest }: EdgeItem) => rest
const byEnds = (a: EdgeItem, b: EdgeItem): number => `${a.source.nodeId} ${a.target.nodeId} ${a.factory?.on}`.localeCompare(`${b.source.nodeId} ${b.target.nodeId} ${b.factory?.on}`)
/** A drawing, shape by shape and connector by connector. */
const drawn = (one: ArchDocument) => ({ settings: one.settings, shapes: one.nodes, connectors: Object.values(one.edges).sort(byEnds).map(seen) })

/** How many names that a look keeps a value under stand in the drawing. */
function keptNames(one: ArchDocument): number {
  const names = new Set<string>([...Object.values(SHAPE_DRAWN), ...Object.values(CONNECTOR_DRAWN)])
  return [...Object.values(one.nodes), ...Object.values(one.edges)].flatMap((item) => Object.keys(item.style)).filter((name) => names.has(name)).length
}

beforeEach(() => s().setDocument(parcels()))

describe.each(LOOKS)('a block that is inserted into a drawing in the look "%s"', (look) => {
  describe.each(WAYS_IN)('%s', (_name, at) => {
    it('lands each shape as the look lays the shape that the same insert makes with no look: the box, the note and the zone turned, the text and the ready-made shape as made', () => {
      const twins = Object.fromEntries(insert(sorting(), at).map((id): [ID, NodeItem] => [id, doc().nodes[id]]))
      s().setDocument(parcels())
      lay(look)
      const landed = insert(sorting(), at)
      expect(landed.sort()).toEqual(Object.keys(twins).sort())
      for (const id of landed) expect(doc().nodes[id]).toEqual(joinsLook(twins[id], doc().settings))
      const turned = landed.filter((id) => JSON.stringify(doc().nodes[id].style) !== JSON.stringify(twins[id].style))
      expect(turned.sort()).toEqual(['bay', 'memo', 'weigh'])
    })

    it('is one step, and the look laid again answers the very drawing and writes no step', () => {
      lay(look)
      const before = steps()
      insert(sorting(), at)
      const stands = doc()
      lay(look)
      expect([doc() === stands, steps()]).toEqual([true, before + 1])
    })

    it('is, after "As drawn", what the same insert makes after "As drawn": shape by shape and connector by connector', () => {
      lay(look)
      insert(sorting(), at)
      lay('none')
      const after = drawn(doc())
      s().setDocument(parcels())
      lay(look)
      lay('none')
      insert(sorting(), at)
      expect(after).toEqual(drawn(doc()))
      expect(keptNames(doc())).toBe(0)
    })

    it('goes with one Undo, which gives the drawing before it back deep-equal, and comes back in the look with one Redo', () => {
      lay(look)
      const before = doc()
      insert(sorting(), at)
      const after = doc()
      s().undo()
      expect(doc()).toEqual(before)
      s().redo()
      expect(doc()).toEqual(after)
    })
  })

  it('wears on its own hand-offs and on the wires drawn like them a colour that reads, and gets the colour of the block back with "As drawn"', () => {
    lay(look)
    insert(sorting(), { on: 'carry' })
    const wires = (): EdgeItem[] => Object.values(doc().edges).filter((edge) => edge.id !== 'carry' && edge.id !== 'plain' && edge.factory?.on === undefined)
    const own = doc().edges.dim.style
    expect([own.color === INK_OF_THE_BLOCK, own.colorDrawn]).toEqual([false, INK_OF_THE_BLOCK])
    expect(wires().map((edge) => edge.style)).toEqual([own, own])
    lay('none')
    expect(wires().map((edge) => [edge.style.color, edge.style.colorDrawn])).toEqual([[INK_OF_THE_BLOCK, undefined], [INK_OF_THE_BLOCK, undefined]])
  })

  describe('with no hand-off of its own, on a connector that the look turned', () => {
    const wires = (): EdgeItem[] => Object.values(doc().edges).filter((edge) => edge.id !== 'carry')
    const goingOn = (): EdgeItem[] => wires().filter((edge) => edge.factory?.on === undefined)

    it('wires the block as the connector stands in the look, and "As drawn" gives the wires the colour that the connector gets back and leaves no kept name', () => {
      lay(look)
      const carry = doc().edges.carry.style
      expect([carry.color === INK_OF_THE_DRAWING, carry.colorDrawn]).toEqual([false, INK_OF_THE_DRAWING])
      insert(stamp(), { on: 'carry' })
      expect(goingOn().map((edge) => edge.style)).toEqual([carry])
      const back = wires().filter((edge) => edge.factory?.on !== undefined)
      expect(back.map((edge) => [edge.style.color === carry.color, edge.style.colorDrawn])).toEqual([[false, undefined]])
      const stands = doc()
      lay(look)
      expect(doc()).toBe(stands)
      lay('none')
      expect([doc().edges.carry, ...goingOn()].map((edge) => edge.style.color)).toEqual([INK_OF_THE_DRAWING, INK_OF_THE_DRAWING])
      expect(keptNames(doc())).toBe(0)
    })

    it('with a phase in hand that comes after one which has the connector too: the wire that arrives in its place stands as it does', () => {
      s().setPhases([{ name: 'This year' }, { name: 'Next year' }])
      const next = doc().phases?.[1].id as ID
      lay(look)
      const carry = doc().edges.carry.style
      s().setPhaseForNew(next)
      insert(stamp(), { on: 'carry' })
      s().setPhaseForNew(null)
      expect(doc().edges.carry.style).toEqual(carry)
      expect(goingOn().map((edge) => [edge.phase, edge.style])).toEqual([[next, carry], [next, carry]])
      const stands = doc()
      lay(look)
      expect(doc()).toBe(stands)
      lay('none')
      expect([doc().edges.carry, ...goingOn()].map((edge) => edge.style.color)).toEqual([INK_OF_THE_DRAWING, INK_OF_THE_DRAWING, INK_OF_THE_DRAWING])
      expect(keptNames(doc())).toBe(0)
    })
  })
})

it('a block that is inserted into a drawing in no look lands as it was made', () => {
  const block = sorting()
  const landed = insert(block, { on: 'carry' })
  expect(landed.map((id) => doc().nodes[id].style)).toEqual(landed.map((id) => block.doc.nodes[id].style))
  expect(keptNames(doc())).toBe(0)
})
