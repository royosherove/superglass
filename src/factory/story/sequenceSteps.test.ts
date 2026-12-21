import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { factoryOf } from '../../model/factory'
import { saysWorkBy } from '../../model/saysWork'
import type { ArchDocument, ID, Scenario, ShapeKind } from '../../model/types'
import { FACTORY_LIMITS, parseDocument } from '../../model/validate'
import { checkScenario, readFactory } from '../engine'
import { sequenceSteps } from './sequenceSteps'
import type { SequenceCaption, SequenceMessage } from './sequenceSteps'

/**
 * The messages and the captions of a sequence as the steps of one story. The drawings are made as a reader of a sequence file
 * makes them: plain boxes and people, one connector for each ordered pair, and nothing of a run stored. The
 * engine is asked here, and only here, whether the story can be told.
 */

/* --------------------------------------------------------------- what the rows stand on */

/** A drawing of shapes named by their ids' letters in capitals, with one connector for each pair, written and called "a_b". */
function drawing(shapes: Record<ID, ShapeKind>, pairs: readonly string[]): ArchDocument {
  const doc = createDocument('Made up')
  Object.entries(shapes).forEach(([id, kind], index) => {
    doc.nodes[id] = createNode({ kind, layerId: doc.groundLayerId, id, label: id.toUpperCase(), x: index * 200 })
  })
  for (const pair of pairs) {
    const [source, target] = pair.split('_')
    doc.edges[pair] = createEdge({ id: pair, source, target })
  }
  return doc
}

const BOXES = { a: 'roundedBox', b: 'roundedBox', c: 'roundedBox' } as const

/** A message from one shape to another along the connector of their pair, or to itself along none. */
const message = (from: ID, to: ID, words = 'made up'): SequenceMessage => (from === to ? { from, to, words } : { from, to, edge: `${from}_${to}`, words })

/** Words that stand at these shapes and move nothing. */
const caption = (words: string, ...at: ID[]): SequenceCaption => ({ words, at })

/** The drawing with the scenario laid in it, as a caller lays it. */
const holding = (doc: ArchDocument, scenario: Scenario): ArchDocument => ({ ...doc, factory: { ...factoryOf(doc), scenarios: [scenario] } })

/** What the engine finds wrong with the scenario on the drawing that holds it. */
const findings = (doc: ArchDocument, scenario: Scenario): string[] => checkScenario(readFactory(holding(doc, scenario)), scenario).map((problem) => problem.code)

/** Frozen through and through, as the store keeps every drawing. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozen(part)
  }
  return value
}

/* --------------------------------------------------------------- the rows */

describe('the messages of a sequence as the steps of one story', () => {
  it('tells a call, its reply and a second call as three hops that the engine finds nothing wrong with', () => {
    const doc = drawing(BOXES, ['a_b', 'b_a', 'a_c'])
    const { scenario, untold, taken } = sequenceSteps(doc, [message('a', 'b', 'ask'), message('b', 'a', 'answer'), message('a', 'c', 'tell')], 'Made up')
    expect(scenario.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'a_b' }], say: 'A to B: ask' },
      { id: 'st2', hops: [{ edge: 'b_a' }], say: 'B to A: answer' },
      { id: 'st3', hops: [{ edge: 'a_c' }], say: 'A to C: tell' },
    ])
    expect([untold, taken]).toEqual([[], 3])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('starts the work again where a message leaves a shape that the last one did not arrive at', () => {
    const doc = drawing(BOXES, ['a_b', 'a_c', 'c_b'])
    const { scenario } = sequenceSteps(doc, [message('a', 'b'), message('a', 'c'), message('c', 'b'), message('a', 'b')], 'Made up')
    expect(scenario.steps.map((step) => step.startsAgain)).toEqual([undefined, true, undefined, true])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('tells a story whose first message leaves a shape that a later one arrives at', () => {
    const doc = drawing(BOXES, ['b_a', 'a_b', 'b_c'])
    const { scenario } = sequenceSteps(doc, [message('b', 'a'), message('a', 'b'), message('b', 'c')], 'Made up')
    expect(findings(doc, scenario)).toEqual([])
  })

  it('tells a story between people and boxes', () => {
    const doc = drawing({ a: 'person', b: 'roundedBox', c: 'person' }, ['a_b', 'b_a', 'b_c', 'c_a'])
    const { scenario } = sequenceSteps(doc, [message('a', 'b'), message('b', 'a'), message('b', 'c'), message('c', 'a'), message('c', 'a')], 'Made up')
    expect(scenario.steps.map((step) => step.startsAgain)).toEqual([undefined, undefined, true, undefined, true])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('says a message to itself as a caption at the shape, which it lights, and leaves the work where it was', () => {
    const doc = drawing(BOXES, ['a_b', 'b_c'])
    const { scenario, untold } = sequenceSteps(doc, [message('a', 'b'), message('b', 'b', 'think'), message('b', 'c')], 'Made up')
    expect(scenario.steps[1]).toEqual({ id: 'st2', hops: [], say: 'B: think', at: { node: 'b' }, lights: [{ node: 'b' }] })
    expect(scenario.steps[2].startsAgain).toBeUndefined()
    expect(untold).toEqual([])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('tells a story that opens with a message of a shape to itself: the first hop starts nothing again', () => {
    const doc = drawing(BOXES, ['a_b', 'b_c'])
    const { scenario } = sequenceSteps(doc, [message('c', 'c'), message('a', 'b'), message('b', 'c')], 'Made up')
    expect(scenario.steps.map((step) => step.hops.length)).toEqual([0, 1, 1])
    expect(scenario.steps.some((step) => step.startsAgain)).toBe(false)
    expect(findings(doc, scenario)).toEqual([])
  })

  it('says a message without words by its two names alone', () => {
    const doc = drawing(BOXES, ['a_b'])
    const { scenario } = sequenceSteps(doc, [message('a', 'b', ''), message('b', 'b', '')], 'Made up')
    expect(scenario.steps.map((step) => step.say)).toEqual(['A to B', 'B'])
  })

  it('names a shape as a sentence names it: its text on one line, else its kind', () => {
    const doc = drawing(BOXES, ['a_b'])
    doc.nodes.a.label = 'Front\ndesk'
    doc.nodes.b.label = ''
    const { scenario } = sequenceSteps(doc, [message('a', 'b', 'ask')], 'Made up')
    expect(scenario.steps[0].say).toBe('Front desk to Rounded box: ask')
  })

  it('makes the first 400 messages steps and takes no more of the list', () => {
    const doc = drawing(BOXES, ['a_b', 'b_a'])
    const messages = Array.from({ length: FACTORY_LIMITS.steps + 1 }, (_, index) => (index % 2 === 0 ? message('a', 'b') : message('b', 'a')))
    const { scenario, untold, taken } = sequenceSteps(doc, messages, 'Made up')
    expect(FACTORY_LIMITS.steps).toBe(400)
    expect(scenario.steps).toHaveLength(400)
    expect(scenario.steps[399].id).toBe('st400')
    expect([untold, taken]).toEqual([[], 400])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('says the place of a message that names a shape or a connector the drawing has not, or a connector of another pair, and tells the others', () => {
    const doc = drawing(BOXES, ['a_b', 'b_c'])
    const { scenario, untold } = sequenceSteps(
      doc,
      [message('a', 'b'), message('a', 'z'), message('z', 'z'), message('b', 'a'), { from: 'b', to: 'c', edge: 'a_b', words: '' }, { from: 'b', to: 'c', words: '' }, message('b', 'c')],
      'Made up',
    )
    expect(scenario.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'a_b' }], say: 'A to B: made up' },
      { id: 'st2', hops: [{ edge: 'b_c' }], say: 'B to C: made up' },
    ])
    expect(untold).toEqual([1, 2, 3, 4, 5])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('reads no name that the drawing inherits: a shape called as a property of every object is not there', () => {
    const doc = drawing(BOXES, ['a_b'])
    const { scenario, untold } = sequenceSteps(doc, [{ from: 'constructor', to: 'constructor', words: '' }, { from: 'a', to: 'b', edge: 'toString', words: '' }], 'Made up')
    expect(scenario.steps).toEqual([])
    expect(untold).toEqual([0, 1])
  })

  it('cuts a caption of 2,001 characters to 2,000', () => {
    const doc = drawing(BOXES, ['a_b'])
    const head = 'A to B: '
    const { scenario } = sequenceSteps(doc, [message('a', 'b', 'x'.repeat(FACTORY_LIMITS.text + 1 - head.length))], 'Made up')
    expect(FACTORY_LIMITS.text).toBe(2000)
    expect(scenario.steps[0].say).toBe(head + 'x'.repeat(2000 - head.length))
  })

  it('cuts a caption at a whole letter: a sign of several parts that would pass the bound is left out whole', () => {
    const doc = drawing(BOXES, ['a_b'])
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
    const kept = `A to B: ${'x'.repeat(FACTORY_LIMITS.text - 8 - 3)}`
    const { scenario } = sequenceSteps(doc, [message('a', 'b', `${kept.slice(8)}${family}and more`), message('b', 'b', `${'y'.repeat(FACTORY_LIMITS.text - 3 - family.length)}${family}z`)], 'Made up')
    expect(family).toHaveLength(8)
    expect(scenario.steps[0].say).toBe(kept)
    expect(scenario.steps[1].say).toBe(`B: ${'y'.repeat(FACTORY_LIMITS.text - 3 - family.length)}${family}`)
    expect(scenario.steps[1].say).toHaveLength(FACTORY_LIMITS.text)
  })

  it('stores nothing by which the drawing would say how work runs', () => {
    const doc = drawing({ a: 'person', b: 'roundedBox', c: 'roundedBox' }, ['a_b', 'b_a', 'a_c'])
    const { scenario } = sequenceSteps(doc, [message('a', 'b'), message('b', 'a'), message('a', 'c'), message('c', 'c')], 'Made up')
    expect(scenario).toMatchObject({ load: 'one', starts: [], changes: [], expects: [] })
    expect(saysWorkBy(holding(doc, scenario))).toEqual([])
  })

  it('deals the ids s1 and st1, st2 and on by counting: twice the same messages, twice the same scenario', () => {
    const doc = drawing(BOXES, ['a_b', 'b_a'])
    const messages = [message('a', 'b'), message('b', 'a'), message('a', 'a')]
    const first = sequenceSteps(doc, messages, 'Made up')
    const second = sequenceSteps(doc, messages, 'Made up')
    expect(first.scenario.id).toBe('s1')
    expect(first.scenario.name).toBe('Made up')
    expect(first.scenario.steps.map((step) => step.id)).toEqual(['st1', 'st2', 'st3'])
    expect(second).toEqual(first)
  })

  it('takes the first id that no scenario of the drawing has', () => {
    const doc = drawing(BOXES, ['a_b'])
    const { scenario: one } = sequenceSteps(doc, [message('a', 'b')], 'Made up')
    const { scenario: two } = sequenceSteps(holding(doc, one), [message('a', 'b')], 'Made up')
    expect(two.id).toBe('s2')
  })

  it('writes nothing in the drawing and nothing in the messages', () => {
    const doc = frozen(drawing(BOXES, ['a_b']))
    const messages = frozen([message('a', 'b'), message('b', 'b')])
    const { scenario } = sequenceSteps(doc, messages, 'Made up')
    expect(scenario.steps).toHaveLength(2)
    expect(factoryOf(doc).scenarios).toEqual([])
  })

  it('makes a scenario that a file keeps as it is: the reader of a drawing file changes no step of it', () => {
    const doc = drawing({ a: 'person', b: 'roundedBox', c: 'roundedBox' }, ['a_b', 'b_a', 'a_c'])
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
    const { scenario } = sequenceSteps(doc, [message('a', 'b', 'x'.repeat(2500)), message('b', 'a'), message('a', 'c', `${'y'.repeat(1990)}${family}`), message('c', 'c'), message('a', 'c')], 'Made up')
    const read = parseDocument(JSON.parse(JSON.stringify(holding(doc, scenario))))
    expect(read.warnings).toEqual([])
    expect(factoryOf(read.doc).scenarios).toEqual([scenario])
  })
})

describe('the captions of a sequence between its messages', () => {
  it('tells a call, a caption at the receiver and the reply as three steps: the caption travels nothing, stands at its shape and lights it, and the reply starts nothing again', () => {
    const doc = drawing(BOXES, ['a_b', 'b_a'])
    const { scenario, untold } = sequenceSteps(doc, [message('a', 'b', 'ask'), caption('Weighed twice', 'b'), message('b', 'a', 'answer')], 'Made up')
    expect(scenario.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'a_b' }], say: 'A to B: ask' },
      { id: 'st2', hops: [], say: 'Weighed twice', at: { node: 'b' }, lights: [{ node: 'b' }] },
      { id: 'st3', hops: [{ edge: 'b_a' }], say: 'B to A: answer' },
    ])
    expect(untold).toEqual([])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('starts the work again after a caption as if the caption were not there, wherever the caption stands', () => {
    const doc = drawing(BOXES, ['a_b', 'a_c'])
    const { scenario } = sequenceSteps(doc, [message('a', 'b'), caption('Elsewhere', 'c'), message('a', 'c'), caption('Before all')], 'Made up')
    expect(scenario.steps.map((step) => step.startsAgain)).toEqual([undefined, undefined, true, undefined])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('lights both shapes of a caption at two and stands at the first; a shape named twice is lit once; of more than two the first two that differ', () => {
    const doc = drawing(BOXES, ['a_b'])
    const { scenario, untold } = sequenceSteps(doc, [caption('Between', 'b', 'a'), caption('Twice', 'c', 'c'), caption('Many', 'a', 'a', 'c', 'b', 'nowhere')], 'Made up')
    expect(scenario.steps).toEqual([
      { id: 'st1', hops: [], say: 'Between', at: { node: 'b' }, lights: [{ node: 'b' }, { node: 'a' }] },
      { id: 'st2', hops: [], say: 'Twice', at: { node: 'c' }, lights: [{ node: 'c' }] },
      { id: 'st3', hops: [], say: 'Many', at: { node: 'a' }, lights: [{ node: 'a' }, { node: 'c' }] },
    ])
    expect(untold).toEqual([])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('tells a caption at no shape as a step of its words alone, with no place and no light, that a file keeps as it is', () => {
    const doc = drawing(BOXES, ['a_b'])
    const { scenario, untold } = sequenceSteps(doc, [caption('Later that day'), message('a', 'b')], 'Made up')
    expect(scenario.steps[0]).toEqual({ id: 'st1', hops: [], say: 'Later that day' })
    expect(untold).toEqual([])
    expect(findings(doc, scenario)).toEqual([])
    const read = parseDocument(JSON.parse(JSON.stringify(holding(doc, scenario))))
    expect(read.warnings).toEqual([])
    expect(factoryOf(read.doc).scenarios).toEqual([scenario])
  })

  it('says the place of a caption at a shape that the drawing has not, or at a name that every object inherits, and does not tell it', () => {
    const doc = drawing(BOXES, ['a_b'])
    const { scenario, untold } = sequenceSteps(doc, [caption('Lost', 'z'), message('a', 'b'), caption('Half lost', 'a', 'z'), caption('Inherited', 'constructor'), caption('Kept', 'a')], 'Made up')
    expect(scenario.steps.map((step) => step.say)).toEqual(['A to B: made up', 'Kept'])
    expect(untold).toEqual([0, 2, 3])
  })

  it('asks a list of a thousand for no more than it tells: 400 are made, and those that it does not tell before them are asked for too', () => {
    const doc = drawing(BOXES, ['a_b'])
    let made = 0
    function* thousand(): Generator<SequenceCaption> {
      for (let nth = 0; nth < 1000; nth++) {
        made++
        yield nth < 5 ? caption('Lost', 'z') : caption('Kept', 'a')
      }
    }
    const { scenario, untold, taken } = sequenceSteps(doc, thousand(), 'Made up')
    expect([scenario.steps.length, untold, taken, made]).toEqual([400, [0, 1, 2, 3, 4], 405, 405])
  })

  it('counts a caption as a step of the 400: of 399 messages, a caption and one more message it takes 400, and the last message is not taken', () => {
    const doc = drawing(BOXES, ['a_b', 'b_a'])
    const messages = Array.from({ length: FACTORY_LIMITS.steps - 1 }, (_, index) => (index % 2 === 0 ? message('a', 'b') : message('b', 'a')))
    const { scenario, untold, taken } = sequenceSteps(doc, [...messages, caption('The last word', 'a'), message('b', 'a')], 'Made up')
    expect(scenario.steps).toHaveLength(400)
    expect(scenario.steps[399]).toEqual({ id: 'st400', hops: [], say: 'The last word', at: { node: 'a' }, lights: [{ node: 'a' }] })
    expect([untold, taken]).toEqual([[], 400])
    expect(findings(doc, scenario)).toEqual([])
  })

  it('cuts the words of a caption of 2,001 characters at a whole letter', () => {
    const doc = drawing(BOXES, ['a_b'])
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
    const { scenario } = sequenceSteps(doc, [caption('x'.repeat(FACTORY_LIMITS.text + 1), 'a'), caption(`${'y'.repeat(FACTORY_LIMITS.text - 3)}${family}`)], 'Made up')
    expect(scenario.steps.map((step) => step.say)).toEqual(['x'.repeat(2000), 'y'.repeat(1997)])
  })

  it('makes the same scenario of the same messages and captions twice, and writes nothing in what it is given', () => {
    const doc = frozen(drawing(BOXES, ['a_b']))
    const told = frozen([caption('Before'), message('a', 'b'), caption('Between', 'a', 'b'), caption('Lost', 'z')])
    const first = sequenceSteps(doc, told, 'Made up')
    expect(sequenceSteps(doc, told, 'Made up')).toEqual(first)
    expect(first.scenario.steps.map((step) => step.id)).toEqual(['st1', 'st2', 'st3'])
    expect([first.untold, first.taken]).toEqual([[3], 4])
    expect(saysWorkBy(holding(doc, first.scenario))).toEqual([])
  })
})
