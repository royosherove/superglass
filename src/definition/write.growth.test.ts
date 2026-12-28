import { describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import { applyOps } from '../api/ops'
import { inReadingOrder } from '../factory/engine/readingOrder'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { countingItems } from '../testing/countingItems'
import { MADE_UP_MAP } from './testing'
import { writeDefinition } from './write'

/**
 * The writer's work grows with the connectors of a drawing, not with their square: a connector is read once,
 * whatever the number of slots and of other connectors. What it costs is held by a count and not by the clock:
 * how often the writer reads a field of a shape or of a connector of the drawing, the larger drawing against
 * the smaller. The same figures on every machine.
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
  [
    'gates whose rules each say a condition for each reason that a file leaves one out',
    (slots) => copied(each(slots, (n): Slot => [`g${n}`, '', { is: 'gate-merge', 'needs.mode': 'human-on-exception', 'needs.exception-rule': '[{ when: open-incident }, { when: fog }, { when: no-way-back }, { when: change-risk }]' }]), []),
    (slots) => ({
      slots,
      forms: 0,
      text: expect.stringContaining(`\n  slot-g${slots - 1}:\n    is: gate-merge\n    needs: { mode: human-on-exception, exception-rule: [{ when: open-incident }] }\n`),
      leftOut: [
        ...each(slots, (n) => `"Slot g${n}" is not joined into the line.`),
        ...each(slots, (n) => [
          `"Slot g${n}": "exception-rule" leaves out "fog": a file knows no such condition.`,
          `"Slot g${n}": "exception-rule" leaves out "no-way-back": a "Merge gate" does not read it.`,
          `"Slot g${n}": "exception-rule" leaves out "change-risk": it takes the key "at-least" alone.`,
        ]).flat(),
      ],
    }),
  ],
  [
    'gates whose rules each name a slot of the file',
    (slots) => copied(each(slots, (n): Slot => [`g${n}`, '', { is: 'gate-merge', 'needs.mode': 'human-on-exception', 'needs.exception-rule': `[{ when: slot-is, any-of: [gates.slot-g${n}] }]` }]), []),
    (slots) => ({
      slots,
      forms: 0,
      text: expect.stringContaining(`\n      exception-rule: [{ when: slot-is, any-of: [gates.slot-g${slots - 1}] }]\n`),
      leftOut: each(slots, (n) => `"Slot g${n}" is not joined into the line.`),
    }),
  ],
]

const FEW = 120
const MANY = FEW * 32
/**
 * Thirty-two times the drawing costs thirty-two times the reads by its size and 1,024 times by its square. The
 * bound stands between the two, over five times away from each.
 */
const DEAREST = 180

/** What the writer answers for a drawing, and how often it read a field of one of its shapes and connectors. The writer itself counts nothing. */
function written(drawing: ArchDocument): { reads: number; answer: ReturnType<typeof writeDefinition> } {
  let reads = 0
  const read = (): void => void (reads += 1)
  const answer = writeDefinition({ ...drawing, nodes: countingItems(drawing.nodes, read), edges: countingItems(drawing.edges, read) }, MADE_UP_MAP, HANDED)
  return { reads, answer }
}

describe('how often the writer reads the items of a large drawing', () => {
  it.each(DRAWINGS)('grows with the drawing, not with its square: %s', (_what, drawing, holds) => {
    const [few, many] = [written(drawing(FEW)), written(drawing(MANY))]
    expect(many.answer).toMatchObject(holds(MANY))
    expect(many.reads / few.reads, `${many.reads} reads against ${few.reads}`).toBeLessThan(DEAREST)
  })
})
