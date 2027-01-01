import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { checkReport, checkTries } from './check'
import type { CheckNote } from './check'
import { checkSteps } from './checkBound'
import { countCrossings } from './connectorCrossings'
import { stepsOfATry } from './connectorNotes'
import { edgeNotes } from './edgeNotes'
import { joinNotes } from './joinNotes'
import { STEPS_OF_THE_LOOP_TRIES } from './loopCures'
import { createFromOps } from './ops'

/**
 * A check tries operations on the drawing before it says them. The steps of those tries have a bound over every
 * diagram of the check. The rows count steps and calls; none reads a clock. The drawings are of a made-up bakery.
 */

vi.mock('./connectorCrossings', async (importOriginal) => {
  const real = await importOriginal<typeof import('./connectorCrossings')>()
  return { ...real, countCrossings: vi.fn(real.countCrossings) }
})
afterEach(() => vi.clearAllMocks())

const box = (id: string, x: number, z: number) => ({ op: 'addShape', id, kind: 'box', label: '', position: { x, z }, size: { width: 100, depth: 80 } })
const drawn = (operations: readonly object[]): ArchDocument => createFromOps('Bakery', operations as never).doc

/** Connectors whose sides are held so that each goes round its own ends. */
const looping = (count: number): object[] =>
  Array.from({ length: count }, (_, at) => [box(`oven${at}`, 0, at * 200), box(`shop${at}`, 500, at * 200), { op: 'connect', id: `bread${at}`, from: `oven${at}`, to: `shop${at}`, fromSide: 'w', toSide: 'e' }]).flat()

/** The same drawing in the main diagram and in so many diagrams inside shapes, all but the main one with a shape of its own around them. */
function inEach(operations: readonly object[], inside: number): ArchDocument {
  const main = drawn([...operations, ...Array.from({ length: inside }, (_, at) => [box(`hall${at}`, -2000, at * 200), { op: 'createSubDiagram', shape: `hall${at}` }]).flat()])
  const { layers, groundLayerId, nodes, edges } = drawn(operations)
  for (const diagram of Object.values(main.diagrams!)) Object.assign(diagram, structuredClone({ layers, groundLayerId, nodes, edges }))
  return main
}

describe('the operations that straighten loops', () => {
  const TOO_LARGE = 'the drawing is too large to try it here.'
  const alone = (diagram: ID): string => ` This check has tried as many operations as it may: check "${diagram}" alone to try more.`
  const loopsSaid = (doc: ArchDocument, tries = checkTries()): Array<[ID | undefined, string]> => checkReport(doc, {}, undefined, { tries }).findings.flatMap(({ kind, diagram, message }) => (kind === 'loop' ? [[diagram, message]] : []))
  /** How many loops of each diagram say that their operation was not tried. */
  const notTried = (doc: ArchDocument, tries = checkTries()): number[] => {
    const counts = new Map<ID | undefined, number>()
    for (const [diagram, message] of loopsSaid(doc, tries)) counts.set(diagram, (counts.get(diagram) ?? 0) + (message.endsWith(TOO_LARGE) || (diagram !== undefined && message.endsWith(alone(diagram))) ? 1 : 0))
    return [...counts.values()]
  }

  it('say to check their diagram alone where the diagrams before it took the tries, and each is tried there', () => {
    const doc = inEach(looping(4), 1)
    const one = checkTries()
    expect(notTried(drawn(looping(4)), one)).toEqual([0])
    const said = loopsSaid(doc, { ...checkTries(), loops: checkSteps(one.loops.taken) })
    expect(said.filter(([diagram]) => diagram === undefined).every(([, message]) => !message.includes('This check has tried'))).toBe(true)
    const inside = said.filter(([diagram]) => diagram !== undefined)
    // The try that passes the bound is the first of them.
    expect(inside.map(([, message]) => message.endsWith(alone('g1')))).toEqual([true, true, true, true])
    const first = checkReport(doc, { diagram: 'g1' }).findings[0].message
    expect(first).toContain('{ "op": "updateConnector", "diagram": "g1", "connector": "bread0"')
    expect(first).not.toMatch(/too large|alone/)
  })

  it('say that the drawing is too large where its own tries pass the bound', () => {
    const said = loopsSaid(drawn(looping(2)), { ...checkTries(), loops: checkSteps(1) })
    expect(said.map(([, message]) => message.endsWith(`"toSide": "auto", then check again: ${TOO_LARGE}`))).toEqual([true, true])
  })

  it('are tried within one bound over every diagram: past it the sentence of a loop says that it was not tried', () => {
    const doc = inEach(looping(40), 2)
    const tries = checkTries()
    const [first, , last] = notTried(doc, tries)
    expect([first, last]).toEqual([0, 40])
    // The try that passes the bound is the last: it takes what one check of a diagram takes.
    expect(tries.loops.taken).toBeLessThan(STEPS_OF_THE_LOOP_TRIES * 1.05)
  })

  it('are all tried in a drawing of one such diagram', () => {
    expect(notTried(drawn(looping(40)))).toEqual([0])
  })
})

/** The crumbs leave the counter where the bread arrives, in so many rows, each under the words of the other. */
const meeting = (rows: number): object[] =>
  Array.from({ length: rows }, (_, at) => [box(`oven${at}`, 0, at * 800), box(`counter${at}`, 400, at * 800), box(`bin${at}`, 0, at * 800 - 300), { op: 'connect', id: `bread${at}`, from: `oven${at}`, to: `counter${at}`, label: 'bread', fromSide: 'e', toSide: 'w' }, { op: 'connect', id: `flour${at}`, from: `bin${at}`, to: `counter${at}`, fromSide: 'e', toSide: 'w' }]).flat()
/** The line from the oven to the shop runs along the upper edge of the counter, in so many rows. */
const passing = (rows: number): object[] =>
  Array.from({ length: rows }, (_, at) => [box(`oven${at}`, 0, at * 300), box(`shop${at}`, 800, at * 300), box(`counter${at}`, 400, at * 300), { op: 'connect', id: `bread${at}`, from: `oven${at}`, to: `shop${at}`, waypoints: [{ x: 300, z: at * 300 - 40 }, { x: 500, z: at * 300 - 40 }] }]).flat()

describe('the operations of the notes on connectors', () => {
  const noted = (notes: readonly CheckNote[] = []): CheckNote[] => notes.filter(({ kind }) => kind === 'joined-in-words' || kind === 'along-edge')

  it.each([
    ['lead two connectors apart', 'joins', meeting(2)],
    ['lead a connector clear of an edge', 'edges', passing(2)],
  ] as const)('that %s are tried within one bound over every diagram: past it a note says to check its diagram alone', (_, kind, operations) => {
    const doc = inEach(operations, 3)
    const one = checkTries()
    expect(noted(checkReport(drawn(operations), {}, undefined, { tries: one }).notes)).toHaveLength(2)
    const bound = Math.ceil(one[kind].taken * 1.5)
    const tries = { ...checkTries(), [kind]: checkSteps(bound) }
    const notes = noted(checkReport(doc, {}, undefined, { tries }).notes)
    expect(notes).toHaveLength(8)
    for (const { message } of notes.slice(0, 2)) expect(message).toContain('Send {"op":')
    const [last, diagram] = [notes[7], notes[7].diagram]
    expect(last.message.endsWith(` This check has tried as many operations as it may: check "${diagram}" alone to try more.`)).toBe(true)
    expect(tries[kind].taken).toBeLessThan(bound + one[kind].taken)
    for (const { message } of noted(checkReport(doc, { diagram }).notes)) expect(message).toContain('Send {"op":')
  })

  it('send nobody to check a diagram alone that is too large by itself', () => {
    const { joins, edges } = checkTries()
    const spend = (_: ArchDocument, tries: ReturnType<typeof checkSteps>): void => void tries.count(1e9)
    const [met] = joinNotes(drawn(meeting(1)), undefined, checkSteps(), [], (tried, tries) => (spend(tried, tries), []), joins)
    const [along] = edgeNotes(drawn(passing(1)), undefined, checkSteps(), [], (tried, tries) => (spend(tried, tries), []), edges)
    expect([joins.spent, edges.spent]).toEqual([true, true])
    expect(met.message).toMatch(/ Try another "fromSide" or "toSide" for one of them\.$/)
    expect(along.message).toContain('the drawing is too large to try every way')
  })

  it('count every bend point of the drawing in each try', () => {
    const [straight, bent] = [0, 100].map((count) => drawn([...looping(1), { op: 'updateConnector', connector: 'bread0', waypoints: Array.from({ length: count }, (_, at) => ({ x: at * 10, z: -200 - (at % 2) * 50 })) }]))
    // Its legs are held against each other, two steps for every two of them, and against the two shapes.
    expect(stepsOfATry(bent) - stepsOfATry(straight)).toBe(2 * (105 ** 2 - 5 ** 2) + 4 * 2 * 100)
  })
})

describe('a count within another', () => {
  it('counts there too, and is spent once either is', () => {
    const all = checkSteps(10)
    const [first, second] = [checkSteps(6, all), checkSteps(6, all)]
    expect([first.count(5), first.left, all.left]).toEqual([true, 1, 5])
    expect([second.left, second.count(6), second.spent, all.spent]).toEqual([5, false, true, true])
    expect([first.spent, first.left]).toEqual([true, 0])
  })
})

describe('the operations that lead two connectors apart', () => {
  it('ask for no more crossings once the steps of the tries are spent', () => {
    const notes = joinNotes(drawn(meeting(3)), undefined, checkSteps(), [], (_, tries) => {
      tries.count(1e9)
      return []
    }, checkSteps(Infinity))
    expect(notes).toHaveLength(3)
    for (const { message } of notes) expect(message).toMatch(/ Try another "fromSide" or "toSide" for one of them\.$/)
    // Of the drawing and of the one turn that was tried.
    expect(countCrossings).toHaveBeenCalledTimes(2)
  })
})
