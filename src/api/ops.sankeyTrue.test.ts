import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../geometry/sankeyLaid'
import { createDocument } from '../model/defaults'
import { sankeyOf, sankeysOf } from '../model/sankey'
import type { ArchDocument, EdgeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'

/**
 * What the operations of a Sankey that stands leave is what a drawing's file keeps: read again, the drawing
 * that `setSankey` beside "sankey" and the amount and the mark "back" of a connector left is put right
 * nowhere and no warning is said of it. So a column of a shape that is no bar any more goes with the bar's
 * last band, and a band that went back goes forward once its ring is open.
 */

/** A ring of three with a way out: Mine to Mill to Shop and back to Mine, and Shop to Tip. */
const RING = [
  { from: 'Mine', to: 'Mill', value: 9 },
  { from: 'Mill', to: 'Shop', value: 8 },
  { from: 'Shop', to: 'Mine', value: 2 },
  { from: 'Shop', to: 'Tip', value: 5 },
]
const ring = (): ArchDocument => applyOps(createDocument('Ring'), [{ op: 'setSankey', links: RING }]).doc

/** The connector between two shapes named by their labels. */
function between(doc: ArchDocument, from: string, to: string): EdgeItem {
  const edge = Object.values(doc.edges).find((one) => doc.nodes[one.source.nodeId].label === from && doc.nodes[one.target.nodeId].label === to)
  if (!edge) throw new Error(`no connector from ${from} to ${to}`)
  return edge
}

/** What the reader of a file puts right in a drawing as it is written, and what it says of it. */
function readAgain(doc: ArchDocument): { repairs: number; warnings: string[]; doc: ArchDocument } {
  const read = parseDocument(JSON.parse(serializeDocument(doc)))
  return { repairs: read.repairs, warnings: read.warnings, doc: read.doc }
}
const NOTHING_PUT_RIGHT = { repairs: 0, warnings: [] }
const putRight = (doc: ArchDocument) => {
  const { repairs, warnings } = readAgain(doc)
  return { repairs, warnings }
}

/** Where the bars of the first Sankey stand along it, by their labels. */
function columns(doc: ArchDocument): Record<string, number> {
  const laid = sankeyLaid(doc, 'sk1')!
  return Object.fromEntries([...laid.layout.bars].map(([bar, place]) => [doc.nodes[bar].label, place.column]))
}

describe('a band that went back goes forward once its ring is open', () => {
  it('stands marked in the ring that the links made', () => {
    expect(between(ring(), 'Shop', 'Mine').back).toBe(true)
    expect(putRight(ring())).toEqual(NOTHING_PUT_RIGHT)
  })

  it('after a replace that leaves a band of the ring out, and the answer says so', () => {
    const links = RING.filter((link) => link.from !== 'Mine')
    const { doc, results } = applyOps(ring(), [{ op: 'setSankey', sankey: 'sk1', replace: true, links }])
    expect(between(doc, 'Shop', 'Mine').back).toBeUndefined()
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 band removed, 1 band goes back no more.')
    expect(putRight(doc)).toEqual(NOTHING_PUT_RIGHT)
  })

  it('after the amount of a band of the ring is taken off, and the answer says so', () => {
    const start = ring()
    const { doc, results } = applyOps(start, [{ op: 'updateConnector', connector: between(start, 'Mine', 'Mill').id, value: null }])
    const back = between(doc, 'Shop', 'Mine')
    expect(back.back).toBeUndefined()
    expect(results[0].say).toContain(`The band ${back.id} goes back no more.`)
    expect(putRight(doc)).toEqual(NOTHING_PUT_RIGHT)
  })

  it('so the bars stand in the same columns in the sitting that opened the ring and after the file is read again', () => {
    const links = RING.filter((link) => link.from !== 'Mine')
    const left = applyOps(ring(), [{ op: 'setSankey', sankey: 'sk1', replace: true, links }]).doc
    const here = applyOps(left, [{ op: 'setSankey', sankey: 'sk1', fall: 10 }]).doc
    const later = applyOps(readAgain(left).doc, [{ op: 'setSankey', sankey: 'sk1', fall: 10 }]).doc
    expect(columns(later)).toEqual(columns(here))
  })

  it('where the band is of another Sankey than the one that the operation changed, and the answer says so', () => {
    // The band that went back ends at a bar of a Sankey made before its own; then that bar loses its last band
    // there, so the band is a band of its own Sankey again and closes no ring.
    const start = applyOps(createDocument('Two'), [{ op: 'setSankey', links: [{ from: 'Ore', to: 'Port', value: 3 }] }, { op: 'setSankey', links: RING }]).doc
    const back = between(start, 'Shop', 'Mine')
    const ops = [
      { op: 'updateConnector', connector: back.id, to: 'Port' },
      { op: 'updateConnector', connector: between(start, 'Ore', 'Port').id, value: null },
    ]
    const { doc, results } = applyOps(start, ops)
    expect(doc.edges[back.id].back).toBeUndefined()
    expect(results[1].say).toContain(`The band ${back.id} goes back no more.`)
    expect(putRight(doc)).toEqual(NOTHING_PUT_RIGHT)
  })

  it('stays marked while the ring is closed', () => {
    const start = ring()
    const { doc } = applyOps(start, [{ op: 'updateConnector', connector: between(start, 'Shop', 'Tip').id, value: null }])
    expect(between(doc, 'Shop', 'Mine').back).toBe(true)
    expect(putRight(doc)).toEqual(NOTHING_PUT_RIGHT)
  })
})

describe('a column goes with the last band of its bar', () => {
  it('after the amount of that band is taken off, and the answer says so', () => {
    const start = applyOps(ring(), [{ op: 'setSankey', sankey: 'sk1', columns: { Tip: 5, Mill: 1 } }]).doc
    const tip = between(start, 'Shop', 'Tip')
    expect(sankeyOf(start, 'sk1')!.columns).toEqual({ [tip.target.nodeId]: 5, [between(start, 'Mine', 'Mill').target.nodeId]: 1 })
    const { doc, results } = applyOps(start, [{ op: 'updateConnector', connector: tip.id, value: null }])
    expect(sankeyOf(doc, 'sk1')!.columns).toEqual({ [between(start, 'Mine', 'Mill').target.nodeId]: 1 })
    expect(results[0].say).toContain('The Sankey sk1 keeps no column for 1 shape that is no bar of it any more.')
    expect(putRight(doc)).toEqual(NOTHING_PUT_RIGHT)
  })

  it('and the record says no columns once the last one went', () => {
    const start = applyOps(ring(), [{ op: 'setSankey', sankey: 'sk1', columns: { Tip: 5 } }]).doc
    const { doc } = applyOps(start, [{ op: 'updateConnector', connector: between(start, 'Shop', 'Tip').id, value: null }])
    expect(sankeyOf(doc, 'sk1')).not.toHaveProperty('columns')
    expect(putRight(doc)).toEqual(NOTHING_PUT_RIGHT)
  })
})

/** A number from 0 to 1 at each call, the same row of numbers for the same seed. */
function numbers(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A batch carried out, or undefined where the operations refuse it; anything else that is thrown is thrown on. */
function carriedOut(doc: ArchDocument, ops: object[]): ArchDocument | undefined {
  try {
    return applyOps(doc, ops).doc
  } catch (error) {
    if (error instanceof OpError) return undefined
    throw error
  }
}

/** What a seeded run met: how many batches were carried out, and each drawing that the reader put right, by its seed. */
interface Met {
  taken: number
  /** How many of them took the mark "back" off a band or a column off the record. */
  marksGone: number
  putRight: string[]
}

const marksOf = (doc: ArchDocument): number => Object.values(doc.edges).filter((edge) => edge.back).length + sankeysOf(doc).reduce((sum, sankey) => sum + Object.keys(sankey.columns ?? {}).length, 0)

function holdTo(met: Met, seed: number, start: ArchDocument, ops: object[]): void {
  const doc = carriedOut(start, ops)
  if (!doc) return
  met.taken += 1
  if (marksOf(doc) < marksOf(start)) met.marksGone += 1
  const { repairs, warnings } = readAgain(doc)
  if (repairs > 0 || warnings.length > 0) met.putRight.push(`seed ${seed}: ${warnings[0] ?? repairs}`)
}

describe('drawings by chance, read again', () => {
  it('600 Sankeys with rings, each left with some of its links by a replace: nothing is put right', () => {
    const met: Met = { taken: 0, marksGone: 0, putRight: [] }
    for (let seed = 1; seed <= 600; seed += 1) {
      const next = numbers(seed * 7919)
      const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
      const pool = Array.from({ length: 7 }, (_, index) => `A${index}`)
      const pairs = new Map<string, object>()
      for (let tries = 0, most = 4 + Math.floor(next() * 6); tries < most * 3 && pairs.size < most; tries += 1) {
        const [from, to] = [pick(pool), pick(pool)]
        if (from !== to) pairs.set(`${from}>${to}`, { from, to, value: 1 + Math.floor(next() * 50) })
      }
      const made = carriedOut(createDocument('By chance'), [{ op: 'addShape', label: 'Outside' }, { op: 'setSankey', links: [...pairs.values()], unit: '$' }])
      if (!made) continue
      const bars = Object.values(made.nodes).filter((node) => node.label !== 'Outside')
      const start = carriedOut(made, [{ op: 'connect', from: pick(bars).id, to: 'Outside' }, { op: 'setSankey', sankey: 'sk1', columns: { [pick(bars).id]: 3 } }]) ?? made
      const kept = [...pairs.values()].filter(() => next() < 0.45)
      const links = kept.length > 0 ? kept : [pick([...pairs.values()])]
      const fields = { ...(next() < 0.2 && { fall: 20 }), ...(next() < 0.2 && { order: 'tidy' }), ...(next() < 0.3 && { links: [...links, { from: pick(pool), to: `New ${seed}`, value: 3 }] }) }
      holdTo(met, seed, start, [{ op: 'setSankey', sankey: 'sk1', replace: true, links, ...fields }])
    }
    expect(met.putRight).toEqual([])
    expect(met.taken).toBeGreaterThan(500)
    expect(met.marksGone).toBeGreaterThan(60)
  })

  it('4,000 batches of one to three operations on a Sankey with a ring: nothing is put right', () => {
    const links = [
      { from: 'Salary', to: 'Budget', value: 80 },
      { from: 'Other', to: 'Budget', value: 20 },
      { from: 'Budget', to: 'Rent', value: 30 },
      { from: 'Budget', to: 'Food', value: 15 },
      { from: 'Food', to: 'Salary', value: 2 },
    ]
    const names = ['Salary', 'Other', 'Budget', 'Rent', 'Food']
    const start = applyOps(createDocument('Mixed'), [{ op: 'addShape', label: 'Outside' }, { op: 'setSankey', links, unit: '$' }, { op: 'connect', from: 'Rent', to: 'Outside', id: 'ePlain' }, { op: 'setSankey', sankey: 'sk1', columns: { Rent: 4 } }]).doc
    expect(putRight(start)).toEqual(NOTHING_PUT_RIGHT)
    const bands = Object.values(start.edges).flatMap((edge) => (edge.sankey ? [edge.id] : []))
    const met: Met = { taken: 0, marksGone: 0, putRight: [] }
    for (let seed = 1; seed <= 4000; seed += 1) {
      const next = numbers(seed * 104729)
      const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
      const whole = (most: number): number => Math.floor(next() * most)
      const fields: Record<string, () => unknown> = {
        unit: () => pick(['kg', 'TWh', '%', null]),
        fall: () => whole(201),
        at: () => ({ x: whole(2000) - 1000, z: whole(2000) - 1000 }),
        size: () => ({ width: 80 + whole(3000), depth: 80 + whole(3000) }),
        columns: () => (next() < 0.15 ? null : { [pick(names)]: next() < 0.3 ? null : whole(64) }),
        order: () => (next() < 0.5 ? 'tidy' : [pick(names), pick(names)]),
        replace: () => true,
        links: () => Array.from({ length: 1 + whole(3) }, () => pick(links)),
      }
      const ops = Array.from({ length: 1 + whole(3) }, (): object => {
        const kind = next()
        if (kind < 0.5) return { op: 'setSankey', sankey: 'sk1', ...Object.fromEntries(Array.from({ length: 1 + whole(4) }, () => pick(Object.keys(fields))).map((name) => [name, fields[name]()])) }
        if (kind < 0.85) return { op: 'updateConnector', connector: pick([...bands, 'ePlain']), ...(next() < 0.8 && { value: next() < 0.4 ? null : whole(1000) }), ...(next() < 0.4 && { back: pick([true, false, null]) }) }
        return { op: 'connect', from: pick(names), to: pick([...names, 'Outside']), value: whole(1000) }
      })
      holdTo(met, seed, start, ops)
    }
    expect(met.putRight).toEqual([])
    expect(met.taken).toBeGreaterThan(1500)
    expect(met.marksGone).toBeGreaterThan(150)
  })
})
