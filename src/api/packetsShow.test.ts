import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps, type ApplyOptions } from './ops'
import { PACKETS_SHOW } from './packetsShow'
import { refusal } from './testing/refusal'

/**
 * A batch that sets a word of the data flow (`flow` of a connector or of a shape, `sim` of the drawing) says
 * once, among its warnings, where packets show and where they do not; a batch that sets none says nothing of it.
 */

type Op = Record<string, unknown>

/** A bakery of three boxes: `tray` from the oven to the shelf and `cart` from the shelf to the shop. */
const BAKERY: Op[] = [
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
  { op: 'addShape', id: 'shelf', kind: 'box', label: 'Shelf', position: { x: 400, z: 0 } },
  { op: 'addShape', id: 'shop', kind: 'box', label: 'Shop', position: { x: 800, z: 0 } },
  { op: 'connect', id: 'tray', from: 'oven', to: 'shelf', style: { dash: 'dashed' } },
  { op: 'connect', id: 'cart', from: 'shelf', to: 'shop' },
]

const bakery = applyOps(createDocument('Bakery'), BAKERY).doc
const run = (ops: Op[], options?: ApplyOptions, doc: ArchDocument = bakery) => applyOps(doc, ops, options)
const timesSaid = (warnings: readonly string[]): number => warnings.filter((line) => line === PACKETS_SHOW).length

const BASIC: ApplyOptions = { interface: 'basic' }
const FACTORY: ApplyOptions = { interface: 'factory' }

/** One operation for each place where a word of the data flow is laid. */
const SETS: ReadonlyArray<[string, Op]> = [
  ['updateConnector with a colour', { op: 'updateConnector', connector: 'tray', flow: { color: '#ffaa00' } }],
  ['updateConnector with a size', { op: 'updateConnector', connector: 'tray', flow: { size: 9 } }],
  ['updateConnector with the flow off', { op: 'updateConnector', connector: 'tray', flow: { enabled: false } }],
  ['updateConnector with a weight of nought', { op: 'updateConnector', connector: 'tray', flow: { weight: 0 } }],
  ['connect with a speed', { op: 'connect', from: 'oven', to: 'shop', flow: { speed: 200 } }],
  ['addShape with a rate', { op: 'addShape', label: 'Mill', flow: { rate: 3 } }],
  ['updateShape with a rate', { op: 'updateShape', shape: 'oven', flow: { rate: 3 } }],
  ['updateWhere on connectors', { op: 'updateWhere', connectors: {}, set: { flow: { size: 9 } } }],
  ['updateWhere on shapes', { op: 'updateWhere', shapes: {}, set: { flow: { rate: 3 } } }],
  ['setSettings with the most packets', { op: 'setSettings', sim: { maxPackets: 50 } }],
  ['setSettings with the counters off', { op: 'setSettings', sim: { showCounters: false } }],
]

/** Batches that set no word of the data flow, each beside the interface it is asked in. */
const SETS_NONE: ReadonlyArray<[string, Op[], ApplyOptions]> = [
  ['no word of flow or sim', [{ op: 'updateShape', shape: 'oven', label: 'Big oven' }, { op: 'setSettings', showGrid: false }], BASIC],
  ['flow and sim as empty maps', [{ op: 'updateConnector', connector: 'tray', flow: {} }, { op: 'updateShape', shape: 'oven', flow: {} }, { op: 'connect', from: 'oven', to: 'shop', flow: {} }, { op: 'addShape', label: 'Mill', flow: {} }, { op: 'setSettings', sim: {} }], BASIC],
  ['the flow that connect lays by itself', [{ op: 'connect', from: 'oven', to: 'shop', factory: { role: 'uses' } }], FACTORY],
  ['the flow that the logic of a loop lays', [{ op: 'connect', from: 'shelf', to: 'shelf', logic: 'while' }], FACTORY],
  ['a rule that finds nothing', [{ op: 'updateWhere', connectors: { label: 'No such label' }, set: { flow: { size: 9 } } }, { op: 'updateWhere', shapes: { label: 'No such label' }, set: { flow: { rate: 3 } } }], BASIC],
  ['a concept that brings a flow of its own', [{ op: 'addShape', id: 'hold', concept: 'wait' }], FACTORY],
  ['a movement alone', [{ op: 'updateConnector', connector: 'tray', style: { animate: 'march' } }], BASIC],
]

describe('a batch that sets a word of the data flow', () => {
  it.each(SETS)('%s says once where packets show', (_what, op) => {
    expect(timesSaid(run([op]).warnings)).toBe(1)
  })

  it('says it once for sixty-one operations that each set one', () => {
    const connects = Array.from({ length: 50 }, (_, at): Op => ({ op: 'connect', id: `belt${at}`, from: 'oven', to: 'shop', flow: { color: 'red' } }))
    const shapes = Array.from({ length: 10 }, (_, at): Op => ({ op: 'updateShape', shape: 'oven', flow: { rate: at + 1 } }))
    const { warnings } = run([...connects, ...shapes, { op: 'setSettings', sim: { speed: 2 } }])
    expect(timesSaid(warnings)).toBe(1)
  })

  it('says it behind the lines of the movement', () => {
    const { warnings } = run([{ op: 'updateConnector', connector: 'tray', style: { animate: 'march' }, flow: { size: 9 } }])
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('1 connector now has dashes that travel')
    expect(warnings[1]).toBe(PACKETS_SHOW)
  })

  it('says the same in Basic and in AI factory', () => {
    const op: Op = { op: 'updateConnector', connector: 'cart', flow: { size: 9 } }
    expect(run([op], BASIC).warnings).toEqual([PACKETS_SHOW])
    expect(run([op], FACTORY).warnings).toEqual([PACKETS_SHOW])
  })

  it('is refused in the words of the refusal alone where a later operation is refused', () => {
    const wrong: Op = { op: 'updateShape', shape: 'cellar', label: 'Cellar' }
    const alone = refusal(bakery, wrong).replace('ops[0]', 'ops[1]')
    expect(() => run([{ op: 'updateConnector', connector: 'tray', flow: { size: 9 } }, wrong])).toThrow(expect.objectContaining({ message: alone }))
  })
})

describe('a batch that sets no word of the data flow', () => {
  it.each(SETS_NONE)('says nothing of packets: %s', (_what, ops, options) => {
    expect(timesSaid(run(ops, options).warnings)).toBe(0)
  })

  it('holds the flows that its rows say: the one that connect lays, the one of a loop and the one of a concept', () => {
    const made = (at: number) => run(SETS_NONE[at][1], SETS_NONE[at][2]).doc
    expect(Object.values(made(2).edges).filter((edge) => edge.flow?.enabled === false)).toHaveLength(1)
    expect(Object.values(made(3).edges).filter((edge) => edge.flow !== undefined)).not.toHaveLength(0)
    expect(made(5).nodes.hold.sim).toBeDefined()
  })
})

describe('the line', () => {
  it('is two sentences in one line of plain letters, 700 at the most', () => {
    expect(PACKETS_SHOW.length).toBeLessThanOrEqual(700)
    expect(PACKETS_SHOW).toMatch(/^[\x20-\x7e]+$/)
    expect(PACKETS_SHOW.split(/(?<=\.) (?=[A-Z])/)).toHaveLength(2)
  })
})
