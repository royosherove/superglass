import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { catalogue } from './catalogue'
import type { ArchDocument, NodeItem } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * An agent sets and reads the colour of a shape's mark (`style.markColor`: the sign of an icon tile, a picture's
 * own drawing), by `addShape`, `updateShape` and `updateWhere`: a pair such as an orange tile
 * with a white sign, through the one rule of a shape's colours (src/model/shapeColours.ts).
 */
const TILE = { op: 'addShape', concept: 'agent', label: 'Planner' }
const made = (ops: readonly unknown[]): { doc: ArchDocument; warnings: string[] } => applyOps(createDocument('Marks'), ops)
const named = (doc: ArchDocument, label: string): NodeItem => Object.values(doc.nodes).find((node) => node.label === label)!

describe('the colour of a shape\'s mark, by an operation', () => {
  it('addShape lays it with the fill, and the outline says it back', () => {
    const { doc, warnings } = made([{ ...TILE, style: { fill: '#ff9900', markColor: '#ffffff' } }])
    expect(named(doc, 'Planner').style).toMatchObject({ fill: '#ff9900', markColor: '#ffffff' })
    expect(warnings).toEqual([])
    expect(describeDocument(doc)).toContain('mark colour #ffffff')
  })

  it('updateShape sets it, "auto" is the ink that reads on the fill, and null gives the picture its own colours back', () => {
    const base = made([TILE]).doc
    expect(named(base, 'Planner').style.markColor).toBeUndefined()
    expect(describeDocument(base)).not.toContain('mark colour')
    const white = applyOps(base, [{ op: 'updateShape', shape: 'Planner', style: { markColor: 'white' } }]).doc
    expect(named(white, 'Planner').style.markColor).toBe('#ffffff')
    expect(describeChanges(base, white).join('\n')).toContain('mark colour')
    const auto = applyOps(white, [{ op: 'updateShape', shape: 'Planner', style: { markColor: 'auto' } }]).doc
    expect(named(auto, 'Planner').style.markColor).toBe('auto')
    const own = applyOps(auto, [{ op: 'updateShape', shape: 'Planner', style: { markColor: null } }]).doc
    expect(named(own, 'Planner').style).not.toHaveProperty('markColor')
  })

  it('updateWhere lays it on every shape that has a mark, and says once which have none', () => {
    const { doc, warnings } = made([
      TILE,
      { op: 'addShape', concept: 'agent', label: 'Coder' },
      { op: 'addShape', kind: 'roundedBox', label: 'A plain box' },
      { op: 'updateWhere', shapes: { kind: ['art', 'roundedBox'] }, set: { style: { markColor: '#101820' } } },
    ])
    expect(named(doc, 'Planner').style.markColor).toBe('#101820')
    expect(named(doc, 'Coder').style.markColor).toBe('#101820')
    expect(named(doc, 'A plain box').style).not.toHaveProperty('markColor')
    expect(warnings.filter((line) => line.includes('"style.markColor" was left out'))).toHaveLength(1)
    expect(warnings.join('\n')).toContain('"A plain box"')
    expect(warnings.join('\n')).toContain('has no mark drawn on it')
  })

  it('the catalogue says of each concept whether it has a mark that takes a colour, and addShape does as it says', () => {
    const listed = catalogue('tiles').concepts
    const asked = ['service', 'everyday-van', 'everyday-shop', 'sandbox', 'text-blocks-title']
    expect(asked.map((id) => listed.find((concept) => concept.id === id)?.sign)).toEqual([true, false, false, false, false])
    for (const id of asked) {
      const { doc } = made([{ op: 'addShape', concept: id, label: 'Bakery', style: { markColor: '#101820' } }])
      expect(named(doc, 'Bakery').style.markColor, id).toBe(listed.find((concept) => concept.id === id)?.sign ? '#101820' : undefined)
    }
  })

  it('a shape with no mark is answered with the two fields that do colour it, and they do', () => {
    const { doc, warnings } = made([{ op: 'addShape', concept: 'everyday-van', label: 'Van', style: { markColor: '#101820' } }])
    expect(warnings).toEqual(['ops[0] (addShape): "Van" (n1) has no mark drawn on it (a mark is the sign of an icon tile, or a picture\'s own drawing): "style.markColor" was left out. "fill" colours the shape and "textColor" its name.'])
    const painted = applyOps(doc, [{ op: 'updateShape', shape: 'Van', style: { fill: '#2f7d5b', textColor: '#ffffff' } }])
    expect(named(painted.doc, 'Van').style).toMatchObject({ fill: '#2f7d5b', textColor: '#ffffff' })
    expect(painted.warnings).toEqual([])
  })

  it('a word that is no colour is refused with what is accepted', () => {
    expect(() => made([{ ...TILE, style: { markColor: 'shiny' } }])).toThrow(/"style.markColor" must be a colour like "#3d6dff", "auto" or one of/)
  })
})
