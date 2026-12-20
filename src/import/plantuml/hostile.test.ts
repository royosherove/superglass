import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf } from '../../testing/time'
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
const [COMMA, QUOTE, DOLLAR, EQUALS, OPENS, CLOSES] = [44, 34, 36, 61, 40, 41].map((code) => sign(code))

/** What a line that calls a macro of the table may go on as, where a careless walk would read it again and again: each made of its code points. */
const SLOW_IN_A_CALL: readonly string[] = [COMMA, QUOTE, QUOTE + COMMA, DOLLAR, EQUALS, DOLLAR + 'a' + EQUALS, DOLLAR + 'a' + EQUALS + QUOTE, OPENS, CLOSES, 'x', 'x ', ' ']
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

  itByTheClock('refuses 49,000 persons, and 49,000 relations, within a fifth of a second each', () => {
    for (const file of [persons(49_000), relations(49_000)]) expect(quickestOf(5, () => walked(file))).toBeLessThan(200)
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
