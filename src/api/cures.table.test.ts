import { describe, expect, it } from 'vitest'
import { checkDocument } from './check'
import type { FindingKind } from './check'
import { planCures } from './cures'
import { applyOps } from './ops'
import { depot } from './testing/depotDrawings'
import type { DepotAsked } from './testing/depotDrawings'

/**
 * How much a plan of cures (./cures.ts) cures: many drawings made by a seed, each kind of placing and of line, the
 * check before and after. No row reads a clock; the drawings are the same at every run.
 */

const SEEDS = Array.from({ length: 12 }, (_, at) => at + 1)

/** `most`: how many of a hundred findings about connectors stay at the most. Shapes a few units apart leave the lines no room. */
const TABLE: Array<{ name: string; asked: DepotAsked; most: number }> = [
  { name: 'laid out', asked: { placed: 'laid' }, most: 3 },
  { name: 'laid out, straight', asked: { placed: 'laid', routing: 'straight' }, most: 3 },
  { name: 'laid out, with zones and shapes of own parts', asked: { placed: 'laid', shapes: 'mixed' }, most: 3 },
  { name: 'by hand', asked: { placed: 'roomy' }, most: 3 },
  { name: 'by hand, straight', asked: { placed: 'roomy', routing: 'straight' }, most: 3 },
  { name: 'by hand, curved', asked: { placed: 'roomy', routing: 'curved' }, most: 3 },
  { name: 'by hand, straight, with zones and shapes of own parts', asked: { placed: 'roomy', shapes: 'mixed', routing: 'straight' }, most: 3 },
  { name: 'by hand, close together', asked: { placed: 'tight' }, most: 35 },
]

const CURABLE: readonly FindingKind[] = ['loop', 'through', 'shared', 'label']

/** Lets the runner turn: what a routing holds weakly is let go only then. */
const turn = (): Promise<void> => new Promise((go) => setTimeout(go))

interface Counted {
  before: number
  after: number
  throughBefore: number
  throughAfter: number
}

const counted = new Map<string, Promise<Counted>>()

/** The findings about connectors in the drawings of one row, before their plans and after: worked out once. */
function countsOf({ name, asked }: (typeof TABLE)[number]): Promise<Counted> {
  const known = counted.get(name) ?? count(asked)
  counted.set(name, known)
  return known
}

async function count(asked: DepotAsked): Promise<Counted> {
  const all: Counted = { before: 0, after: 0, throughBefore: 0, throughAfter: 0 }
  for (const seed of SEEDS) {
    await turn()
    const doc = depot(seed, asked)
    const plan = planCures(doc)
    const was = checkDocument(doc)
    const is = plan.operations.length === 0 ? was : checkDocument(applyOps(doc, plan.operations).doc)
    all.before += was.filter(({ kind }) => CURABLE.includes(kind)).length
    all.after += is.filter(({ kind }) => CURABLE.includes(kind)).length
    all.throughBefore += was.filter(({ kind }) => kind === 'through').length
    all.throughAfter += is.filter(({ kind }) => kind === 'through').length
  }
  return all
}

describe('how much a plan of cures cures', () => {
  it.each(TABLE)('$name: of a hundred findings about connectors at most $most stay', async (row) => {
    const { before, after } = await countsOf(row)
    expect(before).toBeGreaterThan(3)
    expect((100 * after) / before).toBeLessThanOrEqual(row.most)
  })

  it('of a hundred connectors through a shape at most three stay, over all the drawings that have room', async () => {
    const rows = await Promise.all(TABLE.filter(({ most }) => most <= 3).map(countsOf))
    const [before, after] = [rows.reduce((sum, row) => sum + row.throughBefore, 0), rows.reduce((sum, row) => sum + row.throughAfter, 0)]
    expect(before).toBeGreaterThan(100)
    expect(after / before).toBeLessThanOrEqual(0.03)
  })
})
