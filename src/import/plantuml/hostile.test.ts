import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf } from '../../testing/time'
import { PLANTUML_LIMITS } from './limits'
import { diagramOf, walked } from './testing/text'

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
