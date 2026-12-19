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
