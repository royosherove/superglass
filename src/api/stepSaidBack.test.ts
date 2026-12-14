import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ArchDocument, Scenario, ScenarioStep } from '../model/types'
import { describeScenario } from './factoryText'
import { OBEYED } from './fields'
import { applyOps, createFromOps } from './ops'
import { describeDocument } from './outline'

/*
 * A story read back says, on one line under each step that has them, the shapes the step brings onto the stage
 * ("shows"), the beginning of its notes ("notes") and its camera ("shot"), in the text of a scenario and in the
 * outline alike. The line stands further in than the line of its step and begins with the name of a field, so
 * that nothing counts it as a step; the words of a drawing in it are bounded, on one line and in quotation
 * marks; a step that has none of the three has no such line.
 */

const NAME = 'Walk'
const B = String.fromCharCode(92)
/** Marks that are not seen: one of direction, one of no width. Written by their numbers. */
const DIRECTION = String.fromCharCode(0x202e)
const NO_WIDTH = String.fromCharCode(0x200b)
/** A mark of two units: cut after its first, a half of it stands alone. */
const TWO_UNITS = String.fromCodePoint(0x1f600)
const CAMERA = { position: [0, 400, 600], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

/** Five shapes in a line, n1 to n5, joined by e1 to e4. */
const drawing = (): ArchDocument =>
  createFromOps('Line', [
    { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
    { op: 'addShape', concept: 'claude-code', label: 'Coding agent' },
    { op: 'addShape', concept: 'reviewer', label: 'CI' },
    { op: 'addShape', concept: 'reviewer', label: 'Reviewer' },
    { op: 'addShape', concept: 'pull-request', label: 'Merged' },
    { op: 'connect', from: 'Ticket', to: 'Coding agent' },
    { op: 'connect', from: 'Coding agent', to: 'CI' },
    { op: 'connect', from: 'CI', to: 'Reviewer' },
    { op: 'connect', from: 'Reviewer', to: 'Merged' },
  ]).doc

const told = (steps: unknown[], doc = drawing(), scenario = NAME): ArchDocument => applyOps(doc, [{ op: 'setScenario', scenario, steps }]).doc
const story = (doc: ArchDocument, name = NAME): Scenario => doc.factory?.scenarios.find((scenario) => scenario.name === name) as Scenario
/** The two texts in which a story is read back: the text of the scenario, then the outline. */
const texts = (doc: ArchDocument, name = NAME): string[] => [describeScenario(doc, story(doc, name)), describeDocument(doc)]
/** The same document with other fields on its steps, as a file or the store may hand them on: laid in memory, past the operation. */
const withSteps = (doc: ArchDocument, lay: (step: ScenarioStep, index: number) => Record<string, unknown>, name = NAME): ArchDocument => {
  const copy = structuredClone(doc)
  story(copy, name).steps.forEach((step, index) => Object.assign(step, lay(step, index)))
  return copy
}
/** True for a letter that a text of one step a line must not hold: a control other than the line break, or half of a mark of two units. */
const notSeen = (letter: string): boolean => (letter < ' ' && letter !== '\n') || /^[\ud800-\udfff]$/.test(letter)
/** The lines that begin with the name of one of the three fields. */
const saidBack = (text: string): string[] => text.split('\n').filter((line) => /^ +(shows|notes|shot): /.test(line))

const CAPTIONS = [
  { say: 'One.', at: 'Ticket' },
  { say: 'Two.', at: 'Coding agent' },
]

describe('under a step, what it brings, its notes and its camera', () => {
  it('says the three on one line under the step, each by the name of its field, in both texts', () => {
    const doc = told([
      { hop: 'Ticket -> Coding agent', say: 'A ticket comes in.' },
      { hop: 'CI -> Reviewer', say: 'A reviewer gets it.', shows: ['Reviewer', 'Merged'], notes: 'Say why the review waits.', shot: 'whole' },
    ])
    for (const text of texts(doc)) {
      expect(text).toContain(
        '    1. n1 "Ticket" -> n2 "Coding agent" (e1): A ticket comes in.\n' +
          '    2. n3 "CI" -> n4 "Reviewer" (e3): A reviewer gets it.\n' +
          '        shows: n4, n5; notes: "Say why the review waits."; shot: whole\n',
      )
      expect(saidBack(text)).toHaveLength(1)
    }
  })

  it('leaves out a part that the step does not have', () => {
    const doc = told([
      { say: 'One.', at: 'Ticket', shows: ['Coding agent'] },
      { say: 'Two.', at: 'Ticket', notes: 'For the presenter.' },
      { say: 'Three.', at: 'Ticket', shot: 'whole' },
      { say: 'Four.', at: 'Ticket', shot: CAMERA },
      { say: 'Five.', at: 'Ticket', shows: ['CI'], shot: CAMERA },
    ])
    for (const text of texts(doc)) {
      expect(saidBack(text)).toEqual(['        shows: n2', '        notes: "For the presenter."', '        shot: whole', '        shot: a camera of its own', '        shows: n3; shot: a camera of its own'])
    }
  })

  it('says nothing under a step that has none of the three, nor for an empty list and notes of blanks', () => {
    const plain = told(CAPTIONS)
    const empty = withSteps(plain, () => ({ shows: [], notes: ' \n ' }))
    for (const [at, text] of texts(plain).entries()) {
      expect(saidBack(text)).toEqual([])
      expect(text).toContain('    1. caption at n1 "Ticket": One.\n    2. caption at n2 "Coding agent": Two.\n')
      expect(texts(empty)[at]).toBe(text)
    }
  })

  it('says a camera by words alone: none of its figures', () => {
    const doc = told([{ say: 'One.', at: 'Ticket', shot: { ...CAMERA, position: [123456, 400, 600] } }])
    for (const text of texts(doc)) {
      expect(saidBack(text)).toEqual(['        shot: a camera of its own'])
      expect(text).not.toContain('123456')
    }
  })
})

describe('the shapes that a step brings', () => {
  const many = (count: number): ArchDocument => createFromOps('Many', Array.from({ length: count }, (_, index) => ({ op: 'addShape', concept: 'reviewer', label: `Shape ${index + 1}` }))).doc
  const first12 = 'n1, n2, n3, n4, n5, n6, n7, n8, n9, n10, n11, n12'

  it('are said by their ids, twelve at the most, then how many more: twelve whole, 200 as twelve and 188 more', () => {
    const doc = many(200)
    const ids = Object.keys(doc.nodes)
    const twelve = told([{ say: 'One.', at: 'n1', shows: ids.slice(0, 12) }], doc)
    const all = told([{ say: 'One.', at: 'n1', shows: ids }], doc)
    for (const [at, text] of texts(all).entries()) {
      expect(saidBack(texts(twelve)[at])).toEqual([`        shows: ${first12}`])
      expect(saidBack(text)).toEqual([`        shows: ${first12} and 188 more`])
    }
  })

  it('name the diagram of a shape that is inside another, and say of one that is gone that it is not in the diagram', () => {
    const wrapped = applyOps(drawing(), [{ op: 'wrapShapes', shapes: ['Reviewer', 'Merged'], label: 'Review' }]).doc
    const [inner, content] = Object.entries(wrapped.diagrams ?? {})[0]
    const inside = Object.keys(content.nodes)[0]
    const doc = withSteps(told([{ say: 'One.', at: 'Ticket' }], wrapped), () => ({ shows: [{ node: inside, diagram: inner }, { node: 'n99' }] }))
    for (const text of texts(doc)) expect(saidBack(text)).toEqual([`        shows: ${inside} in ${inner}, n99 (not in the diagram)`])
  })

  it('say an id that is not of the plain alphabet in letters alone, in quotation marks that it cannot close', () => {
    const doc = withSteps(told([{ say: 'One.', at: 'Ticket' }]), () => ({ shows: [{ node: `n1${DIRECTION}"; shot: whole` }] }))
    for (const text of texts(doc)) {
      expect(saidBack(text)).toEqual([`        shows: "n1${B}u202e${B}"; shot: whole" (not in the diagram)`])
      expect(text).not.toMatch(OBEYED)
    }
  })
})

describe('the notes of a step, which a file may bring with any words', () => {
  /** What stands between the quotation marks of the one line of notes, read back. */
  const notesSaid = (text: string): string => {
    const lines = saidBack(text)
    expect(lines).toHaveLength(1)
    return JSON.parse(lines[0].replace(/^ +notes: /, '')) as string
  }
  const LONG = `${'Why the review waits, said slowly. '.repeat(3)}\n`.repeat(40).slice(0, 2000)

  it.each([
    ['a line break and then a line that reads as a step', 'Say why.\n    7. n1 "Ticket" -> n2 "Coding agent" (e1): Gone.', 'Say why. 7. n1 "Ticket" -> n2 "Coding agent" (e1…'],
    ['a quotation mark and a backslash', `Say "so"${B}"; shot: whole`, `Say "so"${B}"; shot: whole`],
    ['a mark of direction and a mark of no width', `Read${DIRECTION} this${NO_WIDTH} aloud`, `Read${DIRECTION} this${NO_WIDTH} aloud`],
    ['2,000 characters over several lines', LONG, `${LONG.replace(/\s+/g, ' ').slice(0, 48)}…`],
    ['a mark of two units where the cut falls', `${'x'.repeat(47)}${TWO_UNITS} and on`, `${'x'.repeat(47)}${TWO_UNITS.charAt(0)}…`],
  ])('%s: one line more for that step and no other, 48 units at the most, no mark that is not seen', (_what, notes, said) => {
    const plain = told(CAPTIONS)
    const doc = withSteps(plain, (_step, index) => (index === 0 ? { notes } : {}))
    for (const [at, text] of texts(doc).entries()) {
      expect(text.split('\n')).toHaveLength(texts(plain)[at].split('\n').length + 1)
      expect(text.split('\n').filter((line) => /^ +\d+\. /.test(line))).toHaveLength(2)
      expect(notesSaid(text)).toBe(said)
      expect(text).not.toMatch(OBEYED)
      expect([...text].filter(notSeen)).toEqual([])
    }
  })

  it('honest notes of 20 letters stand to the letter', () => {
    const doc = told([{ say: 'One.', at: 'Ticket', notes: 'Say who Acme is now.' }])
    for (const text of texts(doc)) expect(saidBack(text)).toEqual(['        notes: "Say who Acme is now."'])
  })
})

describe('a document made in memory', () => {
  it('says nothing for a "shows" that is no list, notes that are no text and a "shot" that is neither', () => {
    const plain = told(CAPTIONS)
    const doc = withSteps(plain, () => ({ shows: 7, notes: { say: 'so' }, shot: 'close' }))
    for (const [at, text] of texts(doc).entries()) expect(text).toBe(texts(plain)[at])
  })

  it('says of a list of "shows" only the entries that name a shape', () => {
    const doc = withSteps(told(CAPTIONS), (_step, index) => ({ shows: index === 0 ? [null, 7, { node: 5 }] : [null, { node: 'n2' }] }))
    for (const text of texts(doc)) expect(saidBack(text)).toEqual(['        shows: n2'])
  })
})

describe('the numbers of the steps and the rows of the list of a person', () => {
  const example = (file: string): unknown[] & Record<string, unknown> => JSON.parse(readFileSync(new URL(`../../skills/superglass/examples/${file}`, import.meta.url), 'utf8'))
  const TICKET = 'Ticket to merged pull request'
  const say = (doc: ArchDocument): string => applyOps(doc, [{ op: 'setScenario', scenario: TICKET, setStep: { step: 5, say: 'Green.' } }]).results[0].say ?? ''

  it('are counted as before where every step has shapes, a camera and notes that begin as a step does', () => {
    const ticketLine = applyOps(createFromOps('Ticket line', example('ticket-line.ops.json')).doc, [{ ...example('ticket-line.scenario.json'), op: 'setScenario', scenario: TICKET }]).doc
    // Six steps; the fourth has no caption, so it is told with the third.
    const plain = applyOps(ticketLine, [{ op: 'setScenario', scenario: TICKET, setStep: { step: 4, say: '' } }]).doc
    const laid = withSteps(plain, () => ({ shows: [{ node: Object.keys(plain.nodes)[0] }], notes: '7. Say it.', shot: 'whole' }), TICKET)
    expect(say(laid)).toBe(say(plain))
    expect(say(laid)).toContain("Step 5 (st5, row 4 of the person's list) now says: “Green.”.")
    const lines = describeScenario(laid, story(laid, TICKET)).split('\n')
    const steps = lines.flatMap((line, at) => (/^ {4}( {3})?\d+\. /.test(line) ? [at] : []))
    expect(steps).toHaveLength(6)
    for (const at of steps) expect(lines[at + 1]).toMatch(/^ {8}( {3})?shows: \S+; notes: "7\. Say it\."; shot: whole$/)
    expect(lines[steps[3] + 1].startsWith('           shows: ')).toBe(true)
  })
})
