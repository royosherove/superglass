import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../../look/mono'
import { createNode } from '../../model/defaults'
import type { NodeItem, ShapeKind } from '../../model/types'
import { labelFont } from '../fonts'
import { captionBlock, captionWidth, cornerLabelWidth, faceLabelBox, floatingLabelWidth } from './labelLayout'
import { displayText, needsSystemFont } from './labelText'
import { fitScale, fontVariant, layoutText } from './textFit'

/*
 * The own name of a shape that says the monospace font, by the reckonings that its painters call: the font
 * file that the name is handed, and a block as wide as its letters by the font's one advance. A box (on its
 * face), a person (under the shape), a zone (in its corner) and a label that floats over its shape.
 */

const shape = (kind: ShapeKind, label: string, font?: 'mono'): NodeItem => {
  const node = createNode({ layerId: 'deck', kind, label })
  if (font) node.style.font = font
  return node
}

/** The width of so many letters in the font at the size of a shape's words. */
const wide = (letters: number, node: NodeItem): number => letters * MONO_ADVANCE * node.style.fontSize

describe('the own name of a shape in the monospace font', () => {
  it('is handed the two cuts of the font, upright where its words are slanted', () => {
    const regular = labelFont(false, false, 'mono')
    const bold = labelFont(true, false, 'mono')
    expect(regular).not.toBe(labelFont(false, false))
    expect(bold).not.toBe(regular)
    expect(labelFont(false, true, 'mono')).toBe(regular)
    expect(labelFont(true, true, 'mono')).toBe(bold)
  })

  it('keeps every blank inside the name, and is drawn by the font where the font holds every letter', () => {
    const words = displayText('Gate  07   east', 'mono')
    expect([...words]).toHaveLength(15)
    expect(needsSystemFont(words, 'mono')).toBe(false)
    // U+4E2D: a letter that the font does not draw.
    expect(needsSystemFont(`Gate ${String.fromCodePoint(0x4e2d)}`, 'mono')).toBe(true)
  })

  it('on the face of a box is laid out by the one advance, and fits its box at a size no larger than in the usual font', () => {
    const box = shape('box', 'Berth roster', 'mono')
    const { maxWidth, maxHeight } = faceLabelBox(box.kind, box.size, box.style.fontSize)
    const variant = fontVariant(box.style.bold, box.style.italic)
    const words = displayText(box.label, 'mono')
    const roomy = layoutText(words, box.style.fontSize, wide(40, box), variant, 'mono')
    expect(roomy.lines).toBe(1)
    expect(roomy.width).toBeCloseTo(wide(12, box), 9)
    expect(layoutText(words, box.style.fontSize, wide(40, box), variant).width).not.toBeCloseTo(wide(12, box), 3)
    // A room of seven letters: "Berth" and "roster" on a line each, the block as wide as the longer.
    const narrow = layoutText(words, box.style.fontSize, wide(7, box), variant, 'mono')
    expect(narrow.lines).toBe(2)
    expect(narrow.width).toBeCloseTo(wide(6, box), 9)
    expect(fitScale(words, box.style.fontSize, maxWidth, maxHeight, variant, 'mono')).toBeLessThanOrEqual(fitScale(words, box.style.fontSize, maxWidth, maxHeight, variant))
  })

  it('under a person is a block as wide as its longest line in the font', () => {
    const inFont = captionBlock(shape('person', 'Pilot', 'mono'))
    const usual = captionBlock(shape('person', 'Pilot'))
    const person = shape('person', 'Pilot', 'mono')
    expect(wide(5, person)).toBeLessThan(captionWidth(person.size))
    expect(inFont?.width).toBeCloseTo(wide(5, person), 9)
    expect(usual?.width).not.toBeCloseTo(wide(5, person), 3)
  })

  it('in the corner of a zone and floating over a shape is laid out by the same advance', () => {
    const zone = shape('zone', 'Dry dock', 'mono')
    const variant = fontVariant(zone.style.bold, zone.style.italic)
    const title = layoutText(displayText(zone.label, 'mono'), zone.style.fontSize, cornerLabelWidth(zone.size, zone.style.fontSize), variant, 'mono')
    expect(title.lines).toBe(1)
    expect(title.width).toBeCloseTo(wide(8, zone), 9)
    const box = shape('box', 'Tug', 'mono')
    const floating = layoutText(displayText(box.label, 'mono'), box.style.fontSize, floatingLabelWidth(box.size, box.style.fontSize), fontVariant(false, false), 'mono')
    expect(floating.width).toBeCloseTo(wide(3, box), 9)
  })
})
