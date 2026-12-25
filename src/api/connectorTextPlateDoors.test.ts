import { describe, expect, it } from 'vitest'
import { NO_TEXT_PLATE } from '../model/colors'
import { createDocument } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * The word for no plate under the text of a connector, at the three operations that take the style of a
 * connector: set by the word none, taken off by null, and read back in the outline and in the comparison.
 */

/** Three shapes, two connectors `e1` (Kiln to Glaze) and `e2` (Glaze to Crate), and one more pair with the connector `e3` inside the shape Kiln. */
function pottery(): ArchDocument {
  return applyOps(createDocument('Pottery'), [
    { op: 'addShape', label: 'Kiln' },
    { op: 'addShape', label: 'Glaze', position: { x: 500, z: 0 } },
    { op: 'addShape', label: 'Crate', position: { x: 1000, z: 0 } },
    { op: 'connect', from: 'Kiln', to: 'Glaze', label: 'fires each pot' },
    { op: 'connect', from: 'Glaze', to: 'Crate', label: 'packs each pot' },
    { op: 'createSubDiagram', shape: 'Kiln', name: 'Inside the kiln' },
    { op: 'addShape', label: 'Burner', diagram: 'g1' },
    { op: 'addShape', label: 'Shelf', diagram: 'g1', position: { x: 500, z: 0 } },
    { op: 'connect', from: 'Burner', to: 'Shelf', label: 'heats', diagram: 'g1' },
  ]).doc
}
const BASE = pottery()
const after = (doc: ArchDocument, ...ops: unknown[]): ArchDocument => applyOps(doc, ops).doc
/** Every connector of the drawing and of the diagram inside its shape, by its text. */
const connectors = (doc: ArchDocument): EdgeItem[] => [...Object.values(doc.edges), ...Object.values(doc.diagrams ?? {}).flatMap((diagram) => Object.values(diagram.edges))]
const byText = (doc: ArchDocument, text: string): EdgeItem => connectors(doc).find((edge) => edge.label === text)!
const plateOf = (doc: ArchDocument, text: string): [string | undefined, string | undefined] => [byText(doc, text).style.textPlate, byText(doc, text).style.textBackground]
const lineOf = (doc: ArchDocument, text: string): string => describeDocument(doc).split('\n').find((line) => line.includes(`"${text}"`)) ?? ''
const STYLE = { textPlate: NO_TEXT_PLATE }
const sentence = (field: string): string => `"${field}" must be the word "none", for no plate under the text, or null for a plate drawn again.`

/** The three operations, each laying a style on the connector that says "fires each pot" (connect makes a second one with that text's twin). */
const DOORS: Array<{ op: string; named: string; text: string; with: (style: unknown) => unknown }> = [
  { op: 'connect', named: 'style', text: 'glazes again', with: (style) => ({ op: 'connect', from: 'Crate', to: 'Kiln', label: 'glazes again', style }) },
  { op: 'updateConnector', named: 'style', text: 'fires each pot', with: (style) => ({ op: 'updateConnector', connector: 'e1', style }) },
  { op: 'updateWhere', named: 'set.style', text: 'fires each pot', with: (style) => ({ op: 'updateWhere', connectors: { label: 'fires each pot' }, set: { style } }) },
]

describe.each(DOORS)('the word for no plate under the text of a connector, at $op', (door) => {
  it('is set by the word none, and the outline and the comparison say it in one spelling', () => {
    const set = after(BASE, door.with(STYLE))
    expect(plateOf(set, door.text)).toEqual([NO_TEXT_PLATE, undefined])
    expect(lineOf(set, door.text)).toContain('text plate none')
    const said = describeChanges(BASE, set)
    expect(said.filter((line) => line.includes('text plate'))).toEqual(door.op === 'connect' ? [] : ['changed the text plate of connector e1 to none'])
    if (door.op === 'connect') expect(said.join(' ')).toContain('glazes again')
  })

  it('leaves the drawing that was handed in as it was, as a dry run needs', () => {
    const before = structuredClone(BASE)
    after(BASE, door.with(STYLE))
    expect(BASE).toEqual(before)
  })

  it('takes a colour of the plate and the word in one call: the colour is kept under the word, and the outline says both', () => {
    const set = after(BASE, door.with({ textBackground: '#113355', textPlate: NO_TEXT_PLATE }))
    expect(plateOf(set, door.text)).toEqual([NO_TEXT_PLATE, '#113355'])
    expect(lineOf(set, door.text)).toMatch(/text background #113355.*text plate none/)
  })

  it('null says nothing on a connector that has no word: no property stays', () => {
    const set = after(BASE, door.with({ textPlate: null }))
    expect('textPlate' in byText(set, door.text).style).toBe(false)
    if (door.op !== 'connect') expect(describeChanges(BASE, set)).toEqual([])
  })

  it.each<[string, unknown]>([
    ['the word with a capital', 'None'],
    ['the word in capitals', 'NONE'],
    ['the word after a blank', ' none'],
    ['the word before a blank', 'none '],
    ['another word', 'drawn'],
    ['the word auto', 'auto'],
    ['an empty text', ''],
    ['a colour', '#113355'],
    ['a number', 0],
    ['true', true],
    ['false', false],
    ['a list', ['none']],
    ['an object', { none: true }],
    ['the word and a mark that is not seen', 'none' + String.fromCodePoint(0x200b)],
    ['a text of a million letters', 'n'.repeat(1_000_000)],
  ])('%s is refused in one sentence of at most 120 letters that names the field, the word and null, and nothing of what was sent', (_, value) => {
    const before = structuredClone(BASE)
    let said = ''
    try {
      // A batch whose first operation would stand: the whole of it is refused.
      applyOps(BASE, [{ op: 'updateConnector', connector: 'e2', style: STYLE }, door.with({ textPlate: value })])
    } catch (error) {
      expect(error).toBeInstanceOf(OpError)
      said = (error as OpError).message
    }
    const field = `${door.named}.textPlate`
    expect(said).toBe(`ops[1] (${door.op}): ${sentence(field)}`)
    expect(sentence(field).length).toBeLessThanOrEqual(120)
    expect(BASE).toEqual(before)
  })
})

describe('the word for no plate on a connector that says it', () => {
  const BARE = after(BASE, { op: 'updateWhere', connectors: {}, set: { style: STYLE } }, { op: 'updateConnector', connector: 'e3', diagram: 'g1', style: STYLE })

  it('stands on the connector inside a shape too, set there by its diagram', () => {
    expect(connectors(BARE).map((edge) => edge.style.textPlate)).toEqual([NO_TEXT_PLATE, NO_TEXT_PLATE, NO_TEXT_PLATE])
    expect(lineOf(BARE, 'heats')).toContain('text plate none')
  })

  it.each<[string, unknown]>([
    ['updateConnector', { op: 'updateConnector', connector: 'e1', style: { textPlate: null } }],
    ['updateWhere', { op: 'updateWhere', connectors: { label: 'fires each pot' }, set: { style: { textPlate: null } } }],
  ])('%s takes it off by null: no property stays, and the comparison says back to drawn', (_, op) => {
    const back = after(BARE, op)
    expect('textPlate' in byText(back, 'fires each pot').style).toBe(false)
    expect(plateOf(back, 'packs each pot')).toEqual([NO_TEXT_PLATE, undefined])
    expect(describeChanges(BARE, back)).toEqual(['changed the text plate of connector e1 back to drawn'])
  })

  it.each<[string, unknown]>([
    ['a colour of the plate', '#113355'],
    ['null for the usual colour of the plate', null],
  ])('%s that comes without the word draws the plate again, as a pick of that colour in the app does', (_, textBackground) => {
    for (const op of [{ op: 'updateConnector', connector: 'e1', style: { textBackground } }, { op: 'updateWhere', connectors: { label: 'fires each pot' }, set: { style: { textBackground } } }]) {
      const back = after(BARE, op)
      expect(plateOf(back, 'fires each pot')).toEqual([undefined, textBackground ?? undefined])
      expect('textPlate' in byText(back, 'fires each pot').style).toBe(false)
      expect(describeChanges(BARE, back)).toContain('changed the text plate of connector e1 back to drawn')
    }
  })

  it('a change of another look, or of the colour of the text, leaves the word', () => {
    const still = after(BARE, { op: 'updateConnector', connector: 'e1', style: { textColor: '#aabbcc', width: 3 } }, { op: 'updateWhere', connectors: {}, set: { style: { dash: 'dotted' } } })
    expect(plateOf(still, 'fires each pot')).toEqual([NO_TEXT_PLATE, undefined])
  })

  it('a batch that fails after the word was set leaves nothing of it', () => {
    const before = structuredClone(BASE)
    expect(() => applyOps(BASE, [{ op: 'updateConnector', connector: 'e1', style: STYLE }, { op: 'updateConnector', connector: 'no such connector', label: 'x' }])).toThrow(OpError)
    expect(BASE).toEqual(before)
  })
})

describe('the word set on 2,000 connectors at once', () => {
  it('is one line of the comparison', () => {
    const shapes = Array.from({ length: 41 }, (_, at) => ({ op: 'addShape', label: `Pot ${at}`, position: { x: (at % 7) * 400, z: Math.floor(at / 7) * 300 } }))
    const pairs = Array.from({ length: 2000 }, (_, at) => ({ op: 'connect', from: `Pot ${at % 41}`, to: `Pot ${(at % 41 + 1 + Math.floor(at / 41)) % 41}`, label: `row ${at}` }))
    const many = after(createDocument('Many pots'), ...shapes, ...pairs)
    expect(Object.keys(many.edges)).toHaveLength(2000)
    const set = after(many, { op: 'updateWhere', connectors: {}, set: { style: STYLE } })
    expect(Object.values(set.edges).every((edge) => edge.style.textPlate === NO_TEXT_PLATE)).toBe(true)
    expect(describeChanges(many, set)).toEqual(['changed the text plate of 2000 connectors to none'])
  })
})
