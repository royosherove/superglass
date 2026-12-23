import { describe, expect, it } from 'vitest'
import { PACK_LIMITS } from '../extend/packs/manifest'
import { rootIsHarmless, saysPastFormat } from './hidesItself'
import type { SaysPastFormat } from './hidesItself'

const DISC = '<circle cx="32" cy="32" r="20" fill="#2f6fde"/>'
/** A picture whose root says `says` beside its box, with `inside` in it. */
const drawing = (says = '', inside = DISC): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"${says}>${inside}</svg>`

describe('whether the root of a picture says harmless attributes alone', () => {
  it.each([
    ['its namespace and its box', ''],
    ['a size, an id and a class', ' width="64" height="64" id="tile" class="tile"'],
    ['the marks of the format', ' data-height="12" data-label="face" data-role="body"'],
    ['names in capital letters', ' VIEWBOX="0 0 8 8" Data-Kept="1"'],
    ['a name with no value', ' hidden'],
    ['a word for the reader of a screen', ' role="img" aria-label="a disc"'],
  ])('is true of a root with %s', (_what, says) => {
    expect(rootIsHarmless(drawing(says))).toBe(true)
  })

  it.each([
    ['display', ' display="none"'],
    ['visibility', ' visibility="hidden"'],
    ['an opacity', ' opacity="0"'],
    ['a style', ' style="display:none"'],
    ['a fill', ' fill="none"'],
    ['a stroke after harmless ones', ' id="tile" stroke="#000"'],
    ['a value that holds a name with a value of its own', ' class="a=b"'],
    ['a blank before its equals sign', ' fill  ="none"'],
  ])('is false of a root with %s', (_what, says) => {
    expect(rootIsHarmless(drawing(says))).toBe(false)
  })

  it('takes as the root the first svg element that is closed at all, and is false where none is', () => {
    expect(rootIsHarmless('<svgs fill="none"><svg viewBox="0 0 8 8">')).toBe(true)
    expect(rootIsHarmless('<SVG viewBox="0 0 8 8">')).toBe(true)
    expect(rootIsHarmless('<svg:svg viewBox="0 0 8 8">')).toBe(true)
    // What stands before the first ">" is the root's, whatever it is.
    expect(rootIsHarmless('<svg viewBox="0 0 8 8" <rect fill="none">')).toBe(false)
    expect(rootIsHarmless('<svg viewBox="0 0 8 8"')).toBe(false)
    expect(rootIsHarmless('<rect width="8" height="8"/>')).toBe(false)
    expect(rootIsHarmless('')).toBe(false)
  })
})

describe('what a picture says past the artwork format', () => {
  const INNER = `<svg x="0" y="0" width="64" height="64">${DISC}</svg>`
  const CDATA = `<![CDATA[${DISC}]]>`

  it.each<[what: string, text: string, says: SaysPastFormat]>([
    ['display none on its root', drawing(' display="none"'), 'root'],
    ['visibility hidden on its root', drawing(' visibility="hidden"'), 'root'],
    ['an opacity of nought on its root', drawing(' opacity="0"'), 'root'],
    ['a style on its root', drawing(' style="display:none"'), 'root'],
    ['fill none on its root', drawing(' fill="none"'), 'root'],
    ['an svg element inside', drawing('', INNER), 'inner'],
    ['an svg element inside, in capital letters', drawing('', INNER.replace('<svg', '<SVG')), 'inner'],
    ['a CDATA section', drawing('', CDATA), 'cdata'],
  ])('says of a picture with %s which of the three it is', (_what, text, says) => {
    expect(saysPastFormat(text)).toBe(says)
  })

  it('says the first of the three where several stand', () => {
    expect(saysPastFormat(drawing(' fill="none"', `${INNER}${CDATA}`))).toBe('root')
    expect(saysPastFormat(drawing('', `${CDATA}${INNER}`))).toBe('inner')
  })

  it.each([
    ['harmless attributes alone on its root', drawing(' width="64" height="64" id="tile"')],
    ['the marks of the format', drawing(' data-height="12" data-label="face"', DISC.replace('<circle', '<circle data-role="body"'))],
    ['a comment that holds the letters of an svg element and of a CDATA section', drawing('', `<!-- <svg fill="none"> ${CDATA} -->${DISC}`)],
    ['a comment before its root that holds a root', `<!-- <svg display="none"> -->${drawing()}`],
    ['an element whose name only begins with the letters svg', drawing('', `<svgs/>${DISC}`)],
  ])('says nothing of a picture with %s', (_what, text) => {
    expect(saysPastFormat(text)).toBeNull()
  })

  it('says nothing of a text that has no root', () => {
    expect(saysPastFormat(CDATA)).toBeNull()
    expect(saysPastFormat('')).toBeNull()
  })

  describe('of a text as long as a picture of a pack may be', () => {
    const MOST = PACK_LIMITS.svgBytes
    /** `piece` again and again, as often as it goes into the bound whole. */
    const filled = (piece: string, room: number = MOST): string => piece.repeat(Math.floor(room / piece.length))

    it('walks a root of harmless attributes to its end, and finds the one at its end that is none', () => {
      const harmless = filled(' data-a="1"', MOST - 100)
      expect(harmless.length).toBeGreaterThan(MOST - 200)
      expect(saysPastFormat(drawing(harmless))).toBeNull()
      expect(saysPastFormat(drawing(`${harmless} fill="none"`))).toBe('root')
    })

    it('walks a root of names with long blanks after them, and of blanks alone', () => {
      expect(saysPastFormat(drawing(filled(`a${' '.repeat(999)}`, MOST - 100)))).toBeNull()
      expect(saysPastFormat(drawing(' '.repeat(MOST - 100)))).toBeNull()
    })

    it('says an svg inside of 40,000 openings of one', () => {
      expect(saysPastFormat(drawing('', '<svg>'.repeat(40_000)))).toBe('inner')
    })

    it('says a CDATA section of openings of one alone, and nothing where no root is closed before them', () => {
      const openings = filled('<![CDATA[', MOST - 100)
      expect(saysPastFormat(drawing('', openings))).toBe('cdata')
      expect(saysPastFormat(openings)).toBeNull()
    })

    it('says nothing of openings of a root alone, none of which is closed', () => {
      const openings = filled('<svg ')
      expect(saysPastFormat(openings)).toBeNull()
      expect(rootIsHarmless(openings)).toBe(false)
    })

    it('says nothing of openings of a comment alone, none of which is closed', () => {
      expect(saysPastFormat(drawing('', filled('<!--', MOST - 100)))).toBeNull()
    })
  })
})
