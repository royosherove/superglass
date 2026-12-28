import { describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import { keepSheet, keepSheetGlow, keepSheetShape, keepSheetTint } from '../model/layerSheet'
import type { ArchDocument, Layer } from '../model/types'
import { describeChanges } from './diff'
import { describeDocument } from './outline'

/*
 * How much more of its colour the sheet of a layer wears, as the outline of a drawing and the comparison of two
 * drawings say it. The drawing is a dairy of two floors, the churn and the loft; the rows change the loft.
 */
function dairy(change: (loft: Layer) => void = () => {}): ArchDocument {
  const doc = { ...createDocument('Dairy'), id: 'd_dairy001' }
  doc.layers = [createLayer('Churn', 0, 'churn'), createLayer('Loft', 1, 'loft')]
  doc.groundLayerId = 'churn'
  change(doc.layers[1])
  return doc
}

const wearing = (tint: number, more: (loft: Layer) => void = () => {}): ArchDocument => dairy((loft) => (keepSheet(loft, { solid: 1 }), more(loft), keepSheetTint(loft, tint)))
const lineOf = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.includes('(loft)')) ?? ''

describe('the colour that a sheet wears, in the outline of a drawing', () => {
  it('stands after how solid the sheet is, in hundredths', () => {
    expect(lineOf(wearing(0.6))).toContain('top solid, sheet wearing 0.6 more of its colour, empty')
    expect(lineOf(wearing(0.12345))).toContain('sheet wearing 0.12 more of its colour')
  })

  it('is said between the outline of the sheet and its glowing edge', () => {
    expect(lineOf(wearing(0.6, (loft) => (keepSheetShape(loft, 'circle'), keepSheetGlow(loft, 0.4))))).toContain('circle sheet wearing 0.6 more of its colour with a glowing edge of 0.4')
  })

  it('says of a sheet that is not solid that nothing of it shows yet', () => {
    expect(lineOf(wearing(0.6, (loft) => keepSheet(loft, {})))).toContain('sheet wearing 0.6 more of its colour once it is solid, empty')
    expect(lineOf(wearing(0.6, (loft) => keepSheet(loft, { outlineOnly: true })))).toContain('more of its colour once it is solid')
  })

  it('is not said of a layer that wears no more, to the letter', () => {
    expect(describeDocument(wearing(0))).toBe(describeDocument(dairy((loft) => keepSheet(loft, { solid: 1 }))))
  })
})

describe('the colour that a sheet wears, in the comparison of two drawings', () => {
  it.each([
    ['given', 0, 0.6, 'made the sheet of layer loft "Loft" wear 0.6 more of its colour'],
    ['turned', 0.6, 0.3, 'made the sheet of layer loft "Loft" wear 0.3 more of its colour'],
    ['taken off', 0.6, 0, 'gave the sheet of layer loft "Loft" the quiet wash of its colour again'],
  ])('%s is one line', (_what, was, is, line) => {
    expect(describeChanges(wearing(was), wearing(is))).toEqual([line])
  })

  it('is no line where it stands', () => {
    expect(describeChanges(wearing(0.6), wearing(0.6))).toEqual([])
  })
})
