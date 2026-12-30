import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { brandTypeOf, fontKey, inBrandType, isBrandType, keptByType, measuredAs, pageMeasuresIn, typeFor, typeInHand } from './brandType'
import { BOLD_HASH, fontSaid, inFont, REGULAR_HASH, typeSaid } from './testing/fontsMadeUp'

const A = 0x41

describe('the font of the brand that a drawing wears', () => {
  it('has the width of each letter that the drawing keeps, as a share of the size of the text', () => {
    const type = typeSaid(fontSaid(420, 610))
    expect(type.advance(A, false)).toBe(0.42)
    expect(type.advance(A, true)).toBe(0.61)
    expect(type.advance(0x416, false)).toBeUndefined()
  })

  it('draws bold words in its regular cut where it has no bold one', () => {
    const type = typeSaid(fontSaid(420))
    expect([type.regular, type.bold]).toEqual([REGULAR_HASH, REGULAR_HASH])
    expect(type.advance(A, true)).toBe(0.42)
  })

  it('lacks a letter that one of its two cuts lacks', () => {
    const said = fontSaid(420, 610)
    const type = typeSaid({ ...said, cuts: { regular: said.cuts!.regular!, bold: { hash: BOLD_HASH, widths: [[A + 1, [610]]] } } })
    expect(type.advance(A, false)).toBeUndefined()
    expect(type.advance(A + 1, false)).toBe(0.42)
  })

  it('is none for a drawing without a brand, for a brand without a font, and for a font that was not measured', () => {
    expect(brandTypeOf({})).toBeUndefined()
    expect(brandTypeOf({ brand: { name: 'Crumb & Kettle' } })).toBeUndefined()
    expect(brandTypeOf({ brand: { name: 'Crumb & Kettle', font: { name: 'Kettle Sans' } } })).toBeUndefined()
  })

  it('is the very same one for two drawings that say the same of it, and another where a width differs', () => {
    expect(typeSaid(fontSaid(420))).toBe(typeSaid(fontSaid(420)))
    expect(typeSaid(fontSaid(420))).not.toBe(typeSaid(fontSaid(421)))
  })

  it('goes into a style that says no font and leaves one that says the monospace font as it is', () => {
    const type = typeSaid(fontSaid(420))
    const plain: { bold: boolean; font?: 'mono' } = { bold: true }
    const mono = { bold: true, font: 'mono' as const }
    expect(inBrandType(plain, type)).toEqual({ bold: true, font: type })
    expect(inBrandType(plain, type)).toBe(inBrandType(plain, type))
    expect(inBrandType(mono, type)).toBe(mono)
    expect(inBrandType(plain, undefined)).toBe(plain)
  })

  it('has a key of its own beside the usual font and the monospace one', () => {
    const type = typeSaid(fontSaid(420))
    expect(new Set([fontKey(undefined), fontKey('mono'), fontKey(type)]).size).toBe(3)
    expect([isBrandType(undefined), isBrandType('mono'), isBrandType(type)]).toEqual([false, false, true])
  })
})

describe('the font in which words are measured', () => {
  const worn = inFont(createDocument('Bakery'), fontSaid(420))
  const type = brandTypeOf(worn.settings)

  it('is that of the drawing in hand for as long as that is measured, and what it was before afterwards', () => {
    expect(typeInHand()).toBeUndefined()
    const seen = measuredAs(worn, () => [typeInHand(), measuredAs(createDocument('Plain'), () => typeInHand()), typeInHand()])
    expect(seen).toEqual([type, undefined, type])
    expect(typeInHand()).toBeUndefined()
  })

  it('is what it was before also where the measuring fails', () => {
    expect(() =>
      measuredAs(worn, () => {
        throw new Error('halfway')
      }),
    ).toThrow('halfway')
    expect(typeInHand()).toBeUndefined()
  })

  it('is that of the drawing on the page where no other is in hand', () => {
    pageMeasuresIn(() => type)
    try {
      expect(typeInHand()).toBe(type)
      expect(measuredAs(createDocument('Plain'), () => typeInHand())).toBeUndefined()
    } finally {
      pageMeasuresIn(() => undefined)
    }
  })

  it('is not that of the brand for a style that says a font', () => {
    expect(measuredAs(worn, () => [typeFor({}), typeFor({ font: 'mono' })])).toEqual([type, undefined])
  })

  it('has a store of its own for what is kept of a shape', () => {
    const kept = keptByType<object, string>()
    const shape = {}
    kept().set(shape, 'usual')
    measuredAs(worn, () => {
      expect(kept().get(shape)).toBeUndefined()
      kept().set(shape, 'in the brand')
    })
    expect(kept().get(shape)).toBe('usual')
    expect(measuredAs(worn, () => kept().get(shape))).toBe('in the brand')
  })
})
