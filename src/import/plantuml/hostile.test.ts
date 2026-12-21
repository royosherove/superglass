import { describe, expect, it } from 'vitest'
import { seeded } from '../../geometry/testing/sankeysByHand'
import { itByTheClock, quickestOf } from '../../testing/time'
import type { End } from '../laid'
import { IMPORT_LIMITS } from '../limits'
import { importer } from './index'
import { PLANTUML_LIMITS } from './limits'
import { diagramOf, drawnOf, fileOf, leftOutOfFile, refusalOf, walked } from './testing/text'

/** A line of that many characters, made of one piece again and again after a beginning. */
const lineOf = (length: number, begins: string, piece: string): string => (begins + piece.repeat(Math.ceil(length / piece.length))).slice(0, length)

/** Lines that a pattern with two ways to take one sign would read for seconds: signs of an arrow, letters that are an end of an arrow and a name, marks that open and never close. */
const SLOW_FOR_A_PATTERN: ReadonlyArray<readonly [begins: string, piece: string]> = [
  ['', '-o'],
  ['', 'o-'],
  ['a ', '-'],
  ['a -', 'o'],
  ['a ', '-o'],
  ['a ', '<|'],
  ['a -', '[x]-'],
  ['a -', '['],
  ['a --> b : ', '[['],
  ['a --> b : ', '<img:'],
  ['component "', '[[x]]'],
  ['component a ', '<<'],
  ['component a ', '<<x>>'],
  ['a --> b : ', '<<'],
  ['a --> b : ', '<<x>>'],
  ['a --> b : ', '**'],
  ['a --> b : ', '**x'],
  ['a --> b : ', '//x--'],
  ['a --> b : ', '<b'],
  ['a --> b : ', '<color:'],
  ['a --> b : ', '</'],
  ['note ', ' as '],
  ['(', '('],
  [':', ':'],
  ['"', '" '],
]

const fileOfLines = (length: number): Uint8Array => diagramOf('component a', 'component b', ...SLOW_FOR_A_PATTERN.map(([begins, piece]) => lineOf(length, begins, piece)))

const ASKED = ['charCodeAt', 'charAt', 'startsWith', 'endsWith', 'includes', 'indexOf', 'lastIndexOf', 'slice', 'trim', 'split'] as const

/** How many signs a search of a text passes at the most: from where it begins to where it finds, or to the end. Any other ask counts as one. */
function passedBy(name: string, text: string, given: readonly unknown[], answer: unknown): number {
  const from = typeof given[1] === 'number' ? given[1] : 0
  if (name === 'indexOf') return Math.max(1, (typeof answer === 'number' && answer >= 0 ? answer : text.length) - from)
  if (name === 'includes') return Math.max(1, text.length - from)
  if (name === 'lastIndexOf') return Math.max(1, text.length - (typeof answer === 'number' && answer >= 0 ? answer : 0))
  return 1
}

/** How much the work asks of its texts: one for each ask of a sign, a part or a place, and for a search the signs that it passes. */
function askedOfTexts(work: () => void): number {
  const text = String.prototype as unknown as Record<string, (...given: unknown[]) => unknown>
  const kept = ASKED.map((name) => text[name])
  let asked = 0
  ASKED.forEach((name, at) => {
    text[name] = function (this: string, ...given: unknown[]): unknown {
      const answer = Reflect.apply(kept[at], this, given)
      asked += passedBy(name, String(this), given, answer)
      return answer
    }
  })
  try {
    work()
  } finally {
    ASKED.forEach((name, at) => {
      text[name] = kept[at]
    })
  }
  return asked
}

describe('a PlantUML file with long lines', () => {
  it('walks each line once: lines eight times as long ask little more than eight times as much of their texts', () => {
    const short = askedOfTexts(() => walked(fileOfLines(PLANTUML_LIMITS.lineCharacters / 8)))
    const long = askedOfTexts(() => walked(fileOfLines(PLANTUML_LIMITS.lineCharacters)))
    expect(short).toBeGreaterThan(SLOW_FOR_A_PATTERN.length)
    expect(long / short).toBeLessThan(12)
  })

  it('reads each of them to an end: a drawing or a refusal, and the two declared shapes stand', () => {
    const end = walked(fileOfLines(PLANTUML_LIMITS.lineCharacters))
    expect('drawn' in end && end.drawn.shapes.slice(0, 2)).toEqual([
      { kind: 'box', label: 'a' },
      { kind: 'box', label: 'b' },
    ])
  })

  itByTheClock('reads lines of 16,384 dashes and letters o, and their kin, within a tenth of a second', () => {
    const file = fileOfLines(PLANTUML_LIMITS.lineCharacters)
    expect(quickestOf(5, () => walked(file))).toBeLessThan(100)
  })
})

/** Lines of a body that a pattern would read for seconds, or that one search for a sign would walk whole: the signs of a separator, a mark and a link that never close, braces that never close. */
const SLOW_IN_A_BODY: ReadonlyArray<readonly [begins: string, piece: string]> = [
  ['', '-'],
  ['', '.'],
  ['', '='],
  ['', '_'],
  ['', '<'],
  ['', '-x'],
  ['--', 'x'],
  ['-- ', '- '],
  ['+', '{'],
  ['{static', ' '],
  ['', '[['],
  ['', '<b'],
  ['', '**'],
  ['', '<img:'],
]

const bodyOfLines = (length: number): Uint8Array => diagramOf('class a {', ...SLOW_IN_A_BODY.map(([begins, piece]) => lineOf(length, begins, piece)), '}')

/** A class of that many members, each a field of a name of its own. */
const members = (count: number): string[] => Array.from({ length: count }, (_, at) => `+m${at}: int`)
/** A file of one class with these lines after the line that declares it: joined here, since a call does not take 100,000 lines one by one. */
const classOf = (lines: readonly string[], declared = 'class Crate {', closed = ['}']): Uint8Array => fileOf(['@startuml', declared, ...lines, ...closed, '@enduml'].join('\n'))

describe('a PlantUML file with a body of very many or very long lines', () => {
  it('is refused as a file of more than 50,000 lines where a class holds 100,000 members', () => {
    expect(refusalOf(classOf(members(100_000)))).toEqual({ kind: 'own', key: 'lines' })
  })

  it('opens a class of 49,000 members as one box of its name and twenty lines, counts it once, and asks less of its texts than of the same lines outside a body', () => {
    const lines = members(49_000)
    const file = classOf(lines)
    expect(drawnOf(file).shapes).toEqual([{ kind: 'box', label: ['Crate', ...lines.slice(0, PLANTUML_LIMITS.memberLines)].join('\n') }])
    expect(leftOutOfFile(file)).toEqual({ members: 1 })
    const inside = askedOfTexts(() => walked(file))
    const outside = askedOfTexts(() => walked(classOf(lines, 'class Crate', [])))
    expect(inside).toBeLessThan(outside)
  })

  itByTheClock('reads a class of 49,000 members within a fifth of a second', () => {
    const file = classOf(members(49_000))
    expect(quickestOf(5, () => walked(file))).toBeLessThan(200)
  })

  it('keeps no more than a million characters of the labels of 450 classes of twenty members of 200 signs, and refuses 1,000 of them as a file that is too large', () => {
    const member = 'word '.repeat(PLANTUML_LIMITS.memberCharacters / 5).replace(/ $/, 's')
    const classes = (count: number): Uint8Array => diagramOf(...Array.from({ length: count }, (_, at) => [`class C${at} {`, ...Array.from({ length: PLANTUML_LIMITS.memberLines }, () => member), '}']).flat())
    const drawn = drawnOf(classes(450))
    const kept = drawn.shapes.reduce((sum, shape) => sum + shape.label.length, 0)
    expect(drawn.shapes).toHaveLength(450)
    expect(kept).toBeLessThanOrEqual(IMPORT_LIMITS.labelCharactersInAll)
    expect(kept).toBeGreaterThan(IMPORT_LIMITS.labelCharactersInAll - PLANTUML_LIMITS.memberLines * (PLANTUML_LIMITS.memberCharacters + 1))
    expect(refusalOf(classes(IMPORT_LIMITS.laidOfEach))).toEqual({ kind: 'tooLarge' })
  })

  it('walks each long line of a body once: lines eight times as long ask little more than eight times as much of their texts', () => {
    const short = askedOfTexts(() => walked(bodyOfLines(PLANTUML_LIMITS.lineCharacters / 8)))
    const long = askedOfTexts(() => walked(bodyOfLines(PLANTUML_LIMITS.lineCharacters)))
    expect(short).toBeGreaterThan(SLOW_IN_A_BODY.length)
    expect(long / short).toBeLessThan(12)
  })

  itByTheClock('reads lines of 16,384 dashes, dots, equals signs, underlines and opening angle brackets inside a body within a tenth of a second', () => {
    const file = bodyOfLines(PLANTUML_LIMITS.lineCharacters)
    expect(drawnOf(file).shapes).toHaveLength(1)
    expect(quickestOf(5, () => walked(file))).toBeLessThan(100)
  })

  it('cleans a member that holds a control sign, a sign that turns the line or a tag as the label of any shape is cleaned', async () => {
    const sign = String.fromCodePoint
    const tag = (word: string): string => `${sign(60)}${word}${sign(62)}`
    const hostile = `pay${sign(0x1b)}[31m${sign(0x202e)}now${tag('script')}x${tag('/script')}${sign(7)} and then`
    const read = await importer.read(diagramOf(`component "${hostile}" as c`, 'class Crate {', hostile, '}'), 'plan.puml')
    const [asName, asMember] = 'doc' in read ? Object.values(read.doc.nodes).map((node) => node.label) : []
    expect(asMember).toBe(`Crate\n${asName}`)
    for (const code of [0x1b, 7]) expect(asMember).not.toContain(sign(code))
  })
})

const sign = String.fromCodePoint
const [COMMA, QUOTE, DOLLAR, EQUALS, OPENS, CLOSES, APOSTROPHE] = [44, 34, 36, 61, 40, 41, 39].map((code) => sign(code))

/** What a line that calls a macro of the table may go on as, where a careless walk would read it again and again: each made of its code points. */
const SLOW_IN_A_CALL: readonly string[] = [COMMA, QUOTE, QUOTE + COMMA, DOLLAR, EQUALS, DOLLAR + 'a' + EQUALS, DOLLAR + 'a' + EQUALS + QUOTE, OPENS, CLOSES, 'x', 'x ', ' ', APOSTROPHE + ' ']
const CALLED = ['Person', 'Container', 'System_Boundary', 'Node', 'Rel', 'RelIndex', 'LAYOUT_TOP_DOWN', 'Lay_D']

const callsOfLines = (length: number): Uint8Array =>
  diagramOf('Person(a, "A")', 'Person(b, "B")', ...CALLED.flatMap((name) => SLOW_IN_A_CALL.map((piece) => lineOf(length, name + OPENS, piece))))

/** So many lines, each made by its number, joined here: a call does not take 49,000 lines one by one. */
const linesOf = (count: number, line: (at: number) => string): Uint8Array => fileOf(['@startuml', ...Array.from({ length: count }, (_, at) => line(at)), '@enduml'].join('\n'))
const persons = (count: number): Uint8Array => linesOf(count, (at) => `Person(p${at}, "P${at}")`)
const relations = (count: number): Uint8Array => linesOf(count, (at) => `Rel(a, b, "r${at}")`)

describe('a PlantUML file of the macros of the C4 model that is made to be slow or large', () => {
  it('walks each long line of a call once: lines eight times as long ask less than twelve times as much of their texts', () => {
    const short = askedOfTexts(() => walked(callsOfLines(PLANTUML_LIMITS.lineCharacters / 8)))
    const long = askedOfTexts(() => walked(callsOfLines(PLANTUML_LIMITS.lineCharacters)))
    expect(short).toBeGreaterThan(CALLED.length * SLOW_IN_A_CALL.length)
    expect(long / short).toBeLessThan(12)
  })

  it('draws nothing of such a line: the two persons stand, and each line that is no look is counted as not read', () => {
    const file = callsOfLines(PLANTUML_LIMITS.lineCharacters)
    expect(drawnOf(file).shapes.map((shape) => shape.label)).toEqual(['A\n[Person]', 'B\n[Person]'])
    expect(drawnOf(file).zones).toEqual([])
    expect(drawnOf(file).connectors).toEqual([])
    expect(leftOutOfFile(file)).toEqual({ notRead: (CALLED.length - 2) * SLOW_IN_A_CALL.length })
  })

  itByTheClock('reads lines of 16,384 commas, quotes, dollar signs, equals signs and parentheses after the name of a macro within a tenth of a second', () => {
    const file = callsOfLines(PLANTUML_LIMITS.lineCharacters)
    expect(quickestOf(5, () => walked(file))).toBeLessThan(100)
  })

  it('does not read a line of a macro of more than 16,384 characters, and counts it', () => {
    const long = `Person(late, "${'x'.repeat(PLANTUML_LIMITS.lineCharacters)}")`
    const file = diagramOf('Person(a, "A")', long, `Rel(a, late, "${'x'.repeat(PLANTUML_LIMITS.lineCharacters)}")`)
    expect(drawnOf(file).shapes.map((shape) => shape.label)).toEqual(['A\n[Person]'])
    expect(leftOutOfFile(file)).toEqual({ notRead: 2 })
  })

  it('refuses 49,000 persons, and 49,000 relations between two names, with the count of each, and opens 1,000 of either', () => {
    const most = IMPORT_LIMITS.laidOfEach
    expect(refusalOf(persons(49_000))).toEqual({ kind: 'tooMany', shapes: 49_000, connectors: 0, most })
    expect(refusalOf(relations(49_000))).toEqual({ kind: 'tooMany', shapes: 2, connectors: 49_000, most })
    expect(refusalOf(linesOf(most + 1, (at) => (at % 2 === 0 ? `Person(p${at}, "P")` : `Boundary(b${at}, "B")`)))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: 0, most })
    expect(drawnOf(persons(most)).shapes).toHaveLength(most)
    expect(drawnOf(relations(most)).connectors).toHaveLength(most)
    expect(drawnOf(relations(most)).shapes).toHaveLength(2)
  })

  it('reads each person and each relation once: eight times as many ask less than twelve times as much of their texts', () => {
    for (const lines of [persons, relations]) {
      const few = askedOfTexts(() => walked(lines(49_000 / 8)))
      const many = askedOfTexts(() => walked(lines(49_000)))
      expect(few).toBeGreaterThan(49_000 / 8)
      expect(many / few).toBeLessThan(12)
    }
  })

  itByTheClock('refuses 49,000 persons, and 49,000 relations, within half a second each', () => {
    for (const file of [persons(49_000), relations(49_000)]) expect(quickestOf(5, () => walked(file))).toBeLessThan(500)
  })

  it('is refused whole past 2 MB and past 50,000 lines, before a macro is told', () => {
    expect(refusalOf(new Uint8Array(PLANTUML_LIMITS.fileBytes + 1).fill(80))).toEqual({ kind: 'tooLarge' })
    expect(refusalOf(linesOf(PLANTUML_LIMITS.lines, () => 'Person(p, "P")'))).toEqual({ kind: 'own', key: 'lines' })
  })

  it('names no shape by an alias of more than 200 characters: a relation to it is not read', () => {
    const alias = 'a'.repeat(PLANTUML_LIMITS.name + 1)
    const file = diagramOf(`Person(${alias}, "Long")`, `Person(${alias}, "Again")`, 'Person(b, "B")', `Rel(b, ${alias}, "asks")`, `Rel(b, ${alias.slice(1)}, "asks")`)
    expect(drawnOf(file).shapes.map((shape) => shape.label)).toEqual(['Long\n[Person]', 'Again\n[Person]', 'B\n[Person]', alias.slice(1)])
    expect(drawnOf(file).connectors).toHaveLength(1)
    expect(leftOutOfFile(file)).toEqual({ notRead: 1 })
  })

  it('keeps 10,000 characters of the name, the kind and the description of a box together, and a million of all the labels of a file', () => {
    const words = 'x'.repeat(8_000)
    const one = drawnOf(diagramOf(`Container(a, "${words}", "Go", "${words}")`))
    expect(one.shapes[0].label).toHaveLength(IMPORT_LIMITS.labelCharacters)
    const half = words.slice(0, 5_000)
    const many = linesOf(150, (at) => `Container(c${at}, "${half}", "Go", "${half}")`)
    const labels = drawnOf(many).shapes.map((shape) => shape.label.length)
    expect(labels).toHaveLength(150)
    expect(labels.reduce((sum, length) => sum + length, 0)).toBe(IMPORT_LIMITS.labelCharactersInAll)
    expect(leftOutOfFile(many)).toEqual({ notRead: 50 })
  })
})

const [COLON, BRACE, STAR, ANGLES, HASH] = [sign(58), sign(123), sign(91) + sign(42) + sign(93), sign(60) + sign(60), sign(35)]

/** What a line of a state diagram may go on as, where a careless walk would read it again and again: each made of its code points. */
const SLOW_IN_A_STATE: readonly string[] = [QUOTE, ANGLES, ANGLES + 'x' + sign(62) + sign(62), COLON, BRACE, STAR, HASH, 'w']
/** How such a line begins: with the word state, with a name and a colon, with the star and an arrow. */
const STATE_LINES_BEGIN = ['state ', 'state Idle ', 'state Idle as ', 'Idle ' + COLON + ' ', 'state Idle ' + COLON, STAR + ' --> ', 'Idle --> ', STAR + ' ']

const statesOfLines = (length: number): Uint8Array =>
  diagramOf(STAR + ' --> Idle', ...STATE_LINES_BEGIN.flatMap((begins) => SLOW_IN_A_STATE.map((piece) => lineOf(length, begins, piece))))

const states = (count: number): Uint8Array => linesOf(count, (at) => `state s${at}`)
const transitions = (count: number): Uint8Array => linesOf(count, (at) => (at === 0 ? 'state a' : 'a --> b'))
const descriptions = (count: number): Uint8Array => linesOf(count, (at) => (at === 0 ? 'state Idle' : `Idle ${COLON} line ${at}`))
const START = { kind: 'ellipse', label: '', sign: 'dot' }

describe('a PlantUML state diagram that is made to be slow or large', () => {
  it('walks each long line once: lines eight times as long ask less than twelve times as much of their texts', () => {
    const short = askedOfTexts(() => walked(statesOfLines(PLANTUML_LIMITS.lineCharacters / 8)))
    const long = askedOfTexts(() => walked(statesOfLines(PLANTUML_LIMITS.lineCharacters)))
    expect(short).toBeGreaterThan(STATE_LINES_BEGIN.length * SLOW_IN_A_STATE.length)
    expect(long / short).toBeLessThan(12)
  })

  it('reads each of them to an end: the start and the first state stand, and no label is longer than a label may be', () => {
    const { shapes } = drawnOf(statesOfLines(PLANTUML_LIMITS.lineCharacters))
    expect(shapes[0]).toEqual(START)
    expect(shapes[1]).toMatchObject({ kind: 'roundedBox' })
    expect(Math.max(...shapes.map((shape) => shape.label.length))).toBeLessThanOrEqual(IMPORT_LIMITS.labelCharacters)
  })

  itByTheClock('reads lines of 16,384 quotes, angle brackets, colons, braces and stars in a state diagram within a tenth of a second', () => {
    const file = statesOfLines(PLANTUML_LIMITS.lineCharacters)
    expect(quickestOf(5, () => walked(file))).toBeLessThan(100)
  })

  it('does not read a line of more than 16,384 characters, and counts it', () => {
    const past = PLANTUML_LIMITS.lineCharacters
    const file = diagramOf('state Idle', `state ${'w'.repeat(past)}`, `Idle ${COLON} ${'w'.repeat(past)}`, `${STAR} --> ${'w'.repeat(past)}`)
    expect(drawnOf(file).shapes).toEqual([{ kind: 'roundedBox', label: 'Idle' }])
    expect(leftOutOfFile(file)).toEqual({ notRead: 3 })
  })

  it('refuses 49,000 states, and 49,000 transitions between two names, with the count of each, and opens 49,000 lines of a description as one state of twenty lines', () => {
    const most = IMPORT_LIMITS.laidOfEach
    expect(refusalOf(states(49_000))).toEqual({ kind: 'tooMany', shapes: 49_000, connectors: 0, most })
    expect(refusalOf(transitions(49_000))).toEqual({ kind: 'tooMany', shapes: 2, connectors: 48_999, most })
    const described = descriptions(49_000)
    expect(drawnOf(described).shapes).toEqual([{ kind: 'roundedBox', label: ['Idle', ...Array.from({ length: PLANTUML_LIMITS.memberLines }, (_, at) => `line ${at + 1}`)].join('\n') }])
    expect(leftOutOfFile(described)).toEqual({ descriptions: 1 })
  })

  it('opens 1,000 shapes and zones together, the start and the end among them, and 1,000 connectors, and refuses one more of either', () => {
    const most = IMPORT_LIMITS.laidOfEach
    const head = [`${STAR} --> s1`, `s1 --> ${STAR}`, `state z ${BRACE}`, sign(125)]
    const full = (count: number): Uint8Array => linesOf(count, (at) => head[at] ?? `state s${at}`)
    const drawn = drawnOf(full(most))
    expect([drawn.shapes.length, drawn.zones.length]).toEqual([most - 1, 1])
    expect(refusalOf(full(most + 1))).toEqual({ kind: 'tooMany', shapes: most + 1, connectors: 2, most })
    expect(drawnOf(transitions(most + 1)).connectors).toHaveLength(most)
    expect(refusalOf(transitions(most + 2))).toEqual({ kind: 'tooMany', shapes: 2, connectors: most + 1, most })
  })

  it('reads each state, each transition and each line of a description once: eight times as many ask less than twelve times as much of their texts', () => {
    for (const lines of [states, transitions, descriptions]) {
      const few = askedOfTexts(() => walked(lines(49_000 / 8)))
      const many = askedOfTexts(() => walked(lines(49_000)))
      expect(few).toBeGreaterThan(49_000 / 8)
      expect(many / few).toBeLessThan(12)
    }
  })

  it('reads the lines before the one that tells a state diagram twice and no more: told last, it asks less than three times what it asks told first', () => {
    const lines = Array.from({ length: 6_000 }, (_, at) => `c${at % 400} --> c${(at + 1) % 400} ${COLON} step ${at}`)
    const first = askedOfTexts(() => walked(diagramOf('state c0', ...lines)))
    const last = askedOfTexts(() => walked(diagramOf(...lines, 'state c0')))
    expect(last / first).toBeLessThan(3)
  })

  itByTheClock('reads 49,000 states, 49,000 transitions and 49,000 lines of a description within half a second each', () => {
    for (const file of [states(49_000), transitions(49_000), descriptions(49_000)]) expect(quickestOf(5, () => walked(file))).toBeLessThan(500)
  })

  it('is refused whole past 2 MB and past 50,000 lines, before a state is told', () => {
    expect(refusalOf(new Uint8Array(PLANTUML_LIMITS.fileBytes + 1).fill(115))).toEqual({ kind: 'tooLarge' })
    expect(refusalOf(states(PLANTUML_LIMITS.lines))).toEqual({ kind: 'own', key: 'lines' })
  })

  it('joins a state with braces past the 32nd in one another to the 32nd and counts it, 10,000 deep with no deep call, and ends a brace that never closes with the block', () => {
    const deep = linesOf(10_001, (at) => (at < 10_000 ? `state s${at} ${BRACE}` : 'state Core'))
    const drawn = drawnOf(deep)
    expect(drawn.zones).toHaveLength(IMPORT_LIMITS.zonesDeep)
    expect(drawn.zones[31]).toEqual({ label: 's31', zone: 30 })
    expect(drawn.shapes).toEqual([{ kind: 'roundedBox', label: 'Core', zone: 31 }])
    expect(leftOutOfFile(deep)).toEqual({ merged: 10_000 - IMPORT_LIMITS.zonesDeep })
  })

  it('counts as not read a note that never closes, a line whose quote never closes and a closing brace with nothing open', () => {
    const closes = sign(125)
    const quote = diagramOf('state Idle', `state ${QUOTE}never closed`, `Idle --> ${QUOTE}never closed`, closes)
    expect(drawnOf(quote).shapes).toEqual([{ kind: 'roundedBox', label: 'Idle' }])
    expect(leftOutOfFile(quote)).toEqual({ notRead: 3 })
    const note = diagramOf('state Idle', 'note left of Idle', 'state Swallowed', `${STAR} --> Idle`)
    expect(drawnOf(note).shapes).toEqual([{ kind: 'roundedBox', label: 'Idle' }])
    expect(leftOutOfFile(note)).toEqual({ notes: 1, notRead: 1 })
  })

  it('names no state by a name of more than 200 characters: a transition to it and a line of its description are not read', () => {
    const long = 'n'.repeat(PLANTUML_LIMITS.name + 1)
    const file = diagramOf('state Idle', `Idle --> ${long}`, `${long} ${COLON} waits`, `Idle --> ${long.slice(1)}`, `${long.slice(1)} ${COLON} waits`)
    expect(drawnOf(file).shapes.map((shape) => shape.label)).toEqual(['Idle', `${long.slice(1)}\nwaits`])
    expect(leftOutOfFile(file)).toEqual({ notRead: 2 })
  })

  it('keeps 10,000 characters of the name and the description of a state together, and a million of all the labels of a file', () => {
    const line = 'word '.repeat(PLANTUML_LIMITS.memberCharacters / 5).replace(/ $/, 's')
    const described = (count: number, name: (at: number) => string): Uint8Array =>
      diagramOf(...Array.from({ length: count }, (_, at) => [`state ${QUOTE}${name(at)}${QUOTE} as s${at}`, ...Array.from({ length: PLANTUML_LIMITS.memberLines }, () => `s${at} ${COLON} ${line}`)]).flat())
    const [one] = drawnOf(described(1, () => 'x'.repeat(9_000))).shapes
    expect(one.label).toHaveLength(IMPORT_LIMITS.labelCharacters)
    expect(leftOutOfFile(described(1, () => 'x'.repeat(9_000)))).toEqual({ descriptions: 1 })
    const drawn = drawnOf(described(450, (at) => `S${at}`))
    const kept = drawn.shapes.reduce((sum, shape) => sum + shape.label.length, 0)
    expect(drawn.shapes).toHaveLength(450)
    expect(kept).toBeLessThanOrEqual(IMPORT_LIMITS.labelCharactersInAll)
    expect(kept).toBeGreaterThan(IMPORT_LIMITS.labelCharactersInAll - PLANTUML_LIMITS.memberLines * (PLANTUML_LIMITS.memberCharacters + 1))
  })

  it('takes the names of what every object has as plain states', () => {
    const everyObject = ['constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__']
    const [made, named, zone, described, marked] = everyObject
    const file = diagramOf(`state ${made}`, `${made} --> ${named}`, `state ${zone} ${BRACE}`, `${STAR} --> ${described}`, sign(125), `${described} ${COLON} waits`, `state ${marked} ${ANGLES}choice${sign(62)}${sign(62)}`, `${zone} --> ${marked}`)
    const drawn = drawnOf(file)
    expect(drawn.shapes).toEqual([
      { kind: 'roundedBox', label: made },
      { kind: 'roundedBox', label: named },
      { ...START, zone: 0 },
      { kind: 'roundedBox', label: `${described}\nwaits`, zone: 0 },
      { kind: 'diamond', label: '' },
    ])
    expect(drawn.zones).toEqual([{ label: zone }])
    expect(drawn.connectors).toHaveLength(3)
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('cleans a line of a description that holds a control sign, a sign that turns the line or a tag as the label of any shape is cleaned', async () => {
    const tag = (word: string): string => `${sign(60)}${word}${sign(62)}`
    const hostile = `pay${sign(0x1b)}[31m${sign(0x202e)}now${tag('script')}x${tag('/script')}${sign(7)} and then`
    const read = await importer.read(diagramOf(`state "${hostile}" as s`, `Idle ${COLON} ${hostile}`), 'plan.puml')
    const [asName, asDescription] = 'doc' in read ? Object.values(read.doc.nodes).map((node) => node.label) : []
    expect(asDescription).toBe(`Idle\n${asName}`)
    for (const code of [0x1b, 7]) expect(asDescription).not.toContain(sign(code))
  })
})

const CLOSES_BRACE = sign(125)
const FIVE = [0, 1, 2, 3, 4]
const stateNames = (count: number): string[] => Array.from({ length: count }, (_, at) => `s${at}`)
const declared = (names: readonly string[]): string[] => names.map((name) => `state ${name}`)
/** A state with braces that closes at once. `as`: the name of a zone that stands and takes the state over. */
const withBraces = (name: string, as?: string): string[] => [`state ${name}${as === undefined ? '' : ` as ${as}`} ${BRACE}`, CLOSES_BRACE]
const OVER_THE_MOST = declared(['FirstOver', 'SecondOver'])
const AFTER_THEM = [...declared(['LaterOne', 'LaterTwo', 'LaterThree']), 'FirstOver --> SecondOver : over to over', `FirstOver ${COLON} waits`]

describe('a PlantUML state diagram that held more than 1,000 shapes and zones at one point', () => {
  const most = IMPORT_LIMITS.laidOfEach

  it('is refused as too many with the most that it held, where states joined to the 32nd zone in one another bring the count back to 1,000', () => {
    const opens = Array.from({ length: IMPORT_LIMITS.zonesDeep }, (_, at) => `state z${at} ${BRACE}`)
    const file = diagramOf(...opens, ...declared(stateNames(most - opens.length)), ...OVER_THE_MOST, ...FIVE.flatMap((at) => withBraces(`s${at}`)), ...AFTER_THEM, ...opens.map(() => CLOSES_BRACE))
    expect(refusalOf(file)).toEqual({ kind: 'tooMany', shapes: most + 2, connectors: 1, most })
  })

  it('is refused so where a zone that stands takes states over, with no state in another', () => {
    const file = diagramOf(...withBraces('B'), ...declared(stateNames(most - 1)), ...OVER_THE_MOST, ...FIVE.flatMap((at) => withBraces(`s${at}`, 'B')), ...AFTER_THEM)
    expect(refusalOf(file)).toEqual({ kind: 'tooMany', shapes: most + 2, connectors: 1, most })
  })

  it('is refused as too many, and not as a damaged file, where one state is taken over and a transition ends on the last state', async () => {
    const file = diagramOf(...withBraces('B'), ...declared(stateNames(most - 1)), 'state Last', ...withBraces('s0', 'B'), 's1 --> Last')
    expect(await importer.read(file, 'plan.puml')).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 1, most } })
  })

  it('draws each of 40 seeded files near 1,000 states with every transition between the two that its words name and every state that no zone took over, or refuses it as too many', async () => {
    const next = seeded(20261220)
    const whole = (least: number, last: number): number => least + Math.floor(next() * (last - least + 1))
    const outcomes = { drawn: 0, tooMany: 0 }
    for (let file = 0; file < 40; file++) {
      const first = stateNames(whole(most - 8, most + 3))
      const takenOver = new Set(Array.from({ length: whole(0, 8) }, () => first[whole(0, first.length - 1)]))
      const later = Array.from({ length: whole(0, 6) }, (_, at) => `m${at}`)
      const all = [...first, ...later]
      const links = Array.from({ length: 12 }, () => [all[whole(0, all.length - 1)], all[whole(0, all.length - 1)]])
      const bytes = diagramOf(...withBraces('B'), ...declared(first), ...[...takenOver].flatMap((name) => withBraces(name, 'B')), ...declared(later), ...links.map(([from, to]) => `${from} --> ${to} : ${from} to ${to}`))
      const read = await importer.read(bytes, 'plan.puml')
      if ('refused' in read) {
        expect(read.refused.kind).toBe('tooMany')
        outcomes.tooMany++
        continue
      }
      const drawn = drawnOf(bytes)
      const nameAt = (end: End): string | undefined => ('shape' in end ? drawn.shapes[end.shape] : drawn.zones[end.zone])?.label
      const standsAs = (name: string): string => (takenOver.has(name) ? 'B' : name)
      expect(drawn.connectors.map(({ from, to }) => [nameAt(from), nameAt(to)])).toEqual(links.map(([from, to]) => [standsAs(from), standsAs(to)]))
      expect(drawn.shapes.map((shape) => shape.label)).toEqual(all.filter((name) => !takenOver.has(name)))
      outcomes.drawn++
    }
    expect(outcomes).toEqual({ drawn: 29, tooMany: 11 })
  })

  it('opens where the count never passed 1,000: each of 1,000 states taken over by a zone of its own, and five of 990 by a zone that stands', () => {
    const names = stateNames(most)
    const own = drawnOf(diagramOf(...declared(names), ...names.flatMap((name) => withBraces(name))))
    expect([own.shapes.length, own.zones.length]).toEqual([0, most])
    const shared = drawnOf(diagramOf(...withBraces('B'), ...declared(stateNames(990)), ...FIVE.flatMap((at) => withBraces(`s${at}`, 'B')), ...AFTER_THEM))
    expect([shared.shapes.length, shared.zones.length]).toEqual([990 - FIVE.length + 5, 1])
    expect(shared.shapes.slice(-2).map((shape) => shape.label)).toEqual(['FirstOver\nwaits', 'SecondOver'])
    expect(shared.connectors.map(({ from, to, label }) => ({ from, to, label }))).toEqual([{ from: { shape: 988 }, to: { shape: 989 }, label: 'over to over' }])
  })
})
