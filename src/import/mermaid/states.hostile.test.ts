import { describe, expect, it } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { IMPORT_LIMITS } from '../limits'
import { leftOutOf } from '../leftOut'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { NO_STATEMENT } from './states'
import { SIGN, bytesOf, flowchart, holding, many, stateDiagram, transition } from './testing/text'

const most = IMPORT_LIMITS.laidOfEach
const deepest = IMPORT_LIMITS.zonesDeep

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

describe('a state diagram that asks for more than is read', () => {
  it('opens a thousand states and refuses a thousand and one whole; a sign and a state that holds states count as a shape', () => {
    expect(read(stateDiagram(many(most, (n) => `state s${n}`))).drawn.shapes).toHaveLength(most)
    expect(walked(stateDiagram(many(most + 1, (n) => `state s${n}`)))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(walked(stateDiagram(holding('Room', many(most, (n) => `s${n}`))))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(read(stateDiagram([transition(SIGN, 's1'), ...many(most - 1, (n) => `s${n}`)])).drawn.shapes).toHaveLength(most)
    expect(walked(stateDiagram([transition(SIGN, 's1'), ...many(most, (n) => `s${n}`)]))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 1, most } })
  })

  it('refuses four hundred states that hold states, each with a start and an end of its own, where the three of the 334th pass the bound', () => {
    const rooms = many(400, (n) => holding(`room${n}`, [transition(SIGN, SIGN)])).flat()
    expect(walked(stateDiagram(rooms))).toEqual({ refused: { kind: 'tooMany', shapes: 3 * 334, connectors: 334, most } })
  })

  it('opens a thousand transitions of two states and refuses a thousand and one whole', () => {
    expect(read(stateDiagram(many(most, () => transition('A', 'B')))).drawn.connectors).toHaveLength(most)
    expect(walked(stateDiagram(many(most + 1, () => transition('A', 'B'))))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })
  })

  it('stops at the first statement past the bound of names: a file of forty times the bound of names keeps no more of them than the bound and two', () => {
    const text = stateDiagram(many(20 * most, (n) => transition(`s${n}`, `t${n}`)))
    expect(walked(text)).toEqual({ refused: { kind: 'tooMany', shapes: most + 2, connectors: most / 2 + 1, most } })
    // Each name is kept once and settled once, and half as many transitions are kept.
    expect(added(text)).toBeLessThan(3 * most)
  })

  it('counts the transitions past the bound and keeps none of them: a file of ten times the bound adds no more to a list than the bound and its two states', () => {
    expect(added(stateDiagram(many(10 * most, () => transition('A', 'B'))))).toBeLessThan(most + 10)
  })

  it('opens states that hold states forty deep: those past the depth join the last zone, are counted, their states stand in it and their id names it', () => {
    const deep = 40
    const text = stateDiagram([...many(deep, (n) => `state s${n} {`), 'A', ...many(deep, () => '}'), 'B', transition(`s${deep}`, 'B'), transition(`s${deep}`, `s${deepest}`)])
    const { drawn, left } = read(text)
    expect(drawn.zones).toHaveLength(deepest)
    expect(drawn.zones.at(-1)).toEqual({ label: `s${deepest}`, zone: deepest - 2 })
    expect(drawn.shapes).toEqual([{ kind: 'roundedBox', label: 'A', zone: deepest - 1 }, { kind: 'roundedBox', label: 'B' }]) // prettier-ignore
    expect(drawn.connectors).toEqual([{ from: { zone: deepest - 1 }, to: { shape: 1 }, style: { arrowEnd: 'arrow' } }])
    expect(left).toEqual({ statesMerged: deep - deepest, looseConnectors: 1 })
  })

  it('opens a hundred thousand braces of a hundred ids that never close: the zones stay at the depth, every deeper brace is counted, and nothing is kept for it', () => {
    const count = 100_000
    const ids = 100
    const text = stateDiagram(many(count, (n) => `state ${n % ids}{`))
    const { drawn, left } = read(text)
    expect([drawn.zones.length, drawn.shapes.length]).toEqual([deepest, 0])
    expect(left).toEqual({ statesMerged: count - deepest })
    expect(added(text)).toBeLessThan(3 * ids)
  })

  it('makes one zone of a state that a transition names a thousand lines before its braces, and of an id that is a state, then holds states, then is a choice', () => {
    const { drawn, left } = read(stateDiagram([transition('First', 'Room'), ...many(most - 10, () => 'First'), ...holding('Room', ['Inside']), 'state Room <<choice>>']))
    expect(drawn).toMatchObject({ zones: [{ label: 'Room' }], shapes: [{ label: 'First' }, { label: 'Inside', zone: 0 }], connectors: [{ from: { shape: 0 }, to: { zone: 0 } }] })
    expect(left).toEqual({})
  })

  it('takes the names of what every object has as plain ids', () => {
    const names = ['__proto__', 'constructor', 'toString', 'hasOwnProperty']
    const { drawn } = read(stateDiagram([...names.slice(1).map((name, at) => transition(names[at], name)), ...holding('valueOf', [transition('inside', '__proto__')])]))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual([...names, 'inside'])
    expect(drawn.zones).toEqual([{ label: 'valueOf' }])
    expect(drawn.connectors.at(-1)).toMatchObject({ from: { shape: 4 }, to: { shape: 0 } })
  })

  it('reads an id of two hundred signs and no statement with a longer one', () => {
    const { drawn, left } = read(stateDiagram([`${'a'.repeat(MERMAID_LIMITS.id)} --> B`, `state ${'c'.repeat(MERMAID_LIMITS.id + 1)}`, `${'d'.repeat(MERMAID_LIMITS.id + 1)} --> E`]))
    expect(drawn.shapes).toHaveLength(2)
    expect(left).toEqual({ notRead: 2 })
  })

  it.each([
    ['a brace', 'state A\nstate Room {\nB --> C\n', ['A', 'B', 'C'], {}],
    ['a note', 'state A\nnote left of A\nB --> C\n', ['A'], { notes: 1 }],
    ['a quote', 'state A\nstate "never closed\nB --> C\n', ['A'], { notRead: 1 }],
    ['a description', 'state A\naccDescr {\nB --> C\n', ['A'], {}],
    ['a directive', 'state A\n%%{init: {\nB --> C\n', ['A'], {}],
  ])('%s that never closes ends with the text', (_what, lines, labels, left) => {
    const out = read(`stateDiagram-v2\n${lines}`)
    expect([out.drawn.shapes.map((shape) => shape.label), out.left]).toEqual([labels, left])
  })

  it('counts a closing brace with nothing open as a thing that was not read, and reads on', () => {
    expect(read(stateDiagram(['}', '}', 'A', ...holding('Room', ['B']), '}', 'C']))).toMatchObject({ drawn: { shapes: [{ label: 'A' }, { label: 'B', zone: 0 }, { label: 'C' }] }, left: { notRead: 3 } })
  })

  it.each([
    ['only comments, notes and styles', ['%% nothing', 'note left of A : words', 'classDef hot fill:#f00']],
    ['nothing under its header', []],
  ])('refuses a state diagram of %s: it holds no statement of one', (_what, statements) => {
    expect(walked(stateDiagram(statements))).toEqual({ refused: NO_STATEMENT })
  })

  it('refuses a file of a megabyte and a byte, and bytes that are no UTF-8, as a flowchart is refused', () => {
    expect(drawnOf(new Uint8Array(MERMAID_LIMITS.fileBytes + 1))).toEqual({ refused: { kind: 'tooLarge' } })
    expect(drawnOf(Uint8Array.of(...bytesOf('stateDiagram\nA'), 0xff, 0xfe))).toEqual({ refused: { kind: 'notText' } })
  })

  /** One state, then so many bytes of lines of one kind that draw nothing. */
  const linesOf = (line: string, bytes: number): string => stateDiagram(['state Z', ...many(Math.floor(bytes / (line.length + 1)), () => line)])
  /** One state, then one line of so many bytes that is no statement: ids, arrows and signs that never make one. */
  const oneLine = (bytes: number): string => `stateDiagram-v2\nstate Z\n${'A --> B --> [*] : "x" { '.repeat(Math.floor(bytes / 24))}`
  /** A note of several lines that never closes, of so many bytes. */
  const openNote = (bytes: number): string => `stateDiagram-v2\nstate Z\nnote left of Z\n${'end notes\n'.repeat(Math.floor(bytes / 10))}`

  const megabyte = IMPORT_LIMITS.megabyte - 64
  const HEAVY: ReadonlyArray<readonly [string, (bytes: number) => string, (bytes: number) => Record<string, number>]> = [
    ['comments', (bytes) => linesOf('%% A --> B', bytes), () => ({})],
    ['dividers', (bytes) => linesOf('--', bytes), (bytes) => ({ layoutHints: Math.floor(bytes / 3) })],
    ['notes', (bytes) => linesOf('note left of Z : A --> B', bytes), (bytes) => ({ notes: Math.floor(bytes / 25) })],
    ['closing braces', (bytes) => linesOf('}', bytes), (bytes) => ({ notRead: Math.floor(bytes / 2) })],
    ['one line', oneLine, () => ({ notRead: 1 })],
    ['one note that never closes', openNote, () => ({ notes: 1 })],
  ]

  it.each(HEAVY)('reads a megabyte of %s to its end: one state, and each thing counted once', (_what, make, left) => {
    const out = read(make(megabyte))
    expect([out.drawn.shapes.length, out.left]).toEqual([1, left(megabyte)])
  })

  itByTheClock.each(HEAVY)('reads %s in time that grows with the bytes: four times the bytes take far less than sixteen times as long', (_what, make) => {
    const short = make(megabyte / 4)
    const long = make(megabyte)
    const ratio = quickestOf(5, () => walked(long), steadyMs) / quickestOf(5, () => walked(short), steadyMs)
    expect(ratio).toBeLessThan(10)
  })

  it('keeps no more of a megabyte of transitions and of states that hold states than twice what a flowchart keeps of as many lines', () => {
    const lines = Math.floor(megabyte / 20)
    const states = stateDiagram(many(lines, (n) => (n % 2 ? `s${n} --> s${n + 1}` : `state s${n} {`)))
    const flow = flowchart(many(lines, (n) => `s${n} --> s${n + 1}`))
    expect(walked(states)).toMatchObject({ refused: { kind: 'tooMany' } })
    expect(added(states)).toBeLessThan(2 * added(flow))
  })

  it('asks the pattern engine nothing of its own: a text of states, braces, notes, signs and statements that are not read asks no pattern', () => {
    const text = stateDiagram([...many(50, (n) => transition(SIGN, `s${n}`)), ...holding('Room', ['A', '--', 'B', 'note left of A', 'words', 'end note']), 'state C <<choice>>', 'A --> B --> C', 'direction RL', 'class A hot'])
    expect(timesAsked(() => walked(text))).toBe(0)
    expect(read(text).drawn.shapes).toHaveLength(54)
  })
})
