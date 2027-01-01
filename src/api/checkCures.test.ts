import { describe, expect, it } from 'vitest'
import { bakeryStack } from '../model/testing/bakeryStack'
import type { ArchDocument } from '../model/types'
import { readCheckAsked } from './asked'
import { checkDocument } from './check'
import { checkSteps } from './checkBound'
import { CHECK_CURES_STEPS_AT_MOST, checkAnswer, fixableSaid, fixFor, operationWritten } from './checkCures'
import { planCures } from './cures'
import { FIXING_STEPS_AT_MOST } from './fixOperation'
import { applyOps, createFromOps } from './ops'
import { depot } from './testing/depotDrawings'

/** The check as every door answers it: what it says of a cure at each finding, and of all of them together. */

type Raw = Record<string, unknown>

const box = (id: string, x: number, z: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z }, size: { width: 120, depth: 80 }, ...more })
const join = (id: string, from: string, to: string, more: Raw = {}): Raw => ({ op: 'connect', id, from, to, ...more })
const made = (...ops: Raw[]): ArchDocument => createFromOps('Bakery', ops).doc
/** Mill, oven and shop in one row, and a straight connector from the first to the last that runs through the oven. */
const row = (of = '', more: Raw = {}): Raw[] => [box(`mill${of}`, 0, 0, more), box(`oven${of}`, 220, 0, more), box(`shop${of}`, 440, 0, more), join(`flour${of}`, `mill${of}`, `shop${of}`, { routing: 'straight', ...more })]
const inside = (): ArchDocument => made(...row(), { op: 'createSubDiagram', shape: 'mill' }, ...row('1', { diagram: 'g1' }))

/** Two connectors whose sides are held so that they go round their own ends, and one laid by hand where the app would lead the first straight. */
const roundTwice = (laid = true): ArchDocument =>
  made(
    ...['a', 'b'].flatMap((row, at) => [box(`mill${row}`, 0, at * 600), box(`shop${row}`, 600, at * 600), join(`flour${row}`, `mill${row}`, `shop${row}`, { fromSide: 'w', toSide: 'e' })]),
    ...(laid ? [box('oven', 200, -300), box('bin', 400, 300), join('bread', 'oven', 'bin', { fromSide: 's', toSide: 'n', waypoints: [{ x: 200, z: 0 }, { x: 400, z: 0 }] })] : []),
  )

describe('the operation that straightens a connector which goes round its own end', () => {
  const loops = (doc: ArchDocument): string[] => checkAnswer(doc, { cures: false }).findings.filter(({ kind }) => kind === 'loop').map(({ message }) => message)
  const freed = (connector: string): string => `Let the app choose its sides: { "op": "updateConnector", "connector": "${connector}", "fromSide": "auto", "toSide": "auto" }`

  it('is said where the loop goes and nothing else comes', () => {
    expect(loops(roundTwice(false)).map((said) => said.slice(said.indexOf('Let the app')))).toEqual([freed('floura'), freed('flourb')])
  })

  it('is left out where something else comes of it, and the sentence says what to do', () => {
    const doc = roundTwice()
    const [first, second, ...others] = loops(doc)
    expect(others).toEqual([])
    expect(first).toMatch(/ goes round its own end: .* between the two shapes\. Straightened it brings something else to fix\. Give it other sides \("fromSide" \/ "toSide"\) or "waypoints", or move a shape\.$/)
    expect(second.endsWith(freed('flourb'))).toBe(true)
    // What was tried: the loop goes, and two connectors then lie on one line.
    const sent = applyOps(doc, [{ op: 'updateConnector', connector: 'floura', fromSide: 'auto', toSide: 'auto' }]).doc
    expect(checkDocument(sent).map(({ kind }) => kind).sort()).toEqual(['loop', 'shared'])
  })

  it('is the one that the plan found where that is known', () => {
    const answer = checkAnswer(roundTwice())
    const [first] = answer.findings.filter(({ kind }) => kind === 'loop')
    expect(first.cures).toHaveLength(1)
    expect(first.message.endsWith(`. Send ${operationWritten(first.cures![0].operations[0])}: it straightens the connector, and nothing else comes of it.`)).toBe(true)
  })
})

describe('a label on a shape that a place along its line takes off it', () => {
  /** A connector down to a shop whose words just reach the edge of a stall beside its line, and have room further along. */
  const stalled = (): ArchDocument => made(box('oven', 0, 0), box('shop', 0, 800), box('stall', 76, 400), join('bread', 'oven', 'shop', { label: 'bread', routing: 'straight' }))

  it('has one word on it: the finding gives the place that was tried, and no note names the label again', () => {
    for (const asked of [{ cures: false }, {}]) {
      const { findings, notes = [] } = checkAnswer(stalled(), asked)
      expect(findings.map(({ kind }) => kind)).toEqual(['label'])
      const said = /^The label "bread" of connector bread lies on "stall" \(stall\)\. Send (\{.*\}): its label then stands clear\.$/.exec(findings[0].message)
      expect(said).not.toBeNull()
      expect(notes.filter(({ connectors = [] }) => connectors.includes('bread'))).toEqual([])
      expect(checkDocument(applyOps(stalled(), [JSON.parse(said![1])]).doc)).toEqual([])
    }
  })
})

describe('the check with its cures', () => {
  it('gives each finding what cures it, in words and as the operation, and all of them in the order to send', () => {
    const doc = inside()
    const answer = checkAnswer(doc)
    expect(answer.findings.map(({ kind, diagram, why }) => [kind, diagram, why])).toEqual([['through', undefined, undefined], ['through', 'g1', undefined]])
    for (const { cures = [], connectors, diagram } of answer.findings) {
      expect(cures).toEqual([{ say: expect.stringMatching(/^It bends at -?\d+,-?\d+( and -?\d+,-?\d+)*\.$/), sure: true, operations: [expect.objectContaining({ op: 'updateConnector', connector: connectors[0], ...(diagram && { diagram }) })] }])
    }
    expect(answer.fixable).toBe(2)
    expect(answer).not.toHaveProperty('fixableAtLeast')
    expect(answer.operations).toEqual(answer.findings.flatMap(({ cures = [] }) => cures.flatMap(({ operations }) => operations)))
    expect(checkDocument(applyOps(doc, answer.operations ?? []).doc)).toEqual([])
  })

  it('does what the operation fix does', () => {
    const doc = depot(2, { placed: 'roomy' })
    const { operations = [], fixable } = checkAnswer(doc)
    const fixed = applyOps(doc, [{ op: 'fix', everywhere: true }])
    expect(fixable).toBe(fixed.results[0].fixed)
    expect(fixable).toBeGreaterThan(3)
    // A fix slides labels apart as well that read as one: those are no finding, and the operations of the findings leave them.
    const places = (all: ArchDocument['edges']) => Object.values(all).map(({ labelAlong: _place, ...edge }) => edge)
    expect(places(applyOps(doc, operations).doc.edges)).toEqual(places(fixed.doc.edges))
    expect(applyOps(doc, [...operations, { op: 'fix', everywhere: true }]).doc.edges).toEqual(fixed.doc.edges)
  })

  it('ends the sentence of a label on a shape with the operation that slides it clear', () => {
    // The middle of the line lies on the shop; there is room near its ends.
    const across = (more: Raw = {}): Raw[] => [box('mill', 0, 0, more), box('oven', 900, 0, more), box('shop', 450, 45, { size: { width: 120, depth: 60 }, ...more }), join('flour', 'mill', 'oven', { label: 'rye flour', style: { fontSize: 30 }, ...more })]
    const doc = made(...across(), { op: 'createSubDiagram', shape: 'mill' }, ...across({ diagram: 'g1' }))
    const { findings, operations = [] } = checkAnswer(doc)
    expect(findings.map(({ kind }) => kind)).toEqual(['label', 'label'])
    for (const { message, cures = [] } of findings) {
      const [operation] = cures[0].operations
      expect(operation).toMatchObject({ op: 'updateConnector', labelAlong: expect.any(Number) })
      expect(message).toMatch(/ lies on "shop" .*\. Send \{ "op": "updateConnector", .* \}: its label then stands clear\.$/)
      expect(message).not.toContain('make room')
      expect(JSON.parse(/\{.*\}/.exec(message)![0])).toEqual(operation)
    }
    expect(checkDocument(applyOps(doc, operations).doc)).toEqual([])
  })

  it('says why a finding stays, where the operation leaves it', () => {
    const { findings, fixable, operations } = checkAnswer(made(box('oven', 0, 0), box('shop', 40, 0)))
    expect(findings).toMatchObject([{ kind: 'overlap', why: 'shape' }])
    expect(findings[0]).not.toHaveProperty('cures')
    expect([fixable, operations]).toEqual([0, []])
  })

  it('plans for the one diagram that was asked for', () => {
    const { findings, operations } = checkAnswer(inside(), { diagram: 'g1' })
    expect(findings).toHaveLength(1)
    expect(operations).toMatchObject([{ diagram: 'g1', connector: 'flour1' }])
    expect(checkAnswer(inside(), { diagram: 'main' }).operations).toMatchObject([{ connector: 'flour' }])
  })

  it('says nothing of cures where nothing was found, where none were asked for, and where the check itself stopped', () => {
    for (const answer of [checkAnswer(made(box('oven', 0, 0))), checkAnswer(inside(), { cures: false }), checkAnswer(inside(), {}, checkSteps(1))]) {
      for (const field of ['fixable', 'fixableAtLeast', 'operations']) expect(answer).not.toHaveProperty(field)
      for (const finding of answer.findings) expect(Object.keys(finding).filter((field) => field === 'cures' || field === 'why')).toEqual([])
    }
  })

  it('says that there may be more where the plan came to its bound, and what it has is good', () => {
    const doc = depot(1, { placed: 'tight' })
    const { findings, fixable = 0, fixableAtLeast, operations = [] } = checkAnswer(doc)
    expect(fixableAtLeast).toBe(true)
    expect(fixable).toBeGreaterThan(0)
    expect(findings.some(({ why }) => why === 'bound')).toBe(true)
    expect(checkDocument(applyOps(doc, operations).doc)).toHaveLength(findings.length - fixable)
    expect(CHECK_CURES_STEPS_AT_MOST).toBeLessThan(FIXING_STEPS_AT_MOST)
  })

  it('offers the layers laid apart first where a finding comes from them, and a way of its own after it', () => {
    const doc = bakeryStack(false)
    for (const shape of Object.values(doc.nodes)) shape.position = { x: (Number(shape.id.at(-1)) - 1) * 300, z: 0 }
    const { findings, fixable } = checkAnswer(doc)
    const apart = { say: 'The layers lie apart in the flat view, and nothing moves.', sure: false, operations: [{ op: 'setSettings', layersApart: true }] }
    expect(findings.length).toBeGreaterThan(12)
    for (const { cures = [] } of findings) expect(cures[0]).toEqual(apart)
    expect(fixable).toBe(findings.filter(({ cures = [] }) => cures.some(({ sure }) => sure)).length)
  })

  it('makes no plan for a drawing whose check alone takes as much as a plan may', () => {
    const doc = depot(4, { placed: 'tight', times: 5 })
    const steps = checkSteps()
    const { findings, fixable, fixableAtLeast, operations } = checkAnswer(doc, {}, steps)
    expect(steps.taken).toBeGreaterThan(CHECK_CURES_STEPS_AT_MOST)
    expect([fixable, fixableAtLeast, operations]).toEqual([0, true, []])
    expect(new Set(findings.map(({ why }) => why))).toEqual(new Set(['bound']))
  })
})

describe('what a check says of its cures', () => {
  it('counts what can be fixed', () => {
    expect(fixableSaid({ fixable: 5 }, 6)).toBe('5 of the 6 things to look at can be fixed with no shape moved')
    expect(fixableSaid({ fixable: 5, fixableAtLeast: true }, 6)).toBe('At least 5 of the 6 things to look at can be fixed with no shape moved')
    expect(fixableSaid({ fixable: 6 }, 6)).toBe('All 6 things to look at can be fixed with no shape moved')
    expect(fixableSaid({ fixable: 1 }, 1)).toBe('The one thing to look at can be fixed with no shape moved')
    expect(fixableSaid({ fixable: 0, fixableAtLeast: true }, 6)).toBeUndefined()
    expect(fixableSaid({}, 0)).toBeUndefined()
  })

  it('names fix for what was looked at: one diagram, or all of them', () => {
    expect(fixFor(checkAnswer(made(...row())), false)).toEqual({ op: 'fix' })
    expect(fixFor(checkAnswer(inside()), false)).toEqual({ op: 'fix', everywhere: true })
    expect(fixFor(checkAnswer(inside(), { diagram: 'main' }), true)).toEqual({ op: 'fix' })
    expect(fixFor(checkAnswer(inside(), { diagram: 'g1' }), true)).toEqual({ op: 'fix', diagram: 'g1' })
    // A check that stopped in the main diagram was asked for all of them all the same.
    expect(fixFor(checkAnswer(inside(), {}, checkSteps(1)), false)).toEqual({ op: 'fix', everywhere: true })
  })

  it('writes an operation as it is typed, with a mark that turns the reading order written out', () => {
    expect(operationWritten({ op: 'fix', everywhere: true })).toBe('{ "op": "fix", "everywhere": true }')
    const mark = String.fromCodePoint(0x202e)
    const written = operationWritten({ op: 'updateConnector', connector: `e${mark}1`, waypoints: [{ x: 1, z: -2 }] })
    expect(written).not.toContain(mark)
    expect(JSON.parse(written)).toEqual({ op: 'updateConnector', connector: `e${mark}1`, waypoints: [{ x: 1, z: -2 }] })
  })
})

describe('the word "cures" of a check', () => {
  it('is true or false, as a query and as a field', () => {
    expect(readCheckAsked(new URLSearchParams('cures=false&diagram=g1'))).toEqual({ cures: false, diagram: 'g1' })
    expect(readCheckAsked({ cures: true })).toEqual({ cures: true })
    expect(() => readCheckAsked(new URLSearchParams('cures=no'))).toThrow('The check\'s "cures" must be true or false, not "no".')
  })
})

describe('a label on a shape of which no place along its line was tried', () => {
  /** The middle of the line lies on the shop; there is room near its ends. */
  const across = (more: Raw = {}, line: Raw = {}): Raw[] => [box('mill', 0, 0, more), box('oven', 900, 0, more), box('shop', 450, 32, { size: { width: 120, depth: 60 }, ...more }), join('flour', 'mill', 'oven', { label: 'flour', style: { fontSize: 13 }, ...more, ...line })]
  /** The ends of the sentences on labels, where the check before the plan took so many steps. */
  const ends = (doc: ArchDocument, took: number, asked = {}): string[] => {
    const steps = checkSteps()
    steps.take(took)
    return checkAnswer(doc, asked, steps).findings.filter(({ kind }) => kind === 'label').map(({ message }) => message.slice(message.indexOf('(shop). ') + '(shop). '.length))
  }
  const place = (labelAlong: number, diagram = ''): string => `try { "op": "updateConnector", ${diagram}"connector": "flour", "labelAlong": ${labelAlong} } or another number from 0 to 1, then check again.`
  const UNLOOKED = 'No free place along its line was looked for: '

  it('says so, gives no cause, and names fix and a place to try', () => {
    expect(ends(made(...across()), CHECK_CURES_STEPS_AT_MOST)).toEqual([`${UNLOOKED}send { "op": "fix" }, which looks for one, or ${place(0.3)}`])
    expect(ends(made(...across()), 0, { cures: false })).toEqual([`${UNLOOKED}send { "op": "fix" }, which looks for one, or ${place(0.3)}`])
  })

  it('names fix for the diagram that the label is in', () => {
    const doc = made(box('bakery', 0, 0), { op: 'createSubDiagram', shape: 'bakery' }, ...across({ diagram: 'g1' }))
    expect(ends(doc, CHECK_CURES_STEPS_AT_MOST)).toEqual([`${UNLOOKED}send { "op": "fix", "diagram": "g1" }, which looks for one, or ${place(0.3, '"diagram": "g1", ')}`])
  })

  it('does not name fix where the drawing is too large for it, or where somebody placed the label', () => {
    expect(ends(made(...across()), FIXING_STEPS_AT_MOST)).toEqual([`${UNLOOKED}${place(0.3)}`])
    expect(ends(made(...across({}, { labelAlong: 0.45 })), CHECK_CURES_STEPS_AT_MOST)).toEqual([`${UNLOOKED}${place(0.7)}`])
  })

  it('says with a large text that a smaller one takes less room', () => {
    expect(ends(made(...across({}, { style: { fontSize: 30 } })), CHECK_CURES_STEPS_AT_MOST)[0]).toMatch(/, then check again\. A smaller text takes less room: "fontSize" in the "style" of the connector\.$/)
  })

  it('is told from one whose places were tried before the bound came', () => {
    // Racks in rows that leave no room for the words between any two of them.
    const racks = Array.from({ length: 25 }, (_, at) => box(`rack${at}`, (at % 5) * 140, Math.floor(at / 5) * 100))
    const doc = made(...racks, join('flour', 'rack11', 'rack12', { label: 'rye flour from the mill' }))
    const steps = checkSteps()
    planCures(doc, { steps })
    const left = (share: number) => planCures(doc, { stepsAtMost: Math.floor(steps.taken * share) }).left.filter(({ finding }) => finding.kind === 'label').map(({ why, placesTried }) => [why, placesTried])
    expect(left(1)).toEqual([['no-way', undefined]])
    expect(left(0.999)).toEqual([['bound', true]])
    expect(left(0.1)).toEqual([['bound', undefined]])
    expect(checkAnswer(doc).findings[0].message).toContain('The connector is too short or hidden there')
  })
})
