import { describe, expect, it } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { labelOfWords, lineOfWords } from './words'
import { braced, bytesOf, entityDiagram, flowchart, many, relationship, tag } from './testing/text'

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

describe('an entity relationship diagram that asks for more than is read', () => {
  it('keeps the first lines of a body of a hundred thousand lines, reads past the others and counts its box once', () => {
    const text = entityDiagram(braced('DEPOT', many(100_000, (n) => `d${n}`)))
    const { drawn, left } = read(text)
    expect(drawn.shapes[0].label.split('\n')).toHaveLength(mostLines + 1)
    expect(left).toEqual({ boxLines: 1 })
    // Each line that is kept is added once, and its cleaning adds to a list of its own.
    expect(added(text)).toBeLessThan(5 * mostLines)
  })

  it('ends a body that never closes, and words in quotes that never close, with the text', () => {
    expect(read(entityDiagram(['DEPOT {', 'int doors', relationship('A', 'B')])).drawn.shapes).toEqual([{ kind: 'box', label: `DEPOT\nint doors\n${relationship('A', 'B')}` }])
    const open = read(entityDiagram([relationship('A', 'B'), '"never closed {', relationship('C', 'D')]))
    expect(open.drawn.shapes.map((shape) => shape.label)).toEqual(['A', 'B', `never closed {\n${relationship('C', 'D')}`])
    expect(open.drawn.connectors).toHaveLength(1)
  })

  it('reads a megabyte of one line in a body as one line of the box, cut to its first signs', () => {
    const { drawn, left } = read(entityDiagram(['DEPOT {', 'w'.repeat(megabyte - 100)]))
    expect(drawn.shapes[0].label.length).toBeLessThan(PLANTUML_LIMITS.memberCharacters + 10)
    expect(left).toEqual({ boxLines: 1 })
  })

  it('names boxes by the names of what every object has, each a box of its own', () => {
    const names = ['__proto__', 'constructor', 'toString', 'hasOwnProperty']
    const { drawn } = read(entityDiagram([...names.map((name) => relationship(name, 'DEPOT')), ...braced('__proto__', ['int doors'])]))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['__proto__\nint doors', 'DEPOT', ...names.slice(1)])
    expect(drawn.connectors).toHaveLength(names.length)
  })

  it('counts the relationships past the bound and keeps none of them: a file of ten times the bound adds no more to a list than the bound and its two boxes', () => {
    expect(added(entityDiagram(many(10 * most, () => relationship('A', 'B'))))).toBeLessThan(most + 10)
  })

  it('ends the walk at the first name past the bound: a megabyte of names adds no more to a list than the bound', () => {
    const text = entityDiagram([relationship('a', 'b'), ...many(Math.floor(megabyte / 9), (n) => `e${n}`)])
    expect(walked(text)).toMatchObject({ refused: { kind: 'tooMany' } })
    // Each name is kept once, and its cleaning adds to a list of its own.
    expect(added(text)).toBeLessThan(4 * most)
  })

  const HEAVY: ReadonlyArray<[string, (bytes: number) => string]> = [
    ['lines in one body', (bytes) => entityDiagram(['DEPOT {', ...many(Math.floor(bytes / 16), (n) => `int d${n}`)])],
    ['lines that each open brackets and never close them', (bytes) => entityDiagram([relationship('A', 'B'), ...many(Math.floor(bytes / 16), (n) => `e${n}[never`)])],
    ['lines that each open a group', (bytes) => entityDiagram([relationship('A', 'B'), ...many(Math.floor(bytes / 24), (n) => `subgraph g${n}`)])],
    ['relationships in words that name no other entity', (bytes) => entityDiagram([relationship('A', 'B'), ...many(Math.floor(bytes / 40), (n) => `e${n} only one to zero or more`)])],
  ]

  it('reads a megabyte of lines in one body as one box, and of lines that never close their brackets as lines that are not read', () => {
    const [[, body], [, brackets]] = HEAVY
    expect(read(body(megabyte)).drawn.shapes).toHaveLength(1)
    const open = read(brackets(megabyte))
    expect([open.drawn.shapes.length, open.left]).toEqual([2, { styles: 1, notRead: Math.floor(megabyte / 16) }])
  })

  it('reads a megabyte of lines that each open a group, and of relationships in words that name no other entity, as lines that are not read', () => {
    const [, , [, groups], [, words]] = HEAVY
    for (const [make, lines] of [[groups, Math.floor(megabyte / 24)], [words, Math.floor(megabyte / 40)]] as const) {
      const open = read(make(megabyte))
      expect([open.drawn.shapes.length, open.left]).toEqual([2, { styles: 1, notRead: lines }])
    }
    // A megabyte of lines that each end a group that was never opened: each is counted, none is a box and nothing is kept for one.
    const strays = Math.floor(megabyte / 8)
    const [one, all] = [1, strays].map((count) => entityDiagram([relationship('A', 'B'), ...many(count, () => 'end')]))
    expect([read(all).drawn.shapes.length, read(all).left]).toEqual([2, { styles: 1, notRead: strays }])
    expect(added(all)).toBe(added(one))
  })

  itByTheClock.each(HEAVY)('reads %s in time that grows with the bytes: four times the bytes take far less than sixteen times as long', (_what, make) => {
    const ratio = quickestOf(5, () => walked(make(megabyte)), steadyMs) / quickestOf(5, () => walked(make(megabyte / 4)), steadyMs)
    expect(ratio).toBeLessThan(10)
  })

  it('keeps no more of a megabyte of relationships and bodies than twice what a flowchart keeps of as many lines', () => {
    const lines = Math.floor(megabyte / 20)
    const entities = entityDiagram(many(lines, (n) => (n % 2 ? relationship(`s${n}`, `s${n + 1}`) : `s${n} {`)))
    const flow = flowchart(many(lines, (n) => `s${n} --> s${n + 1}`))
    expect(added(entities)).toBeLessThan(2 * added(flow))
  })

  it('asks the pattern engine nothing of its own: a text of entities, braces, lines, relationships, styles and statements that are not read asks what the cleaning of its names, lines and words asks, and no pattern more', () => {
    const lines = ['string name PK "its name"', `int ${'w'.repeat(PLANTUML_LIMITS.memberCharacters)}`, `string ${tag('b')}bay`]
    const text = entityDiagram([...many(50, (n) => relationship(`e${n}`, 'DEPOT', 'holds')), ...braced('DEPOT["Cold store"]:::cold', lines), 'direction RL', 'classDef cold fill:#00f', 'DEPOT only one to CRATE', 'accDescr { words }'])
    const names = [...many(50, (n) => `e${n}`), 'DEPOT', 'Cold store', ...many(50, () => 'holds')]
    const laid = [lines[0].replaceAll('"', ''), lines[1].slice(0, PLANTUML_LIMITS.memberCharacters), lines[2]]
    expect(timesAsked(() => walked(text))).toBe(
      timesAsked(() => {
        names.forEach((written) => labelOfWords(written, new Map()))
        laid.forEach((written) => lineOfWords(written, new Map()))
      }),
    )
    expect(read(text).drawn.shapes).toHaveLength(51)
  })
})
