import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, LabelMode } from '../model/types'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * The outline says how the name of one shape is shown on the line of that shape, where its style says so
 * (`labelMode`): `name floats` or `name lies flat`, behind the looks of the style. No other line says it.
 */

type Op = Record<string, unknown>

/** A lighthouse: a lamp and a stair on the main diagram and, in the diagram inside the lamp, a lens. */
function lighthouse(): ArchDocument {
  return applyOps(createDocument('Lighthouse'), [
    { op: 'addShape', id: 'lamp', kind: 'roundedBox', label: 'Lamp' },
    { op: 'addShape', id: 'stair', kind: 'box', label: 'Stair' },
    { op: 'createSubDiagram', shape: 'lamp', name: 'Inside the lamp' },
    { op: 'addShape', id: 'lens', kind: 'box', label: 'Lens', diagram: 'g1' },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)

describe('the label mode of one shape in the outline', () => {
  const outlined = (doc: ArchDocument, id: string): string =>
    describeDocument(doc)
      .split('\n')
      .find((line) => line.trimStart().startsWith(`${id} "`)) ?? ''
  const set = (id: string, style: Op, inside = false): ArchDocument => run(lighthouse(), { op: 'updateShape', shape: id, style, ...(inside ? { diagram: 'g1' } : {}) }).doc

  it.each<[mode: LabelMode, says: string]>([
    ['billboard', 'name floats'],
    ['flat', 'name lies flat'],
  ])('a shape whose style says %s ends its line with the words %s, on the main diagram and inside a shape', (mode, says) => {
    expect(outlined(set('stair', { labelMode: mode }), 'stair')).toBe(`${outlined(lighthouse(), 'stair')}, ${says}`)
    expect(outlined(set('lens', { labelMode: mode }, true), 'lens')).toBe(`${outlined(lighthouse(), 'lens')}, ${says}`)
  })

  it('the words stand behind the looks of the style and before cut corners and the lift', () => {
    const doc = run(lighthouse(), { op: 'updateShape', shape: 'stair', lift: 30, style: { fill: '#224466', labelMode: 'flat', corner: 'cut', radius: 12 } }).doc
    const line = outlined(doc, 'stair')
    expect(line).toContain('name lies flat, corners cut, lift 30')
    expect(line.indexOf('fill')).toBeLessThan(line.indexOf('name lies flat'))
  })

  it('no other line of the outline moves, and a drawing with no word on a shape says neither', () => {
    const base = lighthouse()
    const plain = describeDocument(base).split('\n')
    const floats = run(base, { op: 'updateShape', shape: 'stair', style: { labelMode: 'billboard' } }).doc
    expect(describeDocument(floats).split('\n').filter((line, at) => line !== plain[at])).toEqual([outlined(floats, 'stair')])
    expect(plain.join('\n')).not.toMatch(/name floats|name lies flat/)
  })

  it('a word equal to the setting of the drawing is said, and the setting of the drawing says nothing on a line of a shape', () => {
    const doc = run(lighthouse(), { op: 'setSettings', labelMode: 'billboard' }, { op: 'updateShape', shape: 'stair', style: { labelMode: 'billboard' } }).doc
    expect(outlined(doc, 'stair')).toBe(`${outlined(lighthouse(), 'stair')}, name floats`)
    expect(outlined(doc, 'lamp')).toBe(outlined(lighthouse(), 'lamp'))
  })
})
