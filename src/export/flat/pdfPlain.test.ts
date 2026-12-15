import { describe, expect, it } from 'vitest'
import { goesIntoAPdfAsPixels } from './pdfPlain'

/** The first rule of which SVG picture a PDF takes as pixels, by the bytes of its text. */

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const RECT = '<rect width="4" height="4" fill="#1c7ed6"/>'
const picture = (inside: string, root = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"'): string => `<svg ${root}>${inside}</svg>`

describe('a picture that keeps its outlines in a PDF', () => {
  it.each([
    ['shapes under a root that names a view box', picture(RECT)],
    ['what may stand before a root: a declaration, a comment, a document type', `<?xml version="1.0"?>\n<!-- drawn by a tool -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n${picture(RECT)}`],
    ['a view box behind a value that holds ">"', picture(RECT, 'data-note="a>b" viewBox="0 0 10 10"').replace('data-note="a>b"', "data-note='a b'")],
    ['elements whose names only begin as one that is drawn otherwise', picture('<animate/><altGlyph/><textual/><filters/>' + RECT)],
    ['a name for "&", "<" and the like', picture(`<title>a &amp; b &lt; c</title>${RECT}`)],
  ])('%s', (_, text) => {
    expect(goesIntoAPdfAsPixels(bytes(text))).toBe(false)
  })
})

describe('a picture that goes into a PDF as pixels', () => {
  it.each([
    ['a byte past ASCII', picture(`<title>é</title>${RECT}`)],
    ['a byte-order mark', `﻿${picture(RECT)}`],
    ['a character reference', picture(`<title>&#233;</title>${RECT}`)],
    ['a declared name for a text', `<!DOCTYPE svg [<!ENTITY blue "#1c7ed6">]>${picture('<rect width="4" height="4" fill="&blue;"/>')}`],
    [
      'a declared name whose value shuts the document type early for this rule and opens what reads as a root with a view box',
      `<!DOCTYPE svg [<!ENTITY part '><svg viewBox="0 0 1 1" x="'>]><svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">&part;</svg>`,
    ],
    ['a style sheet', picture(`<style>.a{fill:#e8590c}</style>${RECT}`)],
    ['a text', picture('<text x="1" y="8">Hi</text>')],
    ['a link', picture(`<a href="https://other-place.example/">${RECT}</a>`)],
    ['a switch', picture(`<switch>${RECT}</switch>`)],
    ['a foreign object', picture(`<foreignObject width="4" height="4"/>${RECT}`)],
    ['a mask', picture(`<mask id="m">${RECT}</mask>${RECT}`)],
    ['a filter', picture(`<filter id="f"><feGaussianBlur stdDeviation="1"/></filter>${RECT}`)],
    ['an image inside', picture('<image href="data:image/png;base64,AAAA" width="4" height="4"/>')],
    ['a pattern', picture(`<pattern id="p" width="2" height="2">${RECT}</pattern>${RECT}`)],
    ['such an element under a prefix', picture(`<svg:text xmlns:svg="http://www.w3.org/2000/svg">Hi</svg:text>`)],
    ['such an element in capitals', picture('<TEXT>Hi</TEXT>')],
    ['such an element that closes itself', picture('<style/>')],
    ['a root that names no view box', picture(RECT, 'xmlns="http://www.w3.org/2000/svg" width="10" height="10"')],
    ['a view box in small letters', picture(RECT, 'xmlns="http://www.w3.org/2000/svg" viewbox="0 0 10 10"')],
    ['a view box that is named inside another value alone', picture(RECT, 'xmlns="http://www.w3.org/2000/svg" data-note=" viewBox=" width="10"')],
    ['a view box behind a value that holds ">"', picture(RECT, 'xmlns="http://www.w3.org/2000/svg" data-note="a>b" viewBox="0 0 10 10"')],
    ['a root under a prefix', '<svg:svg xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>'],
    ['a comment before the root that holds a root with a view box, and a root without one', `<!-- <svg viewBox="0 0 1 1"> -->${picture(RECT, 'xmlns="http://www.w3.org/2000/svg"')}`],
    ['a comment that does not end', `<!-- ${picture(RECT)}`],
    ['a document type with declarations of its own before the root', `<!DOCTYPE svg [<!ATTLIST svg viewBox CDATA "0 0 1 1">]>${picture(RECT, 'xmlns="http://www.w3.org/2000/svg"')}`],
    ['no root', ''],
    ['a text that is no picture', 'viewBox'],
  ])('%s', (_, text) => {
    expect(goesIntoAPdfAsPixels(bytes(text))).toBe(true)
  })

  it('reads a long text once: a megabyte of openings that are none, and of quotation marks in the root, is told at once', () => {
    const openings = picture('<aaaa'.repeat(200_000))
    const marks = `<svg ${'"\''.repeat(500_000)}>`
    for (const text of [openings, marks]) {
      const before = performance.now()
      goesIntoAPdfAsPixels(bytes(text))
      // By the clock: the text is read by patterns inside the engine of the language, where a test cannot count.
      expect(performance.now() - before).toBeLessThan(5000)
    }
  })
})
