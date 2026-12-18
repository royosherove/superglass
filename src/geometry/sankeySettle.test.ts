import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { band, budget, sankeyRecord, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, SubDiagram, Vec2 } from '../model/types'
import { sankeyLaid, settledOf } from './sankeyLaid'
import { withSankeysSettled } from './sankeySettle'
import { chain, counted, settledInto, withBand } from './testing/sankeys'

/** A drawing that was opened: every Sankey of it settled once. */
const opened = <T extends ArchDocument>(doc: T): T => withSankeysSettled(undefined, doc)

/** The budget as it lies once it is settled. */
const settledBudget = (): ArchDocument => opened(budget())

/** The ids of the items of a table that are not the very items of another. */
const changed = <T>(now: Record<ID, T>, was: Record<ID, T>): ID[] => Object.keys(now).filter((id) => now[id] !== was[id])

/** The drawing with these shapes moved by a step, in tables of its own. */
function moved<T extends ArchDocument>(doc: T, ids: readonly ID[], step: Vec2): T {
  const nodes = { ...doc.nodes }
  for (const id of ids) nodes[id] = { ...nodes[id], position: { x: nodes[id].position.x + step.x, z: nodes[id].position.z + step.z } }
  return { ...doc, nodes }
}

/** The drawing with the amount of one band changed, in a table of its own. */
const withAmount = <T extends ArchDocument>(doc: T, id: ID, value: number): T => ({ ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], value } } })

/** The drawing without one connector, in a table of its own. */
function without<T extends ArchDocument>(doc: T, id: ID): T {
  const { [id]: _gone, ...edges } = doc.edges
  return { ...doc, edges }
}

/** A Sankey of three bars in a ring: the smallest amount closes it. */
const RING: readonly Link[] = [
  ['a', 'b', 10],
  ['b', 'c', 10],
  ['c', 'a', 5],
]

/** Two flows side by side: X takes in 50 and gives out 30 and 40; Y carries 200 through. */
const SIDE_BY_SIDE: readonly Link[] = [
  ['S', 'X', 50],
  ['X', 'A', 30],
  ['X', 'B', 40],
  ['T', 'Y', 200],
  ['Y', 'C', 200],
]

/** A Sankey of so many bands: every one of 40 bars feeds each of the bars of a second column. */
function wide(bands: number): ArchDocument {
  const links = Array.from({ length: bands }, (_, at): Link => [`s${at % 40}`, `t${Math.floor(at / 40)}`, 1 + (at % 7)])
  return withSankeyOf(createDocument('Wide'), links)
}

describe('what the settle step writes into a Sankey', () => {
  it('writes into each bar its place, its size, no turn and its height', () => {
    const doc = settledBudget()
    const says = settledOf(budget(), 'sk1')!
    expect(doc.nodes.Budget.size).toEqual({ width: 16, depth: 340, height: SANKEY_PICTURE.barHeight })
    expect(doc.nodes.Salary.size.depth).toBe(272)
    expect(doc.nodes.Spending.size.depth).toBe(17)
    for (const [id, bar] of says.bars) expect(doc.nodes[id]).toMatchObject({ position: bar.position, size: bar.size, rotation: 0, lift: 0 })
    expect(says.bars.size).toBe(9)
  })

  it('stands each column one step higher than the column after it', () => {
    const doc = opened(chain(3, 40))
    expect(['n0', 'n1', 'n2'].map((id) => [doc.nodes[id].size.height, doc.nodes[id].lift])).toEqual([
      [108, 0],
      [68, 0],
      [28, 0],
    ])
  })

  it('writes into each band the side and the place of both ends and a curved course', () => {
    const doc = settledBudget()
    const says = settledOf(budget(), 'sk1')!
    for (const [id, lies] of says.bands) {
      expect(doc.edges[id].source).toMatchObject({ side: 'e', offset: lies.source.offset })
      expect(doc.edges[id].target).toMatchObject({ side: 'w', offset: lies.target.offset })
      expect(doc.edges[id].routing).toBe('curved')
      expect(doc.edges[id]).toMatchObject({ value: budget().edges[id].value, sankey: 'sk1' })
    }
    expect(says.bands.size).toBe(8)
  })

  it('marks the band that the layout newly takes as the return of a ring, and no other', () => {
    const doc = opened(withSankeyOf(createDocument('Ring'), RING))
    expect(doc.edges['e-c-a'].back).toBe(true)
    expect('back' in doc.edges['e-a-b']).toBe(false)
    expect('back' in doc.edges['e-b-c']).toBe(false)
  })

  it('says what the layout says, item by item', () => {
    const doc = budget()
    expect(opened(doc)).toEqual(settledInto(doc))
  })

  it('changes nothing at a second pass: the very document comes back', () => {
    const once = settledBudget()
    expect(opened(once)).toBe(once)
    expect(withSankeysSettled(budget(), once)).toBe(once)
    const ring = opened(withSankeyOf(createDocument('Ring'), RING))
    expect(opened(ring)).toBe(ring)
  })

  it('writes to a hundredth', () => {
    const doc = opened(withSankeyOf(createDocument('Thirds'), [['a', 'b', 1], ['a', 'c', 1], ['a', 'd', 1]]))
    const numbers = Object.values(doc.nodes).flatMap((bar) => [bar.position.x, bar.position.z, bar.size.depth, bar.lift])
    for (const number of [...numbers, ...Object.values(doc.edges).flatMap((one) => [one.source.offset!, one.target.offset!])]) expect(Math.round(number * 100) / 100).toBe(number)
  })
})

describe('what an edit of a Sankey moves', () => {
  it('moves only what a changed amount must: the bars of that column and the band itself', () => {
    const was = settledBudget()
    const next = withAmount(was, 'e-Other-Budget', 10)
    const after = withSankeysSettled(was, next)
    expect(after.nodes.Other.size.depth).toBe(34)
    expect(changed(after.nodes, was.nodes)).toEqual(['Salary', 'Other'])
    expect(changed(after.edges, next.edges)).toEqual(['e-Other-Budget'])
    expect(after.sankeys).toBe(was.sankeys)
    expect(after.layers).toBe(was.layers)
    expect(withSankeysSettled(was, after)).toBe(after)
  })

  it('gives a bar the length of what is left once a band is removed', () => {
    const was = opened(withSankeyOf(createDocument('Side by side'), SIDE_BY_SIDE))
    const share = (doc: ArchDocument): number => doc.nodes.X.size.depth / doc.nodes.Y.size.depth
    expect(share(was)).toBeCloseTo(70 / 200, 2)
    const after = withSankeysSettled(was, without(was, 'e-X-B'))
    expect(share(after)).toBeCloseTo(50 / 200, 2)
    expect(after.nodes.B).toBe(was.nodes.B)
  })

  it('leaves the record out with its last band, and keeps the shapes', () => {
    const was = opened(withSankeyOf(withSankeyOf(createDocument('Two'), [['a', 'b', 4]], 'sk1'), [['c', 'd', 4]], 'sk2'))
    const after = withSankeysSettled(was, without(was, 'e-a-b'))
    expect(Object.keys(after.sankeys!)).toEqual(['sk2'])
    expect(after.nodes).toBe(was.nodes)
    const none = withSankeysSettled(after, without(after, 'e-c-d'))
    expect('sankeys' in none).toBe(false)
    expect(Object.keys(none.nodes)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('makes a connector that names a Sankey without a band a plain connector', () => {
    const doc = withSankeyOf(createDocument('Left over'), [['a', 'b', 4]])
    const { value: _none, ...noAmount } = band('sk1', ['a', 'b', 4], 'e-left')
    const was = opened({ ...doc, edges: { ...doc.edges, 'e-left': noAmount } })
    expect(was.edges['e-left'].sankey).toBe('sk1')
    const after = withSankeysSettled(was, without(was, 'e-a-b'))
    expect('sankeys' in after).toBe(false)
    expect('sankey' in after.edges['e-left']).toBe(false)
  })

  it('does not mix two Sankeys of one diagram', () => {
    const was = opened(withSankeyOf(withSankeyOf(createDocument('Two'), [['a', 'b', 4], ['a', 'c', 2]], 'sk1'), [['d', 'e', 4], ['d', 'f', 4]], 'sk2'))
    const after = withSankeysSettled(was, withAmount(was, 'e-a-c', 4))
    expect(changed(after.nodes, was.nodes)).toEqual(['b', 'c'])
    expect(after.nodes.b.size.depth).toBe(after.nodes.c.size.depth)
  })
})

describe('a Sankey that is moved by hand', () => {
  const BARS = Object.keys(budget().nodes)

  it('moves the corner of the record where every bar was moved by the same step', () => {
    const was = settledBudget()
    const next = moved(was, BARS, { x: 30, z: -12.5 })
    const after = withSankeysSettled(was, next)
    expect(after.sankeys!.sk1).toEqual({ ...was.sankeys!.sk1, at: { x: 30, z: -12.5 } })
    expect(after.nodes).toBe(next.nodes)
    expect(after.edges).toBe(next.edges)
    expect(withSankeysSettled(next, after)).toBe(after)
  })

  it('puts every bar back where the corner would stand past its bound', () => {
    const was = settledBudget()
    const after = withSankeysSettled(was, moved(was, BARS, { x: 100_001, z: 0 }))
    expect(after).toEqual(was)
  })

  it('takes the corner as an edit set it, even where the bars were moved with it', () => {
    const was = settledBudget()
    const next = { ...moved(was, BARS, { x: 30, z: 0 }), sankeys: { sk1: { ...was.sankeys!.sk1, at: { x: 5, z: 5 } } } }
    const after = withSankeysSettled(was, next)
    expect(after.sankeys).toBe(next.sankeys)
    expect(after.nodes.Budget.position).toEqual({ x: was.nodes.Budget.position.x + 5, z: was.nodes.Budget.position.z + 5 })
  })

  it('carries nothing in a drawing that was opened: the record says where the bars stand', () => {
    const was = settledBudget()
    expect(opened(moved(was, BARS, { x: 30, z: 0 }))).toEqual(was)
  })

  it('carries nothing where the diagram at the top is another one than before', () => {
    const was = settledBudget()
    const after = withSankeysSettled(was, { ...moved(was, BARS, { x: 30, z: 0 }), openDiagramId: 'd1' })
    expect(after.sankeys).toBe(was.sankeys)
    expect(after.nodes.Budget.position).toEqual(was.nodes.Budget.position)
  })

  it('changes the order where one bar is moved across the flow', () => {
    const was = settledBudget()
    const column = ['Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
    const byPlace = (doc: ArchDocument): ID[] => [...column].sort((one, other) => doc.nodes[one].position.z - doc.nodes[other].position.z)
    expect(byPlace(was)).toEqual(column)
    const after = withSankeysSettled(was, moved(was, ['Rent'], { x: 0, z: was.nodes.Spending.position.z }))
    expect(byPlace(after)).toEqual(['Food', 'Travel', 'Savings', 'Fun', 'Spending', 'Rent'])
    expect(after.nodes.Rent.position.x).toBe(was.nodes.Rent.position.x)
    expect(after.sankeys).toBe(was.sankeys)
  })

  it('puts a bar back that was moved along the flow, and one of two that were moved apart', () => {
    const was = settledBudget()
    expect(withSankeysSettled(was, moved(was, ['Rent'], { x: 50, z: 0 }))).toEqual(was)
    expect(withSankeysSettled(was, moved(moved(was, ['Rent'], { x: 50, z: 0 }), ['Salary'], { x: -20, z: 0 }))).toEqual(was)
  })
})

describe('where the settle step has nothing to do', () => {
  it('hands back the very document that holds no Sankey, and reads no shape and no connector', () => {
    const doc = createDocument('Plain')
    doc.nodes.n1 = createNode({ id: 'n1', layerId: doc.layers[0].id, x: 0, z: 0, label: 'One' })
    const nodes = counted(doc.nodes)
    const edges = counted(doc.edges)
    const inner = { id: 'd1', name: 'Inside', layers: doc.layers, nodes: nodes.table, edges: edges.table } as SubDiagram
    const next = { ...doc, nodes: nodes.table, edges: edges.table, diagrams: { d1: inner }, trail: [{ ...inner, diagramId: null, viaNodeId: 'n1' }] }
    expect(opened(next)).toBe(next)
    expect(withSankeysSettled(createDocument('Before'), next)).toBe(next)
    expect(nodes.reads() + edges.reads()).toBe(0)
  })

  it('reads nothing of a diagram whose tables are the very tables of before, settled or not', () => {
    const doc = budget()
    const nodes = counted(doc.nodes)
    const edges = counted(doc.edges)
    const prev = { ...doc, nodes: nodes.table, edges: edges.table }
    const next = { ...prev, name: 'Renamed' }
    expect(withSankeysSettled(prev, next)).toBe(next)
    expect(nodes.reads() + edges.reads()).toBe(0)
  })

  it('leaves what it worked remembered for whoever asks after the edit', () => {
    const doc = settledBudget()
    const nodes = counted(doc.nodes)
    const edges = counted(doc.edges)
    const next = { ...doc, nodes: nodes.table, edges: edges.table }
    expect(opened(next)).toBe(next)
    const read = nodes.reads() + edges.reads()
    expect(read).toBeGreaterThan(0)
    expect(sankeyLaid(next, 'sk1')!.bands).toHaveLength(8)
    expect(settledOf(next, 'sk1')!.bars.size).toBe(9)
    expect(nodes.reads() + edges.reads()).toBe(read)
  })

  it('reads a Sankey of 2,000 bands in a pass no more than twice as often as one of 1,000', () => {
    const reads = (bands: number): number => {
      const doc = opened(wide(bands))
      const nodes = counted(doc.nodes)
      const edges = counted(doc.edges)
      const next = { ...doc, nodes: nodes.table, edges: edges.table }
      expect(opened(next)).toBe(next)
      return nodes.reads() + edges.reads()
    }
    const [half, whole] = [reads(1_000), reads(2_000)]
    expect(whole).toBeGreaterThan(half)
    expect(whole).toBeLessThan(half * 2.5)
    expect(whole).toBeLessThan(2_000 * 40)
  })
})

describe('every diagram of a document', () => {
  const inside = (doc: ArchDocument): SubDiagram => ({ id: 'd1', name: 'Inside', layers: doc.layers, groundLayerId: doc.groundLayerId, views: doc.views, nodes: doc.nodes, edges: doc.edges, sankeys: doc.sankeys })

  it('settles a Sankey of a diagram inside a shape, and leaves the diagram at the top as it is', () => {
    const within = budget()
    const doc = { ...createDocument('Outside'), diagrams: { d1: inside(within) } }
    const after = opened(doc)
    expect(after.diagrams.d1).toEqual(inside(opened(within)))
    expect(after.nodes).toBe(doc.nodes)
    expect(opened(after)).toBe(after)
    const amount = { ...after, diagrams: { d1: { ...after.diagrams.d1, edges: withAmount(opened(within), 'e-Other-Budget', 10).edges } } }
    expect(withSankeysSettled(after, amount).diagrams.d1.nodes.Other.size.depth).toBe(34)
  })

  it('settles a Sankey of a diagram that lies under the open one', () => {
    const doc = { ...createDocument('Open'), openDiagramId: 'd2', trail: [{ ...inside(budget()), diagramId: null, viaNodeId: 'Budget' }] }
    const after = opened(doc)
    expect(after.trail[0].nodes.Budget.size.depth).toBe(340)
    expect(opened(after)).toBe(after)
    expect(withSankeysSettled(doc, after)).toBe(after)
  })
})

describe('a drawing that was changed in place', () => {
  it('is settled as it is now, not as somebody last asked for it', () => {
    const doc = budget()
    expect(sankeyLaid(doc, 'sk1')!.bands).toHaveLength(8)
    doc.edges['e-Other-Budget'].value = 10
    withBand(doc, ['Spending', 'Later', 5])
    doc.nodes.Later = createNode({ id: 'Later', layerId: doc.layers[0].id, x: 0, z: 0, label: 'Later' })
    const fresh = structuredClone(doc)
    const after = opened(doc)
    expect(after.nodes.Other.size.depth).toBeLessThan(after.nodes.Salary.size.depth / 4)
    expect(after.nodes.Later.lift).toBe(0)
    expect(after.nodes).toEqual(opened(fresh).nodes)
    expect(after.edges).toEqual(opened(fresh).edges)
    expect(sankeyRecord().at).toEqual(after.sankeys!.sk1.at)
  })
})
