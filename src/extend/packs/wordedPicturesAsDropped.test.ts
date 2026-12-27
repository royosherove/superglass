// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { importSvgArtwork, importSvgWithWords } from '../../art/importSvg'
import { pictureWorded } from './wordedPictures'

/**
 * The reader of the words of a pack's picture and the reader of a dropped file say the same of the same texts:
 * a picture that says more than tags keeps no word by either, and a picture of tags alone keeps its word by both.
 */

const SVG = 'xmlns="http://www.w3.org/2000/svg"'
const PLATE = '<rect width="100" height="100" fill="#f4f1ea"/>'
const WORD = '<text x="10" y="60" font-size="20" fill="#30404f">Anvil</text>'
const picture = (inside: string): string => `<svg ${SVG} viewBox="0 0 100 100">${PLATE}${inside}</svg>`

const TEXTS: [what: string, text: string, kept: boolean][] = [
  ['tags alone', picture(WORD), true],
  ['a document type that declares nothing', `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${picture(WORD)}`, true],
  ['a CDATA section', picture(`<desc><![CDATA[forge]]></desc>${WORD}`), false],
  ['a document type with a declaration of its own', `<!DOCTYPE svg [<!ENTITY tongs "#884422">]>${picture(WORD)}`, false],
]

describe('the words of a picture of a pack and of a dropped file', () => {
  it.each(TEXTS)('are kept or left alike in a picture of %s', async (_what, text, kept) => {
    const dropped = await importSvgWithWords(text)
    const withoutWords = await importSvgArtwork(text)
    expect(dropped).not.toBeNull()
    expect(JSON.stringify(dropped) !== JSON.stringify(withoutWords)).toBe(kept)
    expect(pictureWorded(text).words).toBe(kept ? 'laid' : 'none')
  })
})
