import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { createDocument } from '../model/defaults'
import { SANKEY_LIMITS } from '../model/sankey'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * The bend of a band of a Sankey by `bow` of `updateConnector`: a number bends the band and is written as it is
 * sent, nought, a number nearer nought than the least bend, and null straighten it, and only a band takes one.
 */

/** A mill: grain of two farms goes in and three sorts leave. Beside its bands: a connector to a shape that is no bar, one between two bars, and one from a shape to itself. */
function mill(): ArchDocument {
  return applyOps(createDocument('Mill'), [
    {
      op: 'setSankey',
      links: [
        { from: 'North farm', to: 'Mill', value: 60 },
        { from: 'South farm', to: 'Mill', value: 40 },
        { from: 'Mill', to: 'White flour', value: 50 },
        { from: 'Mill', to: 'Brown flour', value: 30 },
        { from: 'Mill', to: 'Bran', value: 20 },
      ],
    },
    { op: 'addShape', label: 'Bakery', id: 'bakery' },
    { op: 'connect', from: 'North farm', to: 'bakery', id: 'cart' },
    { op: 'connect', from: 'North farm', to: 'Bran', id: 'sack' },
    { op: 'connect', from: 'bakery', to: 'bakery', id: 'oven' },
  ]).doc
}

/** The band between two bars, by their labels. */
function bandOf(doc: ArchDocument, from: string, to: string): EdgeItem {
  return Object.values(doc.edges).find((edge) => edge.sankey !== undefined && doc.nodes[edge.source.nodeId].label === from && doc.nodes[edge.target.nodeId].label === to)!
}

const START = mill()
/** The widest band, from the first farm to the mill, and a narrow one. */
const WIDE: ID = bandOf(START, 'North farm', 'Mill').id
const NARROW: ID = bandOf(START, 'Mill', 'Bran').id

const bend = (bow: unknown, connector: ID = WIDE): object => ({ op: 'updateConnector', connector, bow })
const answered = (doc: ArchDocument, ...ops: object[]) => applyOps(doc, ops)
const bent = (bow: number, connector: ID = WIDE): ArchDocument => answered(START, bend(bow, connector)).doc
const refused = (doc: ArchDocument, op: object): string => refusal(doc, op).replace('ops[0] (updateConnector): ', '')
const noBand = (connector: ID): string => `"bow" bends a band of a Sankey, and ${connector} is none: leave "bow" out, or make it a band with "value".`

describe('updateConnector with a bend, on a band', () => {
  it('a number sets the bend as it is sent, and the answer says it to a hundredth', () => {
    const { doc, results } = answered(START, bend(12.3456))
    expect(doc.edges[WIDE]).toEqual({ ...START.edges[WIDE], bow: 12.3456 })
    expect(results[0].say).toBe(`The band ${WIDE} bends 12.35 now.`)
  })

  it('another number changes it, and the answer says what it was', () => {
    const { doc, results } = answered(bent(12.5), bend(-30))
    expect(doc.edges[WIDE]).toEqual({ ...START.edges[WIDE], bow: -30 })
    expect(results[0].say).toBe(`The band ${WIDE} bends -30 now, not 12.5.`)
  })

  it('two bends that are written alike to a hundredth are said as one bend', () => {
    const { doc, results } = answered(bent(7.001), bend(7.002))
    expect(doc.edges[WIDE].bow).toBe(7.002)
    expect(results[0].say).toBe(`The band ${WIDE} bends 7 now.`)
  })

  it.each([
    ['null', null],
    ['nought', 0],
    ['minus nought', -0],
    ['a number nearer nought than the least bend', 0.009],
  ])('%s takes the bend off: the band says no bend, and every other word of it stays', (_, none) => {
    const { doc, results } = answered(bent(12.5), bend(none))
    expect(doc.edges[WIDE]).toEqual(START.edges[WIDE])
    expect('bow' in doc.edges[WIDE]).toBe(false)
    expect(results[0].say).toBe(`The band ${WIDE} is straight again: its bend of 12.5 is taken off.`)
  })

  it('the same operation again changes nothing and says nothing', () => {
    const once = bent(12.5)
    const { doc, results } = answered(once, bend(12.5))
    expect(serializeDocument(doc)).toBe(serializeDocument(once))
    expect(results[0].say).toBeUndefined()
    const straight = answered(START, bend(null))
    expect(serializeDocument(straight.doc)).toBe(serializeDocument(START))
    expect(straight.results[0].say).toBeUndefined()
  })

  it('stands beside the amount and the mark back, behind them', () => {
    const { doc, results } = answered(START, { op: 'updateConnector', connector: WIDE, value: 75, bow: 9 })
    expect(doc.edges[WIDE]).toMatchObject({ value: 75, bow: 9, sankey: 'sk1' })
    expect(results[0].say).toBe(`The band ${WIDE} carries 75 now, not 60. The band ${WIDE} bends 9 now.`)
  })

  it.each([
    ['the least bend', SANKEY_LIMITS.bowLeast],
    ['the least bend below nought', -SANKEY_LIMITS.bowLeast],
    ['the largest bend', SANKEY_LIMITS.frameMost],
    ['the largest bend below nought', -SANKEY_LIMITS.frameMost],
  ])('%s is taken', (_, bow) => {
    expect(bent(bow).edges[WIDE].bow).toBe(bow)
  })

  it.each([SANKEY_LIMITS.frameMost + 0.01, -SANKEY_LIMITS.frameMost - 0.01])('%s is refused by the bounds of a bend', (bow) => {
    expect(refused(START, bend(bow))).toBe(`"bow" must be between -40000 and 40000, not ${bow}.`)
  })
})

describe('the file after a bend by updateConnector', () => {
  it('is read and written again byte for byte, and its reader says nothing', () => {
    const { doc } = answered(START, bend(12.3456), bend(-0.01, NARROW))
    const file = serializeDocument(doc)
    const read = parseDocument(JSON.parse(file))
    expect(read.repairs).toBe(0)
    expect(serializeDocument(read.doc)).toBe(file)
    expect(JSON.parse(file).edges[WIDE].bow).toBe(12.3456)
    expect(JSON.parse(file).edges[NARROW].bow).toBe(-0.01)
  })

  it('says no bend after the bend was taken off', () => {
    const file = serializeDocument(answered(bent(12.5), bend(0)).doc)
    expect(file).toBe(serializeDocument(START))
    expect(file).not.toContain('"bow"')
  })
})

describe('updateConnector with a bend, where no band stands', () => {
  it.each(['cart', 'sack', 'oven'])('a bend on the connector %s, which is no band, is refused in one sentence', (connector) => {
    expect(refused(START, bend(8, connector))).toBe(noBand(connector))
  })

  it('a bend on a band that the same operation makes a plain connector is refused, and the band stays', () => {
    expect(refused(START, { op: 'updateConnector', connector: WIDE, value: null, bow: 8 })).toBe(noBand(WIDE))
  })

  it('an amount beside the bend makes a connector between two bars a band and bends it', () => {
    const { doc, results } = answered(START, { op: 'updateConnector', connector: 'sack', value: 7, bow: 9 })
    expect(doc.edges.sack).toMatchObject({ value: 7, sankey: 'sk1', bow: 9 })
    expect(results[0].say).toBe('The connector sack is a band of the Sankey sk1 now and carries 7. The band sack bends 9 now.')
  })

  it.each([
    ['null', null],
    ['nought', 0],
    ['a number nearer nought than the least bend', -0.004],
  ])('%s on a connector that is no band is taken: nothing changes and nothing is said', (_, none) => {
    for (const connector of ['cart', 'sack', 'oven']) {
      const { doc, results } = answered(START, bend(none, connector))
      expect(serializeDocument(doc)).toBe(serializeDocument(START))
      expect(results[0].say).toBeUndefined()
    }
  })

  it('null for the amount of a bent band makes it a plain connector, and the bend goes with the band in the standing sentence alone', () => {
    for (const more of [{}, { bow: null }, { bow: 0 }]) {
      const { doc, results } = answered(bent(12.5), { op: 'updateConnector', connector: WIDE, value: null, ...more })
      expect('bow' in doc.edges[WIDE]).toBe(false)
      expect(results[0].say).toBe(`The connector ${WIDE} is a plain connector now: it carried 60 for the Sankey sk1, which keeps 4 bands.`)
    }
  })
})

describe('an update of a bent band that says nothing of its bend', () => {
  it.each([
    ['a label', { label: 'Wheat' }, {}],
    ['a look', { style: { dash: 'dashed' } }, {}],
    ['another amount', { value: 61 }, { value: 61 }],
  ])('%s leaves the bend where it is', (_, change, now) => {
    const { doc } = answered(bent(12.5), { op: 'updateConnector', connector: WIDE, ...change })
    expect(doc.edges[WIDE]).toMatchObject({ bow: 12.5, sankey: 'sk1', value: 60, ...now })
  })
})

describe('what is drawn of a bend that updateConnector set, by the route of the band', () => {
  const routed = (doc: ArchDocument, connector: ID = WIDE) => getRoutes(doc).get(connector)!

  it('a band with room for its bend is routed with the bend that was set', () => {
    expect(routed(START).bow).toBeUndefined()
    expect(routed(bent(20)).bow).toBe(20)
    expect(routed(bent(-20)).bow).toBe(-20)
  })

  it('a band with no room for its bend is routed straight, and the connector keeps the word', () => {
    const doc = bent(SANKEY_LIMITS.frameMost)
    expect(routed(doc).bow).toBeUndefined()
    expect(doc.edges[WIDE].bow).toBe(SANKEY_LIMITS.frameMost)
  })

  it('a bend, a layout and another bend of the same band in one batch: the route says the second bend', () => {
    const { doc } = answered(START, bend(15), { op: 'layout' }, bend(-25))
    expect(doc.edges[WIDE].bow).toBe(-25)
    expect(routed(doc).bow).toBe(-25)
  })
})
