import { describe, expect, it } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { braced, bytesOf, classDiagram, many, relation, tag } from './testing/text'
import { labelOfWords, lineOfWords } from './words'

const megabyte = MERMAID_LIMITS.fileBytes
const most = IMPORT_LIMITS.laidOfEach
const mostLines = PLANTUML_LIMITS.memberLines

const walked = (text: string) => drawnOf(bytesOf(text))

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(text: string) {
  const out = walked(text)
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])) }
}

/** How many things a walk of the text adds to a list: every thing that it keeps is added to one. */
function added(text: string): number {
  const push = Array.prototype.push
  let count = 0
  Array.prototype.push = function counting(this: unknown[], ...items: unknown[]): number {
    count++
    return push.apply(this, items)
  }
  try {
    walked(text)
  } finally {
    Array.prototype.push = push
  }
  return count
}

describe('a class diagram that asks for more than is read', () => {
  it('keeps the first lines of a body of a hundred thousand lines, reads past the others and counts its box once', () => {
    const text = classDiagram(braced('class Depot', many(100_000, (n) => `+d${n}`)))
    const { drawn, left } = read(text)
    expect(drawn.shapes[0].label.split('\n')).toHaveLength(mostLines + 1)
    expect(left).toEqual({ boxLines: 1 })
    // Each line that is kept is added once, and its cleaning adds to a list of its own.
    expect(added(text)).toBeLessThan(5 * mostLines)
  })

  it('keeps nothing open for a hundred thousand lines that each open a namespace, and reads past as many closing braces', () => {
    const lines = 100_000
    const text = classDiagram(['class Depot', ...many(lines / 2, (n) => `namespace n${n} {`), ...many(lines / 2, () => '}')])
    const { drawn, left } = read(text)
    expect(drawn.shapes).toHaveLength(1)
    expect(left).toEqual({ notRead: lines / 2 })
    expect(added(text)).toBeLessThan(10)
  })

  it('ends a body that never closes, and the words of a note that never close, with the text', () => {
    expect(read(classDiagram(['class Depot {', '+open()', relation('A', 'B')])).drawn.shapes).toEqual([{ kind: 'box', label: `Depot\n+open()\n${relation('A', 'B')}` }])
    const open = read(classDiagram(['class Depot', 'note "never closed', 'class Ghost', relation('Ghost', 'Depot')]))
    expect(open.drawn.shapes).toHaveLength(1)
    expect(open.left).toEqual({ notes: 1 })
  })

  it('names boxes by the names of what every object has, each a box of its own', () => {
    const names = ['__proto__', 'constructor', 'toString', 'hasOwnProperty']
    const { drawn } = read(classDiagram([...names.map((name) => `class ${name}`), '__proto__ : +open()']))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['__proto__\n+open()', ...names.slice(1)])
  })

  it('counts the relations past the bound and keeps none of them, and ends the walk at the first name past the bound', () => {
    expect(added(classDiagram(many(10 * most, () => relation('A', 'B'))))).toBeLessThan(most + 10)
    const names = classDiagram(many(Math.floor(megabyte / 16), (n) => `class c${n}`))
    expect(walked(names)).toMatchObject({ refused: { kind: 'tooMany' } })
    // Each name is kept once, and its cleaning adds to a list of its own.
    expect(added(names)).toBeLessThan(4 * most)
  })

  const HEAVY: ReadonlyArray<[string, (bytes: number) => string]> = [
    ['lines in one body', (bytes) => classDiagram(['class Depot {', ...many(Math.floor(bytes / 16), (n) => `+d${n}()`)])],
    ['lines that each open an annotation and never close it', (bytes) => classDiagram(['class Depot', ...many(Math.floor(bytes / 16), (n) => `<<never ${n}`)])],
    ['lines that each begin a relation and name no other class', (bytes) => classDiagram(['class Depot', ...many(Math.floor(bytes / 16), (n) => `c${n} <|--`)])],
    ['lines that each open a name between backticks and never close it', (bytes) => classDiagram(['class Depot', ...many(Math.floor(bytes / 16), (n) => `\`never ${n}`)])],
    ['declared classes whose annotation never closes', (bytes) => classDiagram(['class Depot', ...many(Math.floor(bytes / 24), (n) => `class c${n} <<never`)])],
    ['relations with a figure that never closes its quotes', (bytes) => classDiagram(['class Depot', ...many(Math.floor(bytes / 24), (n) => `Depot "${n} -->`)])],
  ]

  it.each(HEAVY)('reads a megabyte of %s to its end as one box', (_what, make) => {
    expect(read(make(megabyte)).drawn.shapes).toHaveLength(1)
  })

  itByTheClock.each(HEAVY)('reads %s in time that grows with the bytes: four times the bytes take far less than sixteen times as long', (_what, make) => {
    const ratio = quickestOf(5, () => walked(make(megabyte)), steadyMs) / quickestOf(5, () => walked(make(megabyte / 4)), steadyMs)
    expect(ratio).toBeLessThan(10)
  })

  it('asks the pattern engine nothing of its own: a text of classes, braces, members, relations, notes, styles and statements that are not read asks what the cleaning of its names, lines and words asks, and no pattern more', () => {
    const lines = ['+int doors', `-${'w'.repeat(PLANTUML_LIMITS.memberCharacters)}`, `+${tag('b')}open()`]
    const text = classDiagram([...many(50, (n) => relation(`c${n}`, 'Depot', '<|--', 'is a')), ...braced('class Depot["Cold store"]:::cold', lines), '<<service>> Depot', 'Depot : +count()', 'direction RL', 'note for Depot "aside"', 'namespace Yard {', '}', 'cssClass "Depot" cold', 'Depot "1" ()-- "2" c1', 'Depot only'])
    const names = [...many(50, (n) => `c${n}`), 'Depot', 'Cold store', ...many(50, () => 'is a')]
    const laid = [lines[0], lines[1].slice(0, PLANTUML_LIMITS.memberCharacters), lines[2], '<<service>>', '+count()']
    expect(timesAsked(() => walked(text))).toBe(
      timesAsked(() => {
        names.forEach((written) => labelOfWords(written, new Map()))
        laid.forEach((written) => lineOfWords(written, new Map()))
      }),
    )
    expect(read(text).drawn.shapes).toHaveLength(51)
  })
})
