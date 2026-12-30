import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Fields, OpError } from '../api/fields'
import { applyOps, OP_NAMES } from '../api/ops'
import type { OpName } from '../api/ops'
import { FIELD_EXAMPLES, FIGURE } from '../api/testing/opExamples'
import { createDocument } from '../model/defaults'
import { cleanText } from '../model/line'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'

/**
 * What an operation keeps of a text is what the drawing's file keeps of it. An operation is written by an agent
 * or sent by a stranger, and the very next answer says its texts to a terminal: a name with a terminal's escape
 * in it must not wait for the file to be read again before it is cleaned.
 *
 * The operations are walked by the app's own list, and their fields are found, not listed: every field that an
 * operation looks at while the examples of src/api/testing/opExamples.ts are applied, and every text and every name of a map that the
 * examples send. A marked text is laid at each. The operation refuses it, or keeps nothing of it, or keeps what
 * the reader of a file keeps of the same text at the same place: so a label keeps its line break, and a name
 * and a line do not. Where a field keeps the text, a long text is laid there as well, in eight lengths: it is
 * refused, or kept as the file keeps it. The walk's fields are held at its end as a kept list, each with what
 * became of the text there.
 */

/** Two letters that every way of cleaning leaves, so that the text is found again wherever it was kept. */
const TOKEN = 'Zq'

/** A terminal's escape of one unit, the control that ends a line, a tab, a line's two ends, the last control of the range and an escape. */
const MARKED = `${TOKEN} Pay\u009b2J\u0085me\tnts\r\nend\u009f\u001b`

/** The lengths, in units, of the long texts: about every bound that a kept text has, and far past them all. */
const LONG = [61, 81, 121, 201, 501, 2_001, 10_001, 100_001]

/** A text of so many units that every way of cleaning leaves as it is. */
const longText = (units: number): string => `${TOKEN} ${'x'.repeat(units - TOKEN.length - 1)}`

/** The ways a text is laid at a field that an example leaves out: as it is, in a map, as a map's name, in a list, in a map in a list. */
const FORMS: ReadonlyArray<(text: string) => unknown> = [(text) => text, (text) => ({ zq: text }), (text) => ({ [text]: 'x' }), (text) => [text], (text) => [{ zq: text }]]

/** What an operation makes of a text that is laid at a field, from the least to the most. */
const BECAME = ['refused', 'nothing kept', 'kept'] as const
type Became = (typeof BECAME)[number]

type Sent = Record<string, unknown>
type Step = string | number

/** A drawing with one of everything that an operation can name. */
const DRAWING: ArchDocument = applyOps(createDocument('Plain'), [
  { op: 'addLayer', id: 'top', name: 'Top' },
  { op: 'addShape', id: 'a', label: 'A' },
  { op: 'addShape', id: 'b', label: 'B' },
  { op: 'addShape', id: 'c', label: 'C', layer: 'top' },
  { op: 'addShape', id: 'e', label: 'E' },
  { op: 'addShape', id: 'f', label: 'F' },
  { op: 'addShape', id: 'g', label: 'G', parts: FIGURE },
  { op: 'connect', id: 'ab', from: 'a', to: 'b' },
  { op: 'addLoop', id: 'hab', home: 'a', end: 'b', outLabel: 'asks', backLabel: 'answers' },
  { op: 'setSankey', id: 'flows', links: [{ from: 'In', to: 'Out', value: 2 }] },
  { op: 'wrapShapes', shapes: ['e', 'f'], label: 'E and F' },
  { op: 'createSubDiagram', shape: 'c', name: 'Inside C' },
  { op: 'saveView', name: 'Front door' },
  { op: 'setWorkKind', id: 'tax-form', name: 'Tax form' },
  { op: 'setDecision', title: 'Kept', why: 'It was agreed.', shapes: ['a'] },
  { op: 'setDecision', title: 'Later' },
  { op: 'setPhase', name: 'Pilot' },
  { op: 'setPhase', name: 'Scale' },
  { op: 'groupShapes', shapes: ['b', 'g'] },
  { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }], whatIfs: [{ name: 'Two at B', changes: [{ shape: 'b', set: { workers: 2 } }] }] },
  { op: 'setMovie', movie: 'Film', run: 'A day', make: 'auto' },
]).doc

/** Fields that the walk does not enter, each with its reason. */
const NOT_ENTERED: Readonly<Record<string, string>> = {
  'updateFromOriginal shapes': 'the shapes are read as in every operation that takes a list of them, and the drawing of these rows holds no copy to name',
  'updateWhere shapes.not.not.not': 'a filter inside a filter is read by the reader of the filter around it, which the walk has entered twice',
}

/** Fields whose text is kept on one line at a place where a file keeps line breaks, each with its reason. */
const ONE_LINE: Readonly<Record<string, string>> = {
  'addShape parts.name': 'a figure\'s name is one line, and it is the label of a shape that is sent none',
}

/** Every text field that an operation keeps, as the walk finds them: each is kept as the drawing's file keeps it. */
const KEPT: readonly string[] = [
  'addLayer name',
  'addLoop backLabel',
  'addLoop outLabel',
  'addShape accountId',
  'addShape explanation',
  'addShape factory.facts.model',
  'addShape label',
  'addShape parts.name',
  'addShape state',
  'connect explanation',
  'connect label',
  'createSubDiagram name',
  'insertDiagram document.edges.fills.label',
  'insertDiagram document.layers[].name',
  'insertDiagram document.nodes.shelf.label',
  'insertDiagram document.nodes.till.label',
  'insertDiagram name',
  'rename name',
  'saveView name',
  'setDecision by',
  'setDecision considered',
  'setDecision considered[]',
  'setDecision considered[].what',
  'setDecision considered[].why',
  'setDecision follows',
  'setDecision title',
  'setDecision why',
  'setFactory cover.by',
  'setFactory cover.for',
  'setFactory cover.intro',
  'setMovie movie',
  'setMovie name',
  'setPhase about',
  'setPhase name',
  'setSankey links[].from',
  'setSankey links[].label',
  'setSankey links[].to',
  'setScenario about',
  'setScenario addStep.hops[].label',
  'setScenario addStep.looks[].state',
  'setScenario addStep.notes',
  'setScenario addStep.say',
  'setScenario addStep.title',
  'setScenario addWhatIf.about',
  'setScenario addWhatIf.changes[].say',
  'setScenario addWhatIf.changes[].set.facts.model',
  'setScenario addWhatIf.name',
  'setScenario changes[].say',
  'setScenario changes[].set.facts.model',
  'setScenario expects[].say',
  'setScenario name',
  'setScenario scenario',
  'setScenario setStep.hops[].label',
  'setScenario setStep.looks[].state',
  'setScenario setStep.notes',
  'setScenario setStep.say',
  'setScenario setStep.title',
  'setScenario starts[].label',
  'setScenario steps[].hops[].label',
  'setScenario steps[].looks[].state',
  'setScenario steps[].notes',
  'setScenario steps[].say',
  'setScenario steps[].title',
  'setScenario whatIfs[].about',
  'setScenario whatIfs[].changes[].say',
  'setScenario whatIfs[].changes[].set.facts.model',
  'setScenario whatIfs[].name',
  'setWorkKind name',
  'splitLayer name',
  'updateConnector explanation',
  'updateConnector label',
  'updateLayer name',
  'updateLoop backLabel',
  'updateLoop outLabel',
  'updateShape accountId',
  'updateShape explanation',
  'updateShape factory.facts.model',
  'updateShape label',
  'updateShape parts.name',
  'updateShape state',
  'updateWhere set.accountId',
  'updateWhere set.factory.facts.model',
  'updateWhere set.state',
  'wrapShapes label',
]

/**
 * The walk's fields, kept as a file: one a line, sorted, each with what became of the marked text there. A field
 * is a place where the marked text was laid: a field that an operation looked at, a text that an example sends,
 * or the names of a map inside an example; the place in a list is left out.
 *
 * A change that adds a field or an example changes the list on purpose, by the one command that `RENEW` names.
 */
const RENEW = 'npx vitest run src/persistence/validate.operations.test.ts -u'
const CHANGED = `The fields that the operations look at changed, or what becomes of a text at one of them. Write the kept list anew with "${RENEW}" and read the difference before you commit it: a line that says kept must stand in KEPT.`

const peeked = vi.spyOn(Fields.prototype, 'peek')
const asked = vi.spyOn(Fields.prototype, 'wrote')

/** The fields that the operation looked at, each by its path inside the operation. */
function lookedAt(): string[] {
  const paths = new Set<string>()
  for (const spy of [peeked, asked]) spy.mock.calls.forEach(([key], call) => paths.add((spy.mock.contexts[call] as Fields).path(key)))
  return [...paths]
}

/** The drawing after one operation, or the refusal's words where the operation is refused; and the fields it looked at. */
function taken(op: Sent): { doc?: ArchDocument; refused?: string; looked: string[] } {
  peeked.mockClear()
  asked.mockClear()
  try {
    return { doc: applyOps(DRAWING, [op]).doc, looked: lookedAt() }
  } catch (error) {
    if (!(error instanceof OpError)) throw error
    return { refused: error.message, looked: lookedAt() }
  }
}

const stepsOf = (path: string): Step[] => path.split(/[.[\]]+/).filter((step) => step !== '').map((step) => (/^\d+$/.test(step) ? Number(step) : step))
const pathOf = (steps: readonly Step[]): string => steps.map((step, at) => (typeof step === 'number' ? `[${step}]` : `${at === 0 ? '' : '.'}${step}`)).join('')
const isHolder = (value: unknown): value is Record<Step, unknown> => typeof value === 'object' && value !== null
const at = (from: unknown, steps: readonly Step[]): unknown => steps.reduce<unknown>((value, step) => (isHolder(value) ? value[step] : undefined), from)

/** The example with `laid` at a path, or nothing where the example holds nothing for the path to stand in. */
function withAt(example: Sent, steps: readonly Step[], laid: unknown): Sent | undefined {
  const copy = structuredClone(example)
  const holder = at(copy, steps.slice(0, -1))
  if (!isHolder(holder)) return undefined
  holder[steps[steps.length - 1]] = laid
  return copy
}

/** The example with one name of a map turned into `name`. */
function withNameAt(example: Sent, steps: readonly Step[], name: string): Sent | undefined {
  const copy = structuredClone(example)
  const holder = at(copy, steps.slice(0, -1))
  const key = steps[steps.length - 1]
  if (!isHolder(holder) || Array.isArray(holder)) return undefined
  holder[name] = holder[key]
  delete holder[key]
  return copy
}

/** What an example sends, by its paths: every text, every name of a map inside it, and every field that holds fields of its own. */
function written(value: unknown, steps: Step[] = []): { texts: Step[][]; names: Step[][]; holders: Step[][] } {
  if (typeof value === 'string') return { texts: [steps], names: [], holders: [] }
  if (!isHolder(value)) return { texts: [], names: [], holders: [] }
  const inside = Object.keys(value).map((key) => written(value[key], [...steps, Array.isArray(value) ? Number(key) : key]))
  const nested = steps.length > 0
  return {
    texts: inside.flatMap((one) => one.texts),
    names: [...(nested && !Array.isArray(value) ? Object.keys(value).map((key) => [...steps, key]) : []), ...inside.flatMap((one) => one.names)],
    holders: [...(nested ? [steps] : []), ...inside.flatMap((one) => one.holders)],
  }
}

/** Every text of a drawing that holds the token, and every name of a map that does, each with where it stands. */
function marked(value: unknown, where = ''): Array<[string, string]> {
  if (typeof value === 'string') return value.includes(TOKEN) ? [[where, value]] : []
  if (!isHolder(value)) return []
  return Object.keys(value).flatMap((key) => [...(key.includes(TOKEN) ? [[`${where}/(a name)`, key] as [string, string]] : []), ...marked(value[key], `${where}/${key.includes(TOKEN) ? '(the name)' : key}`)])
}

/** The file with `text` laid as it was sent, wherever the drawing kept something of it. */
function withLaid(value: unknown, text: string): unknown {
  const raw = (kept: string): string => (kept.includes(TOKEN) ? `${kept.slice(0, kept.indexOf(TOKEN))}${text}` : kept)
  if (typeof value === 'string') return raw(value)
  if (!isHolder(value)) return value
  if (Array.isArray(value)) return value.map((one) => withLaid(one, text))
  return Object.fromEntries(Object.keys(value).map((key) => [raw(key), withLaid(value[key], text)]))
}

/** A path with the place in its lists left out: the field, whichever item it is in. */
const fieldOf = (path: string): string => path.replace(/\[\d+\]/g, '[]')

/**
 * What became of the text that `sent` holds at a field: refused, nothing of it kept, or kept as the reader of a
 * file keeps it. And whether the operation went inside the field: it looked at a field of the field, or its
 * refusal names one.
 */
function judged(op: OpName, where: string, sent: Sent, text = MARKED): { became: Became; wentInside: boolean } {
  const { doc, refused = '', looked } = taken({ op, ...sent })
  const wentInside = [`${where}.`, `${where}[`].some((inside) => looked.some((path) => path.startsWith(inside)) || refused.includes(`"${inside}`))
  if (doc === undefined) return { became: 'refused', wentInside }
  const held = marked(doc)
  if (held.length === 0) return { became: 'nothing kept', wentInside }
  const file: unknown = withLaid(JSON.parse(serializeDocument(doc)), text)
  const read = marked(parseDocument(JSON.stringify(file)).doc)
  const asKept = `${op} ${fieldOf(where)}` in ONE_LINE ? read.map(([place, text]) => [place, cleanText(text, 'name')]) : read
  expect(asKept, `${op}: "${where}" is kept as the drawing's file keeps it (${text.length} units)`).toEqual(held)
  return { became: 'kept', wentInside }
}

interface Walked {
  /** What became of the marked text at each field: the most that any way of laying it there came to. */
  became: Map<string, Became>
  notEntered: string[]
}

/** One operation's examples walked: every field it looks at and every text and name it is sent, with the marked text laid there. */
function walked(op: OpName): Walked {
  const became = new Map<string, Became>()
  const found = (field: string, one: Became): void => {
    const before = became.get(field)
    if (before === undefined || BECAME.indexOf(one) > BECAME.indexOf(before)) became.set(field, one)
  }
  const notGiven = new Set<string>()
  const entered = new Set(FIELD_EXAMPLES[op].flatMap((example) => written(example).holders.map((steps) => fieldOf(pathOf(steps)))))
  for (const example of FIELD_EXAMPLES[op]) {
    const plain = taken({ op, ...example })
    expect(plain.refused, `${op}: the example ${JSON.stringify(example)} is taken`).toBeUndefined()
    const sent = written(example)
    for (const path of new Set([...plain.looked, ...sent.texts.map(pathOf)])) {
      const steps = stepsOf(path)
      const given = at(example, steps)
      if (isHolder(given)) continue
      for (const form of given === undefined ? FORMS : FORMS.slice(0, 1)) {
        const laid = withAt(example, steps, form(MARKED))
        if (laid === undefined) continue
        const { became: one, wentInside } = judged(op, path, laid)
        found(`${op} ${fieldOf(path)}`, one)
        if (given === undefined && wentInside) notGiven.add(fieldOf(path))
        // A text that is kept is laid long as well: the operation refuses it, or keeps of it what the file keeps.
        if (one === 'kept') for (const text of LONG.map(longText)) judged(op, path, { ...withAt(example, steps, form(text)) }, text)
      }
    }
    for (const steps of sent.names) {
      const laid = withNameAt(example, steps, MARKED)
      if (laid !== undefined) found(`${op} ${fieldOf(pathOf(steps.slice(0, -1)))} (a name)`, judged(op, pathOf(steps), laid).became)
    }
  }
  return { became, notEntered: [...notGiven].filter((field) => !entered.has(field)).map((field) => `${op} ${field}`) }
}

describe('what an operation keeps of a text', () => {
  beforeEach(() => {
    peeked.mockClear()
    asked.mockClear()
  })

  it('has examples here for every operation of the app\'s list', () => {
    expect(Object.keys(FIELD_EXAMPLES).sort()).toEqual([...OP_NAMES].sort())
  })

  const all: Walked = { became: new Map(), notEntered: [] }
  const fieldsThat = (one: Became): string[] => [...all.became].filter(([, became]) => became === one).map(([field]) => field)

  it.each(OP_NAMES)('%s: is what the drawing\'s file keeps of it, at every field the operation looks at', (op) => {
    const { became, notEntered } = walked(op)
    for (const [field, one] of became) all.became.set(field, one)
    all.notEntered.push(...notEntered)
  })

  it('enters every field that holds fields of its own, but for those named with their reason', () => {
    expect(all.notEntered.sort()).toEqual(Object.keys(NOT_ENTERED).sort())
  })

  it('finds these text fields kept, and no other', () => {
    expect(fieldsThat('kept').sort()).toEqual([...KEPT].sort())
  })

  it('finds the fields of the kept list, each with what becomes of a text there: refused, nothing kept or kept', async () => {
    // The word of the product is typed in no kept list (one command changes it: src/name.mjs): a key of a
    // figure that is that word is written as a placeholder.
    const written = (field: string): string => (field.endsWith(`.${TECH.word}`) ? `${field.slice(0, -TECH.word.length)}(the format word)` : field)
    const lines = [...all.became].map(([field, one]) => `${written(field)}: ${one}`).sort()
    await expect(`${lines.join('\n')}\n`, CHANGED).toMatchFileSnapshot('./kept/operation-fields.txt')
  })
})
