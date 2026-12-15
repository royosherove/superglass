import { describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { quickestAndLast, quickestOf, steadyMs } from '../testing/time'
import { MADE_UP_MAP } from './testing'
import { writeDefinition } from './write'

/**
 * The writer's time grows with the connectors of a drawing, not with their square: a connector is read once,
 * whatever the number of slots and of other connectors. A bound here is of how the time GROWS between two
 * drawings, never of milliseconds alone: a busy machine makes both slower. The two times are read on the
 * processor's clock, and this file holds nothing else, so that its process does no other work meanwhile
 * (../testing/time.ts).
 */

const HANDED = { say: quoted, inReadingOrder }

type Slot = readonly [id: string, is: string, facts?: Readonly<Record<string, string>>, concept?: string]
type Connector = readonly [from: string, to: string, role?: 'uses']

/** A drawing of these slots and connectors, each a copy of one that the app's operations made: tens of thousands of operations take minutes. */
function copied(slots: readonly Slot[], connectors: readonly Connector[]): ArchDocument {
  const seed = applyOps(createDocument('City bikes'), [
    { op: 'addShape', id: 'a', concept: 'abstract-slot', label: 'A', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'b', concept: 'abstract-slot', label: 'B', position: { x: 300, z: 0 } },
    { op: 'connect', from: 'a', to: 'b' },
  ]).doc
  const [connector] = Object.values(seed.edges)
  const nodes = Object.fromEntries(slots.map(([id, is, facts, concept], n) => [id, { ...seed.nodes.a, ...(concept ? { concept } : {}), id, label: `Slot ${id}`, position: { ...seed.nodes.a.position, x: 300 * (n % 100), z: 300 * Math.floor(n / 100) }, factory: { facts: facts ?? { is } } }]))
  const edges = Object.fromEntries(connectors.map(([from, to, role], n) => [`c${n}`, { ...connector, id: `c${n}`, source: { ...connector.source, nodeId: from }, target: { ...connector.target, nodeId: to }, ...(role ? { factory: { role } } : {}) }]))
  return { ...seed, nodes, edges }
}

const each = <T>(count: number, of: (n: number) => T): T[] => Array.from({ length: count }, (_, n) => of(n))

/** The drawings, each for a number of slots: ten connectors for each slot where they leave one slot, four for each station where a form enters it, a standing check for each slot where checks name slots, and a need that differs in an environment for each slot where the card names one. */
const DRAWINGS: ReadonlyArray<readonly [what: string, drawing: (slots: number) => ArchDocument, holds: (slots: number) => object]> = [
  [
    'forms that each enter a station of their own',
    (slots) => {
      const half = slots / 2
      return copied(
        [...each(half, (n): Slot => [`st${n}`, 'station-intake']), ...each(half, (n): Slot => [`f${n}`, 'intake-schedule'])],
        [...each(half, (n): Connector => [`f${n}`, `st${n}`]), ...each(3 * half, (n): Connector => [`st${n % half}`, `st${((n % half) + 1 + Math.floor(n / half)) % half}`])],
      )
    },
    (slots) => ({ slots: slots / 2, forms: slots / 2, leftOut: [] }),
  ],
  [
    'connectors of the line from one station to every other',
    (slots) => copied(each(slots, (n): Slot => [`st${n}`, 'station-intake']), each(10 * slots, (n): Connector => ['st0', `st${1 + (n % (slots - 1))}`])),
    (slots) => ({ slots, forms: 0, leftOut: [] }),
  ],
  [
    'connectors from one slot to every other, which it uses',
    (slots) => copied(each(slots, (n): Slot => [`s${n}`, 'durable-store']), each(10 * slots, (n): Connector => ['s0', `s${1 + (n % (slots - 1))}`, 'uses'])),
    (slots) => ({ slots, forms: 0, leftOut: [] }),
  ],
  [
    'standing checks that each name a slot of their own',
    (slots) => {
      const half = slots / 2
      const check = (n: number): Slot => [`c${n}`, '', { id: `c${n}`, check: 'tried-as', 'with.slots': `product.slot-s${n}`, 'with.kinds': 'canary', 'on-break': 'refuse' }]
      return copied([...each(half, (n): Slot => [`s${n}`, 'durable-store']), ...each(half, check)], [])
    },
    (slots) => ({ slots: slots / 2, forms: 0, checks: slots / 2, leftOut: [] }),
  ],
  [
    'slots that each differ in an environment',
    (slots) => copied([['card', '', { 'scopes.environment.dev': '{}' }, 'abstract-definition'], ...each(slots, (n): Slot => [`s${n}`, '', { is: 'durable-store', per: 'environment', 'scopes.environment.dev': '{ needs: { retention: 7 d } }' }])], []),
    (slots) => ({ slots, forms: 0, leftOut: [], text: expect.stringContaining(`\n        product.slot-s${slots - 1}: { needs: { retention: "7 d" } }\n`) }),
  ],
]

const FEW = 120
const MANY = FEW * 32
/**
 * Thirty-two times the drawing costs thirty-two times the time by its size and 1,024 times by its square. The
 * bound stands between the two, over five times away from each: a busy machine can make the runs of one
 * drawing more than twice as slow as the other's, on the processor's clock too.
 */
const DEAREST = 180
/**
 * The large drawing is written three times in a round, and for no further round once a run is quick enough:
 * code that has just been loaded is slower in its first runs than it can be, the more so with work on every
 * core, and the quickest run is what the code can do.
 */
const ROUNDS = 5

describe('the time that the writer takes over a large drawing', () => {
  it.each(DRAWINGS)('grows with the drawing, not with its square: %s', { timeout: 180_000 }, (_what, drawing, holds) => {
    // Two small drawings first: the first runs of all are the slowest.
    for (const small of [8, 32]) writeDefinition(drawing(small), MADE_UP_MAP, HANDED)
    const [few, many] = [drawing(FEW), drawing(MANY)]
    const least = quickestOf(60, () => writeDefinition(few, MADE_UP_MAP, HANDED), steadyMs)
    let ms = Infinity
    for (let round = 0; round < ROUNDS && ms >= least * DEAREST; round++) {
      const large = quickestAndLast(3, () => writeDefinition(many, MADE_UP_MAP, HANDED), steadyMs)
      expect(large.last).toMatchObject(holds(MANY))
      ms = Math.min(ms, large.ms)
    }
    expect(ms / least).toBeLessThan(DEAREST)
  })
})
