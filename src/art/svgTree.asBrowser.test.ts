// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { wordsLaid } from '../api/sentArtwork'
import { importSvgArtwork, importSvgWithWords, parseCssColour } from './importSvg'
import { readSvg, wordsLeft } from './readSvg'
import type { SvgHands } from './readSvg'
import { treeOf } from './svgTree'
import { IN_THE_SET, OF_A_STATE, OUTSIDE_THE_SET } from './testing/selectorForms'

/** One reader, two parsers: a picture read from the small tree is the picture read from a browser's document, to the letter, notes and all. */

const OWN: SvgHands = { tree: treeOf, colour: (value) => parseCssColour(value, false) }
const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'
const picture = (inside: string, says = 'viewBox="0 0 100 80"'): string => `<svg ${NS} ${says}>${inside}</svg>`
const RECT = '<rect x="10" y="10" width="50" height="30"/>'

const PICTURES: Record<string, string> = {
  'the colour of a group': picture(`<g fill="#e2572b"><circle cx="40" cy="40" r="30"/><g fill="#2b57e2">${RECT}</g></g>`),
  'the turn of a group in a group': picture(`<g transform="translate(20 10) rotate(30)"><g transform="scale(.5 -1) skewX(10)">${RECT}</g></g>`),
  'colour and line on the picture itself': picture('<path d="M10 10h60v40z"/><path d="M5 60 q20 -30 60 0"/>', 'viewBox="0 0 100 80" fill="none" stroke="teal" stroke-width="4" stroke-linecap="round"'),
  'classes and a style sheet': picture(`<style>.a{fill:#123456} g > .b{fill:red;stroke:rgb(1 2 3)} @media print{.a{fill:red}}</style><g>${RECT.replace('<rect', '<rect class="a"')}<circle class="b a" cx="70" cy="50" r="9"/></g>`),
  'a style sheet in a CDATA section': picture(`<style type="text/css"><![CDATA[ .a > *{fill:#345678} ]]></style><g class="a">${RECT}</g>`),
  'styles of its own': picture(`<g style="fill:#abcdef;opacity:.5"><rect style="stroke:#000;stroke-width:2px" width="50" height="20"/></g>`),
  'copies, one with a size': picture(`<defs><g id="a">${RECT}</g><symbol id="s" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></symbol></defs><use xlink:href="#a" x="5" fill="#ff8800"/><use href="#s" x="60" y="40" width="30" height="30"/>`),
  'a copy by a prefix of its own': `<svg xmlns="http://www.w3.org/2000/svg" xmlns:l="http://www.w3.org/1999/xlink" viewBox="0 0 100 80"><g id="a">${RECT}</g><use l:href="#a" y="35"/></svg>`,
  'a picture in the picture': picture(`<svg x="20" y="20" width="40" height="40" viewBox="0 0 10 10" fill="#0a0"><rect width="10" height="5"/></svg>`),
  'a clip and gradients': picture(`<defs><clipPath id="c"><circle cx="50" cy="40" r="30"/></clipPath><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="100%" style="stop-color:#00f"/></linearGradient><radialGradient id="h" xlink:href="#g"/></defs><g clip-path="url(#c)"><rect width="100" height="80" fill="url(#g)"/><rect width="50" height="80" fill="url(#h)"/></g>`),
  'measures with units': picture('<rect width="100%" height="50%" fill="#ddd"/><circle cx="1cm" cy="30pt" r="5mm" fill="navy"/>'),
  'colours in many forms': picture(['red', 'rgb(10%,20%,30%)', 'hsl(120,50%,50%)', 'rgba(1,2,3,.5)', 'lab(50% 0 0)', 'currentColor', 'var(--x, #123)', 'nonsense'].map((fill, i) => `<rect x="${i * 12}" width="10" height="10" fill="${fill}"/>`).join('')),
  'things that are left out': picture(`${RECT}<script>alert(1)</script><image href="a.png"/><text x="1" y="1">a</text><use href="other.svg#a"/><g onclick="x()" filter="url(#f)">${RECT}</g>`),
  'what is hidden': picture(`<g display="none">${RECT}</g><g visibility="hidden"><circle cx="50" cy="50" r="9" visibility="visible"/></g>`),
  'a picture without a viewBox': picture(`<g fill="#123">${RECT}</g>`, 'width="100px" height="80"'),
  'a frame that does not begin at 0 0': picture(`<g fill="#123"><rect x="-90" y="-90" width="100" height="100"/></g>`, 'viewBox="-50 -50 100 100"'),
  'what a drawing tool writes before it': `<?xml version="1.0" encoding="utf-8"?>\r\n<!-- Generator -->\r\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://192.0.2.1/svg11.dtd" [\r\n\t<!ENTITY ns_svg "http://www.w3.org/2000/svg">\r\n]>\r\n<svg xmlns="&ns_svg;" viewBox="0 0 100 80">\r\n\t<g fill="#c0ffee">${RECT}</g>\r\n</svg>\r\n`,
  'faults that are mended': `<p>salt & pepper<svg viewBox="0 0 100 80"><g fill=#445566 inkscape:label="a"><use xlink:href="#r"/>${RECT.replace('<rect', '<rect id="r"')}</g></svg>`,
  'a fault that is not mended': picture(`<g>${RECT}`),
  'words': picture(`<g transform="translate(5 5)">${RECT}<text x="12" y="30" font-size="12" fill="#ffffff">Rye &amp; oat</text></g>`),
  'nothing to draw': picture('<g/>'),
  'the robot of the tests': readFileSync('src/art/testing/robot.svg', 'utf8'),
}

/** What the reader makes of a text through its own tree, in the form the page's two doors answer. */
function own(text: string, words: typeof wordsLaid): { svg: string; problems: string[] } | null {
  const read = readSvg(text, words, OWN)
  return typeof read === 'string' ? null : { svg: read.svg, problems: read.problems }
}

describe('a picture read without a browser', () => {
  it.each(Object.entries(PICTURES))('%s: the same picture and the same notes', async (_what, text) => {
    expect(own(text, wordsLeft)).toEqual(await importSvgArtwork(text))
    expect(own(text, wordsLaid)).toEqual(await importSvgWithWords(text))
  })

  it('is told apart from another by these pictures: all but the two that come to nothing are drawn', () => {
    const drawn = Object.entries(PICTURES).filter(([, text]) => own(text, wordsLeft) !== null)
    expect(drawn).toHaveLength(Object.keys(PICTURES).length - 2)
    expect(new Set(drawn.map(([, text]) => own(text, wordsLeft)?.svg)).size).toBe(drawn.length)
  })

  it('takes every form of a selector as the page does', async () => {
    const forms = [...Object.values(IN_THE_SET), ...Object.values(OF_A_STATE), ...Object.values(OUTSIDE_THE_SET)].flat().filter((form): form is string => typeof form === 'string')
    expect(forms.length).toBeGreaterThan(20)
    for (const form of forms) {
      const text = picture(`<style>${form.replace(/&/g, '&amp;').replace(/</g, '&lt;')}{fill:#ff0000}</style><g class="a b" id="g"><rect class="a" id="t1" width="9" height="9"/><g><circle class="b" cx="30" cy="30" r="9"/></g></g><path d="M0 50h20v20z" fill="#0000ff"/>`)
      expect(own(text, wordsLeft), form).toEqual(await importSvgArtwork(text))
    }
  })
})
