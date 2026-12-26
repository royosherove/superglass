import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * The outline says the title of a zone on a tab on the line of that zone, where its style says so (`titleAs`):
 * the words `title on a tab`, behind the place where the dashes and the brackets of a shape are said. No other
 * line says them.
 */

type Op = Record<string, unknown>

/** A harbour: a quay (a zone) and a crane on the main diagram and, in the diagram inside the crane, a zone (a cabin). */
function harbour(): ArchDocument {
  return applyOps(createDocument('Harbour'), [
    { op: 'addShape', id: 'quay', kind: 'zone', label: 'Quay' },
    { op: 'addShape', id: 'crane', kind: 'roundedBox', label: 'Crane' },
    { op: 'createSubDiagram', shape: 'crane', name: 'Inside the crane' },
    { op: 'addShape', id: 'cabin', kind: 'zone', label: 'Cabin', diagram: 'g1' },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)

describe('the title of a zone on a tab in the outline', () => {
  const outlined = (doc: ArchDocument, id: string): string =>
    describeDocument(doc)
      .split('\n')
      .find((line) => line.trimStart().startsWith(`${id} "`)) ?? ''
  const set = (id: string, style: Op, inside = false): ArchDocument => run(harbour(), { op: 'updateShape', shape: id, style, ...(inside ? { diagram: 'g1' } : {}) }).doc

  it('a zone whose style says tab says title on a tab on its line, on the main diagram and inside a shape', () => {
    expect(outlined(set('quay', { titleAs: 'tab' }), 'quay')).toContain('title on a tab')
    expect(outlined(set('cabin', { titleAs: 'tab' }, true), 'cabin')).toContain('title on a tab')
  })

  it('the words stand behind the brackets: a zone that says both says the brackets and then the tab', () => {
    const framed = outlined(set('quay', { frame: 'brackets' }), 'quay')
    expect(framed).toContain('corner brackets')
    expect(outlined(set('quay', { frame: 'brackets', titleAs: 'tab' }), 'quay')).toBe(framed.replace('corner brackets', 'corner brackets, title on a tab'))
    expect(outlined(set('quay', { titleAs: 'tab' }), 'quay')).toBe(framed.replace('corner brackets', 'title on a tab'))
  })

  it('no other line of the outline moves, and a drawing with no word on a shape does not say the words', () => {
    const base = harbour()
    const plain = describeDocument(base).split('\n')
    const laid = run(base, { op: 'updateShape', shape: 'quay', style: { titleAs: 'tab' } }).doc
    expect(describeDocument(laid).split('\n').filter((line, at) => line !== plain[at])).toEqual([outlined(laid, 'quay')])
    expect(plain.join('\n')).not.toContain('title on a tab')
  })

  it('corner and null behind tab give the line of the zone back as it was', () => {
    for (const titleAs of ['corner', null]) {
      const doc = run(harbour(), { op: 'updateShape', shape: 'quay', style: { titleAs: 'tab' } }, { op: 'updateShape', shape: 'quay', style: { titleAs } }).doc
      expect(outlined(doc, 'quay')).toBe(outlined(harbour(), 'quay'))
    }
  })

  it('a shape that is no zone and keeps the word says it too, as it says brackets that it keeps', () => {
    expect(outlined(set('crane', { titleAs: 'tab' }), 'crane')).toContain('title on a tab')
  })
})
