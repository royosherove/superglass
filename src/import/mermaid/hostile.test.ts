import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { IMPORT_LIMITS } from '../limits'
import { leftOutOf } from '../leftOut'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { bytesOf, flowchart, many, subgraph } from './testing/text'
import { walk } from './walk'

const most = IMPORT_LIMITS.laidOfEach

describe('a text that asks for more than is read', () => {
  it('refuses two lists of a thousand by their product, a million connectors, and makes none', () => {
    const lists = `${many(most, (n) => `a${n}`).join(' & ')} --> ${many(most, (n) => `b${n}`).join(' & ')}`
    expect(walk(flowchart([lists]))).toEqual({ refused: { kind: 'tooMany', shapes: 2 * most, connectors: most * most, most } })
  })

  it('makes no connector of two lists that are over the bound: it adds to a list a few times a node, never once a pair', () => {
    const lists = `${many(most, (n) => `a${n}`).join(' & ')} --> ${many(most, (n) => `b${n}`).join(' & ')}`
    const text = flowchart([lists])
    const push = Array.prototype.push
    let added = 0
    // Every thing that the walk keeps is added to a list: the count of those calls is what it made.
    Array.prototype.push = function counting(this: unknown[], ...items: unknown[]): number {
      added++
      return push.apply(this, items)
    }
    try {
      walk(text)
    } finally {
      Array.prototype.push = push
    }
    expect(added).toBeGreaterThan(2 * most)
    expect(added).toBeLessThan(10 * 2 * most)
  })

  it('counts on past the bound: one more connector than is opened, of two shapes', () => {
    expect(walk(flowchart(many(most + 1, () => 'A --> B')))).toEqual({ refused: { kind: 'tooMany', shapes: 2, connectors: most + 1, most } })
  })

  it('opens a thousand shapes and refuses a thousand and one whole; a zone counts as a shape', () => {
    const opened = walk(flowchart(many(most, (n) => `n${n}`)))
    expect('drawn' in opened && opened.drawn.shapes.length).toBe(most)
    expect(walk(flowchart(many(most + 1, (n) => `n${n}`)))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(walk(flowchart([...subgraph('room', many(most, (n) => `n${n}`))]))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
  })

  it('opens subgraphs forty deep: those past the depth join the last zone, are counted, and their shapes stand in it', () => {
    const deep = 40
    const text = flowchart([...many(deep, (n) => `subgraph s${n}`), 'A', ...many(deep, () => 'end'), 'B', 's40 --> B'])
    const walked = walk(text)
    if ('refused' in walked) throw new Error('refused')
    expect(walked.drawn.zones).toHaveLength(IMPORT_LIMITS.zonesDeep)
    expect(walked.drawn.zones.at(-1)).toEqual({ label: `s${IMPORT_LIMITS.zonesDeep}`, zone: IMPORT_LIMITS.zonesDeep - 2 })
    expect(walked.drawn.shapes).toEqual([{ kind: 'box', label: 'A', zone: IMPORT_LIMITS.zonesDeep - 1 }, { kind: 'box', label: 'B' }])
    expect(walked.drawn.connectors).toEqual([{ from: { zone: IMPORT_LIMITS.zonesDeep - 1 }, to: { shape: 1 }, style: { arrowEnd: 'arrow' } }])
    expect(leftOutOf(walked.tally)).toEqual([{ kind: 'merged', count: deep - IMPORT_LIMITS.zonesDeep }])
  })

  it('takes the names of what every object has as plain ids', () => {
    const names = ['__proto__', 'constructor', 'toString', 'hasOwnProperty']
    const walked = walk(flowchart([names.join(' --> '), ...subgraph('__proto__', ['inside']), 'inside --> __proto__']))
    if ('refused' in walked) throw new Error('refused')
    expect(walked.drawn.shapes.map((shape) => shape.label)).toEqual([...names, 'inside'])
    expect(walked.drawn.connectors).toHaveLength(names.length)
    expect(walked.drawn.connectors.at(-1)).toMatchObject({ from: { shape: 4 }, to: { shape: 0 } })
  })

  it('does not read a statement whose id is longer than an id may be', () => {
    const walked = walk(flowchart([`${'a'.repeat(MERMAID_LIMITS.id)} --> B`, `${'a'.repeat(MERMAID_LIMITS.id + 1)} --> C`]))
    if ('refused' in walked) throw new Error('refused')
    expect(walked.drawn.shapes).toHaveLength(2)
    expect(leftOutOf(walked.tally)).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it.each([
    ['a quote', 'A["never closed\nB --> C\n', ['never closed\nB --> C']],
    ['a subgraph', 'subgraph room\nA --> B\n', ['A', 'B']],
    ['a directive', 'A\n%%{init: {\nB --> C\n', ['A']],
    ['a description', 'A\naccDescr {\nB --> C\n', ['A']],
    ['a diagram inside', 'A\nmermaid other {\nB --> C\n', ['A', 'other']],
    ['the details of a node', 'A\nB@{ shape: cyl, label: "x\nC --> D\n', ['A', 'x\nC --> D']],
  ])('%s that never closes ends with the text', (_what, lines, labels) => {
    const walked = walk(`flowchart TD\n${lines}`)
    expect('drawn' in walked && walked.drawn.shapes.map((shape) => shape.label)).toEqual(labels)
  })

  it('refuses a file of a megabyte and a byte before a byte of it is read, and bytes that are no UTF-8', () => {
    const tooLarge = new Uint8Array(MERMAID_LIMITS.fileBytes + 1)
    Object.defineProperty(tooLarge, 'subarray', { value: () => { throw new Error('read') } }) // prettier-ignore
    expect(drawnOf(tooLarge)).toEqual({ refused: { kind: 'tooLarge' } })
    expect(MERMAID_LIMITS.fileBytes).toBe(IMPORT_LIMITS.megabyte)
    expect(drawnOf(Uint8Array.of(0x66, 0x6c, 0x6f, 0x77, 0xff, 0xfe))).toEqual({ refused: { kind: 'notText' } })
    expect(drawnOf(bytesOf(flowchart(['A --> B'])))).toMatchObject({ drawn: { connectors: [{ from: { shape: 0 }, to: { shape: 1 } }] } })
    expect(drawnOf(Uint8Array.of(0xef, 0xbb, 0xbf, ...bytesOf('graph LR\nA\n')))).toMatchObject({ drawn: { direction: 'right' } })
  })

  /** One shape, then one line of so many bytes: statements that are not read, each of which looks for a sign that never comes. */
  const oneLine = (bytes: number): string => `flowchart TD\nZ\n${'A[;B(;C{;D -- ;E"'.repeat(Math.floor(bytes / 17))}`

  it('reads one line of a megabyte to its end: every statement of it counted, none read twice', () => {
    const walked = walk(oneLine(IMPORT_LIMITS.megabyte))
    const repeats = Math.floor(IMPORT_LIMITS.megabyte / 17)
    // Of each repeat four statements end at a `;`; the fifth, the E and its quote, runs on to the `;` of the next, and the last of them to the end.
    expect('drawn' in walked && leftOutOf(walked.tally)).toEqual([{ kind: 'notRead', count: 4 * repeats + 1 }])
  })

  itByTheClock('reads one line in time that grows with its bytes: four times the bytes take far less than sixteen times as long', () => {
    const short = oneLine(IMPORT_LIMITS.megabyte / 4)
    const long = oneLine(IMPORT_LIMITS.megabyte)
    const ratio = quickestOf(5, () => walk(long), steadyMs) / quickestOf(5, () => walk(short), steadyMs)
    expect(ratio).toBeLessThan(10)
  })

  /** One shape whose Markdown string holds so many signs: marks of Markdown and beginnings of entity codes, none of which ends. */
  const marked = (signs: number): string => flowchart([`A["\`${'*_#1 '.repeat(Math.floor(signs / 5))}\`"]`])

  it('reads a label of a megabyte of marks and of codes that never end to its end: one shape, nothing left out', () => {
    const walked = walk(marked(IMPORT_LIMITS.megabyte - 64))
    expect('drawn' in walked && [walked.drawn.shapes.length, leftOutOf(walked.tally)]).toEqual([1, []])
  })

  itByTheClock('reads such a label in time that grows with its signs: four times the signs take far less than sixteen times as long', () => {
    const short = marked(IMPORT_LIMITS.megabyte / 4)
    const long = marked(IMPORT_LIMITS.megabyte - 64)
    const ratio = quickestOf(5, () => walk(long), steadyMs) / quickestOf(5, () => walk(short), steadyMs)
    expect(ratio).toBeLessThan(10)
  })
})
