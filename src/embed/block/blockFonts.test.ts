import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fontAnew } from '../../files/fontAnew'
import { lettersIn } from '../../files/fontLetters'
import { madeOf, madeTtf } from '../../files/testing/fontMade'
import { fileMade, fontSaid, inFont, REGULAR_HASH, typeSaid } from '../../look/testing/fontsMadeUp'
import { createDocument, createNode } from '../../model/defaults'
import { fontKept, fontsOfBlock } from '../viewer/keptFont'
import { fontsHeld } from './blockFonts'
import { embedSaid } from './blockSaid'
import { makeBlock } from './makeBlock'
import { readBlock } from './readBlock'

const NONE: ReadonlyMap<string, Uint8Array> = new Map()
const FILE = Buffer.from('letters').toString('base64')
const font = fontSaid(420)
const bakery = () => {
  const doc = createDocument('Bakery')
  doc.nodes['oven'] = createNode({ id: 'oven', layerId: doc.layers[0].id, x: 0, z: 0, label: 'Bread oven' })
  return doc
}
/** The object of a block, as its element holds it. */
const objectOf = (block: { div: string }): string => /='(\{.*\})'>/.exec(block.div)![1]

describe('the font of a brand in a block', () => {
  it('stands beside the diagram and is read back; a block without one is as it was', () => {
    const made = makeBlock({ name: 'Bakery' }, {}, { [REGULAR_HASH]: FILE })
    if ('refused' in made) throw new Error(made.refused)
    expect(readBlock(objectOf(made))).toEqual({ diagram: { name: 'Bakery' }, fonts: { [REGULAR_HASH]: FILE } })
    const plain = makeBlock({ name: 'Bakery' })
    if ('refused' in plain) throw new Error(plain.refused)
    expect(readBlock(objectOf(plain))).toEqual({ diagram: { name: 'Bakery' } })
    expect(plain.div).not.toContain('fonts')
  })

  it.each([
    ['no object', 'x'],
    ['none in it', {}],
    ['a name that is no hash', { kettle: FILE }],
    ['a file that is no base64', { [REGULAR_HASH]: 'a b' }],
    ['a file of a length that no base64 has', { [REGULAR_HASH]: 'AAAAA' }],
    ['a file that is no text', { [REGULAR_HASH]: 4 }],
    ['a file past the longest', { [REGULAR_HASH]: 'A'.repeat(400_001) }],
    ['more than two', { [REGULAR_HASH]: FILE, ['c'.repeat(64)]: FILE, ['d'.repeat(64)]: FILE }],
  ])('is passed over with %s', (_, fonts) => {
    expect(fontsHeld({ fonts })).toBeUndefined()
  })

  it('has the widths that the diagram keeps, and is none where they are not in their form', () => {
    expect(fontKept(inFont(bakery(), font), NONE)).toEqual({ name: 'Kettle Sans', cuts: font.cuts })
    expect(fontKept(bakery(), NONE)).toBeUndefined()
    expect(fontKept({ settings: { brand: { font: { name: 'Kettle Sans', cuts: { regular: { hash: REGULAR_HASH, widths: 'wide' } } } } } }, NONE)).toBeUndefined()
    expect(fontKept('no diagram', NONE)).toBeUndefined()
  })

  it('has the widths of the letters that the page brought and of no other', () => {
    const kept = (file: Uint8Array) => fontKept(inFont(bakery(), font), new Map([[REGULAR_HASH, file]]))!.cuts.regular.widths
    expect(kept(fileMade('Oven'))).toEqual(Array.from('Oenv', (letter) => [letter.charCodeAt(0), [420]]))
    expect(kept(new Uint8Array(9))).toEqual([])
  })

  it('is written anew before the page draws in it, with the letters that it brought, also where they are not the whole alphabet', () => {
    const cutDown = fontAnew(madeTtf(), (packed) => inflateSync(packed), { name: 'made', cut: 'regular', only: new Set(Array.from('Oven', (letter) => letter.charCodeAt(0))) })
    if ('refusal' in cutDown) throw new Error(cutDown.refusal)
    const taken = fontsOfBlock({ [REGULAR_HASH]: Buffer.from(cutDown).toString('base64') }).get(REGULAR_HASH)!
    expect([...lettersIn(taken)].map((code) => String.fromCharCode(code)).join('')).toBe('Oenv')
    expect(taken).not.toEqual(cutDown)
  })

  it('is left out where it is no font, or one whose letters are made of so many others that drawing it would not end', () => {
    const tree = madeTtf({ more: [[], ...Array.from({ length: 4 }, (_, n) => madeOf(...Array.from({ length: 64 }, () => 96 + n)))] })
    expect(fontsOfBlock({ [REGULAR_HASH]: Buffer.from(tree).toString('base64'), ['c'.repeat(64)]: FILE })).toEqual(new Map())
    expect(fontsOfBlock()).toEqual(new Map())
  })

  it('goes into the block of a drawing that wears it, with the letters of the drawing', () => {
    const file = fontAnew(madeTtf(), (packed) => inflateSync(packed), { name: 'made', cut: 'regular' })
    if ('refusal' in file) throw new Error(file.refusal)
    const [held, bare] = [{ type: typeSaid(font), regular: file, bold: file }, null].map((files) => {
      const said = embedSaid(inFont(bakery(), font), {}, files)
      if ('refused' in said) throw new Error(said.refused)
      return readBlock(objectOf(said))
    })
    expect(Object.keys((held as { fonts: object }).fonts)).toEqual([REGULAR_HASH])
    expect(bare).not.toHaveProperty('fonts')
  })
})
