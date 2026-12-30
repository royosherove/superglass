import { describe, expect, it } from 'vitest'
import { searchSteps } from '../geometry/path'
import { settledInto } from '../geometry/testing/sankeys'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { tiny } from '../samples/testing'
import { SIDE_STEP_WORK } from './check'
import { candidateOf, givenUp, measureDrawing, planTidy, tidied, TIDY_WEIGHTS } from './connectorTidy'
import type { TidyMeasure, TidyPlan } from './connectorTidy'
import { dealerBySeed } from './testing/pairsCounted'
import { crowded } from './testing/yard'

/**
 * The work of a tidy, heard and bounded. One unit is one thing held against another, and a step of the router's
 * searches is `SIDE_STEP_WORK`: a route rated tells its steps, the shapes and the other connectors; a reading of
 * the whole drawing tells the steps of its routes, the shapes for each route it measures anew, and its pairs of
 * connectors. Every row counts; none reads a clock.
 */

/** The pairs of sides one asking rates for a right-angled connector whose ends are on no top or bottom face. */
const PAIRS_OF_SIDES = 25
/** How often one asking tells at the most: each pair of sides rated, the check where a way may loop over itself, and the reading that judges the candidate; all of it twice where it does loop. */
const TELLINGS_OF_AN_ASKING = 2 * (PAIRS_OF_SIDES + 2)

/**
 * A field of shapes on a loose grid with connectors dealt between them, every third with a side given by hand:
 * the same at every run, and the first connectors of a larger field are those of the smaller.
 */
function field(seed: number, shapes: number, connectors: number): ArchDocument {
  const deal = dealerBySeed(seed)
  const doc = createDocument('Field')
  const layerId = doc.layers[0].id
  for (let at = 0; at < shapes; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId, x: (at % 5) * 280 + deal(60), z: Math.floor(at / 5) * 240 + deal(60), label: `S${at}` })
  for (let at = 0; at < connectors; at++) {
    const from = deal(shapes)
    const to = (from + 1 + deal(shapes - 1)) % shapes
    doc.edges[`k${at}`] = createEdge({ id: `k${at}`, source: `s${from}`, target: `s${to}`, ...(at % 3 === 0 ? { sourceSide: 'n' as const } : {}) })
  }
  return doc
}

/** Two pairs of shapes that face each other, each pair joined by one connector: nothing to tidy. */
function twoPairs(edges: (join: (id: ID, source: ID, target: ID) => EdgeItem) => EdgeItem[]): ArchDocument {
  const doc = createDocument('Two pairs')
  const layerId = doc.layers[0].id
  for (const [id, x, z] of [['a', 0, 0], ['b', 480, 0], ['c', 0, 600], ['d', 480, 600]] as const) doc.nodes[id] = createNode({ id, layerId, x, z, label: id })
  doc.edges = Object.fromEntries(edges((id, source, target) => createEdge({ id, source, target })).map((edge) => [edge.id, edge]))
  return doc
}

const ids = (doc: ArchDocument): ID[] => Object.keys(doc.edges)

/** A hearer of work that keeps each telling. */
function hearing(): { told: (units: number) => void; tellings: number[]; total: () => number } {
  const tellings: number[] = []
  return { told: (units) => tellings.push(units), tellings, total: () => tellings.reduce((sum, units) => sum + units, 0) }
}

/** A plan under a bound, with what it told and how many connectors it said as not asked. */
function bounded(doc: ArchDocument, whole: boolean, workAtMost?: number, asked: readonly ID[] = ids(doc)): { plan: TidyPlan; heard: number; tellings: number[]; left: number | undefined } {
  const { told, tellings, total } = hearing()
  let left: number | undefined
  const plan = planTidy(doc, asked, whole, TIDY_WEIGHTS, told, workAtMost, (connectors) => {
    left = connectors
  })
  return { plan, heard: total(), tellings, left }
}

/** What the work heard was before the last asking began, at the most: the bound was asked there. */
const beforeTheLastAsking = (tellings: readonly number[]): number => tellings.slice(0, -TELLINGS_OF_AN_ASKING).reduce((sum, units) => sum + units, 0)

function noWorse(after: TidyMeasure, before: TidyMeasure): void {
  expect(after.through).toBeLessThanOrEqual(before.through)
  expect(after.shared).toBeLessThanOrEqual(before.shared)
  expect(after.label).toBeLessThanOrEqual(before.label)
  expect(after.crossings).toBeLessThanOrEqual(before.crossings)
}

const DRAWINGS: Array<[string, () => ArchDocument]> = [
  ['a field of 12 shapes and 16 connectors', () => field(7, 12, 16)],
  ['a field of 20 shapes and 30 connectors', () => field(41, 20, 30)],
  ['the example tiny', tiny],
  ['the example ticket-to-pull-request', ticketToPullRequest],
]

describe('a tidy with a hearer and no bound', () => {
  describe.each(DRAWINGS)('on %s', (_, build) => {
    it.each([
      ['with nothing selected', false],
      ['of a selection of everything', true],
    ])('is the plan without one, key for key, %s, and the hearer heard work', (_way, whole) => {
      const { plan, heard, left } = bounded(build(), whole)
      const doc = build()

      expect(plan).toEqual(planTidy(doc, ids(doc), whole))
      expect(heard).toBeGreaterThan(0)
      expect(left).toBe(0)
    })
  })
})

describe('the work a tidy tells', () => {
  it('is more for a field with twice the connectors', () => {
    expect(bounded(field(7, 12, 16), false).heard).toBeGreaterThan(bounded(field(7, 12, 8), false).heard)
  })

  it('is the first reading and one asking of each connector where there is nothing to tidy', () => {
    const doc = twoPairs((join) => [join('ab', 'a', 'b'), join('cd', 'c', 'd')])
    const before = searchSteps()
    const { plan, heard } = bounded(doc, false)
    const steps = searchSteps() - before
    // Two routes measured against four shapes each, and one pair of connectors.
    const reading = 2 * 4 + 1
    // Each pair of sides against four shapes and the one other connector.
    const asking = PAIRS_OF_SIDES * (4 + 1)

    expect(plan.edges).toEqual({})
    expect(plan.rated).toBe(2 * PAIRS_OF_SIDES)
    expect(heard).toBe(steps * SIDE_STEP_WORK + reading + 2 * asking)
  })
})

describe('one connector asked alone', () => {
  const doc = field(41, 20, 30)

  it('has the same candidate with a hearer, which hears the reading and each pair of sides', () => {
    for (const id of ids(doc)) {
      const { told, tellings } = hearing()
      expect(candidateOf(doc, id, TIDY_WEIGHTS, told)).toEqual(candidateOf(doc, id))
      expect(tellings).toHaveLength(1 + PAIRS_OF_SIDES)
    }
  })

  it('ends with what its hearer throws', () => {
    let heard = 0
    const stops = (): void => {
      heard++
      if (heard === 3) throw new Error('enough')
    }
    expect(() => candidateOf(doc, 'k0', TIDY_WEIGHTS, stops)).toThrow('enough')
    expect(heard).toBe(3)
  })
})

describe('a tidy at a bound of its work', () => {
  const free = bounded(field(7, 12, 16), false)
  /** The first reading and a seventh of the rest: the first round ends in its middle. */
  const small = free.tellings[0] + (free.heard - free.tellings[0]) / 7

  it('nothing selected: fewer connectors change, the work heard is under the bound and one asking, and the rest is said as not asked', () => {
    const doc = field(7, 12, 16)
    const { plan, heard, tellings, left } = bounded(doc, false, small)

    expect(Object.keys(plan.edges).length).toBeLessThan(Object.keys(free.plan.edges).length)
    expect(heard).toBeLessThan(free.heard)
    expect(beforeTheLastAsking(tellings)).toBeLessThan(small)
    // The bound ended the first round: each connector asked rated its 25 pairs of sides once, or twice where the first way looped over itself.
    expect(plan.rounds).toBe(1)
    expect(plan.rated % PAIRS_OF_SIDES).toBe(0)
    expect(plan.rated).toBeGreaterThan(0)
    expect(left).toBeGreaterThanOrEqual(16 - plan.rated / PAIRS_OF_SIDES)
    expect(left).toBeLessThanOrEqual(16 - plan.rated / (2 * PAIRS_OF_SIDES))
    expect(left).toBeGreaterThan(0)
    noWorse(measureDrawing(tidied(doc, plan)), measureDrawing(doc))
  })

  it('nothing selected: the drawing reads no worse than before the press wherever the bound ends the plan', () => {
    const steps = 24
    const changed = new Set<number>()
    for (let step = 0; step <= steps; step++) {
      const doc = field(7, 12, 16)
      const { plan, tellings } = bounded(doc, false, (free.heard * step) / steps)

      noWorse(measureDrawing(tidied(doc, plan)), measureDrawing(doc))
      noWorse(plan.after, plan.before)
      if (tellings.length > 1) expect(beforeTheLastAsking(tellings)).toBeLessThan((free.heard * step) / steps)
      changed.add(Object.keys(plan.edges).length)
    }
    // The bounds ended the plan at more than two places.
    expect(changed.size).toBeGreaterThan(2)
  })

  it.each([
    ['nought', 0],
    ['less than nought', -1],
    ['no number', Number.NaN],
  ])('nothing selected, a bound of %s: no connector is asked, nothing changes, and every connector is said as not asked', (_, workAtMost) => {
    const { plan, tellings, left } = bounded(field(7, 12, 16), false, workAtMost)

    expect(plan.edges).toEqual({})
    expect(plan.rated).toBe(0)
    expect(plan.after).toEqual(plan.before)
    // The first reading alone was told.
    expect(tellings).toEqual([free.tellings[0]])
    expect(left).toBe(16)
  })

  it('a selection at a bound of nought is given up whole, and no connector is asked for its sides', () => {
    const doc = field(7, 12, 16)
    const { plan, left } = bounded(doc, true, 0)
    const freed = Object.values(doc.edges).filter((edge) => givenUp(edge) !== edge)

    expect(freed.length).toBeGreaterThan(0)
    expect(plan.rated).toBe(0)
    expect(Object.keys(plan.edges).sort()).toEqual(freed.map((edge) => edge.id).sort())
    for (const edge of freed) expect(plan.edges[edge.id]).toEqual(givenUp(edge))
    expect(left).toBe(16)
  })

  it('a selection at a small bound: fewer pairs of sides are rated, and the connectors not asked are said', () => {
    const whole = bounded(field(7, 12, 16), true)
    const { plan, left } = bounded(field(7, 12, 16), true, small)

    expect(plan.rated).toBeLessThan(whole.plan.rated)
    expect(plan.rounds).toBe(1)
    expect(left).toBeGreaterThanOrEqual(16 - plan.rated / PAIRS_OF_SIDES)
    expect(left).toBeLessThanOrEqual(16 - plan.rated / (2 * PAIRS_OF_SIDES))
    expect(left).toBeGreaterThan(0)
  })
})

describe('a tidy pressed again', () => {
  it('finds nothing to do after a plan that its bound did not end', () => {
    const doc = field(7, 12, 16)
    const wide = 1e12
    const first = bounded(doc, false, wide)
    const second = bounded(tidied(doc, first.plan), false, wide)

    expect(first.plan).toEqual(planTidy(field(7, 12, 16), ids(doc), false))
    expect(first.left).toBe(0)
    expect(second.plan.edges).toEqual({})
    expect(second.left).toBe(0)
  })

  it('asks from the head of its order again after a plan that its bound ended', () => {
    const doc = field(7, 12, 16)
    const free = bounded(field(7, 12, 16), false)
    const small = free.tellings[0] + (free.heard - free.tellings[0]) / 7
    const first = bounded(doc, false, small)
    const second = bounded(tidied(doc, first.plan), false, small)

    // The connectors that the first plan settled are asked again and cost their candidates once more.
    expect(second.plan.rated).toBeGreaterThan(0)
    expect(second.left).toBeGreaterThan(0)
    expect(second.left).toBeLessThanOrEqual(first.left!)
  })
})

describe('a tidy of strange drawings', () => {
  it('2,000 connectors between 40 shapes end at the bound that is handed', () => {
    const first = bounded(crowded(40, 2000), false, 0)
    const workAtMost = 2 * first.heard
    const doc = crowded(40, 2000)
    const { plan, tellings, left } = bounded(doc, false, workAtMost)

    expect(first.left).toBe(2000)
    expect(plan.rounds).toBe(1)
    expect(plan.rated).toBeGreaterThan(0)
    expect(left).toBe(2000 - plan.rated / PAIRS_OF_SIDES)
    expect(left).toBeGreaterThan(0)
    expect(beforeTheLastAsking(tellings)).toBeLessThan(workAtMost)
    noWorse(plan.after, plan.before)
  }, 240_000)

  it('connectors called __proto__ and constructor are asked and counted as any other', () => {
    const build = (): ArchDocument => twoPairs(() => [createEdge({ id: '__proto__', source: 'a', target: 'b', sourceSide: 'n' }), createEdge({ id: 'constructor', source: 'c', target: 'd', sourceSide: 'n' })])
    const doc = build()
    const { plan, heard } = bounded(doc, false)

    expect(Object.keys(doc.edges).sort()).toEqual(['__proto__', 'constructor'])
    expect(plan).toEqual(planTidy(build(), ['__proto__', 'constructor'], false))
    expect(plan.rated % PAIRS_OF_SIDES).toBe(0)
    expect(plan.rated).toBeGreaterThanOrEqual(2 * PAIRS_OF_SIDES)
    expect(heard).toBeGreaterThan(0)
    expect(bounded(build(), false, 0).left).toBe(2)
  })

  it('a loop and the band of a Sankey are not among the asked; a connector to a shape on a hidden layer is', () => {
    const build = (): ArchDocument => {
      const doc = settledInto(budget())
      const layerId = doc.layers[0].id
      const hidden = { ...createLayer('Hidden', 1, 'hidden'), visible: false }
      const nodes = {
        ...doc.nodes,
        p: createNode({ id: 'p', layerId, x: 0, z: 900, label: 'P' }),
        q: createNode({ id: 'q', layerId, x: 400, z: 900, label: 'Q' }),
        h: createNode({ id: 'h', layerId: hidden.id, x: 800, z: 900, label: 'H' }),
      }
      const edges = {
        ...doc.edges,
        plain: createEdge({ id: 'plain', source: 'p', target: 'q', waypoints: [{ x: 200, z: 1100 }] }),
        round: createEdge({ id: 'round', source: 'p', target: 'p' }),
        under: createEdge({ id: 'under', source: 'q', target: 'h', sourceSide: 'n' }),
      }
      return { ...doc, layers: [...doc.layers, hidden], nodes, edges }
    }
    const doc = build()

    expect(bounded(doc, false, 0).left).toBe(2)
    expect(bounded(build(), false).plan).toEqual(planTidy(build(), ids(doc), false))
    expect(bounded(build(), true).plan).toEqual(planTidy(build(), ids(doc), true))
  })
})
