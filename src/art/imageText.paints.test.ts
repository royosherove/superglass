import { describe, expect, it } from 'vitest'
import { brokenAddress, brokenBytes, brokenFile, drawnAddress, notDrawnSays, notRead } from './imageText'
import { PAINT_BROKEN } from './paintCount'
import { HONEST_PICTURES } from './testing/honestPictures'
import { namesWithoutEnd } from './testing/longTexts'
import { COPIES_ITSELF, COPIES_OF_COPIES, copiesOfCopies, HIDDEN, HONEST, NOT_A_PICTURE, PICTURE_IN_PICTURES, svgAddress, TOO_MANY, wideBytes } from './testing/madePictures'

const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
/** A picture that holds `count` copies of one image of the picture inside it. */
const holding = (inner: string, count = 1): string => svg(`<g id="held"><image href="${inner}"/></g>${'<use href="#held"/>'.repeat(count - 1)}`)

describe('what an SVG picture paints, asked before a browser is handed it', () => {
  it.each([
    ['ten copies of ten, six levels deep', COPIES_OF_COPIES, 'paints-too-much'],
    ['ten copies of ten, five levels deep', copiesOfCopies(5), 'paints-too-much'],
    ['ten copies of ten, ten levels deep', copiesOfCopies(10), 'paints-too-much'],
    ['two parts that copy each other', COPIES_ITSELF, 'copies-itself'],
    ['a picture in a picture in a picture', PICTURE_IN_PICTURES, 'picture-inside'],
    ['an address behind a text of the DOCTYPE', HIDDEN, 'hidden'],
    ['a style sheet that takes its rules from an address', NOT_A_PICTURE, 'not-a-picture'],
  ] as const)('refuses %s, as a file and as an address', async (_, text, bound) => {
    expect(brokenBytes(bytes(text))).toBe(bound)
    expect(await brokenFile(new Blob([text], { type: 'image/svg+xml' }))).toBe(bound)
    expect(brokenAddress(svgAddress(text))).toBe(bound)
    expect(drawnAddress(svgAddress(text))).toBeUndefined()
  })

  it.each([
    [true, true],
    [true, false],
    [false, true],
    [false, false],
  ])('reads a made picture of two bytes a letter as a browser reads it (the little end first: %s, a byte order mark: %s)', (little, mark) => {
    expect(brokenBytes(wideBytes(COPIES_OF_COPIES, little, mark))).toBe('paints-too-much')
  })

  it('takes the names that a DOCTYPE begins in a comment between its brackets: the row of how the time grows with them asks a text that reaches the count', () => {
    expect(brokenBytes(bytes(namesWithoutEnd(8)))).toBeNull()
    expect(brokenBytes(bytes(namesWithoutEnd(8).replace('<!--', '').replace('-->', '')))).toBe('declares')
  })

  it('says why of a picture that a drawing already holds', () => {
    expect(notDrawnSays(['paints-too-much'], 'in it')).toBe('1 picture in it is not drawn: it asks a browser for more drawing than 50,000 copies of a shape. Replace it with a PNG of it.')
  })

  it('says of a picture that names an encoding which is not read to save it in UTF-8: where it was to be added, and where a drawing holds it', () => {
    expect(notRead('“scribble.svg”', 'encoding')).toBe('“scribble.svg” was not read: it names an encoding that is not read here. Save a UTF-8 copy of it from a drawing tool, or save it as a PNG.')
    expect(notDrawnSays(['encoding'], 'in it')).toBe('1 picture in it is not drawn: it names an encoding that is not read here. Save it again as UTF-8.')
    expect(notDrawnSays(['encoding', 'encoding'], 'of the drawing')).toBe('2 pictures of the drawing are not drawn: each names an encoding that is not read here. Save each again as UTF-8.')
  })

  it.each(Object.entries(PAINT_BROKEN).filter(([bound]) => bound !== 'encoding'))('says why in the words of the reader of SVG pictures: %s', (bound, why) => {
    expect(notRead('“scribble.svg”', bound as keyof typeof PAINT_BROKEN)).toBe(`“scribble.svg” was not read: ${why}. Save a simpler copy of it from a drawing tool, or save it as a PNG.`)
  })
})

describe('a picture inside an SVG picture', () => {
  it('is counted by the same rules: the picture is refused for the bound that the one inside it breaks', () => {
    expect(brokenBytes(bytes(holding(svgAddress(TOO_MANY))))).toBe('too-many')
    expect(brokenBytes(bytes(holding(svgAddress(COPIES_OF_COPIES))))).toBe('paints-too-much')
    expect(brokenBytes(bytes(holding(svgAddress(COPIES_ITSELF))))).toBe('copies-itself')
  })

  it('adds what it paints to the picture around it, once for every copy', () => {
    const thousand = svgAddress(copiesOfCopies(3))
    expect(brokenBytes(bytes(holding(thousand, 3)))).toBeNull()
    expect(brokenBytes(bytes(holding(thousand, 8)))).toBe('paints-too-much')
  })

  it.each([
    ['with percent signs', `data:image/svg+xml,${encodeURIComponent(COPIES_OF_COPIES)}`],
    ['as it is, its marks as XML writes them in a value', `data:image/svg+xml;utf8,${COPIES_OF_COPIES.replaceAll('#', '%23').replaceAll('<', '&lt;').replaceAll('"', '&quot;')}`],
    ['in base64 with percent signs', `data:image/svg+xml;base64,${Array.from(btoa(COPIES_OF_COPIES), (letter) => `%${letter.charCodeAt(0).toString(16)}`).join('')}`],
    ['behind numbered references and a tab', `d&#97;t&#9;a:image/svg+xml;base64,${btoa(COPIES_OF_COPIES)}`],
  ])('is read however its address is written: %s', (_, address) => {
    expect(brokenBytes(bytes(holding(address)))).toBe('paints-too-much')
  })

  it('refuses the picture where its bytes cannot be read: nothing says that a browser reads none', () => {
    expect(brokenBytes(bytes(holding('data:image/svg+xml;base64,not*base64')))).toBe('not-a-picture')
  })

  it('may stand in the picture, and no picture in it', () => {
    expect(brokenBytes(bytes(holding(svgAddress(HONEST))))).toBeNull()
    expect(brokenBytes(bytes(holding(svgAddress(holding(svgAddress(HONEST))))))).toBe('picture-inside')
  })
})

describe('a charset that hides a text from the count', () => {
  it('refuses an address and a file whose type names one', async () => {
    expect(brokenAddress(`data:image/svg+xml;charset=iso-2022-jp;base64,${btoa(HONEST)}`)).toBe('hidden')
    expect(brokenAddress(`data:image/svg+xml; CharSet = "UTF-7" ,${encodeURIComponent(HONEST)}`)).toBe('hidden')
    expect(await brokenFile(new Blob([HONEST]), 'image/svg+xml;charset=utf-7')).toBe('hidden')
  })

  it('passes the charsets in which every mark is the byte that the count reads', async () => {
    expect(brokenAddress(`data:image/svg+xml;charset=UTF-8;base64,${btoa(HONEST)}`)).toBeNull()
    expect(brokenAddress(`data:image/svg+xml;charset="windows-1252",${encodeURIComponent(HONEST)}`)).toBeNull()
    expect(await brokenFile(new Blob([HONEST]), 'image/svg+xml;charset=utf-8')).toBeNull()
  })
})

describe('pictures as drawing tools write them', () => {
  it.each(Object.entries(HONEST_PICTURES))('are handed to a browser as they stand: %s', async (_, picture) => {
    const address = svgAddress(picture)
    expect(brokenBytes(bytes(picture))).toBeNull()
    expect(await brokenFile(new Blob([picture], { type: 'image/svg+xml' }))).toBeNull()
    expect(drawnAddress(address)).toBe(address)
  })
})
