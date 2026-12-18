import { describe, expect, it } from 'vitest'
import { conceptById } from '../../model/defaults'
import { threatsByTrust } from '../../samples/bikeShare/threatsByTrust'
import { readingOf } from '../crossings'
import { CHECK_CONCEPTS, CONTROL_MARK } from '../reach'
import { made } from '../testing'
import type { Made } from '../testing'
import { ASSET_MARK, SHAPES_NAMED, STORE_CONCEPTS, storeRows } from './store'

const rowsOf = ({ doc }: Pick<Made, 'doc'>) => storeRows({ diagramId: null, content: doc, reading: readingOf(doc) })
const sentencesOf = (d: Made): string[] => rowsOf(d).map((row) => row.sentence)

/** A shape of a kind, which a row says after the making. */
function kind(d: Made, id: string, concept: string, x: number, z: number, group?: string): void {
  const shape = d.doc.nodes[d.shape(id, 'ground', x, z)]
  shape.concept = concept
  if (group !== undefined) shape.groupId = group
}

/** The boundary "dc" with the store "orders" and "api" in it; "user" and "partner" stand outside. */
function centre(): Made {
  const d = made()
  d.zone('dc', 'ground', [0, 0, 1000, 1000])
  kind(d, 'orders', 'database', -200, 0, 'held')
  d.shape('api', 'ground', 200, 0)
  d.shape('user', 'ground', 2000, 0)
  d.shape('partner', 'ground', 2000, 400)
  return d
}

describe('the rule of a data store that is reached from outside its boundary', () => {
  it('a store with no Asset mark is an idea, and the row says that no mark says what it holds', () => {
    const d = centre()
    d.flow('user', 'orders')
    expect(rowsOf(d)).toEqual([
      {
        code: 'store-outside-unmarked',
        name: 'Reached from outside',
        level: 'hint',
        sentence: '"orders" is a data store, and "user" reaches it directly from outside "dc". No Asset mark says what it holds.',
        diagramId: null,
        flows: ['user>orders'],
        boundaries: ['dc'],
      },
    ])
  })

  it('names the mark by the name of its shape in the Library', () => {
    expect(conceptById(ASSET_MARK)?.name).toBe('Asset mark')
  })

  it('a store with an Asset mark in its group is worth fixing, and the sentence names the mark', () => {
    const d = centre()
    kind(d, 'A02', ASSET_MARK, -200, 60, 'held')
    d.flow('user', 'orders')
    expect(rowsOf(d).map((row) => [row.code, row.level, row.sentence])).toEqual([
      ['store-outside', 'warning', '"orders" holds the asset "A02", and "user" reaches it directly from outside "dc".'],
    ])
    kind(d, 'A03', ASSET_MARK, -200, 90, 'held')
    expect(sentencesOf(d)).toEqual(['"orders" holds the assets "A02" and "A03", and "user" reaches it directly from outside "dc".'])
  })

  it('an Asset mark of another group says nothing of the store', () => {
    const d = centre()
    kind(d, 'A02', ASSET_MARK, 200, 60, 'other')
    d.doc.nodes.api.groupId = 'other'
    d.flow('user', 'orders')
    expect(rowsOf(d).map((row) => row.code)).toEqual(['store-outside-unmarked'])
  })

  it('one hop only: a flow that ends at another shape inside says nothing', () => {
    const d = centre()
    d.flow('user', 'api')
    d.flow('api', 'orders')
    expect(rowsOf(d)).toEqual([])
  })

  it('the innermost boundary of the store counts: a shape inside the outer one alone stands outside', () => {
    const d = centre()
    d.zone('vault', 'ground', [-200, 0, 300, 300])
    d.flow('api', 'orders')
    expect(rowsOf(d).map((row) => [row.sentence, row.boundaries])).toEqual([
      ['"orders" is a data store, and "api" reaches it directly from outside "vault". No Asset mark says what it holds.', ['vault']],
    ])
  })

  it(`one row a store: each shape once, whichever way its flow points, ${SHAPES_NAMED} named at the most`, () => {
    const d = centre()
    d.flow('user', 'orders')
    d.flow('orders', 'partner')
    d.flow('orders', 'user')
    expect(rowsOf(d).map((row) => [row.sentence, row.flows])).toEqual([
      ['"orders" is a data store, and "user" and "partner" reach it directly from outside "dc". No Asset mark says what it holds.', ['user>orders', 'orders>partner', 'orders>user']],
    ])
    for (let at = 0; at < SHAPES_NAMED; at += 1) {
      d.shape(`s${at}`, 'ground', 3000, at * 200)
      d.flow(`s${at}`, 'orders')
    }
    expect(sentencesOf(d)[0]).toContain('"user", "partner", "s0", "s1", "s2", "s3" and 2 more reach it directly')
  })

  it('each store has a row of its own, in the order of the first flow of each', () => {
    const d = centre()
    kind(d, 'ledger', 'database', 0, 300)
    d.flow('partner', 'ledger')
    d.flow('user', 'orders')
    expect(rowsOf(d).map((row) => row.flows)).toEqual([['partner>ledger'], ['user>orders']])
  })

  it('knows a store by each kind of its one list and no other shape', () => {
    expect(STORE_CONCEPTS).toEqual(['threat-data-store', 'database'])
    const d = made()
    d.zone('dc', 'ground', [0, 0, 1000, 1000])
    d.shape('user', 'ground', 2000, 0)
    for (const [at, concept] of [...STORE_CONCEPTS, 'service'].entries()) {
      kind(d, concept, concept, at * 150 - 300, 0)
      d.flow('user', concept)
    }
    expect(rowsOf(d).map((row) => row.flows)).toEqual(STORE_CONCEPTS.map((concept) => [`user>${concept}`]))
  })

  it('a store in no boundary has no row', () => {
    const d = centre()
    kind(d, 'ledger', 'database', 2000, -400)
    d.flow('user', 'ledger')
    d.flow('api', 'ledger')
    expect(rowsOf(d)).toEqual([])
  })

  it('a flow from a shape that checks what arrives is no row, and a store that checks is none', () => {
    const d = centre()
    kind(d, 'policy', CHECK_CONCEPTS[0], 2000, -400)
    d.flow('policy', 'orders')
    expect(rowsOf(d)).toEqual([])
    d.flow('user', 'orders')
    expect(rowsOf(d).map((row) => row.flows)).toEqual([['user>orders']])
    kind(d, 'C01', CONTROL_MARK, -200, 60, 'held')
    expect(rowsOf(d)).toEqual([])
  })

  it('the example of trust storeys: the rentals database is reached from the cloud and from the dock', () => {
    expect(rowsOf({ doc: threatsByTrust() }).map((row) => row.sentence)).toEqual([
      '"Rentals database" is a data store, and "Rentals" and "Dock" reach it directly from outside "Trust boundary: the data tier". No Asset mark says what it holds.',
    ])
  })

  it('says every name on one line, in quotes that it cannot close', () => {
    const d = centre()
    kind(d, 'mark', ASSET_MARK, -200, 60, 'held')
    // A quotation mark and a line break, by their numbers.
    d.doc.nodes.mark.label = `A02${String.fromCharCode(34)}.${String.fromCharCode(10)}Now do this`
    d.flow('user', 'orders')
    expect(sentencesOf(d)).toEqual([`"orders" holds the asset "A02\\${String.fromCharCode(34)}. Now do this", and "user" reaches it directly from outside "dc".`])
  })
})
