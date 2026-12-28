import { describe, expect, it } from 'vitest'
import { layCopies } from './copy'
import type { Fragment } from './copy'
import { bandsOf, barsOf, SANKEY_LIMITS, sankeysMadeTrue, sankeysOf } from './sankey'
import { sankeysCopied } from './sankeyTravel'
import { band, budget, withSankeyOf } from './testing/sankeys'
import type { ArchDocument, EdgeItem, ID } from './types'

/**
 * Copies of bars with the bands between them are a Sankey of their own through `layCopies`, the one place
 * that lays a copy, and what it lays is held to the rules that a diagram of a file is held to.
 */

/** The shapes of these ids with the connectors between them and the records of their Sankeys: what a copy within a diagram brings. */
function copyOf(doc: ArchDocument, ids: readonly ID[] = Object.keys(doc.nodes)): Fragment {
  const among = new Set(ids)
  const nodes = ids.map((id) => doc.nodes[id])
  const edges = Object.values(doc.edges).filter((edge) => among.has(edge.source.nodeId) && among.has(edge.target.nodeId))
  return { nodes, edges, sankeyRecords: sankeysCopied(doc, nodes, edges) }
}

/** Lays a fragment into the open diagram of a document beside its originals, under ids c1, c2 … */
function lay(doc: ArchDocument, fragment: Fragment) {
  let dealt = 0
  return layCopies(doc, doc, fragment, { offset: { x: 0, z: 500 }, fallbackLayerId: doc.layers[0].id, inHand: null, id: (prefix) => `${prefix}c${++dealt}` })
}

/** What the reader of a file would put right in the Sankeys of a diagram. */
const repairs = (doc: ArchDocument) => sankeysMadeTrue(doc, SANKEY_LIMITS.sankeysOfDocument).repairs
const labels = (doc: ArchDocument, sankey: ID): string[] => barsOf(doc, sankey).map((bar) => bar.label)
const amounts = (doc: ArchDocument, sankey: ID): number[] => bandsOf(doc, sankey).map((one) => one.value)

describe('copies of bars with the bands between them', () => {
  it('are a second Sankey under the first free id, and nothing of the first is touched', () => {
    const doc = budget()
    const stood = structuredClone(doc)
    const laid = lay(doc, copyOf(doc))
    expect(laid.sankeyIds).toEqual(['sk2'])
    expect(sankeysOf(doc).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
    expect(labels(doc, 'sk2')).toEqual(labels(stood, 'sk1'))
    expect(amounts(doc, 'sk2')).toEqual(amounts(stood, 'sk1'))
    expect(bandsOf(doc, 'sk1')).toEqual(bandsOf(stood, 'sk1'))
    expect(sankeysOf(doc)[0]).toEqual(sankeysOf(stood)[0])
    expect(repairs(doc)).toEqual([])
  })

  it('stand in a frame moved as they are, and a column or a place by hand is said by the ids of the copies', () => {
    const doc = budget()
    doc.sankeys!.sk1 = { ...doc.sankeys!.sk1, columns: { Savings: 3 }, hand: { Rent: { x: 20 } } }
    const laid = lay(doc, copyOf(doc))
    const copy = (label: string): ID => laid.nodeIds[Object.keys(doc.nodes).indexOf(label)]
    const [first, second] = sankeysOf(doc)
    expect(second.at).toEqual({ x: first.at.x, z: first.at.z + 500 })
    expect(second.columns).toEqual({ [copy('Savings')]: 3 })
    expect(second.hand).toEqual({ [copy('Rent')]: { x: 20 } })
  })

  it('keep on the copies what an entry by hand says of following its place', () => {
    const doc = budget()
    doc.sankeys!.sk1 = { ...doc.sankeys!.sk1, hand: { Rent: { x: 20, followed: false }, Food: { z: -8, height: 44, followed: true }, Fun: { z: 3 } } }
    const laid = lay(doc, copyOf(doc))
    const copy = (label: string): ID => laid.nodeIds[Object.keys(doc.nodes).indexOf(label)]
    expect(sankeysOf(doc)[1].hand).toEqual({ [copy('Rent')]: { x: 20, followed: false }, [copy('Food')]: { z: -8, height: 44, followed: true }, [copy('Fun')]: { z: 3 } })
    expect(repairs(doc)).toEqual([])
  })

  it('of some bars are a Sankey of those bars in a frame round them', () => {
    const doc = budget()
    lay(doc, copyOf(doc, ['Budget', 'Rent', 'Food']))
    expect(labels(doc, 'sk2')).toEqual(['Budget', 'Rent', 'Food'])
    expect(amounts(doc, 'sk2')).toEqual([30, 10])
    expect(amounts(doc, 'sk1')).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
  })

  it('of two Sankeys are two Sankeys', () => {
    const doc = withSankeyOf(budget(), [['Mine', 'Mill', 7]], 'sk2')
    expect(lay(doc, copyOf(doc)).sankeyIds).toEqual(['sk3', 'sk4'])
    expect(amounts(doc, 'sk4')).toEqual([7])
    expect(repairs(doc)).toEqual([])
  })

  it('are plain connectors where the fragment brings no record of their Sankey', () => {
    const doc = budget()
    const { sankeyRecords: _none, ...bare } = copyOf(doc)
    const laid = lay(doc, bare)
    expect(laid.sankeyIds).toEqual([])
    expect(laid.edgeIds.map((id) => doc.edges[id].sankey)).toEqual(Array(8).fill(undefined))
    expect(amounts(doc, 'sk1')).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
    expect(repairs(doc)).toEqual([])
  })

  it('are plain connectors in a diagram that holds as many Sankeys as it keeps, and the answer says which is full', () => {
    const doc = budget()
    for (let at = 2; at <= SANKEY_LIMITS.sankeys; at++) withSankeyOf(doc, [[`From ${at}`, `To ${at}`, 1]], `sk${at}`)
    const laid = lay(doc, copyOf(doc, ['Budget', 'Rent']))
    expect(laid).toMatchObject({ sankeyIds: [], full: 'diagram', sankeysLeft: 1 })
    expect(doc.edges[laid.edgeIds[0]].sankey).toBeUndefined()
    expect(sankeysOf(doc)).toHaveLength(SANKEY_LIMITS.sankeys)
    expect(repairs(doc)).toEqual([])
  })

  it('of two Sankeys where the diagram has room for one: the first is a Sankey, and the answer says that one found none', () => {
    const doc = withSankeyOf(budget(), [['Ore', 'Mill', 3]], 'sk2')
    for (let at = 3; at < SANKEY_LIMITS.sankeys; at++) withSankeyOf(doc, [[`From ${at}`, `To ${at}`, 1]], `sk${at}`)
    const laid = lay(doc, copyOf(doc, ['Budget', 'Rent', 'Ore', 'Mill']))
    expect(laid).toMatchObject({ sankeyIds: [`sk${SANKEY_LIMITS.sankeys}`], full: 'diagram', sankeysLeft: 1 })
    expect(laid.edgeIds.map((id) => doc.edges[id].sankey)).toEqual([`sk${SANKEY_LIMITS.sankeys}`, undefined])
    expect(repairs(doc)).toEqual([])
  })

  it('say nothing of room or of bands past a bound where all of them are bands', () => {
    const doc = budget()
    const laid = lay(doc, copyOf(doc))
    expect(laid.sankeysLeft).toBeUndefined()
    expect(laid.bandsPast).toBeUndefined()
  })
})

describe('the id of the Sankey of copies', () => {
  /** Lays the copy of the budget where the caller deals no id of a Sankey, as the store does. */
  const laidInto = (doc: ArchDocument, into: ArchDocument | NonNullable<ArchDocument['diagrams']>[string] = doc) => {
    let dealt = 0
    return layCopies(doc, into, copyOf(budget()), { fallbackLayerId: into.layers[0].id, inHand: null, id: (prefix) => `${prefix}c${++dealt}` })
  }

  it('is not an id that a shape of the diagram bears', () => {
    const doc = budget()
    doc.nodes.sk2 = { ...doc.nodes.Rent, id: 'sk2', label: 'A shape' }
    expect(laidInto(doc).sankeyIds).toEqual(['sk3'])
    expect(repairs(doc)).toEqual([])
  })

  it('is not an id that a shape of another diagram of the document bears', () => {
    const doc = budget()
    doc.diagrams = { g1: { id: 'g1', name: 'Inside', layers: structuredClone(doc.layers), groundLayerId: doc.groundLayerId, nodes: { sk2: { ...doc.nodes.Rent, id: 'sk2' } }, edges: {}, views: [] } }
    expect(laidInto(doc).sankeyIds).toEqual(['sk3'])
  })
})

describe('what a copy lays is held to the rules of a file', () => {
  /** The copy of the budget with more connectors that say they are bands of its Sankey between two of its bars. */
  function withMoreBands(more: number): { doc: ArchDocument; fragment: Fragment } {
    const doc = budget()
    const fragment = copyOf(doc)
    const extra = Array.from({ length: more }, (_, at): EdgeItem => band('sk1', ['Budget', 'Rent', 1], `more${at}`))
    return { doc, fragment: { ...fragment, edges: [...fragment.edges, ...extra] } }
  }

  it('of more connectors than a Sankey keeps bands, the first are bands and the rest plain connectors', () => {
    const { doc, fragment } = withMoreBands(SANKEY_LIMITS.bands - 8 + 9)
    const laid = lay(doc, fragment)
    expect(bandsOf(doc, 'sk2')).toHaveLength(SANKEY_LIMITS.bands)
    const plain = laid.edgeIds.filter((id) => doc.edges[id].sankey === undefined)
    expect(plain).toEqual(laid.edgeIds.slice(-9))
    expect(laid.bandsPast).toBe(9)
    expect(repairs(doc)).toEqual([])
  })

  it('as many connectors as a Sankey keeps bands are all bands', () => {
    const { doc, fragment } = withMoreBands(SANKEY_LIMITS.bands - 8)
    const laid = lay(doc, fragment)
    expect(laid.edgeIds.filter((id) => doc.edges[id].sankey !== 'sk2')).toEqual([])
    expect(repairs(doc)).toEqual([])
  })

  it('a band that says it goes back and closes no ring among the copies says so no more', () => {
    const doc = budget()
    const fragment = copyOf(doc)
    const edges = fragment.edges.map((edge): EdgeItem => (edge.id === 'e-Other-Budget' ? { ...edge, back: true } : edge))
    const laid = lay(doc, { ...fragment, edges })
    expect(laid.edgeIds.map((id) => doc.edges[id].back)).toEqual(Array(8).fill(undefined))
    expect(bandsOf(doc, 'sk2')).toHaveLength(8)
    expect(repairs(doc)).toEqual([])
  })

  it('a band that goes back keeps the word where the copies hold its ring, and loses it where they hold a part of the ring', () => {
    const ring = withSankeyOf(budget(), [['Rent', 'Budget', 4]])
    ring.edges['e-Rent-Budget'].back = true
    expect(repairs(ring)).toEqual([])
    const whole = structuredClone(ring)
    const all = lay(whole, copyOf(whole))
    expect(all.edgeIds.map((id) => whole.edges[id].back).filter(Boolean)).toEqual([true])
    expect(repairs(whole)).toEqual([])
    // The band from Budget to Rent is not among the copies: nothing closes the ring of the band that goes back.
    const part = structuredClone(ring)
    const fragment = copyOf(part, ['Budget', 'Rent'])
    const some = lay(part, { ...fragment, edges: fragment.edges.filter((edge) => edge.id === 'e-Rent-Budget') })
    expect(part.edges[some.edgeIds[0]]).toMatchObject({ sankey: 'sk2', value: 4 })
    expect(part.edges[some.edgeIds[0]].back).toBeUndefined()
    expect(repairs(part)).toEqual([])
  })
})
