import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { footprintBounds } from '../model/geometry'
import { readSankeys } from '../model/sankey'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { barsLeftSaid } from './layout'
import { LAYOUT_STRATEGIES, LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { applyOps } from './ops'
import type { Op } from './ops'
import { tries } from './testing/ordersAside'

// One row puts the tries of other orders aside.
vi.mock('./layoutOrders', async (real) => (await import('./testing/ordersAside')).ordersAside(await real()))

/**
 * A layout and the Sankeys of a drawing. A Sankey places its own bars, so no layout moves one: every strategy,
 * forced or not, of every layer, of one layer or of shapes that are named, leaves the bars where they stand,
 * arranges the other shapes clear of the frame of the Sankey, and says how many bars of how many Sankeys it left.
 * A drawing without a Sankey is arranged as it was before a layout knew of one, to the byte.
 */

const blank = (): ArchDocument => createDocument('A layout beside a Sankey')

/** A Sankey of five bars in three columns, its frame from the origin: 660 along the flow and 240 across. */
const SANKEY: Op = {
  op: 'setSankey',
  at: { x: 0, z: 0 },
  links: [
    { from: 'Wells', to: 'Plant', value: 9 },
    { from: 'Rain', to: 'Plant', value: 3 },
    { from: 'Plant', to: 'Town', value: 8 },
    { from: 'Plant', to: 'Farms', value: 4 },
  ],
}
const BARS = ['Wells', 'Rain', 'Plant', 'Town', 'Farms']

/** Three plain shapes in a chain, two of them on the frame and on each other, and a plain connector to a bar. */
const AROUND: Op[] = [
  { op: 'addShape', label: 'Clerk', position: { x: 200, z: 100 } },
  { op: 'addShape', label: 'Meter', position: { x: 220, z: 120 } },
  { op: 'addShape', label: 'Ledger', position: { x: 900, z: 40 } },
  { op: 'connect', from: 'Clerk', to: 'Meter' },
  { op: 'connect', from: 'Meter', to: 'Ledger' },
  { op: 'connect', from: 'Ledger', to: 'Wells' },
]
const PLAIN = ['Clerk', 'Meter', 'Ledger']

const drawing = (): ArchDocument => applyOps(blank(), [SANKEY, ...AROUND]).doc
const byLabel = (doc: ArchDocument, label: string): NodeItem => Object.values(doc.nodes).find((node) => node.label === label) as NodeItem
const placesOf = (doc: ArchDocument, labels: readonly string[]): Array<[string, number, number]> => labels.map((label) => [label, byLabel(doc, label).position.x, byLabel(doc, label).position.z])

/** The plain shapes that stand on the frame of the Sankey, or nearer to it than they may stand to a shape. */
function onTheFrame(doc: ArchDocument): string[] {
  const [sankey] = readSankeys(doc).sankeys
  const frame = { minX: sankey.at.x, maxX: sankey.at.x + sankey.along, minZ: sankey.at.z, maxZ: sankey.at.z + sankey.across }
  return PLAIN.filter((label) => {
    const at = footprintBounds(byLabel(doc, label))
    return at.minX < frame.maxX && at.maxX > frame.minX && at.minZ < frame.maxZ && at.maxZ > frame.minZ
  })
}

const SAID = `ops[0] (layout): ${barsLeftSaid({ bars: 5, sankeys: 1 })}`

const WAYS = LAYOUT_STRATEGY_NAMES.flatMap((strategy) => LAYOUT_STRATEGIES[strategy].directions.flatMap((direction) => [false, true].map((force) => ({ strategy, direction, force }))))

describe('a layout of a drawing that holds a Sankey', () => {
  it('says the bars that it left in one sentence, the same whatever was asked', () => {
    expect(barsLeftSaid({ bars: 5, sankeys: 1 })).toBe('left the bars of Sankeys where their Sankeys lay them (bars: 5, Sankeys: 1).')
  })

  it('is quoted in the page of the operations as the layout says it', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain(`\`${barsLeftSaid({ bars: 5, sankeys: 1 })}\``)
  })

  it.each(WAYS)('$strategy, $direction, forced $force: leaves every bar where its Sankey lays it, sets the other shapes clear of its frame, says so, and a second run moves nothing', ({ strategy, direction, force }) => {
    const before = drawing()
    expect(onTheFrame(before)).toEqual(['Clerk', 'Meter'])
    const op: Op = { op: 'layout', strategy, direction, ...(force && { force }) }
    const { doc, results, warnings } = applyOps(before, [op])
    expect(placesOf(doc, BARS)).toEqual(placesOf(before, BARS))
    expect((results[0] as { ids: ID[] }).ids.map((id) => doc.nodes[id].label).toSorted()).toEqual(expect.arrayContaining(['Clerk', 'Meter']))
    expect(onTheFrame(doc)).toEqual([])
    expect(warnings).toContain(SAID)
    expect((applyOps(doc, [op]).results[0] as { ids: ID[] }).ids).toEqual([])
  })

  it('leaves a bar that a hand put elsewhere in its column where the hand put it', () => {
    const [upper, lower] = ['Town', 'Farms'].toSorted((a, b) => byLabel(drawing(), a).position.z - byLabel(drawing(), b).position.z)
    const byHand = applyOps(drawing(), [{ op: 'setSankey', sankey: 'sk1', order: [lower, upper] }]).doc
    expect(byLabel(byHand, lower).position.z).toBeLessThan(byLabel(byHand, upper).position.z)
    const { doc } = applyOps(byHand, [{ op: 'layout', force: true }])
    expect(placesOf(doc, BARS)).toEqual(placesOf(byHand, BARS))
  })

  it('leaves the bars among shapes that are named, arranges the others of the list among themselves, and says the bars of the list', () => {
    const before = drawing()
    const { doc, warnings } = applyOps(before, [{ op: 'layout', shapes: ['Wells', 'Plant', 'Clerk', 'Meter', 'Ledger'] }])
    expect(placesOf(doc, BARS)).toEqual(placesOf(before, BARS))
    expect(placesOf(doc, PLAIN)).not.toEqual(placesOf(before, PLAIN))
    expect(warnings).toContain(`ops[0] (layout): ${barsLeftSaid({ bars: 2, sankeys: 1 })}`)
  })

  it('moves nothing where every shape that is named is a bar', () => {
    const before = drawing()
    const { doc, results } = applyOps(before, [{ op: 'layout', shapes: BARS }])
    expect((results[0] as { ids: ID[] }).ids).toEqual([])
    expect(placesOf(doc, [...BARS, ...PLAIN])).toEqual(placesOf(before, [...BARS, ...PLAIN]))
  })

  it('leaves a group that holds a bar where it is, whole, as it leaves a group that holds a locked shape', () => {
    const grouped = applyOps(drawing(), [{ op: 'groupShapes', shapes: ['Ledger', 'Town'] }]).doc
    const { doc } = applyOps(grouped, [{ op: 'layout', force: true }])
    expect(placesOf(doc, [...BARS, 'Ledger'])).toEqual(placesOf(grouped, [...BARS, 'Ledger']))
  })

  it('counts the bars and the Sankeys of the layers that it arranges alone', () => {
    const two = applyOps(drawing(), [
      { op: 'addLayer', name: 'Above' },
      { op: 'setSankey', layer: 'Above', at: { x: 0, z: 600 }, links: [{ from: 'Sun', to: 'Roof', value: 2 }] },
    ]).doc
    expect(applyOps(two, [{ op: 'layout', force: true }]).warnings).toContain(`ops[0] (layout): ${barsLeftSaid({ bars: 7, sankeys: 2 })}`)
    expect(applyOps(two, [{ op: 'layout', layer: 'Above', force: true }]).warnings).toContain(`ops[0] (layout): ${barsLeftSaid({ bars: 2, sankeys: 1 })}`)
  })
})

/** Numbers from a seed, each from 0 to 1: the same seed gives the same numbers on every machine. */
function numbersFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A drawing without a Sankey from a seed: one to three layers, shapes on a coarse grid (some locked, some on each other), and connectors among them. */
function seeded(seed: number): Op[] {
  const next = numbersFrom(seed)
  const whole = (below: number): number => Math.floor(next() * below)
  const layers = 1 + whole(3)
  const shapes = 3 + whole(12)
  const ops: Op[] = Array.from({ length: layers - 1 }, (_, at): Op => ({ op: 'addLayer', name: `Layer ${at + 2}` }))
  for (let at = 0; at < shapes; at++) {
    ops.push({ op: 'addShape', label: `S${at}`, layer: `Layer ${1 + whole(layers)}`, position: { x: (whole(21) - 10) * 60, z: (whole(21) - 10) * 60 }, ...(whole(8) === 0 && { locked: true }) })
  }
  const joined = new Set<string>()
  for (let at = whole(shapes * 2); at > 0; at--) {
    const [from, to] = [whole(shapes), whole(shapes)]
    if (from === to || joined.has(`${from}-${to}`)) continue
    joined.add(`${from}-${to}`)
    ops.push({ op: 'connect', from: `S${from}`, to: `S${to}` })
  }
  return ops
}

describe('a layout of a drawing that holds no Sankey', () => {
  const DRAWINGS = 500
  /** The places of 500 seeded drawings, each arranged by force in one of the ways, what moved and what was left where it stood, as one hash: that of the layout before it cured connectors. */
  const AS_IT_WAS = '2ce9bedebb8467f92215c8cd14febfba5cd33cf7a439f5e3256b2d7f08d8216e'

  afterEach(() => {
    tries.aside = false
  })

  it('sets the shapes where it set them before a layout knew of a Sankey, to the byte, with the usual gaps written and the tries of other orders put aside: 500 seeded drawings, every strategy and direction in turn', () => {
    tries.aside = true
    const hash = createHash('sha256')
    const ways = WAYS.filter(({ force }) => force)
    for (let seed = 1; seed <= DRAWINGS; seed++) {
      const { strategy, direction } = ways[seed % ways.length]
      const { doc, results, warnings } = applyOps(applyOps(blank(), seeded(seed)).doc, [{ op: 'layout', strategy, direction, force: true, spacing: { rank: 120, node: 60 } }])
      // The ids of shapes are dealt in order and so are the same at every run; the id of a layer is not, and is left out.
      const moved = (results[0] as { ids: ID[] }).ids
      // What is said of connectors is not held here: a layout cures them once the shapes stand (./layoutCures.test.ts).
      const said = warnings.filter((line) => line.startsWith('ops[0] (layout): left '))
      hash.update(JSON.stringify([seed, Object.values(doc.nodes).map((node) => [node.label, node.position.x, node.position.z, node.size.width, node.size.depth]), moved, said]))
    }
    expect(hash.digest('hex')).toBe(AS_IT_WAS)
  })
})
