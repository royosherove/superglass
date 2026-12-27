import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * The outline says how strong the floor, the frame and the title of a zone are drawn on the line of that zone,
 * where its style says so (`fillOpacity`, `strokeOpacity`, `labelOpacity`): the words `floor opacity`, `frame
 * opacity` and `title opacity`, each with its number, behind the place where the brackets and the tab of a shape
 * are said. The list of what changed between
 * two drawings names the same words. Each number is one that an operation takes back.
 */

type Op = Record<string, unknown>

/** A mill: a yard (a zone), a hopper (a box) and, in the diagram inside the hopper, a zone (a bin). */
function mill(): ArchDocument {
  const doc = createDocument('Mill')
  doc.id = 'd_mill'
  return applyOps(doc, [
    { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard' },
    { op: 'addShape', id: 'hopper', kind: 'box', label: 'Hopper', position: { x: 0, z: 700 } },
    { op: 'createSubDiagram', shape: 'hopper', name: 'Inside the hopper' },
    { op: 'addShape', id: 'bin', kind: 'zone', label: 'Bin', diagram: 'g1' },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]): ArchDocument => applyOps(doc, ops).doc
const outlined = (doc: ArchDocument, id: string): string =>
  describeDocument(doc)
    .split('\n')
    .find((line) => line.trimStart().startsWith(`${id} "`)) ?? ''
const set = (doc: ArchDocument, id: string, style: Op, inside = false): ArchDocument => run(doc, { op: 'updateShape', shape: id, style, ...(inside ? { diagram: 'g1' } : {}) })

/** The mill with a word laid on a shape as a file lays it, whatever the kind of the shape. */
function withWordOfAFile(base: ArchDocument, id: string, word: string, value: number): ArchDocument {
  const file = JSON.parse(serializeDocument(base)) as { nodes: Record<string, { style: Record<string, unknown> }> }
  file.nodes[id].style[word] = value
  return parseDocument(JSON.stringify(file)).doc
}

const WORDS = [
  { word: 'fillOpacity', said: 'floor opacity', away: 'back to its opacity' },
  { word: 'strokeOpacity', said: 'frame opacity', away: 'back to the whole frame' },
  { word: 'labelOpacity', said: 'title opacity', away: 'back to the whole title' },
] as const

describe('the strengths of a zone in the outline', () => {
  it('a zone that says both says them on its line, the floor before the frame, on the main diagram and inside a shape', () => {
    const base = mill()
    expect(outlined(set(base, 'yard', { fillOpacity: 0.6, strokeOpacity: 0.3 }), 'yard')).toBe(`${outlined(base, 'yard')}, floor opacity 0.6, frame opacity 0.3`)
    expect(outlined(set(base, 'bin', { fillOpacity: 0.6, strokeOpacity: 0.3 }, true), 'bin')).toBe(`${outlined(base, 'bin')}, floor opacity 0.6, frame opacity 0.3`)
  })

  it.each(WORDS)('$word alone says $said, and a nought is said', ({ word, said }) => {
    const base = mill()
    expect(outlined(set(base, 'yard', { [word]: 0.45 }), 'yard')).toBe(`${outlined(base, 'yard')}, ${said} 0.45`)
    expect(outlined(set(base, 'yard', { [word]: 0 }), 'yard')).toBe(`${outlined(base, 'yard')}, ${said} 0`)
  })

  it('the words stand behind the tab and before the other looks of the shape', () => {
    const base = mill()
    const line = outlined(set(base, 'yard', { titleAs: 'tab', fillOpacity: 0.6, opacity: 0.9 }), 'yard')
    expect(line).toContain('title on a tab, floor opacity 0.6, opacity 0.9')
  })

  it('no other line of the outline moves, and a drawing with no word does not say the words', () => {
    const base = mill()
    const plain = describeDocument(base).split('\n')
    const laid = set(base, 'yard', { fillOpacity: 0.6, strokeOpacity: 0.3 })
    expect(describeDocument(laid).split('\n').filter((line, at) => line !== plain[at])).toEqual([outlined(laid, 'yard')])
    expect(plain.join('\n')).not.toMatch(/floor opacity|frame opacity/)
  })

  it.each(WORDS)('null behind $word gives the line of the zone back as it was', ({ word }) => {
    const base = mill()
    expect(outlined(set(set(base, 'yard', { [word]: 0.6 }), 'yard', { [word]: null }), 'yard')).toBe(outlined(base, 'yard'))
  })

  it.each(WORDS)('the number that the line says of $word is one that the operation takes back, to the same drawing', ({ word, said }) => {
    const base = mill()
    const laid = set(base, 'yard', { [word]: 0.35 })
    const number = Number(new RegExp(`${said} ([0-9.]+)`).exec(outlined(laid, 'yard'))?.[1])
    expect(serializeDocument(set(base, 'yard', { [word]: number }))).toBe(serializeDocument(laid))
  })

  it.each(WORDS)('a shape that is no zone and keeps $word of a file says it too, and null takes the words off its line', ({ word, said }) => {
    const base = mill()
    const kept = withWordOfAFile(base, 'hopper', word, 0.4)
    expect(outlined(kept, 'hopper')).toContain(`${said} 0.4`)
    expect(outlined(set(kept, 'hopper', { [word]: null }), 'hopper')).toBe(outlined(parseDocument(serializeDocument(base)).doc, 'hopper'))
  })

  it('a zone that says all three says them on its line: the floor, the frame, then the title', () => {
    const base = mill()
    expect(outlined(set(base, 'yard', { labelOpacity: 0.4, strokeOpacity: 0.3, fillOpacity: 0.6 }), 'yard')).toBe(`${outlined(base, 'yard')}, floor opacity 0.6, frame opacity 0.3, title opacity 0.4`)
    expect(outlined(withWordOfAFile(base, 'yard', 'labelOpacity', 0.7), 'yard')).toBe(`${outlined(parseDocument(serializeDocument(base)).doc, 'yard')}, title opacity 0.7`)
  })
})

describe('the strengths of a zone in the list of what changed', () => {
  it.each(WORDS)('$word laid, moved and taken off is one line each, by its number', ({ word, said, away }) => {
    const base = mill()
    const laid = set(base, 'yard', { [word]: 0.6 })
    const moved = set(laid, 'yard', { [word]: 0 })
    expect(describeChanges(base, laid)).toEqual([`changed the ${said} of yard "Yard" to 0.6`])
    expect(describeChanges(laid, moved)).toEqual([`changed the ${said} of yard "Yard" to 0`])
    expect(describeChanges(moved, base)).toEqual([`changed the ${said} of yard "Yard" ${away}`])
  })

  it('both words on one zone are two lines, the floor first, and the same drawing twice is no line', () => {
    const base = mill()
    const laid = set(base, 'yard', { fillOpacity: 0.6, strokeOpacity: 0.3 })
    expect(describeChanges(base, laid)).toEqual(['changed the floor opacity of yard "Yard" to 0.6', 'changed the frame opacity of yard "Yard" to 0.3'])
    expect(describeChanges(laid, set(base, 'yard', { fillOpacity: 0.6, strokeOpacity: 0.3 }))).toEqual([])
  })

  it.each(WORDS)('$word moved by less than the comparison tells apart is no line', ({ word }) => {
    const base = mill()
    expect(describeChanges(set(base, 'yard', { [word]: 0.4 }), set(base, 'yard', { [word]: 0.4000001 }))).toEqual([])
  })

  it('the number of a line, sent back by the operation, gives a drawing that differs by no line', () => {
    const base = mill()
    const laid = set(base, 'yard', { fillOpacity: 0.35 })
    const number = Number(/to ([0-9.]+)$/.exec(describeChanges(base, laid)[0])?.[1])
    expect(describeChanges(laid, set(base, 'yard', { fillOpacity: number }))).toEqual([])
  })
})
