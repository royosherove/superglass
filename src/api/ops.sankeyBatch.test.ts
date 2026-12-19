import { describe, expect, it } from 'vitest'
import { hundredth } from '../geometry/sankeyLaid'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { createDocument } from '../model/defaults'
import { barsOf, isSankey, sankeyOf, withSankey } from '../model/sankey'
import { budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, DiagramContent, Sankey, SankeyHand, Vec2 } from '../model/types'
import { applyOps } from './ops'

/**
 * One batch of operations on the bars of a Sankey leaves the drawing that the same operations leave when each
 * is a batch of its own, but for the one thing that a batch adds: where every bar was put one same step away,
 * the Sankey is carried there in the operation that completes the step. Whatever the batch says after that
 * meets a carried Sankey, as a second batch does; what the record said by hand before the moves stands.
 */

type Op = Record<string, unknown> & { op: string }

const laid = (links: readonly Link[], name: string): ArchDocument => withSankeysSettled(undefined, withSankeyOf(createDocument(name), links))
const settledBudget = (): ArchDocument => withSankeysSettled(undefined, budget())
const hand = (doc: ArchDocument, says: unknown): ArchDocument => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', hand: says }]).doc

const on = (place: Vec2, step: Vec2): Vec2 => ({ x: place.x + step.x, z: place.z + step.z })
const near = (one: Vec2, other: Vec2): boolean => Math.abs(one.x - other.x) < 0.006 && Math.abs(one.z - other.z) < 0.006
const bars = (doc: ArchDocument): string[] => barsOf(doc, 'sk1').map((bar) => bar.id)

/** One `updateShape` a bar, each that step on from where it stands in `from`. */
const everyBarBy = (from: ArchDocument, step: Vec2, order: readonly string[] = bars(from)): Op[] => order.map((bar) => ({ op: 'updateShape', shape: bar, position: on(from.nodes[bar].position, step) }))

/** What two drawings are compared by: the shapes, the connectors and the records of the Sankeys. */
const drawn = (doc: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>) => ({ nodes: doc.nodes, edges: doc.edges, sankeys: doc.sankeys })

/** The moves as one batch and what follows as a second. */
const asTwoBatches = (start: ArchDocument, moves: readonly Op[], then: readonly Op[]): ArchDocument => applyOps(applyOps(start, moves).doc, then).doc

describe('a place by hand that a batch says after it moved every bar', () => {
  it('stands over the carried Sankey: two bars moved by 700, further than one bar is held alone, then the second 20 along by hand', () => {
    const start = laid([['Well', 'Tank', 5]], 'Pair')
    expect(applyOps(start, everyBarBy(start, { x: 700, z: 0 }, ['Tank'])).results[0].say).toContain('is not held at')
    const { doc, results } = applyOps(start, [...everyBarBy(start, { x: 700, z: 0 }), { op: 'setSankey', sankey: 'sk1', hand: { Tank: { x: 20 } } }])
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...sankeyOf(start, 'sk1'), at: { x: 700, z: 0 }, hand: { Tank: { x: 20 } } })
    expect(doc.nodes.Tank.position).toEqual(on(start.nodes.Tank.position, { x: 720, z: 0 }))
    expect(doc.nodes.Well.position).toEqual(on(start.nodes.Well.position, { x: 700, z: 0 }))
    expect(results[2].say).toBe('Changed the Sankey sk1: 1 bar set by hand.')
  })

  it.each([
    ['of that bar', { Food: null }],
    ['of every bar', null],
  ])('is let go by a release %s that follows the moves', (_, release) => {
    const start = hand(settledBudget(), { Food: { x: 20 } })
    const step = { x: 100, z: 40 }
    const { doc, results } = applyOps(start, [...everyBarBy(start, step), { op: 'setSankey', sankey: 'sk1', hand: release }])
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...sankeyOf(settledBudget(), 'sk1'), at: step })
    expect(doc.nodes.Food.position).toEqual(on(start.nodes.Food.position, { x: 80, z: 40 }))
    expect(results.at(-1)!.say).toBe('Changed the Sankey sk1: 1 bar put back.')
  })
})

/** Three Sankeys, each with the bar that the rows say by hand. */
const HELD: [name: string, made: () => ArchDocument, bar: string][] = [
  ['two bars', () => laid([['Well', 'Tank', 5]], 'Pair'), 'Well'],
  ['a chain of three', () => laid([['Mine', 'Mill', 10], ['Mill', 'Forge', 10]], 'Chain'), 'Mill'],
  ['the budget', settledBudget, 'Food'],
]
const FIVE_STEPS: Vec2[] = [{ x: 700, z: 0 }, { x: 300, z: 0 }, { x: 0, z: 200 }, { x: 100, z: 40 }, { x: -350, z: -90 }]

/** How many of these batches, every bar the step on and then one "hand", leave another drawing than the moves and the "hand" as two batches. */
function unlikeTwoBatches(before: SankeyHand | undefined, says: (bar: string) => unknown): string[] {
  const unlike: string[] = []
  for (const [name, made, bar] of HELD) {
    const start = before ? hand(made(), { [bar]: before }) : made()
    for (const step of FIVE_STEPS) {
      const moves = everyBarBy(start, step)
      const then: Op[] = [{ op: 'setSankey', sankey: 'sk1', hand: says(bar) }]
      const one = applyOps(start, [...moves, ...then]).doc
      if (JSON.stringify(drawn(one)) !== JSON.stringify(drawn(asTwoBatches(start, moves, then)))) unlike.push(`${name} by ${step.x},${step.z}`)
    }
  }
  return unlike
}

describe('every bar moved by one same step and then one "hand", as one batch and as two', () => {
  it.each([
    ['no place before, then 20 along', undefined, (bar: string) => ({ [bar]: { x: 20 } })],
    ['no place before, then 50 across', undefined, (bar: string) => ({ [bar]: { z: 50 } })],
    ['20 along before, then 40 along', { x: 20 }, (bar: string) => ({ [bar]: { x: 40 } })],
    ['20 along before, then that bar let go', { x: 20 }, (bar: string) => ({ [bar]: null })],
    ['20 along before, then every bar let go', { x: 20 }, () => null],
  ])('leave one drawing on three Sankeys by five steps: %s', (_, before, says) => {
    expect(unlikeTwoBatches(before, says)).toEqual([])
  })
})

describe('a Sankey with a place by hand that its layout does not follow', () => {
  const NOT_FOLLOWED: [name: string, says: Record<string, SankeyHand>][] = [
    ['Rent 30 across', { Rent: { z: 30 } }],
    ['Rent 30 across and 50 tall', { Rent: { z: 30, height: 50 } }],
    ['Food 30 across', { Food: { z: 30 } }],
  ]
  const STEPS_A_BAR_TAKES_ALONE: Vec2[] = [{ x: 60, z: 100 }, { x: 100, z: 40 }, { x: 20, z: 0 }]

  it.each(NOT_FOLLOWED)('is carried with the entry as it stood, the bars in their order and the last bar first: %s', (_, says) => {
    const made = applyOps(settledBudget(), [{ op: 'setSankey', sankey: 'sk1', hand: says }])
    expect(made.results[0].say).toContain('Set by hand and not followed now')
    const start = made.doc
    const record = sankeyOf(start, 'sk1')!
    for (const step of STEPS_A_BAR_TAKES_ALONE) {
      for (const order of [bars(start), bars(start).reverse()]) {
        const { doc, results } = applyOps(start, everyBarBy(start, step, order))
        expect(sankeyOf(doc, 'sk1')).toEqual({ ...record, at: on(record.at, step) })
        expect(order.filter((bar) => !near(doc.nodes[bar].position, on(start.nodes[bar].position, step)))).toEqual([])
        expect(results.filter((result) => /by hand now|is not held|by hand as before/.test(result.say ?? ''))).toEqual([])
      }
    }
  })
})

describe('two Sankeys in one diagram, and a Sankey in the diagram of a shape', () => {
  it('carries each of two Sankeys by its own step, the bars of the two moved in turn', () => {
    const start = applyOps(settledBudget(), [{ op: 'setSankey', id: 'sk2', at: { x: 0, z: 900 }, links: [{ from: 'Wood', to: 'Planks', value: 6 }, { from: 'Planks', to: 'Chairs', value: 6 }] }]).doc
    const [first, second] = [barsOf(start, 'sk1').map((bar) => bar.id), barsOf(start, 'sk2').map((bar) => bar.id)]
    expect([first.length, second.length]).toEqual([9, 3])
    const [stepOne, stepTwo] = [{ x: 700, z: 0 }, { x: -60, z: 40 }]
    const moves: Op[] = first.flatMap((bar, at) => [...everyBarBy(start, stepOne, [bar]), ...everyBarBy(start, stepTwo, second.slice(at, at + 1))])
    const { doc } = applyOps(start, moves)
    for (const [sankey, step] of [['sk1', stepOne], ['sk2', stepTwo]] as const) expect(sankeyOf(doc, sankey)).toEqual({ ...sankeyOf(start, sankey), at: on(sankeyOf(start, sankey)!.at, step) })
    expect([...first, ...second].filter((bar) => !near(doc.nodes[bar].position, on(start.nodes[bar].position, first.includes(bar) ? stepOne : stepTwo)))).toEqual([])
  })

  it('carries a Sankey in the diagram of a shape, and a place said after the moves stands there as in a second batch', () => {
    const outer = applyOps(createDocument('Outer'), [{ op: 'addShape', label: 'Box', id: 'box' }, { op: 'createSubDiagram', shape: 'box' }])
    const inside = outer.results[1].id!
    const start = applyOps(outer.doc, [{ op: 'setSankey', diagram: inside, links: [{ from: 'A', to: 'X', value: 5 }, { from: 'A', to: 'Y', value: 3 }] }]).doc
    const stood = start.diagrams![inside]
    const ids = barsOf(stood, 'sk1').map((bar) => bar.id)
    const step = { x: 700, z: 0 }
    const moves: Op[] = ids.map((bar) => ({ op: 'updateShape', diagram: inside, shape: bar, position: on(stood.nodes[bar].position, step) }))
    const then: Op[] = [{ op: 'setSankey', diagram: inside, sankey: 'sk1', hand: { [ids[1]]: { x: 20 } } }]
    const one = applyOps(start, [...moves, ...then]).doc.diagrams![inside]
    expect(drawn(one)).toEqual(drawn(asTwoBatches(start, moves, then).diagrams![inside]))
    expect(sankeyOf(one, 'sk1')).toEqual({ ...sankeyOf(stood, 'sk1'), at: on(sankeyOf(stood, 'sk1')!.at, step), hand: { [ids[1]]: { x: 20 } } })
  })
})

/** What a record says of a bar along and across by hand. */
type Place = Pick<SankeyHand, 'x' | 'z'>
const placeSaid = (record: Sankey | undefined, bar: string): Place => {
  const said = record?.hand && Object.hasOwn(record.hand, bar) ? record.hand[bar] : undefined
  return { x: said?.x, z: said?.z }
}
const samePlace = (one: Place, other: Place): boolean => one.x === other.x && one.z === other.z

/** What is noted of a bar that `updateShape` placed: the place asked last, what the record said of it before its moves, and what its last move left. */
interface Moved {
  asked: Vec2
  said: Place
  left: Place
}

/**
 * The drawing with its Sankey carried, by the layout alone: every bar at the place asked, each said by hand as
 * before its moves, and the corner the one step on that then separates every bar from the place asked.
 * Undefined where a bar has no note, where another operation spoke of a bar since its last move (`last` is the
 * bar that is being moved), and where there is no such step.
 */
function carriedByTheLayout(doc: ArchDocument, notes: ReadonlyMap<string, Moved>, last: string): ArchDocument | undefined {
  const record = sankeyOf(doc, 'sk1')
  const ids = bars(doc)
  if (!record || !ids.every((bar) => notes.has(bar) && (bar === last || samePlace(notes.get(bar)!.left, placeSaid(record, bar))))) return undefined
  const says = new Map(Object.entries(record.hand ?? {}))
  for (const bar of ids) {
    const { x, z } = notes.get(bar)!.said
    const height = says.get(bar)?.height
    if (x !== undefined || z !== undefined || height !== undefined) says.set(bar, { ...(x !== undefined && { x }), ...(z !== undefined && { z }), ...(height !== undefined && { height }) })
    else says.delete(bar)
  }
  const { hand: _moves, ...rest } = record
  const before: Sankey = says.size > 0 ? { ...rest, hand: Object.fromEntries(says) } : rest
  const asked = { ...doc, nodes: { ...doc.nodes } }
  for (const bar of ids) asked.nodes[bar] = { ...asked.nodes[bar], position: { ...notes.get(bar)!.asked } }
  const lies = withSankeysSettled(undefined, withSankey(asked, before))
  const stepOf = (bar: string): Vec2 => ({ x: hundredth(notes.get(bar)!.asked.x - lies.nodes[bar].position.x), z: hundredth(notes.get(bar)!.asked.z - lies.nodes[bar].position.z) })
  const step = stepOf(ids[0])
  if ((step.x === 0 && step.z === 0) || !ids.every((bar) => samePlace(stepOf(bar), step))) return undefined
  const carried = { ...before, at: { x: hundredth(before.at.x + step.x), z: hundredth(before.at.z + step.z) } }
  if (!isSankey(carried)) return undefined
  const there = withSankeysSettled(undefined, withSankey(asked, carried))
  return ids.every((bar) => near(there.nodes[bar].position, notes.get(bar)!.asked)) ? there : undefined
}

/** The operations one a batch, with the carry that a batch adds worked by the layout alone. */
class OneByOne {
  doc: ArchDocument
  readonly said: (string | undefined)[] = []
  carries = 0
  private readonly notes = new Map<string, Moved>()

  constructor(start: ArchDocument) {
    this.doc = start
  }

  /** Carries the operation out as a batch of its own; false where it is refused. */
  take(op: Op): boolean {
    const stood = this.doc
    const before = sankeyOf(stood, 'sk1')
    let applied: ReturnType<typeof applyOps>
    try {
      applied = applyOps(stood, [op])
    } catch {
      return false
    }
    this.said.push(applied.results[0].say)
    this.doc = applied.doc
    const bar = op.op === 'updateShape' && op.position !== undefined && typeof op.shape === 'string' && before && bars(stood).includes(op.shape) ? op.shape : undefined
    if (bar === undefined) return true
    const had = this.notes.get(bar)
    const said = had && samePlace(had.left, placeSaid(before, bar)) ? had.said : placeSaid(before, bar)
    const record = sankeyOf(this.doc, 'sk1')!
    this.notes.set(bar, { asked: op.position as Vec2, said, left: placeSaid(record, bar) })
    // The carry is worked from the drawing before the move: it does not wait for what the move alone leaves.
    const carried = carriedByTheLayout(stood, this.notes, bar)
    if (carried) {
      this.doc = carried
      this.carries++
    }
    // A move that carried the Sankey, by this rule or by itself where every other bar stood that far by hand already, ends the moves that are noted.
    if (carried || record.at.x !== before!.at.x || record.at.z !== before!.at.z) this.notes.clear()
    return true
  }
}

/** A generator of numbers from a seed: the same batches at every run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const AWAY = [-700, -300, -100, -60, -20, 0, 20, 40, 60, 100, 300, 700]
const ENTRIES: SankeyHand[] = [{ x: 20 }, { z: 30 }, { x: 40, z: -30 }, { height: 60 }, { x: -500 }, { z: 30, height: 50 }, { x: 90, z: 70 }]

/** One batch of four to twelve operations that the drawing takes one by one, with what they leave so. */
function seededBatch(start: ArchDocument, seed: number): { ops: Op[]; oneByOne: OneByOne } {
  const next = seeded(seed)
  const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
  const oneByOne = new OneByOne(start)
  const ops: Op[] = []
  const take = (op: Op): void => {
    if (oneByOne.take(op)) ops.push(op)
  }
  const most = 4 + Math.floor(next() * 9)
  let removed = false
  for (let tries = 0; ops.length < most && tries < 40; tries++) {
    const now = oneByOne.doc
    const there = bars(now)
    if (there.length === 0) break
    const step = { x: pick(AWAY), z: pick(AWAY) }
    // The places asked are measured from the drawing before the batch, as an agent that read it once does, or from the drawing as it stands.
    const from = next() < 0.5 && there.every((bar) => Object.hasOwn(start.nodes, bar)) ? start : now
    const kind = next()
    if (kind < 0.3) {
      const order = next() < 0.5 ? there : next() < 0.5 ? [...there].reverse() : [...there].sort(() => next() - 0.5)
      for (const op of everyBarBy(from, step, order)) take(op)
    } else if (kind < 0.45) {
      for (const op of everyBarBy(from, step, [pick(there), pick(there)].slice(0, 1 + Math.floor(next() * 2)))) take(op)
    } else if (kind < 0.62) take({ op: 'setSankey', sankey: 'sk1', hand: { [pick(there)]: pick(ENTRIES), ...(next() < 0.3 && { [pick(there)]: pick(ENTRIES) }) } })
    else if (kind < 0.72) take({ op: 'setSankey', sankey: 'sk1', hand: next() < 0.6 ? { [pick(there)]: null } : null })
    else if (kind < 0.8) take({ op: 'setSankey', sankey: 'sk1', columns: { [pick(there)]: next() < 0.3 ? null : Math.floor(next() * 4) } })
    else if (kind < 0.85) take({ op: 'setSankey', sankey: 'sk1', order: 'tidy' })
    else if (kind < 0.95) take({ op: 'updateShape', shape: pick(there), size: { height: 40 + Math.floor(next() * 50) } })
    else if (!removed && there.length > 3) {
      take({ op: 'removeShape', shape: pick(there) })
      removed = true
    }
  }
  return { ops, oneByOne }
}

/** What an answer says of a bar or of its Sankey that the end of the batch must leave true. */
const STANDS_AT = /^"([^"]+)", a bar of the Sankey sk1, stands at \((-?[\d.]+), (-?[\d.]+)\)/
const PLACES_NO_BAR = /places no bar of it by hand|no bar is placed by hand/

/** How 500 seeded batches on one Sankey end as one batch, against one operation a batch. */
function tried(made: () => ArchDocument, firstSeed: number) {
  const count = { batches: 0, operations: 0, carried: 0, unlike: [] as number[], thrown: [] as number[], untrue: [] as number[] }
  const start = made()
  const before = sankeyOf(start, 'sk1')
  for (let seed = firstSeed; seed < firstSeed + 500; seed++) {
    const { ops, oneByOne } = seededBatch(start, seed)
    count.batches++
    count.operations += ops.length
    if (oneByOne.carries > 0) count.carried++
    let batch: ReturnType<typeof applyOps>
    try {
      batch = applyOps(start, ops)
    } catch {
      count.thrown.push(seed)
      continue
    }
    if (JSON.stringify(drawn(batch.doc)) !== JSON.stringify(drawn(oneByOne.doc))) count.unlike.push(seed)
    // A batch places a bar by hand where it leaves it a place that the record did not say before.
    const placesABar = bars(batch.doc).some((bar) => {
      const now = placeSaid(sankeyOf(batch.doc, 'sk1'), bar)
      return (now.x !== undefined || now.z !== undefined) && !samePlace(now, placeSaid(before, bar))
    })
    const belied = batch.results.some(({ say = '' }) => {
      const stands = STANDS_AT.exec(say)
      const bar = stands && Object.hasOwn(batch.doc.nodes, stands[1]) ? batch.doc.nodes[stands[1]] : undefined
      if (stands && (!bar || !near(bar.position, { x: Number(stands[2]), z: Number(stands[3]) }))) return true
      return PLACES_NO_BAR.test(say) && placesABar
    })
    if (belied) count.untrue.push(seed)
  }
  return count
}

describe('2,000 seeded batches that mix moves of every bar and of some, hand set and let go, columns, an order, a height and a removed bar', () => {
  const SANKEYS: [name: string, made: () => ArchDocument][] = [
    ['a chain of four', () => laid([['Mine', 'Mill', 10], ['Mill', 'Forge', 10], ['Forge', 'Shop', 10]], 'Chain')],
    ['a diamond of four', () => laid([['Spring', 'Brook', 6], ['Spring', 'Ditch', 4], ['Brook', 'Pond', 6], ['Ditch', 'Pond', 4]], 'Diamond')],
    ['the budget of nine', settledBudget],
    ['the budget with two bars by hand, one not followed', () => hand(settledBudget(), { Rent: { z: 30 }, Other: { x: 40, height: 50 } })],
  ]

  it.each(SANKEYS.map(([name, made], at) => [name, made, 1 + at * 500] as const))('leave on %s what one operation a batch leaves, and no answer that the end belies', (_, made, firstSeed) => {
    const { batches, carried, unlike, thrown, untrue } = tried(made, firstSeed)
    expect(batches).toBe(500)
    expect({ unlike, thrown, untrue }).toEqual({ unlike: [], thrown: [], untrue: [] })
    // The rows mean nothing unless a good share of the batches carries its Sankey.
    expect(carried).toBeGreaterThan(40)
  })
})
