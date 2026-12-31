import { describe, expect, it, vi } from 'vitest'
import { addEntry, entry, factsOf } from '../files/table'
import { createDocument } from '../model/defaults'
import { liveDiagrams } from '../model/insideEnds'
import { thingsOnLayers } from '../model/layersLeft'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { runScenario, withKeptRun } from './factory'
import { Fields, OpError } from './fields'
import { applyOps, MOVES_BETWEEN_DIAGRAMS, OP_NAMES, takesNothingOffALayer } from './ops'
import type { OpName } from './ops'
import { FIELD_EXAMPLES, FIGURE, NAME_EXAMPLES } from './testing/opExamples'

/**
 * What an operation says of a text is short, on one line and in letters alone. An operation is written by an
 * agent or sent by a stranger, a drawing's file comes from anywhere, and the answer, the warnings and the
 * refusal are read by an agent and printed on a terminal: a text that comes back as it was sent can clear the
 * screen, turn the order of a line, hide words from a person, or go on for a hundred thousand letters.
 *
 * The operations are walked by the app's own list, and their fields are found, not listed: every field that an
 * operation looks at while the examples of src/api/testing/opExamples.ts are applied, and every text and every name of a map that the
 * examples send. A marked text is laid at each, as the caller's own, in three lengths. Then the same text is every name that the
 * drawing holds, as a file may hold it, and each operation is sent again: so that it names its things, and
 * with a text that names nothing at each field. Every sentence that comes back is read.
 */

/** Two letters that begin every marked text, and the letter that fills it to its length. */
const TOKEN = 'Zq'
const FILLER = 'm'

/** A control that a terminal obeys. */
const ESCAPE = '\u001b'
/** A turn of the line's direction, a mark of no width and a mark that no person sees (a selector of a variant). */
const HIDDEN = ['\u202e', '\u200b', '\u{e0100}']
/** A word, a line break with a word of the text's own after it, and the three hidden marks between words. */
const marks = (control: string): string => `Pay${control}\nown${HIDDEN[0]}line${HIDDEN[1]}${HIDDEN[2]}end `

/** The most of a text that a sentence says, in UTF-16 units. */
const MOST_SAID = 60
/** The letters of a marked text's head that every way of cleaning keeps: so many of the sixty units are not its filler. */
const HEAD_LETTERS = 20
/** A letter that no sentence of the app has: the short text's sixty-first unit. */
const ONE_MORE = 'Þ'
/** A text of one unit more than a sentence says, and the control after it: a sentence that keeps to sixty reaches neither. */
const SHORT = `${`${TOKEN} ${marks('')}`.padEnd(MOST_SAID, FILLER)}${ONE_MORE}${ESCAPE}`
/** A text of two hundred units, as long as a name may be: the control among its first. */
const MIDDLE = `${TOKEN} ${marks(`${ESCAPE}[2J`)}`.padEnd(200, FILLER)
/** A text of a hundred thousand units, with the control among its first. */
const LONG = `${TOKEN} ${marks(`${ESCAPE}[2J`)}`.padEnd(100_000, FILLER)
/** An honest text that names nothing in the drawing. */
const NOBODY = 'Nobody here'

/** How a sentence breaks the rule for a text that is said back; nothing where it keeps it. */
function broken(sentence: string): string[] {
  const how: string[] = []
  if (sentence.includes(ESCAPE)) how.push('a raw control')
  if (sentence.includes('\nown') || sentence.includes('\r')) how.push('a line of the text\'s own')
  if (HIDDEN.some((mark) => sentence.includes(mark))) how.push('a raw hidden mark')
  const fillers = sentence.match(new RegExp(`${FILLER}+`, 'g')) ?? []
  if (sentence.includes(ONE_MORE) || fillers.some((run) => run.length > MOST_SAID - HEAD_LETTERS)) how.push('more than sixty units of the text')
  return how
}

type Sent = Record<string, unknown>
type Step = string | number

const NOW = '2026-11-23T10:00:00.000Z'

/** A drawing with one of everything that an operation can name, a run that it keeps and a file inside it. */
const PLAIN: ArchDocument = (() => {
  const { doc } = applyOps(createDocument('Plain'), [
    { op: 'addLayer', id: 'top', name: 'Top' },
    { op: 'addShape', id: 'a', label: 'A', explanation: 'Where it starts' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'addShape', id: 'c', label: 'C', layer: 'top' },
    { op: 'addShape', id: 'e', label: 'E' },
    { op: 'addShape', id: 'f', label: 'F' },
    { op: 'addShape', id: 'g', label: 'G', parts: FIGURE },
    { op: 'addShape', id: 'z', label: 'Zone', kind: 'zone' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b', label: 'hands on' },
    { op: 'addLoop', id: 'hab', home: 'a', end: 'b', outLabel: 'asks', backLabel: 'answers' },
    { op: 'setSankey', id: 'flows', links: [{ from: 'In', to: 'Out', value: 2 }] },
    { op: 'wrapShapes', shapes: ['e', 'f'], label: 'E and F' },
    { op: 'createSubDiagram', shape: 'c', name: 'Inside C' },
    { op: 'addShape', id: 'deep', label: 'Deep', diagram: 'Inside C' },
    { op: 'addShape', id: 'deeper', label: 'Deeper', diagram: 'Inside C' },
    { op: 'connect', id: 'dd', from: 'deep', to: 'deeper', diagram: 'Inside C' },
    { op: 'createSubDiagram', shape: 'b', name: 'Inside B' },
    { op: 'saveView', name: 'Front door' },
    { op: 'setWorkKind', id: 'tax-form', name: 'Tax form' },
    { op: 'setDecision', title: 'Kept', why: 'It was agreed.', shapes: ['a'] },
    { op: 'setDecision', title: 'Later' },
    { op: 'setPhase', name: 'Pilot' },
    { op: 'setPhase', name: 'Scale' },
    { op: 'groupShapes', shapes: ['b', 'g'] },
    { op: 'setScenario', scenario: 'A day', about: 'An ordinary day', steps: [{ hop: 'ab', say: 'one', title: 'One', notes: 'aside' }], starts: [{ at: 'a', label: 'Morning' }], whatIfs: [{ name: 'Two at B', about: 'why', changes: [{ shape: 'b', set: { workers: 2 }, say: 'more hands' }] }] },
  ])
  // The run is kept before the movie is made: keeping a run writes the drawing's factory part anew.
  const keeping = withKeptRun(doc, runScenario(doc, { keep: 'Baseline' }, NOW).kept!)
  // Two movies: one of the run, and one that plays the story, so that an operation that writes the story's steps says what became of its camera marks.
  const filmed = applyOps(keeping, [
    { op: 'setMovie', movie: 'Film', run: 'A day', make: 'auto' },
    { op: 'setMovie', movie: 'Story film', story: 'A day', make: 'auto' },
  ]).doc
  return { ...filmed, files: addEntry(undefined, entry('notes.txt', factsOf(new TextEncoder().encode('notes'))))!.files }
})()

/** Every example that this walk sends for an operation: those that both walks send, then those that are here for a name. */
const examplesOf = (op: OpName): Sent[] => [...FIELD_EXAMPLES[op], ...(NAME_EXAMPLES[op] ?? [])]

/**
 * Calls that say a name of the drawing only where things stand in a certain way, most of them refused: each is
 * sent to the drawing whose names are marked, naming its things by those names.
 */
const ALSO: Partial<Record<OpName, Sent[]>> = {
  // In a diagram inside a shape, a layer that is not there: the refusal says which diagram.
  addShape: [{ label: 'D', diagram: 'Inside C', layer: 'Nobody here' }, { label: 'D', in: 'Zone', layer: 'top' }],
  updateShape: [{ shape: 'a', in: 'Zone', layer: 'top' }],
  updateLayer: [{ layer: 'Nobody here', diagram: 'Inside C' }],
  // An end inside a shape whose diagram holds nothing, and inside one that holds no such shape.
  // A loop that says its logic (the answer says what makes a run go round it), and the word on a connector between two shapes.
  connect: [{ from: 'b', to: 'a', fromInside: 'Nobody here' }, { from: 'c', to: 'a', fromInside: 'Nobody here' }, { from: 'a', to: 'a', logic: 'while' }, { from: 'a', to: 'b', logic: 'while' }],
  // The same on a connector that stands: brought onto one shape with the word, and the word where it joins two.
  updateConnector: [{ connector: 'ab', to: 'a', logic: 'while' }, { connector: 'ab', logic: 'recursive' }],
  // A diagram that is linked from inside itself.
  linkSubDiagram: [{ shape: 'deep', diagram: 'Inside C', to: 'Inside C' }],
  // A shape whose diagram inside holds nothing.
  unwrapShape: [{ shape: 'b' }],
  saveView: [{ name: 'Front door', diagram: 'Inside C' }],
  removeView: [{ view: 'Nobody here', diagram: 'Inside C' }],
  layout: [{ diagram: 'Inside C' }],
  // A step from a shape of a diagram inside to a shape of the main one.
  setScenario: [{ scenario: 'A day', steps: [{ hops: [{ from: 'deep', to: 'a' }], say: 'x' }] }],
}

/** The ways a text is laid at a field that an example leaves out: as it is, in a map, as a map's name, in a list, in a map in a list. */
const FORMS: ReadonlyArray<(text: string) => unknown> = [(text) => text, (text) => ({ zq: text }), (text) => ({ [text]: 'x' }), (text) => [text], (text) => [{ zq: text }]]

const peeked = vi.spyOn(Fields.prototype, 'peek')
const asked = vi.spyOn(Fields.prototype, 'wrote')

/** The fields that the operation looked at, each by its path inside the operation. */
function lookedAt(): string[] {
  const paths = new Set<string>()
  for (const spy of [peeked, asked]) spy.mock.calls.forEach(([key], call) => paths.add((spy.mock.contexts[call] as Fields).path(key)))
  return [...paths]
}

/** Every sentence that one operation says: what its answer holds of text and its warnings, or the refusal. */
function said(doc: ArchDocument, op: Sent): { sentences: string[]; refused: boolean } {
  try {
    const { results, warnings } = applyOps(doc, [op])
    return { sentences: [...textsIn(results), ...warnings], refused: false }
  } catch (error) {
    if (!(error instanceof OpError)) throw error
    return { sentences: [error.message], refused: true }
  }
}

const stepsOf = (path: string): Step[] => path.split(/[.[\]]+/).filter((step) => step !== '').map((step) => (/^\d+$/.test(step) ? Number(step) : step))
const pathOf = (steps: readonly Step[]): string => steps.map((step, at) => (typeof step === 'number' ? `[${step}]` : `${at === 0 ? '' : '.'}${step}`)).join('')
const isHolder = (value: unknown): value is Record<Step, unknown> => typeof value === 'object' && value !== null
const at = (from: unknown, steps: readonly Step[]): unknown => steps.reduce<unknown>((value, step) => (isHolder(value) ? value[step] : undefined), from)
/** A path with the place in its lists left out: the field, whichever item it is in. */
const fieldOf = (path: string): string => path.replace(/\[\d+\]/g, '[]')

/** Every text that a value holds, however deep. */
function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  return isHolder(value) ? Object.values(value).flatMap(textsIn) : []
}

/** A copy with `laid` at a path, or nothing where the value holds nothing for the path to stand in. */
function withAt<Value>(value: Value, steps: readonly Step[], laid: unknown): Value | undefined {
  const copy = structuredClone(value)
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

/** What a value holds, by its paths: every text, and every name of a map inside it. */
function written(value: unknown, steps: Step[] = []): { texts: Step[][]; names: Step[][] } {
  if (typeof value === 'string') return { texts: [steps], names: [] }
  if (!isHolder(value)) return { texts: [], names: [] }
  const inside = Object.keys(value).map((key) => written(value[key], [...steps, Array.isArray(value) ? Number(key) : key]))
  return {
    texts: inside.flatMap((one) => one.texts),
    names: [...(steps.length > 0 && !Array.isArray(value) ? Object.keys(value).map((key) => [...steps, key]) : []), ...inside.flatMap((one) => one.names)],
  }
}

/* ------------------------------------------------- the names that the drawing holds */

/** The plain drawing as its file holds it. */
const FILE: unknown = JSON.parse(serializeDocument(PLAIN))

/** The long text with a number of its own, so that a sentence tells which name it says. */
const numbered = (number: number): string => LONG.replace(TOKEN, `${TOKEN}${number}`)

/** What the file's reader makes of a file, or nothing where it refuses it. */
function read(file: unknown): ArchDocument | undefined {
  try {
    return parseDocument(JSON.stringify(file)).doc
  } catch {
    return undefined
  }
}

/** The texts of the file that its reader keeps as texts: the long text laid there alone is still in the drawing that is read. */
const HELD: Step[][] = written(FILE).texts.filter((steps, number) => JSON.stringify(read(withAt(FILE, steps, numbered(number))) ?? null).includes(`${TOKEN}${number} `))

/** The drawing that is read from the file with the long text at every text that the reader keeps. */
const MARKED: ArchDocument = read(HELD.reduce<unknown>((file, steps, number) => withAt(file, steps, numbered(number)), FILE))!
const MARKED_FILE: unknown = JSON.parse(serializeDocument(MARKED))

/** A text of the file by its kind: its path with the place in a list and the id in a table left out. */
function kindOf(steps: readonly Step[]): string {
  // A file's entry holds no id of its own: its table is named.
  const named = steps.map((step, index) => ((at(FILE, steps.slice(0, index + 1)) as { id?: unknown } | undefined)?.id === step || steps[index - 1] === 'files' ? '{}' : step))
  return fieldOf(pathOf(named))
}

/** Each honest name of the plain drawing with what the marked drawing holds in its place: of two things of one name, the first in the file. */
const RENAMED = new Map([...HELD].reverse().map((steps) => [at(FILE, steps) as string, at(MARKED_FILE, steps) as string]))

/** The example as a caller sends it who names each thing by the name that the marked drawing holds. */
function named<Value>(value: Value): Value {
  if (typeof value === 'string') return (RENAMED.get(value) ?? value) as Value
  if (!isHolder(value)) return value
  if (Array.isArray(value)) return value.map((one) => named(one)) as Value
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, named(one)])) as Value
}

/** What a sentence says against the rule where no number tells which name it is. */
const UNTOLD = 'a text that no number tells'

/** The kinds of the names that a sentence says against the rule: each name is told by the number at its head, and read up to the next. */
function kindsBroken(sentence: string): string[] {
  const sayings = sentence.split(new RegExp(`(?=${TOKEN}\\d+ )`)).filter((saying) => saying.startsWith(TOKEN) && broken(saying).length > 0)
  return [...new Set(sayings.map((saying) => kindOf(HELD[Number.parseInt(saying.slice(TOKEN.length), 10)])))]
}

/* ------------------------------------------------------------------------ the walk */

/** A sentence that breaks the rule: where the walk met it, how it breaks the rule, and the sentence. */
interface Red {
  op: OpName
  /** What the sentence says back: a field of the operation, or a kind of name that the drawing holds. */
  of: string
  how: string[]
  sentence: string
}

interface Walked {
  reds: Red[]
  fields: string[]
  sentences: number
}

/** One operation walked: the marked text at every field it looks at and at every text and name it is sent, and the drawing's own names in what it says. */
function walked(op: OpName): Walked {
  const reds: Red[] = []
  const fields = new Set<string>()
  let sentences = 0

  /** One call read: every sentence that breaks the rule is laid in the list, once for each thing that `saidBack` finds it saying so. */
  const readCall = (doc: ArchDocument, sent: Sent | undefined, saidBack: (sentence: string) => string[]): void => {
    if (sent === undefined) return
    for (const sentence of said(doc, { op, ...sent }).sentences) {
      sentences += 1
      const how = broken(sentence)
      if (how.length === 0) continue
      const found = saidBack(sentence)
      for (const of of found.length > 0 ? found : [UNTOLD]) reds.push({ op, of, how, sentence })
    }
  }
  /** A call on the plain drawing with the marked text at a field: what breaks the rule there is the caller's text. */
  const readField = (sent: Sent | undefined, field: string): void => readCall(PLAIN, sent, () => [`the field ${field}`])
  /** A call on the marked drawing: what breaks the rule there is a name that the drawing holds. */
  const readNames = (sent: Sent | undefined): void => readCall(MARKED, sent, (sentence) => kindsBroken(sentence).map((kind) => `the drawing's ${kind}`))

  for (const example of examplesOf(op)) {
    peeked.mockClear()
    asked.mockClear()
    const plain = said(PLAIN, { op, ...example })
    const looked = lookedAt()
    expect(plain.refused, `${op}: the example ${JSON.stringify(example)} is taken: ${plain.sentences[0]}`).toBe(false)
    readNames(named(example))
    const sent = written(example)
    for (const path of new Set([...looked, ...sent.texts.map(pathOf)])) {
      const steps = stepsOf(path)
      const given = at(example, steps)
      if (isHolder(given)) continue
      const field = fieldOf(path)
      fields.add(`${op} ${field}`)
      for (const form of given === undefined ? FORMS : FORMS.slice(0, 1)) {
        for (const text of [SHORT, MIDDLE, LONG]) readField(withAt(example, steps, form(text)), field)
        readNames(withAt(named(example), steps, form(NOBODY)))
      }
      // A thing that is named with a slip of one letter: the refusal offers the name that is near.
      const name = typeof given === 'string' ? RENAMED.get(given) : undefined
      if (name !== undefined) readNames(withAt(named(example), steps, name.slice(0, -1)))
    }
    for (const steps of sent.names) {
      const field = `${fieldOf(pathOf(steps.slice(0, -1)))} (a name)`
      fields.add(`${op} ${field}`)
      for (const text of [SHORT, MIDDLE, LONG]) readField(withNameAt(example, steps, text), field)
    }
  }
  for (const call of ALSO[op] ?? []) readNames(named(call))
  return { reds, fields: [...fields], sentences }
}

/** A sentence as a failure prints it: its filler counted, its marks written out, its first four hundred units. */
const legible = (sentence: string): string =>
  sentence
    .replace(new RegExp(`${FILLER}{8,}`, 'g'), (run) => `<${run.length} ${FILLER}>`)
    .replace(/[^\x20-\x7e]/g, (mark) => `\\u${mark.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .slice(0, 400)

/** The kinds of name that the walk finds in the drawing's file: every text of it that the file's reader keeps. */
const NAMES: readonly string[] = [
  'decisions.records[].about[].name',
  'decisions.records[].title',
  'decisions.records[].why',
  'diagrams.{}.edges.{}.label',
  'diagrams.{}.layers[].name',
  'diagrams.{}.name',
  'diagrams.{}.nodes.{}.label',
  'edges.{}.label',
  'explanations.{}.blocks[].runs[].text',
  'factory.kept[].name',
  'factory.kept[].scenarioName',
  'factory.kinds[].name',
  'factory.movies[].name',
  'factory.scenarios[].about',
  'factory.scenarios[].name',
  'factory.scenarios[].starts[].label',
  'factory.scenarios[].steps[].notes',
  'factory.scenarios[].steps[].say',
  'factory.scenarios[].steps[].title',
  'factory.scenarios[].whatIfs[].about',
  'factory.scenarios[].whatIfs[].changes[].say',
  'factory.scenarios[].whatIfs[].name',
  'files.{}.name',
  'layers[].name',
  'loops.{}.backLabel',
  'loops.{}.outLabel',
  'name',
  'nodes.{}.label',
  'phases[].name',
  'views[].name',
]

/**
 * The sentences that the walk finds breaking the rule, each told by words of its own: where it is written, the
 * operations that say it, and what it says back so (a field of the operation, or a kind of name that the
 * drawing holds). A sentence is told by the first row whose words it has. A row here must still break the
 * rule: the case fails when it no longer does, and the row then leaves this list.
 */
const KNOWN: ReadonlyArray<{ says: string; place: string; ops: readonly OpName[]; of: readonly string[] }> = [
  // The layout carries the group of b and g as it stands, which leaves connector ab through g, and says the finding.
  { says: 'runs through', place: 'src/api/checkShared.ts, nameConnector: the label of a connector in a finding', ops: ['layout'], of: ["the drawing's edges.{}.label"] },
]

describe('what an operation says of a text', () => {
  it('has examples here for every operation of the app\'s list', () => {
    expect(Object.keys(FIELD_EXAMPLES).sort()).toEqual([...OP_NAMES].sort())
  })

  it('of the examples here, those of two operations alone take a shape into another diagram with the id that it had: the two that a decision follows at once', () => {
    const where = (doc: ArchDocument): Map<string, string | null> => new Map(liveDiagrams(doc).flatMap(({ id, content }) => Object.keys(content.nodes).map((shape) => [shape, id] as const)))
    const stood = where(PLAIN)
    const movesOne = (op: OpName, example: Sent): boolean => {
      const stands = where(applyOps(PLAIN, [{ op, ...example }]).doc)
      return [...stood].some(([shape, diagram]) => stands.has(shape) && stands.get(shape) !== diagram)
    }
    expect(OP_NAMES.filter((op) => examplesOf(op).some((example) => movesOne(op, example)))).toEqual(MOVES_BETWEEN_DIAGRAMS)
  })

  it('of the examples here, an operation around which the layers are not counted (addShape, copyShapes, insertDiagram, connect, updateConnector, fix, markIntended, an updateShape that names no "layer" and no "in", a setSankey that names no "replace") leaves no layer of any diagram with fewer things than it had; an updateShape that names "layer" or "in", also as null, and a setSankey that names "replace", as true, false or null, are counted', () => {
    const onLayers = (doc: ArchDocument): Map<string | null, Record<string, number>> => new Map(liveDiagrams(doc).map(({ id, content }) => [id, thingsOnLayers(content.nodes)] as const))
    const stood = onLayers(PLAIN)
    const notCounted = OP_NAMES.flatMap((op) => examplesOf(op).filter((example) => takesNothingOffALayer(op, example)).map((example) => ({ op, example })))
    expect(new Set(notCounted.map(({ op }) => op))).toEqual(new Set(['addShape', 'copyShapes', 'insertDiagram', 'connect', 'updateShape', 'updateConnector', 'setSankey', 'fix', 'markIntended']))
    for (const { op, example } of notCounted) {
      const stands = onLayers(applyOps(PLAIN, [{ op, ...example }]).doc)
      for (const [diagram, layers] of stood) {
        for (const [layer, things] of Object.entries(layers)) expect(stands.get(diagram)?.[layer] ?? 0, `${op} ${JSON.stringify(example)}: layer ${layer}`).toBeGreaterThanOrEqual(things)
      }
    }
    for (const named of [{ layer: 'top' }, { layer: null }, { in: 'Zone' }, { in: null }]) expect(takesNothingOffALayer('updateShape', { shape: 'a', ...named }), JSON.stringify(named)).toBe(false)
    for (const replace of [true, false, null]) expect(takesNothingOffALayer('setSankey', { sankey: 'flows', replace }), `replace ${replace}`).toBe(false)
  })

  const all: Walked = { reds: [], fields: [], sentences: 0 }

  it.each(OP_NAMES)('%s: is read at every field the operation looks at, and for every name that the drawing holds', (op) => {
    const one = walked(op)
    all.reds.push(...one.reds)
    all.fields.push(...one.fields)
    all.sentences += one.sentences
  })

  it('finds these kinds of name in the drawing\'s file, each still marked as a file may hold it', () => {
    expect([...new Set(HELD.map(kindOf))].sort()).toEqual([...NAMES].sort())
    for (const steps of HELD) expect(HIDDEN.some((mark) => (at(MARKED_FILE, steps) as string).includes(mark)), kindOf(steps)).toBe(true)
  })

  it('walks so many fields, and reads more than thirteen thousand sentences', () => {
    // A floor alone: the fields are held one by one where the walk of what an operation keeps ends (src/persistence/kept/operation-fields.txt).
    expect(new Set(all.fields).size).toBeGreaterThan(800)
    expect(all.sentences).toBeGreaterThan(13_000)
  })

  it('keeps the rule in every sentence but those of the list, and each of those still breaks it', () => {
    const met = KNOWN.map(() => ({ ops: new Set<OpName>(), of: new Set<string>() }))
    const others = new Set<string>()
    for (const red of all.reds) {
      const row = KNOWN.findIndex((known) => red.sentence.includes(known.says))
      if (row < 0) others.add(`${red.op}, ${red.of}: ${red.how.join(', ')}: ${legible(red.sentence)}`)
      met[row]?.ops.add(red.op)
      met[row]?.of.add(red.of)
    }
    expect([...others]).toEqual([])
    expect(met.map(({ ops, of }, row) => ({ says: KNOWN[row].says, ops: [...ops].sort(), of: [...of].sort() }))).toEqual(KNOWN.map(({ says, ops, of }) => ({ says, ops: [...ops].sort(), of: [...of].sort() })))
  })
})
