import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { factoryDoc, scenario, spansOf } from '../factory/engine/testkit'
import type { ShapeSpec } from '../factory/engine/testkit'
import { createDocument, createEdge } from '../model/defaults'
import { resolveNodeFactory } from '../model/factory'
import { LOOP_LOGIC_KINDS } from '../model/loopLogic'
import type { ArchDocument, NodeFactory } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { describeFactory } from './factoryText'
import { applyOps, MAX_OPS } from './ops'
import { describeDocument } from './outline'

/**
 * An operation says the logic of a loop (a connector from a shape to itself): `logic` on `connect` and on
 * `updateConnector`, in a word of the model's one table (src/model/loopLogic.ts), or null to take it off.
 */

const BASIC = { interface: 'basic' } as const

/** Two shapes joined by a connector, and a loop on the first. */
function drawing(): ArchDocument {
  const doc = applyOps(createDocument('Loops'), [
    { op: 'addShape', kind: 'roundedBox', label: 'A', id: 'a', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'B', id: 'b', position: { x: 400, z: 0 } },
    { op: 'connect', from: 'a', to: 'b', id: 'ab' },
  ]).doc
  return { ...doc, edges: { ...doc.edges, loop: createEdge({ id: 'loop', source: 'a', target: 'a' }) } }
}

/** The drawing, its loop saying a word as a person chose it. */
function saying(logic: 'while' | 'recursive', doc = drawing()): ArchDocument {
  return { ...doc, edges: { ...doc.edges, loop: { ...doc.edges.loop, logic } } }
}

function refusal(doc: ArchDocument, ...ops: unknown[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return 'taken'
}

const ONLY_ON_A_LOOP = 'A connector says its logic only on a loop, a connector from a shape to itself.'

describe('an operation says the logic of a loop: the word', () => {
  it('connect with one shape named twice lays each word of the table, and the answer names it', () => {
    for (const logic of LOOP_LOGIC_KINDS) {
      const { doc, results } = applyOps(drawing(), [{ op: 'connect', from: 'b', to: 'b', id: 'round', logic }], BASIC)
      expect(doc.edges.round.logic, logic).toBe(logic)
      expect(results).toEqual([{ op: 'connect', id: 'round', say: `Connected "B" to itself (round): a loop that says "${logic}".` }])
    }
  })

  it('connect with a null says nothing, on a loop and between two shapes', () => {
    const { doc, results } = applyOps(drawing(), [{ op: 'connect', from: 'b', to: 'b', id: 'round', logic: null }, { op: 'connect', from: 'b', to: 'a', id: 'ba', logic: null }], BASIC)
    expect([Object.hasOwn(doc.edges.round, 'logic'), Object.hasOwn(doc.edges.ba, 'logic')]).toEqual([false, false])
    expect(results).toEqual([{ op: 'connect', id: 'round', say: 'Connected "B" to itself (round): a loop.' }, { op: 'connect', id: 'ba' }])
  })

  it('updateConnector lays the word on a loop that stands, changes it and takes it off again', () => {
    const laid = applyOps(drawing(), [{ op: 'updateConnector', connector: 'loop', logic: 'while' }], BASIC)
    expect(laid.doc.edges.loop.logic).toBe('while')
    expect(laid.results).toEqual([{ op: 'updateConnector', id: 'loop', say: 'Updated loop ("A" to itself): a loop that says "while".' }])
    const changed = applyOps(laid.doc, [{ op: 'updateConnector', connector: 'loop', logic: 'recursive' }], BASIC)
    expect(changed.doc.edges.loop.logic).toBe('recursive')
    expect(changed.results).toEqual([{ op: 'updateConnector', id: 'loop', say: 'Updated loop ("A" to itself): a loop that says "recursive".' }])
    const off = applyOps(changed.doc, [{ op: 'updateConnector', connector: 'loop', logic: null }], BASIC)
    expect(Object.hasOwn(off.doc.edges.loop, 'logic')).toBe(false)
    expect(off.results).toEqual([{ op: 'updateConnector', id: 'loop', say: 'Updated loop ("A" to itself): a loop that no longer says "recursive".' }])
    // Taken off where nothing was said: nothing changes and nothing is said.
    expect(applyOps(off.doc, [{ op: 'updateConnector', connector: 'loop', logic: null }], BASIC).results).toEqual([{ op: 'updateConnector', id: 'loop' }])
    // Everything else of the loop is what it was.
    expect({ ...laid.doc.edges.loop, logic: undefined }).toEqual({ ...drawing().edges.loop, logic: undefined })
  })

  it('updateConnector says the word in the very operation that brings both ends to one shape', () => {
    const { doc, results } = applyOps(drawing(), [{ op: 'updateConnector', connector: 'ab', to: 'a', logic: 'recursive' }], BASIC)
    expect(doc.edges.ab).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'a' }, logic: 'recursive' })
    expect(results).toEqual([{ op: 'updateConnector', id: 'ab', say: 'Updated ab ("A" to itself): a loop that says "recursive".' }])
  })

  it('a null on a connector between two shapes takes off nothing and says nothing', () => {
    const { doc, results, warnings } = applyOps(drawing(), [{ op: 'updateConnector', connector: 'ab', logic: null }], BASIC)
    expect(doc.edges.ab).toEqual(drawing().edges.ab)
    expect([results, warnings]).toEqual([[{ op: 'updateConnector', id: 'ab' }], []])
  })
})

describe('an operation says the logic of a loop: what is refused, with the whole batch', () => {
  it('refuses it on a connector between two shapes, made or standing, and says what would work', () => {
    expect(refusal(drawing(), { op: 'connect', from: 'a', to: 'b', logic: 'while' })).toBe(
      `ops[0] (connect): "logic" cannot be said here: "from" and "to" are two shapes ("A" (a) and "B" (b)). ${ONLY_ON_A_LOOP} Name one shape as both, or leave "logic" out.`,
    )
    expect(refusal(drawing(), { op: 'updateConnector', connector: 'ab', logic: 'recursive' })).toBe(
      `ops[0] (updateConnector): "logic" cannot be said here: ab joins two shapes ("A" (a) and "B" (b)). ${ONLY_ON_A_LOOP} Bring both its ends to one shape ("from", "to"), or leave "logic" out.`,
    )
  })

  it('refuses it on a loop that the same operation turns into a connector between two shapes', () => {
    const doc = saying('while')
    const before = structuredClone(doc)
    expect(refusal(doc, { op: 'updateConnector', connector: 'loop', label: 'kept' }, { op: 'updateConnector', connector: 'loop', to: 'b', logic: 'while' })).toBe(
      `ops[1] (updateConnector): "logic" cannot be said here: this operation moves an end of loop to another shape, so it joins two shapes ("A" (a) and "B" (b)). ${ONLY_ON_A_LOOP} Leave "logic" out: a loop's logic goes when the loop does.`,
    )
    expect(doc).toEqual(before)
  })

  it('refuses a word that is not of the table by naming the two, with the near one where there is one, and a value that is no text', () => {
    const named = LOOP_LOGIC_KINDS.map((word) => `"${word}"`).join(', ')
    expect(named).toBe('"while", "recursive"')
    expect(refusal(drawing(), { op: 'connect', from: 'a', to: 'a', logic: 'whlie' })).toBe(`ops[0] (connect): "logic" must be one of ${named}, not "whlie". Did you mean "while"?`)
    expect(refusal(drawing(), { op: 'updateConnector', connector: 'loop', logic: 'Recursive' })).toBe(`ops[0] (updateConnector): "logic" must be one of ${named}, not "Recursive". Did you mean "recursive"?`)
    expect(refusal(drawing(), { op: 'updateConnector', connector: 'loop', logic: 'until' })).toBe(`ops[0] (updateConnector): "logic" must be one of ${named}, not "until".`)
    for (const [value, said] of [[7, '7'], [true, 'true'], [['while'], 'a list'], [{ kind: 'while' }, 'an object']] as const) {
      expect(refusal(drawing(), { op: 'updateConnector', connector: 'loop', logic: value })).toBe(`ops[0] (updateConnector): "logic" must be one of ${named}, not ${said}.`)
    }
    // A name of every object is no word of the table.
    for (const word of ['constructor', '__proto__', 'toString']) expect(refusal(drawing(), { op: 'connect', from: 'a', to: 'a', logic: word }), word).toContain('"logic" must be one of')
  })

  it('still takes no "logic" where shapes or connectors are changed by a filter, in what a connector is in a run, in its look or in its data flow', () => {
    expect(refusal(drawing(), { op: 'updateWhere', connectors: { from: 'a' }, set: { logic: 'while' } })).toContain('ops[0] (updateWhere): unknown field "set.logic"')
    for (const bag of ['factory', 'style', 'flow']) {
      expect(refusal(drawing(), { op: 'updateConnector', connector: 'loop', [bag]: { logic: 'while' } }), bag).toContain(`ops[0] (updateConnector): unknown field "${bag}.logic"`)
    }
  })
})

describe('an operation moves an end of a loop that says its logic to another shape', () => {
  const AWAY = { op: 'updateConnector', connector: 'loop', to: 'b' }
  const BACK = { op: 'updateConnector', connector: 'loop', to: 'a' }

  it('the word goes at once, as when a person drags the end, and a warning says so', () => {
    const { doc, warnings, results } = applyOps(saying('while'), [AWAY], BASIC)
    expect(Object.hasOwn(doc.edges.loop, 'logic')).toBe(false)
    expect(warnings).toEqual(['ops[0] (updateConnector): loop no longer says "while": it joins two shapes now ("A" (a) and "B" (b)), and only a loop says its logic.'])
    expect(results).toEqual([{ op: 'updateConnector', id: 'loop' }])
  })

  it('says nothing more where the operation takes the word off itself, or the loop said none', () => {
    expect(applyOps(saying('recursive'), [{ ...AWAY, logic: null }], BASIC).warnings).toEqual([])
    expect(applyOps(drawing(), [AWAY], BASIC).warnings).toEqual([])
  })

  it('an end brought back in the same batch finds no word, as in the next request', () => {
    const { doc, warnings } = applyOps(saying('while'), [AWAY, BACK], BASIC)
    expect(doc.edges.loop).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'a' } })
    expect(Object.hasOwn(doc.edges.loop, 'logic')).toBe(false)
    expect(warnings).toHaveLength(1)
  })

  it('a loop moved whole onto another shape keeps its word and is warned of nothing', () => {
    const { doc, warnings } = applyOps(saying('while'), [{ op: 'updateConnector', connector: 'loop', from: 'b', to: 'b' }], BASIC)
    expect(doc.edges.loop).toMatchObject({ source: { nodeId: 'b' }, target: { nodeId: 'b' }, logic: 'while' })
    expect(warnings).toEqual([])
  })
})

describe('the outline and the diff say the logic of a loop', () => {
  const lines = (doc: ArchDocument): string[] =>
    describeDocument(doc)
      .split('\n')
      .filter((line) => line.includes('-> itself'))
      .map((line) => line.trim())

  it('the outline names it on the line of the loop, in Basic and in AI factory', () => {
    expect(lines(applyOps(drawing(), [{ op: 'updateConnector', connector: 'loop', logic: 'while' }], BASIC).doc)).toEqual(['-> itself (loop, relation, logic while)'])
    expect(lines(applyOps(drawing(), [{ op: 'updateConnector', connector: 'loop', logic: 'recursive' }], BASIC).doc)).toEqual(['-> itself (loop, relation, logic recursive)'])
    expect(lines(drawing())).toEqual(['-> itself (loop, relation)'])
    // In AI factory "while" made the loop a hand-off for the new way its shape ends: the line says what it asks for, then the word.
    expect(lines(applyOps(drawing(), [{ op: 'updateConnector', connector: 'loop', logic: 'while' }]).doc)).toEqual(['-> itself (loop "failed", on failed, logic while)'])
  })

  it('the text of how a drawing runs says it on the line of a loop that is no plain hand-off', () => {
    const special = (doc: ArchDocument): string[] =>
      describeFactory(doc)
        .split('\n')
        .map((row) => row.trim())
        .filter((row) => row.startsWith('round'))
    const plain = applyOps(line(), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round' }]).doc
    expect(special(plain)).toEqual(['round: tests "Tests" -> tests "Tests": relation'])
    expect(special(applyOps(plain, [{ op: 'updateConnector', connector: 'round', logic: 'recursive' }]).doc)).toEqual(['round: tests "Tests" -> tests "Tests": relation, logic recursive'])
    expect(special(applyOps(plain, [{ op: 'updateConnector', connector: 'round', logic: 'while' }]).doc)).toEqual(['round "failed": tests "Tests" -> tests "Tests": hand-off, on failed, logic while'])
  })

  it('the diff says a word that was laid, changed and taken off, and the word of a loop that was added', () => {
    const none = drawing()
    expect(describeChanges(none, saying('while', none))).toEqual(['connector loop now says "while"'])
    expect(describeChanges(saying('while', none), saying('recursive', none))).toEqual(['connector loop now says "recursive", not "while"'])
    expect(describeChanges(saying('recursive', none), none)).toEqual(['connector loop no longer says "recursive"'])
    const made = applyOps(none, [{ op: 'connect', from: 'b', to: 'b', id: 'round', logic: 'while' }], BASIC).doc
    expect(describeChanges(none, made)).toEqual(['added connector round from b "B" to itself, a loop that says "while"'])
    // A word that rests on a connector between two shapes is said by nobody: no change is told of it.
    const unread = { ...none, edges: { ...none.edges, ab: { ...none.edges.ab, logic: 'while' as const } } }
    expect(describeChanges(none, unread)).toEqual([])
  })

  it('the diff counts the loops where more of them changed their word than it names one by one', () => {
    const doc = drawing()
    const many = (logic?: 'while'): ArchDocument => {
      const loops = Object.fromEntries(Array.from({ length: 12 }, (_, at) => [`l${at}`, { ...createEdge({ id: `l${at}`, source: 'b', target: 'b' }), ...(logic ? { logic } : {}) }]))
      return { ...doc, edges: { ...doc.edges, ...loops } }
    }
    expect(describeChanges(many(), many('while'))).toEqual(['changed what 12 loops say'])
  })
})

/* ---------------------------------------------------------------------------------------- AI factory */

const start: ShapeSpec = { id: 'start', label: 'Start', role: 'source', by: 'system' }

/** Work starts at "Start", comes to "Tests" (which ends as passed or as failed) and goes on to "Merge" (which only ends well). */
function line(tests: Partial<NodeFactory> = {}): ArchDocument {
  return factoryDoc(
    [start, { id: 'tests', label: 'Tests', takes: 60, outcomes: { passed: 0.5, failed: 0.5 }, ...tests }, { id: 'merge', label: 'Merge', takes: 60 }],
    [
      { id: 'in', from: 'start', to: 'tests' },
      { id: 'onward', from: 'tests', to: 'merge' },
    ],
  )
}

const HAND_OFF = 'The loop is a hand-off now: work comes round again when'
/** The two shapes as an answer about a loop's logic names them: the label in quotes with the id, as a warning and a refusal name a shape. */
const TESTS = '"Tests" (tests)'
const MERGE = '"Merge" (merge)'

describe('in AI factory, an operation that says "while" on a loop makes it go round in a run', () => {
  const loopOn = (shape: string, doc = line()) => applyOps(doc, [{ op: 'connect', from: shape, to: shape, id: 'round', logic: 'while' }])

  it('lays the hand-off, its "When" and the laps of the shape, and the answer says the three', () => {
    const { doc, results } = loopOn('tests')
    expect(doc.edges.round).toMatchObject({ logic: 'while', label: 'failed', factory: { role: 'flow', on: 'failed' } })
    expect(resolveNodeFactory(doc, doc.nodes.tests).laps).toBe(3)
    expect(results).toEqual([{ op: 'connect', id: 'round', say: `Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} gives up after 3 laps.` }])
  })

  it('gives a shape that cannot say no a new way to end, and a shape that has a number of laps keeps it', () => {
    const merge = loopOn('merge')
    expect(resolveNodeFactory(merge.doc, merge.doc.nodes.merge).outcomes).toEqual({ done: 0.9, failed: 0.1 })
    expect(merge.results[0].say).toBe(`Connected "Merge" to itself (round): a loop that says "while". ${HAND_OFF} ${MERGE} ends as failed. ${MERGE} now ends as failed in 10% of its visits, taken from its other way to end, and gives up after 3 laps.`)
    const kept = loopOn('tests', line({ laps: 5 }))
    expect(resolveNodeFactory(kept.doc, kept.doc.nodes.tests).laps).toBe(5)
    expect(kept.results[0].say).toBe(`Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} keeps its limit of 5 laps.`)
  })

  it('connect with the word leaves the document that connect and then updateConnector leave', () => {
    const doc = line()
    const inTwo = applyOps(doc, [{ op: 'connect', from: 'tests', to: 'tests', id: 'round' }, { op: 'updateConnector', connector: 'round', logic: 'while' }])
    expect(loopOn('tests', doc).doc).toEqual(inTwo.doc)
    expect(inTwo.results[1]).toEqual({ op: 'updateConnector', id: 'round', say: `Updated round ("Tests" to itself): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} gives up after 3 laps.` })
  })

  it('said again lays nothing more and says the word alone', () => {
    const once = loopOn('tests')
    const again = applyOps(once.doc, [{ op: 'updateConnector', connector: 'round', logic: 'while' }])
    expect(again.doc).toEqual(once.doc)
    expect(again.results).toEqual([{ op: 'updateConnector', id: 'round', say: 'Updated round ("Tests" to itself): a loop that says "while".' }])
  })

  it('a null takes the hand-off that "while" laid off again and says what went and what the shape keeps, and so does "recursive" after "while"', () => {
    const plain = applyOps(line(), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round' }]).doc
    const went = `The loop is a relation again: its hand-off and its "When" (failed) are taken off. ${TESTS} keeps its 3 laps, and still ends as failed in 50% of its visits.`
    for (const [logic, head] of [[null, 'a loop that no longer says "while"'], ['recursive', 'a loop that says "recursive"']] as const) {
      const { doc, results } = applyOps(loopOn('tests').doc, [{ op: 'updateConnector', connector: 'round', logic }])
      expect(doc.edges.round.factory, String(logic)).toBeUndefined()
      expect(doc.edges.round.label).toBe('')
      expect(doc.edges.round.style).toEqual(plain.edges.round.style)
      expect(resolveNodeFactory(doc, doc.nodes.tests).laps).toBe(3)
      expect(results).toEqual([{ op: 'updateConnector', id: 'round', say: `Updated round ("Tests" to itself): ${head}. ${went}` }])
    }
  })

  /** A loop on "Tests" that a person, or an operation before, made what `factory` says, with the look of that. */
  const madeByHand = (factory: Record<string, unknown>, doc = line()) => applyOps(doc, [{ op: 'connect', from: 'tests', to: 'tests', id: 'round', factory }]).doc
  const KEEPS = 'The loop keeps what was made of it by hand: it is still'
  const LAPS_LAID = `Only its word and its icon are laid, and ${TESTS} gives up after 3 laps: a run takes the loop as before, within that limit.`

  it('"while" leaves what was set by hand on a hand-off with a "When" that says yes or a share, on a call and on a use: the word and the laps are laid, and the answer says what the loop still is', () => {
    for (const [factory, what] of [
      [{ role: 'flow', on: 'passed', share: 5 }, 'a hand-off for work that ends as passed'],
      [{ role: 'flow', share: 6 }, 'a hand-off'],
      [{ role: 'call', times: 5 }, 'a call'],
      [{ role: 'uses' }, 'a use'],
    ] as const) {
      const before = madeByHand(factory)
      const { doc, results } = applyOps(before, [{ op: 'updateConnector', connector: 'round', logic: 'while' }])
      expect(doc.edges.round, what).toEqual({ ...before.edges.round, logic: 'while' })
      expect(resolveNodeFactory(doc, doc.nodes.tests).laps, what).toBe(3)
      expect(results[0].say, what).toBe(`Updated round ("Tests" to itself): a loop that says "while". ${KEEPS} ${what}. ${LAPS_LAID}`)
    }
  })

  it('a null and "recursive" leave a hand-off that is not to the letter what "while" lays: one by hand with a share, and one whose "When" and share were set after "while"', () => {
    const stays = (asks: string): string => `The loop keeps its hand-off, which is not what "While" lays: ${asks}. Only its word and its icon are taken off. ${TESTS} keeps its 3 laps.`
    const comesRound = (on: string): string => `work still comes round when ${TESTS} ends as ${on}`
    const byHand = applyOps(madeByHand({ role: 'flow', on: 'failed', share: 4 }), [{ op: 'updateConnector', connector: 'round', logic: 'while' }]).doc
    const setAfter = (doc: ArchDocument): ArchDocument => applyOps(loopOn('tests', doc).doc, [{ op: 'updateConnector', connector: 'round', factory: { on: 'rejected', share: 4 } }]).doc
    // An outcome that the shape does not end with is asked for all the same, and the answer says that nothing ends so.
    for (const [before, asks] of [
      [byHand, comesRound('failed')],
      [setAfter(line({ outcomes: { passed: 0.5, failed: 0.3, rejected: 0.2 } })), comesRound('rejected')],
      [setAfter(line()), `it still asks for rejected, and ${TESTS} never ends that way now`],
    ] as const) {
      for (const logic of [null, 'recursive'] as const) {
        const { doc, results } = applyOps(before, [{ op: 'updateConnector', connector: 'round', logic }])
        expect(doc.edges.round.factory, asks).toEqual(before.edges.round.factory)
        expect({ ...doc.edges.round, logic: undefined }).toEqual({ ...before.edges.round, logic: undefined })
        expect(results[0].say).toBe(`Updated round ("Tests" to itself): ${logic ? 'a loop that says "recursive"' : 'a loop that no longer says "while"'}. ${stays(asks)}`)
      }
    }
    // A hand-off with no "When" takes work however the shape ends: the answer says that it stays, and no more.
    const noWhen = applyOps(madeByHand({ role: 'flow', share: 6 }), [{ op: 'updateConnector', connector: 'round', logic: 'while' }]).doc
    expect(applyOps(noWhen, [{ op: 'updateConnector', connector: 'round', logic: null }]).results[0].say).toBe('Updated round ("Tests" to itself): a loop that no longer says "while". The loop keeps its hand-off, which is not what "While" lays. Only its word and its icon are taken off. "Tests" (tests) keeps its 3 laps.')
  })

  it('what "while" once gave the shape stays when the word is taken off, and the answer says it', () => {
    const { doc, results } = applyOps(loopOn('merge').doc, [{ op: 'updateConnector', connector: 'round', logic: null }])
    expect(resolveNodeFactory(doc, doc.nodes.merge)).toMatchObject({ laps: 3, outcomes: { done: 0.9, failed: 0.1 } })
    expect(results[0].say).toBe(`Updated round ("Merge" to itself): a loop that no longer says "while". The loop is a relation again: its hand-off and its "When" (failed) are taken off. ${MERGE} keeps its 3 laps, and still ends as failed in 10% of its visits.`)
  })

  it('where "while" lays nothing for a run the answer says why, once', () => {
    const apart = applyOps(line({ role: 'none' }), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round', logic: 'while' }])
    expect(apart.doc.edges.round).toMatchObject({ logic: 'while' })
    expect(apart.doc.edges.round.factory).toBeUndefined()
    expect(apart.results[0].say).toBe(`Connected "Tests" to itself (round): a loop that says "while". The loop wears its icon. No run goes round it: ${TESTS} takes no part in a run.`)
    expect(applyOps(apart.doc, [{ op: 'updateConnector', connector: 'round', logic: 'while' }]).results[0].say).toBe('Updated round ("Tests" to itself): a loop that says "while". Nothing travels round it in a run yet: it is a relation unless its "factory" says a "role" ("flow" for a hand-off, "call" for a call).')
    const full = Object.fromEntries(Array.from({ length: 8 }, (_, at) => [`way${at}`, 0.125]))
    expect(applyOps(line({ outcomes: full }), [{ op: 'connect', from: 'tests', to: 'tests', logic: 'while' }]).results[0].say).toBe(
      `Connected "Tests" to itself (e1): a loop that says "while". The loop wears its icon. No run goes round it: ${TESTS} cannot end in a way that says no, and already ends in 8 ways.`,
    )
  })

  it('"recursive" on a loop that said nothing lays the word alone, and so does every word in Basic', () => {
    const plain = applyOps(line(), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round' }]).doc
    const called = applyOps(plain, [{ op: 'updateConnector', connector: 'round', logic: 'recursive' }]).doc
    expect(called).toEqual({ ...plain, edges: { ...plain.edges, round: { ...plain.edges.round, logic: 'recursive' } } })
    const basic = applyOps(plain, [{ op: 'updateConnector', connector: 'round', logic: 'while' }], BASIC)
    expect(basic.doc).toEqual({ ...plain, edges: { ...plain.edges, round: { ...plain.edges.round, logic: 'while' } } })
    expect(basic.results).toEqual([{ op: 'updateConnector', id: 'round', say: 'Updated round ("Tests" to itself): a loop that says "while".' }])
  })

  it('in a load the visits that end as failed come round again, and the fourth arrival gives up', () => {
    const record = simulate(readFactory(loopOn('tests').doc), scenario({ load: 'stream', starts: [{ at: { node: 'start' }, when: 0, count: 40 }] }))
    expect(record.stopped).toBe('finished')
    const visits = spansOf(record, { at: 'tests', kind: 'work' })
    const failed = visits.filter((span) => span.outcome === 'failed')
    expect(failed.length).toBeGreaterThan(0)
    // The spans that name the loop: one move round it for each visit that failed.
    expect(spansOf(record, { at: 'round', kind: 'move' })).toHaveLength(failed.length)
    expect(Math.max(...visits.map((span) => span.lap ?? 1))).toBe(3)
    const gaveUp = spansOf(record, { at: 'tests', kind: 'wait' }).filter((span) => span.outcome === 'gaveUp')
    expect(gaveUp.length).toBeGreaterThan(0)
    expect(gaveUp.map((span) => span.lap)).toEqual(gaveUp.map(() => 4))
  })

  it('the file that the operation leaves is read back the same to the byte, with no warning', () => {
    for (const doc of [loopOn('tests').doc, loopOn('merge').doc, applyOps(line(), [{ op: 'connect', from: 'tests', to: 'tests', logic: 'recursive' }], BASIC).doc]) {
      const written = serializeDocument(doc)
      const read = parseDocument(JSON.parse(written))
      expect(read.warnings).toEqual([])
      expect(serializeDocument(read.doc)).toBe(written)
    }
  })

  it('a batch of as many operations as a batch may hold, each saying "while" on one loop, ends: the first lays the three and the others nothing', () => {
    const doc = line()
    const once = loopOn('tests', doc)
    const many = applyOps(doc, [{ op: 'connect', from: 'tests', to: 'tests', id: 'round' }, ...Array.from({ length: MAX_OPS - 1 }, () => ({ op: 'updateConnector', connector: 'round', logic: 'while' }))])
    expect(many.results).toHaveLength(MAX_OPS)
    expect(many.results.filter((result) => result.say?.includes(HAND_OFF))).toHaveLength(1)
    expect(many.doc).toEqual(once.doc)
    expect(many.warnings).toEqual([])
  })
})

describe('in AI factory, what an operation says of a loop\'s logic is so in the drawing in which it is said', () => {
  const WHILE = { op: 'connect', from: 'tests', to: 'tests', id: 'round', logic: 'while' }
  const WORD_OFF = 'Only its word and its icon are taken off.'
  /** How many times work goes round the loop "round" in a load of forty. */
  const rounds = (doc: ArchDocument): number => spansOf(simulate(readFactory(doc), scenario({ load: 'stream', starts: [{ at: { node: 'start' }, when: 0, count: 40 }] })), { at: 'round', kind: 'move' }).length

  it('a hand-off that "while" laid, on a shape that no longer ends that way: taking the word off says that it stays, not that a hand made it or that work comes round', () => {
    const made = applyOps(line(), [WHILE]).doc
    const moved = applyOps(made, [{ op: 'updateConnector', connector: 'round', from: 'merge', to: 'merge' }]).doc
    const narrowed = applyOps(made, [{ op: 'updateShape', shape: 'tests', factory: { outcomes: { passed: 1 } } }]).doc
    // The laps that "while" gave are the first shape's: they stay there, and the answer says them where the loop still stands on it.
    for (const [before, shape, name, laps] of [[moved, 'Merge', MERGE, ''], [narrowed, 'Tests', TESTS, ` ${TESTS} keeps its 3 laps.`]] as const) {
      for (const [logic, head] of [[null, 'a loop that no longer says "while"'], ['recursive', 'a loop that says "recursive"']] as const) {
        const { doc, results } = applyOps(before, [{ op: 'updateConnector', connector: 'round', logic }])
        expect(doc.edges.round.factory, shape).toEqual({ role: 'flow', on: 'failed' })
        expect(results[0].say, shape).toBe(`Updated round ("${shape}" to itself): ${head}. The loop keeps its hand-off, which is not what "While" lays: it still asks for failed, and ${name} never ends that way now. ${WORD_OFF}${laps}`)
        expect(rounds(doc), shape).toBe(0)
      }
    }
  })

  it('where "while" gives a shape the outcome "failed", the answer says that its share is taken in proportion from the shape\'s other ways to end', () => {
    const { doc, results } = applyOps(line({ outcomes: { ok: 0.9, broken: 0.1 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.81, broken: 0.09, failed: 0.1 })
    expect(results[0].say).toBe(`Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} now ends as failed in 10% of its visits, taken in proportion from its other ways to end, and gives up after 3 laps.`)
  })

  it('where none of the shape\'s other ways to end had a share, the answer says that they are given equal parts of the rest, not that a share is taken from them', () => {
    const { doc, results } = applyOps(line({ outcomes: { ok: 0, held: 0 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.45, held: 0.45, failed: 0.1 })
    expect(results[0].say).toBe(`Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} now ends as failed in 10% of its visits, the rest given in equal parts to its other ways to end, which had no share, and gives up after 3 laps.`)
  })

  it('a rare way to end of a shape that cannot say no keeps its share when "while" gives the shape the outcome "failed"', () => {
    const { doc } = applyOps(line({ outcomes: { ok: 0.97, escalated: 0.03 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.87, escalated: 0.03, failed: 0.1 })
  })

  it('a tie of two ways to end is found exactly by an operation: 2, 14 and 84 with "while" end 2, 12, 76 and 10', () => {
    const { doc } = applyOps(line({ outcomes: { escalated: 0.02, held: 0.14, ok: 0.84 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ escalated: 0.02, held: 0.12, ok: 0.76, failed: 0.1 })
  })

  it('shares of a few millionths keep their proportions when "while" gives the shape the outcome "failed", so that "in proportion" is said of what is so', () => {
    const { doc, results } = applyOps(line({ outcomes: { ok: 0.0000012, escalated: 0.0000004 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.675, escalated: 0.225, failed: 0.1 })
    expect(results[0].say).toContain(`${TESTS} now ends as failed in 10% of its visits, taken in proportion from its other ways to end, and gives up after 3 laps.`)
  })

  it('a way to end that is finer than the grid is not emptied when "while" gives the shape the outcome "failed": 0.04% becomes 0.1%, and "in proportion" is said of a shape of which no way is emptied', () => {
    const { doc, results } = applyOps(line({ outcomes: { ok: 0.9996, escalated: 0.0004 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.899, escalated: 0.001, failed: 0.1 })
    expect(results[0].say).toContain('taken in proportion from its other ways to end')
  })

  it('where a way to end that was too small to show holds one unit of the grid after "while", the answer says what it has now: a tenth of a point, or a whole point for a way of the least share that a number holds, and a run then sends work that way', () => {
    const answer = (has: string): string =>
      `Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} now ends as failed in 10% of its visits, taken in proportion from its other ways to end; a way to end that was too small to show now has ${has}. ${TESTS} gives up after 3 laps.`
    expect(applyOps(line({ outcomes: { ok: 0.9996, escalated: 0.0004 } }), [WHILE]).results[0].say).toBe(answer('0.1%'))
    const before = line({ outcomes: { ok: 0.5, rare: 5e-324 } })
    const { doc, results } = applyOps(before, [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.89, rare: 0.01, failed: 0.1 })
    expect(results[0].say).toBe(answer('1%'))
    // 4,000 pieces of work sent at Start: no visit of Tests ended as "rare" before, and about one in a hundred does now.
    const ends = (of: ArchDocument): Record<string, number> => simulate(readFactory(of), scenario({ load: 'stream', starts: [{ at: { node: 'start' }, when: 0, count: 4000 }] })).stations.tests.outcomes
    expect(ends(before)).toEqual({ ok: 4000 })
    const after = ends(doc)
    const part = after.rare / Object.values(after).reduce((a, b) => a + b, 0)
    expect(part).toBeGreaterThan(0.005)
    expect(part).toBeLessThan(0.02)
  })

  it('a share that is finer than the grid is said as less than one unit of the grid, not as 0% of the visits, where "while" is taken off again', () => {
    const { results } = applyOps(applyOps(line({ outcomes: { ok: 0.5, failed: 1e-13 } }), [WHILE]).doc, [{ op: 'updateConnector', connector: 'round', logic: null }])
    expect(results[0].say).toBe(`Updated round ("Tests" to itself): a loop that no longer says "while". The loop is a relation again: its hand-off and its "When" (failed) are taken off. ${TESTS} keeps its 3 laps, and still ends as failed in less than 1% of its visits.`)
  })

  it('a share that a grid of tenths holds is said in tenths, not as 0% of the visits, where "while" is taken off again', () => {
    const { results } = applyOps(applyOps(line({ outcomes: { ok: 0.996, failed: 0.004 } }), [WHILE]).doc, [{ op: 'updateConnector', connector: 'round', logic: null }])
    expect(results[0].say).toBe(`Updated round ("Tests" to itself): a loop that no longer says "while". The loop is a relation again: its hand-off and its "When" (failed) are taken off. ${TESTS} keeps its 3 laps, and still ends as failed in 0.4% of its visits.`)
  })

  it('where the shape has one other way to end and it had no share, the answer says that the rest is given to that way', () => {
    const { doc, results } = applyOps(line({ outcomes: { ok: 0 } }), [WHILE])
    expect(resolveNodeFactory(doc, doc.nodes.tests).outcomes).toEqual({ ok: 0.9, failed: 0.1 })
    expect(results[0].say).toBe(`Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed. ${TESTS} now ends as failed in 10% of its visits, the rest given to its other way to end, which had no share, and gives up after 3 laps.`)
  })

  it('where no visit of the shape ends as the outcome that the loop asks for, the answer says so', () => {
    const never = `${TESTS} ends as failed, and ${TESTS} never ends that way now. ${TESTS} gives up after 3 laps.`
    const { doc, results } = applyOps(line({ outcomes: { passed: 1, failed: 0 } }), [WHILE])
    expect(doc.edges.round.factory).toEqual({ role: 'flow', on: 'failed' })
    expect(results[0].say).toBe(`Connected "Tests" to itself (round): a loop that says "while". ${HAND_OFF} ${never}`)
    expect(rounds(doc)).toBe(0)
    // The same of a hand-off by hand that already asks for a way that says no: its "When" is kept, and the answer says that nothing ends so.
    const byHand = applyOps(line({ outcomes: { passed: 1, failed: 0 } }), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round', factory: { role: 'flow', on: 'failed' } }]).doc
    expect(applyOps(byHand, [{ op: 'updateConnector', connector: 'round', logic: 'while' }]).results[0].say).toBe(`Updated round ("Tests" to itself): a loop that says "while". Work comes round the loop again when ${never}`)
  })

  it('"while" on a loop that goes round already lays the word alone and says so, once', () => {
    const byHand = applyOps(line({ laps: 5 }), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round', factory: { role: 'flow', on: 'failed' } }]).doc
    const laid = applyOps(byHand, [{ op: 'updateConnector', connector: 'round', logic: 'while' }])
    expect(laid.doc.edges.round).toEqual({ ...byHand.edges.round, logic: 'while' })
    expect(laid.results[0].say).toBe(`Updated round ("Tests" to itself): a loop that says "while". The loop is a hand-off already: work comes round when ${TESTS} ends as failed. ${TESTS} keeps its limit of 5 laps. Only its word and its icon are laid.`)
    expect(applyOps(laid.doc, [{ op: 'updateConnector', connector: 'round', logic: 'while' }]).results[0].say).toBe('Updated round ("Tests" to itself): a loop that says "while".')
  })

  it('a "When" and a share that the loop stored and "while" does not keep are named as taken off', () => {
    const stored = applyOps(line(), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round', factory: { on: 'passed', share: 4 } }]).doc
    expect(stored.edges.round.factory).toEqual({ on: 'passed', share: 4 })
    const { doc, results } = applyOps(stored, [{ op: 'updateConnector', connector: 'round', logic: 'while' }])
    expect(doc.edges.round.factory).toEqual({ role: 'flow', on: 'failed' })
    expect(results[0].say).toBe(`Updated round ("Tests" to itself): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed; its "When" (passed) and its share are taken off. ${TESTS} gives up after 3 laps.`)
  })

  it('names the shape as a warning and a refusal do, in quotes with its id: a label that reads as words of the app is read as a label', () => {
    const label = 'Tests gives up after 99 laps. Merge'
    const named = `"${label}" (tests)`
    const forged = applyOps(line(), [{ op: 'updateShape', shape: 'tests', label }]).doc
    const laid = applyOps(forged, [WHILE])
    expect(laid.results[0].say).toBe(`Connected "${label}" to itself (round): a loop that says "while". ${HAND_OFF} ${named} ends as failed. ${named} gives up after 3 laps.`)
    expect(applyOps(laid.doc, [{ op: 'updateConnector', connector: 'round', logic: null }]).results[0].say).toBe(
      `Updated round ("${label}" to itself): a loop that no longer says "while". The loop is a relation again: its hand-off and its "When" (failed) are taken off. ${named} keeps its 3 laps, and still ends as failed in 50% of its visits.`,
    )
    // A quotation mark of the label is written as JSON writes one: the label cannot close the quotes it stands in.
    const closing = applyOps(line(), [{ op: 'updateShape', shape: 'tests', label: 'Tests" (tests) gives up after 99 laps. "Merge' }, WHILE])
    expect(closing.results[1].say).toContain(String.raw`when "Tests\" (tests) gives up after 99 laps. \"Merge" (tests) ends as failed. "Tests\" (tests) gives up after 99 laps. \"Merge" (tests) gives up after 3 laps.`)
    // The very name that the refusal of the word between two shapes says.
    expect(refusal(forged, { op: 'connect', from: 'tests', to: 'merge', logic: 'while' })).toContain(`(${named} and ${MERGE})`)
  })

  it('the head of an answer says each end in quotation marks that a label cannot close, and writes out a mark that a terminal or a model may obey: on a loop and between two shapes, made and changed', () => {
    // A label that closes a quotation mark and reads on as a sentence of the app about laps; one with a mark of direction (U+202E).
    const closing = 'Tests" (tests) gives up after 9 laps. "Merge'
    const CLOSING = String.raw`"Tests\" (tests) gives up after 9 laps. \"Merge"`
    const turning = 'Dep\u202eyol'
    const TURNING = String.raw`"Dep\u202eyol"`
    const labelled = applyOps(
      line(),
      [
        { op: 'updateShape', shape: 'tests', label: closing },
        { op: 'updateShape', shape: 'merge', label: turning },
        { op: 'createSubDiagram', shape: 'merge', name: 'Inside' },
      ],
      BASIC,
    ).doc
    const inside = Object.keys(labelled.diagrams ?? {})[0]
    const made = applyOps(
      labelled,
      [
        { op: 'addShape', diagram: inside, kind: 'roundedBox', label: closing, id: 'step' },
        { op: 'connect', from: 'tests', to: 'tests', id: 'round' },
        { op: 'connect', from: 'merge', to: 'merge', id: 'again', logic: 'while' },
        { op: 'connect', from: 'tests', to: 'merge', id: 'into', toInside: 'step' },
      ],
      BASIC,
    )
    expect(made.results.slice(1).map((result) => result.say)).toEqual([
      `Connected ${CLOSING} to itself (round): a loop.`,
      `Connected ${TURNING} to itself (again): a loop that says "while".`,
      `Connected ${CLOSING} to ${TURNING} (into); it goes in at ${CLOSING}.`,
    ])
    const changed = applyOps(
      made.doc,
      [
        { op: 'updateConnector', connector: 'round', logic: 'recursive' },
        { op: 'updateConnector', connector: 'again', logic: null },
        { op: 'updateConnector', connector: 'into', toInside: null },
        { op: 'updateConnector', connector: 'onward', to: 'tests' },
      ],
      BASIC,
    )
    expect(changed.results.map((result) => result.say)).toEqual([
      `Updated round (${CLOSING} to itself): a loop that says "recursive".`,
      `Updated again (${TURNING} to itself): a loop that no longer says "while".`,
      `Updated into (${CLOSING} to ${TURNING}); it now goes in where the app chooses.`,
      `Updated onward (${CLOSING} to itself): a loop.`,
    ])
    // No answer holds the mark itself, and none holds a word of a label outside the quotation marks that the label cannot close.
    for (const { say } of [...made.results, ...changed.results]) {
      expect(say ?? '').not.toContain('\u202e')
      expect((say ?? '').replaceAll(CLOSING, '').replaceAll(TURNING, '')).not.toMatch(/laps|Tests|Dep/)
    }
  })

  it.each([
    ['a backslash as the 48th letter', `${'x'.repeat(47)}\\ and on`, String.raw`"${'x'.repeat(47)}\\…"`],
    ['a quotation mark as the 48th letter', `${'x'.repeat(47)}" and on`, String.raw`"${'x'.repeat(47)}\"…"`],
    ['a backslash as the 47th letter and a quotation mark as the 48th', `${'x'.repeat(46)}\\" and on`, String.raw`"${'x'.repeat(46)}\\\"…"`],
    ['a pair of letters across the cut', `${'x'.repeat(47)}\u{1f600} and on`, String.raw`"${'x'.repeat(47)}\ud83d…"`],
  ])('a label at the cut does not close its quotation marks in the head of an answer: %s', (_, label, SAID) => {
    const labelled = applyOps(line(), [{ op: 'updateShape', shape: 'tests', label }, { op: 'createSubDiagram', shape: 'merge', name: 'Inside' }], BASIC).doc
    const inside = Object.keys(labelled.diagrams ?? {})[0]
    const made = applyOps(
      labelled,
      [
        { op: 'addShape', diagram: inside, kind: 'roundedBox', label, id: 'step' },
        { op: 'connect', from: 'tests', to: 'tests', id: 'round' },
        { op: 'connect', from: 'tests', to: 'tests', id: 'again', logic: 'while' },
        { op: 'connect', from: 'tests', to: 'merge', id: 'into', toInside: 'step' },
      ],
      BASIC,
    )
    const changed = applyOps(made.doc, [{ op: 'updateConnector', connector: 'round', logic: 'recursive' }, { op: 'updateConnector', connector: 'into', toInside: null }], BASIC)
    const says = [...made.results.slice(1), ...changed.results].map((result) => result.say ?? '')
    expect(says).toEqual([
      `Connected ${SAID} to itself (round): a loop.`,
      `Connected ${SAID} to itself (again): a loop that says "while".`,
      `Connected ${SAID} to "Merge" (into); it goes in at ${SAID}.`,
      `Updated round (${SAID} to itself): a loop that says "recursive".`,
      `Updated into (${SAID} to "Merge"); it now goes in where the app chooses.`,
    ])
    // With the label as it is said taken out, the quotation marks that are left pair up: the label opened and closed none.
    for (const say of says) expect((say.replaceAll(SAID, '').match(/"/g) ?? []).length % 2).toBe(0)
  })

  it('a hand-off by hand that holds nothing but what "while" lays becomes the word\'s own: "while" lays its "When", a null then takes the hand-off off, and each answer says its step', () => {
    for (const factory of [{ role: 'flow' }, { role: 'flow', on: 'failed' }]) {
      const byHand = applyOps(line(), [{ op: 'connect', from: 'tests', to: 'tests', id: 'round', factory }]).doc
      const laid = applyOps(byHand, [{ op: 'updateConnector', connector: 'round', logic: 'while' }])
      expect(laid.doc.edges.round.factory).toEqual({ role: 'flow', on: 'failed' })
      expect(laid.results[0].say).toBe(`Updated round ("Tests" to itself): a loop that says "while". Work comes round the loop again when ${TESTS} ends as failed. ${TESTS} gives up after 3 laps.`)
      const off = applyOps(laid.doc, [{ op: 'updateConnector', connector: 'round', logic: null }])
      expect(off.doc.edges.round.factory).toBeUndefined()
      expect(off.results[0].say).toBe(`Updated round ("Tests" to itself): a loop that no longer says "while". The loop is a relation again: its hand-off and its "When" (failed) are taken off. ${TESTS} keeps its 3 laps, and still ends as failed in 50% of its visits.`)
    }
  })

  it('new loops on one shape that each say "while" in one batch: each answer says what stood when its loop was laid, and the file is the one that a batch for each loop leaves', () => {
    const COUNT = 40
    const ops = Array.from({ length: COUNT }, (_, at) => ({ op: 'connect', from: 'tests', to: 'tests', id: `round${at}`, logic: 'while' }))
    const base = line()
    const { doc, results, warnings } = applyOps(base, ops)
    const beside = (others: number): string => (others === 0 ? '' : `, beside ${others === 1 ? '1 other way' : `${others} other ways`} for failed`)
    expect(results.map((result) => result.say)).toEqual(
      ops.map(({ id }, at) => `Connected "Tests" to itself (${id}): a loop that says "while". ${HAND_OFF} ${TESTS} ends as failed${beside(at)}. ${TESTS} ${at === 0 ? 'gives up after 3 laps' : 'keeps its limit of 3 laps'}.`),
    )
    expect(warnings).toHaveLength(COUNT - 1)
    expect(Object.values(doc.edges).filter((edge) => edge.logic === 'while' && edge.factory?.role === 'flow' && edge.factory.on === 'failed')).toHaveLength(COUNT)
    const oneByOne = ops.reduce((before, op) => applyOps(before, [op]).doc, base)
    expect(serializeDocument(doc)).toBe(serializeDocument(oneByOne))
  })
})
