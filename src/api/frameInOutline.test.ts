import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * The outline says the corner brackets of a zone on the line of that zone, where its style says them
 * (`frame`): the words `corner brackets`, at the place where the dashes of a shape are said. No other line
 * says them.
 */

type Op = Record<string, unknown>

/** A market: a square (a zone) and a stall on the main diagram and, in the diagram inside the stall, a zone (a shelf). */
function market(): ArchDocument {
  return applyOps(createDocument('Market'), [
    { op: 'addShape', id: 'square', kind: 'zone', label: 'Square' },
    { op: 'addShape', id: 'stall', kind: 'roundedBox', label: 'Stall' },
    { op: 'createSubDiagram', shape: 'stall', name: 'Inside the stall' },
    { op: 'addShape', id: 'shelf', kind: 'zone', label: 'Shelf', diagram: 'g1' },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)

describe('the corner brackets of a zone in the outline', () => {
  const outlined = (doc: ArchDocument, id: string): string =>
    describeDocument(doc)
      .split('\n')
      .find((line) => line.trimStart().startsWith(`${id} "`)) ?? ''
  const set = (id: string, style: Op, inside = false): ArchDocument => run(market(), { op: 'updateShape', shape: id, style, ...(inside ? { diagram: 'g1' } : {}) }).doc

  it('a zone whose style says brackets says corner brackets on its line, on the main diagram and inside a shape', () => {
    expect(outlined(set('square', { frame: 'brackets' }), 'square')).toContain('corner brackets')
    expect(outlined(set('shelf', { frame: 'brackets' }, true), 'shelf')).toContain('corner brackets')
  })

  it('the words stand where the dashes are said: a zone that says both says the dash and then the brackets', () => {
    const dashed = outlined(set('square', { dash: 'dotted' }), 'square')
    expect(dashed).toContain('dotted')
    expect(outlined(set('square', { dash: 'dotted', frame: 'brackets' }), 'square')).toBe(dashed.replace('dotted', 'dotted, corner brackets'))
    expect(outlined(set('square', { frame: 'brackets' }), 'square')).toBe(dashed.replace('dotted', 'corner brackets'))
  })

  it('no other line of the outline moves, and a drawing with no word on a shape does not say the words', () => {
    const base = market()
    const plain = describeDocument(base).split('\n')
    const laid = run(base, { op: 'updateShape', shape: 'square', style: { frame: 'brackets' } }).doc
    expect(describeDocument(laid).split('\n').filter((line, at) => line !== plain[at])).toEqual([outlined(laid, 'square')])
    expect(plain.join('\n')).not.toContain('corner brackets')
  })

  it('whole and null behind brackets give the line of the zone back as it was', () => {
    for (const frame of ['whole', null]) {
      const doc = run(market(), { op: 'updateShape', shape: 'square', style: { frame: 'brackets' } }, { op: 'updateShape', shape: 'square', style: { frame } }).doc
      expect(outlined(doc, 'square')).toBe(outlined(market(), 'square'))
    }
  })

  it('a shape that is no zone and keeps the word says it too, as it says a dash that it keeps', () => {
    expect(outlined(set('stall', { frame: 'brackets' }), 'stall')).toContain('corner brackets')
  })
})
