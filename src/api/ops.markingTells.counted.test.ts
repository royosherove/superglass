import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { roomFor } from '../testing/time'
import { BATCH_KINDS_TELL, MARKING_THING_WORK } from './batchKindsTell'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, TOO_MUCH_MARKING, TOO_MUCH_WORK } from './ops'
import { laidByHand } from './testing/drawingsLaidByHand'
import type { Op } from './testing/spotDrawings'

/** The readings of the factory since the count was last set to nought. The reading itself is the real one. */
const heard = vi.hoisted(() => ({ factory: 0 }))

vi.mock('../factory/engine', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/engine')>()
  const readFactory: typeof real.readFactory = (...given) => {
    heard.factory++
    return real.readFactory(...given)
  }
  return { ...real, readFactory }
})

const MARK: Op = { op: 'markIntended' }
const T = BATCH_KINDS_TELL

/** What a batch came to: its answers, or the index and the whole sentence of its refusal; and the readings of the factory that it asked for. */
function sent(doc: ArchDocument, ops: Op[]): { answers?: number; index?: number; message?: string; read: number } {
  heard.factory = 0
  try {
    return { answers: applyOps(doc, ops).results.length, read: heard.factory }
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message, read: heard.factory }
    throw error
  }
}

/** The readings that a batch asks for by itself when its operations are done. */
const readAtTheEnd = (doc: ArchDocument): number => sent(doc, []).read

/** What one marking reads: the shapes and the connectors of every diagram, and each step once for each connector that it travels. */
function readByAMarking(doc: ArchDocument): number {
  const drawn = [doc, ...Object.values(doc.diagrams ?? {})].reduce((sum, diagram) => sum + Object.keys(diagram.nodes).length + Object.keys(diagram.edges).length, 0)
  return (doc.factory?.scenarios ?? []).reduce((sum, scenario) => sum + scenario.steps.reduce((told, step) => told + Math.max(1, step.hops.length), 0), drawn)
}

/** What one marking tells the count of the work of its batch. */
const markingTells = (doc: ArchDocument): number => MARKING_THING_WORK * readByAMarking(doc)

/** The index of the first operation, never the first of its batch, at which the count is past the number, by what each operation tells in turn. */
function firstPast(tells: number[]): number {
  let told = 0
  for (const [nth, more] of tells.entries()) {
    told += more
    if (told > BATCH_WORK_AT_MOST && nth > 0) return nth
  }
  throw new Error('the batch stays under the number')
}

const labelAgain = (shape: string, nth: number): Op => ({ op: 'updateShape', shape, label: `Bay named again ${nth}` })
const refusedByTheCount = (index: number, name: string): object => ({ index, message: `ops[${index}] (${name}): ${TOO_MUCH_WORK}` })

/** A drawing of 2,000 bays and 3,000 runs with one Sankey of two bars: a band laid again tells five units a thing and makes nothing. */
function millYard(): { drawing: ArchDocument; change: number; bandAgain: (nth: number) => Op } {
  const drawing = applyOps(laidByHand(2_000, 3_000), [{ op: 'setSankey', links: [{ from: 'Mill 0', to: 'Shop 0', value: 3 }] }]).doc
  const change = T.setSankey.shapes * Object.keys(drawing.nodes).length + T.setSankey.connectors * Object.keys(drawing.edges).length
  return { drawing, change, bandAgain: (nth) => ({ op: 'setSankey', sankey: 'sk1', links: [{ from: 'Mill 0', to: 'Shop 0', value: 1 + (nth % 50) }] }) }
}

describe('a marking tells the count of the work of its batch each thing that it reads', () => {
  it('the first marking of a batch is carried out though what it tells takes the count past the number, and the operation behind it is refused whatever it tells', () => {
    const { drawing, change, bandAgain } = millYard()
    const before = JSON.stringify(drawing)
    const marking = markingTells(drawing)
    // The fewest changes behind which the marking takes the count past the number: they stay under it themselves.
    const changes = Math.floor((BATCH_WORK_AT_MOST - marking) / change) + 1
    expect(changes * change).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    const bands = (count: number): Op[] => Array.from({ length: count }, (_, nth) => bandAgain(nth))

    expect(sent(drawing, [...bands(changes), MARK])).toMatchObject({ answers: changes + 1 })
    expect(sent(drawing, [...bands(changes), MARK, labelAgain('bay0', 0)])).toEqual({ ...refusedByTheCount(changes + 1, 'updateShape'), read: 1 })
    expect(JSON.stringify(drawing)).toBe(before)
    // With one change fewer the count stays under the number, and the label is changed.
    expect(sent(drawing, [...bands(changes - 1), MARK, labelAgain('bay0', 0)])).toMatchObject({ answers: changes + 1 })
  }, roomFor(90))

  it('a marking and then removals of connectors: refused at the removal that the count with the marking gives, earlier than without it by what it told', () => {
    const drawing = laidByHand(202, 20_000)
    const before = JSON.stringify(drawing)
    // A removal tells the connectors that stand and each shape on its layer twice.
    const removals = Array.from({ length: 2_000 }, (_, nth): Op => ({ op: 'removeConnector', connector: `run${nth}` }))
    const removalTells = (nth: number): number => 2 * 202 + T.removeConnector.connectors * (20_000 - nth)
    const without = firstPast(removals.map((_, nth) => removalTells(nth)))
    const withIt = firstPast([markingTells(drawing), ...removals.map((_, nth) => removalTells(nth))])
    expect(withIt).toBeLessThan(without)

    expect(sent(drawing, removals)).toMatchObject(refusedByTheCount(without, 'removeConnector'))
    expect(sent(drawing, [MARK, ...removals])).toEqual({ ...refusedByTheCount(withIt, 'removeConnector'), read: 1 })
    expect(JSON.stringify(drawing)).toBe(before)
    expect(sent(drawing, [MARK, ...removals.slice(0, withIt - 1)])).toMatchObject({ answers: withIt })
  }, roomFor(90))

  it('a later marking that takes the count past the number is refused before the factory is read, and the drawing stays as it was', () => {
    const { drawing, change, bandAgain } = millYard()
    const before = JSON.stringify(drawing)
    const marking = markingTells(drawing)
    // The fewest changes between two markings behind which the second takes the count past the number.
    const changes = Math.floor((BATCH_WORK_AT_MOST - 2 * marking) / change) + 1
    expect(marking + changes * change).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    const between = (count: number): Op[] => [MARK, ...Array.from({ length: count }, (_, nth) => bandAgain(nth)), MARK]

    // The one reading is the first marking's.
    expect(sent(drawing, between(changes))).toEqual({ ...refusedByTheCount(changes + 1, 'markIntended'), read: 1 })
    expect(JSON.stringify(drawing)).toBe(before)
    expect(sent(drawing, between(changes - 1))).toEqual({ answers: changes + 1, read: 2 + readAtTheEnd(drawing) })
  }, roomFor(90))

  it('every example with markings between changes of a label and at the end: carried out, and the markings tell a quarter of the number at the most', () => {
    const leftOut: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const [shape] = Object.keys(doc.nodes)
      const came = sent(doc, [MARK, labelAgain(shape, 0), MARK, labelAgain(shape, 1), MARK])
      if (came.message !== undefined) leftOut.push(`${id}: ${came.message}`)
      expect(3 * markingTells(doc), id).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
    }
    // Examples that refuse a marking or the label for a reason of their own.
    expect(leftOut).toEqual([])
  }, roomFor(120))

  it('behind a first marking that alone tells more than the number a second marking hears the bound of marking, and a change of a label the count', () => {
    // A small drawing on which one reading tells more than the number.
    const drawn = 41
    const steps = Math.floor((BATCH_WORK_AT_MOST / MARKING_THING_WORK - drawn) / 100) + 1
    const along = { hops: Array.from({ length: 100 }, () => 'Bay 0 -> Bay 1'), say: 'They go.' }
    const hauls = Array.from({ length: Math.ceil(steps / 300) }, (_, nth): Op => ({ op: 'setScenario', scenario: `Long haul ${nth}`, steps: Array.from({ length: Math.min(300, steps - 300 * nth) }, () => along) }))
    const drawing = applyOps(laidByHand(40, 1), hauls).doc
    expect(readByAMarking(drawing)).toBe(drawn + 100 * steps)
    expect(markingTells(drawing)).toBeGreaterThan(BATCH_WORK_AT_MOST)
    expect(markingTells(drawing) - 100 * MARKING_THING_WORK).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    const before = JSON.stringify(drawing)

    expect(sent(drawing, [MARK, MARK])).toEqual({ index: 1, message: `ops[1] (markIntended): ${TOO_MUCH_MARKING}`, read: 1 })
    expect(sent(drawing, [MARK, labelAgain('bay0', 0)])).toEqual({ ...refusedByTheCount(1, 'updateShape'), read: 1 })
    expect(JSON.stringify(drawing)).toBe(before)
  }, roomFor(120))
})
