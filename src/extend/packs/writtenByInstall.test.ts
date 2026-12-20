import { describe, expect, it } from 'vitest'
import { parseArtwork, serializeArtwork } from '../../art/parse'
import { moreThanADrawing, pictureToWrite } from './writtenByInstall'
import type { PictureLeft } from './writtenByInstall'

/** What an install writes of a picture: the form that the app writes out, or the text of a drawing and nothing more. */

const MOST = 200_000
const IN_THE_FORMAT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">\n  <!-- a note -->\n  <rect width="8" height="8" fill="#2f6fde"/>\n</svg>'
const WRITTEN_OUT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">\n  <rect width="8" height="8" fill="#2f6fde" data-role="body"/>\n</svg>\n'
/** A picture as many sets of line icons write theirs: a colour by a word, a group, a transform. The page redraws it. */
const LINE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="icon icon-x">\n  <g transform="translate(1 1) scale(0.9)">\n    <line x1="18" y1="6" x2="6" y2="18"/>\n    <path d="M6 6 L18 18"></path>\n  </g>\n</svg>\n'
/** A picture as a drawing program saves a plain one: a declaration, a comment, a title, a gradient, a cut and a part used twice. */
const SAVED_PLAIN = [
  '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
  '<!-- Made with a drawing program, version 2.1 -->',
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" id="Layer_1" x="0px" y="0px" viewBox="0 0 24 24" style="enable-background:new 0 0 24 24;" xml:space="preserve">',
  '  <title>A crate &amp; its lid</title>',
  '  <desc>Caf&#233; &#x2014; two boxes</desc>',
  '  <defs>',
  '    <linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="24"><stop offset="0" stop-color="#fff"/><stop offset="1" style="stop-color:#1b2a4a;stop-opacity:0.5"/></linearGradient>',
  '    <radialGradient id="sun" xlink:href="#sky" cx="12" cy="12" r="6" fx="10" fy="10"/>',
  '    <clipPath id="cut"><rect width="12" height="24"/></clipPath>',
  '    <mask id="veil" maskUnits="userSpaceOnUse"><g><circle cx="12" cy="12" r="10" fill="white"/></g></mask>',
  '    <g id="box"><rect x="2" y="2" width="8" height="8" style="fill:url(#sky);stroke:#000"/></g>',
  '  </defs>',
  '  <g data-name="Layer 1" clip-path="url(#cut)" mask="url(#veil)">',
  '    <use href="#box"/>',
  '    <use xlink:href="#box" x="10" y="10" fill="url(#sun)"/>',
  '  </g>',
  '</svg>',
  '',
].join('\n')

const left = (text: string): PictureLeft | null => moreThanADrawing(text)
const root = (inside: string, says = ' xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"'): string => `<svg${says}>${inside}</svg>`
const PATH = '<path d="M0 0L4 4" stroke="#000"/>'

/** Every name that an object has from its prototype, as the object itself lists them: as they are, in small letters and in capitals. */
const OF_EVERY_OBJECT = [...new Set(Object.getOwnPropertyNames(Object.prototype).flatMap((name) => [name, name.toLowerCase(), name.toUpperCase()]))]
/** An element by a name: alone, with an attribute, and with an element inside it. */
const ELEMENTS: readonly ((name: string) => string)[] = [(name) => `<${name}/>`, (name) => `<${name} onload="go()"/>`, (name) => `<${name}><g/></${name}>`]

describe('pictureToWrite', () => {
  it('writes a picture of the artwork format as the app writes it out', () => {
    expect(pictureToWrite(IN_THE_FORMAT, MOST)).toEqual({ writes: WRITTEN_OUT })
    expect(pictureToWrite(WRITTEN_OUT, MOST)).toEqual({ writes: WRITTEN_OUT })
  })

  it('writes nothing of what stands before the root, in a second root or in a name with no value', () => {
    const inside = '<svg onload="go()"><rect width="4" height="4" fill="#000000"/></svg>'
    const text = `<script>go()</script>${IN_THE_FORMAT.replace('</svg>', `${inside}<path/onload=go() d="M0 0L4 4" fill="#101010"/></svg>`)}`
    const written = pictureToWrite(text, MOST)
    expect(written).toEqual({ writes: serializeArtwork(parseArtwork(text).artwork!) })
    expect(JSON.stringify(written)).not.toMatch(/script|onload|go\(/)
  })

  it('writes a picture that the page redraws as it came where it is a drawing and nothing more', () => {
    for (const picture of [LINE_ICON, SAVED_PLAIN]) {
      expect(parseArtwork(picture).problems).not.toEqual([])
      expect(pictureToWrite(picture, MOST)).toEqual({ writes: picture })
    }
  })

  it('writes no picture that is longer than the most, by its bytes', () => {
    expect(pictureToWrite(IN_THE_FORMAT, WRITTEN_OUT.length)).toEqual({ writes: WRITTEN_OUT })
    expect(pictureToWrite(IN_THE_FORMAT, WRITTEN_OUT.length - 1)).toEqual({ left: 'heavy' })
    expect(pictureToWrite(LINE_ICON, LINE_ICON.length - 1)).toEqual({ left: 'heavy' })
    const accented = root(`<title>${String.fromCharCode(0xe9)}</title><g>${PATH}</g>`)
    expect(pictureToWrite(accented, accented.length)).toEqual({ left: 'heavy' })
    expect(pictureToWrite(accented, accented.length + 1)).toEqual({ writes: accented })
  })

  it('writes no picture that holds an element by a name that every object has', () => {
    for (const name of OF_EVERY_OBJECT) {
      const picture = LINE_ICON.replace('</g>', `</g><${name} xmlns="http://www.w3.org/1999/xhtml" onclick="go()"/>`)
      expect([name, pictureToWrite(picture, MOST)]).toEqual([name, { left: 'unknown' }])
    }
  })

  it('writes a picture of the artwork format out with its namespace where its root says none, and leaves any other such picture', () => {
    const unsaid = (picture: string): string => picture.replace(' xmlns="http://www.w3.org/2000/svg"', '')
    expect(pictureToWrite(unsaid(IN_THE_FORMAT), MOST)).toEqual({ writes: WRITTEN_OUT })
    expect(pictureToWrite(unsaid(LINE_ICON), MOST)).toEqual({ left: 'bare' })
  })

  it('says why it writes no picture of another kind', () => {
    expect(pictureToWrite(LINE_ICON.replace('<line ', '<line onclick="go()" '), MOST)).toEqual({ left: 'event' })
    expect(pictureToWrite('no picture', MOST)).toEqual({ left: 'text' })
  })
})

describe('moreThanADrawing', () => {
  it.each([
    ['a root with an element that draws', root(PATH)],
    ['blanks around the tags', ` \n${root(`\n\t${PATH}\r\n`)}\n`],
    ['a group in a group', root(`<g id="a"><g class="b c">${PATH}</g></g>`)],
    ['every element that draws', root('<rect x="1" y="1" width="2" height="2" rx="1"/><circle cx="1" cy="1" r="1"/><ellipse cx="1" cy="1" rx="1" ry="2"/><line x1="0" y1="0" x2="1" y2="1"/><polyline points="0,0 1,1"/><polygon points="0,0 1,1 2,0"/>')],
    ['paint by words and brackets', root('<path d="M0 0" fill="rgb(1, 2, 3)" stroke="currentColor" stroke-dasharray="1 2" opacity=".5" transform="rotate(45 1 1)"/>')],
    ['a value in single marks', root("<path d='M0 0'/>")],
    ['a root that draws nothing', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['a declaration first', `<?xml version="1.0"?>\n${root(PATH)}`],
    ['a declaration that says UTF-8 in small letters', `<?xml version='1.1' encoding='utf-8' ?>${root(PATH)}`],
    ['comments before, inside and after', `<!-- one -->${root(`<!-- two: a & b -->${PATH}`)}<!--three-->`],
    ['a title and a description of plain words', root(`<title>Crate</title><desc>A box, 2 &lt; 3 &#38; so on</desc>${PATH}`)],
    ['a gradient with its stops, painted with', root(`<defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path d="M0 0" fill="url(#a)"/>`)],
    ['a cut and a mask of the same file', root(`<clipPath id="c">${PATH}</clipPath><mask id="m"><g>${PATH}</g></mask><g clip-path="url(#c)" mask="url(#m)">${PATH}</g>`)],
    ['a part used by its name', root(`<defs><g id="part">${PATH}</g></defs><use href="#part" x="4"/>`)],
    ['a use that names nothing', root('<use x="4"/>')],
    ['a part used by its name with a prefix that the root declares', root('<defs><g id="part"/></defs><use xlink:href="#part"/>', ' xmlns:xlink="http://www.w3.org/1999/xlink" xmlns="http://www.w3.org/2000/svg"')],
    ['what a picture of the artwork format says of itself', root(`<g><path d="M0 0" fill="#fff" data-role="body" data-raise="2" data-line="canvas"/></g>`, ' xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" data-height="24" data-label="face"')],
    ['a style attribute of plain sayings', root('<path d="M0 0" style="fill:#fff; stroke: rgb(0,0,0); stroke-width:2"/>')],
    ['the picture of a drawing program', SAVED_PLAIN],
  ])('takes %s', (_, text) => {
    expect(left(text)).toBeNull()
  })

  it.each<[string, PictureLeft, string]>([
    ['a script', 'script', root(`<script>go()</script>${PATH}`)],
    ['a script in capitals', 'script', root(`<SCRIPT>go()</SCRIPT>${PATH}`)],
    ['a script before the root', 'script', `<script>go()</script>${root(PATH)}`],
    ['a style element', 'style', root(`<style>path{fill:red}</style>${PATH}`)],
    ['a foreign object', 'foreign', root('<foreignObject><p>x</p></foreignObject>')],
    ['a frame', 'frame', root('<iframe src="x"></iframe>')],
    ['an image', 'image', root('<image href="#a"/>')],
    ['a link', 'anchor', root(`<a href="#a">${PATH}</a>`)],
    ['text that is drawn', 'text', root('<text x="1" y="1">words</text>')],
    ['words between the tags', 'text', root(`${PATH}words`)],
    ['words before the root', 'text', `words${root(PATH)}`],
    ['words after the root', 'text', `${root(PATH)}words`],
    ['an animation', 'animation', root('<path d="M0 0"><animate attributeName="d" dur="1s"/></path>'.replace('<path d="M0 0">', '<g>').replace('</path>', '</g>'))],
    ['a set', 'animation', root('<set attributeName="href" to="x"/>')],
    ['a second root inside', 'second', root(`<svg>${PATH}</svg>`)],
    ['a second root after', 'second', `${root(PATH)}${root(PATH)}`],
    ['an event', 'event', root('<path d="M0 0" onload="go()"/>')],
    ['an event in capitals', 'event', root('<path d="M0 0" ONLOAD="go()"/>')],
    ['a use of another file', 'reference', root('<use href="other.svg#a"/>')],
    ['a use of an address', 'reference', root('<use xlink:href="http://127.0.0.1:27079/a.svg#a"/>')],
    ['a reference on an element that draws', 'reference', root('<path d="M0 0" href="#a"/>')],
    ['a paint that points at another file', 'reference', root('<path d="M0 0" fill="url(a.svg#b)"/>')],
    ['a paint that points away in capitals', 'reference', root('<path d="M0 0" fill="URL(a)"/>')],
    ['a style that points at an address', 'reference', root('<path d="M0 0" style="fill:url(http://127.0.0.1:27079/a)"/>')],
    ['a part used by its name with a prefix that the root does not declare', 'prefix', root('<defs><g id="part"/></defs><use xlink:href="#part"/>')],
    ['a gradient that goes on from another by a prefix that the root does not declare', 'prefix', root('<linearGradient id="a"/><radialGradient id="b" xlink:href="#a"/>')],
    ['a root that does not say its namespace', 'bare', root(PATH, ' viewBox="0 0 24 24"')],
    ['a root that draws nothing and does not say its namespace', 'bare', '<svg/>'],
    ['a root that says the namespace of a reference alone', 'bare', root(PATH, ' xmlns:xlink="http://www.w3.org/1999/xlink"')],
    ['a script in a root that does not say its namespace', 'script', `<svg><script>go()</script>${PATH}</svg>`],
    ['an element with a prefix', 'namespace', root('<svg:path d="M0 0"/>')],
    ['an element of a drawing program', 'namespace', root('<sodipodi:namedview id="base"/>')],
    ['an attribute of a drawing program', 'namespace', root('<path d="M0 0" inkscape:label="a"/>')],
    ['the namespace of a drawing program on the root', 'namespace', root(PATH, ' xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"')],
    ['another namespace on the root', 'namespace', root(PATH, ' xmlns="http://www.w3.org/1999/xhtml"')],
    ['a namespace on a group', 'namespace', root(`<g xmlns="http://www.w3.org/1999/xhtml">${PATH}</g>`)],
    ['an attribute that changes where addresses begin', 'namespace', root('<path d="M0 0" xml:base="a"/>')],
    ['an element that is no part of a drawing', 'unknown', root('<filter id="f"/>')],
    ['an element in capitals', 'unknown', root('<PATH d="M0 0"/>')],
    ['an attribute that is not of the list', 'unknown', root('<path d="M0 0" filter="blur"/>')],
    ['an attribute of the root on another element', 'unknown', root('<path d="M0 0" viewBox="0 0 1 1"/>')],
    ['a value that names a place', 'value', root('<path d="M0 0" id="a:b"/>')],
    ['a value with a slash', 'value', root('<path d="M0 0" id="a/b"/>')],
    ['a style with a mark of a language', 'value', root('<path d="M0 0" style="fill:red !important"/>')],
    ['a reference in a value', 'entity', root('<path d="M0 0" id="a&amp;b"/>')],
    ['a number in a style', 'entity', root('<path d="M0 0" style="fill:&#117;rl(a)"/>')],
    ['a reference between the tags', 'entity', root(`&amp;${PATH}`)],
    ['a name that XML does not know in a title', 'entity', root('<title>a&nbsp;b</title>')],
    ['a document type', 'doctype', `<!DOCTYPE svg>${root(PATH)}`],
    ['an instruction', 'instruction', `<?xml-stylesheet href="a.css"?>${root(PATH)}`],
    ['a declaration that is not first', 'instruction', ` <?xml version="1.0"?>${root(PATH)}`],
    ['a declaration of another encoding', 'instruction', `<?xml version="1.0" encoding="UTF-16"?>${root(PATH)}`],
    ['a comment that holds a tag', 'comment', root(`<!-- <b> -->${PATH}`)],
    ['a comment with two hyphens on end', 'comment', root(`<!-- a -- b -->${PATH}`)],
    ['a comment that ends at once', 'comment', root(`<!-->${PATH}-->`)],
    ['a mask that is cut again', 'deep', root(`<mask id="m"><path d="M0 0" mask="url(#m)"/></mask>`)],
    ['a use inside a cut', 'deep', root('<mask id="m"><g><use href="#a"/></g></mask>')],
    ['a part that uses a part', 'deep', root('<g id="a"><use href="#b"/></g><g id="b"/><use href="#a"/>')],
    ['a part that uses itself', 'deep', root('<g id="a"><use href="#a"/></g>')],
    ['more parts used than an install follows', 'deep', root(`<g id="a"/>${'<use href="#a"/>'.repeat(65)}`)],
    ['elements deeper than an install follows', 'deep', root(`${'<g>'.repeat(64)}${'</g>'.repeat(64)}`)],
    ['no root', 'unread', PATH],
    ['nothing', 'unread', ''],
    ['character data', 'unread', root(`<![CDATA[x]]>${PATH}`)],
    ['an element inside one that draws', 'unread', root('<path d="M0 0"><g/></path>')],
    ['a stop outside a gradient', 'unread', root('<stop offset="0"/>')],
    ['a comment in a title', 'unread', root('<title>a<!-- b --></title>')],
    ['an attribute said twice', 'unread', root('<path d="M0 0" fill="#000" fill="#fff"/>')],
    ['a value with no marks', 'unread', root('<path d=M0/>')],
    ['a name with no value', 'unread', root('<path d="M0 0" hidden/>')],
    ['an attribute after a slash', 'unread', root('<path/onload=go() d="M0 0"/>')],
    ['an end tag that says something', 'unread', `<svg>${PATH}</svg id="a">`],
    ['an end tag of another name', 'unread', `<svg><g>${PATH}</svg></g>`],
    ['an element left open', 'unread', `<svg><g>${PATH}</svg>`],
    ['a tag left open', 'unread', `<svg>${PATH}</svg`],
    ['a comment left open', 'unread', root(`<!-- a ${PATH}`)],
    ['a NUL in a title', 'unread', root(`<title>a${String.fromCharCode(0)}b</title>`)],
    ['a blank of another kind', 'text', root(`${String.fromCharCode(0xa0)}${PATH}`)],
  ])('leaves %s', (_, why, text) => {
    expect(left(text)).toBe(why)
  })

  /** A character by its number in a title, as tens and as sixteens. */
  const referred = (code: number): string[] => [`&#${code};`, `&#x${code.toString(16)};`, `&#x${code.toString(16).toUpperCase()};`].map((reference) => root(`<title>a${reference}b</title>`))

  it.each([9, 10, 13, 32, 0xd7ff, 0xe000, 0xfffd, 0x10000, 0x10ffff])('takes a reference in a title to the character %i, which XML takes', (code) => {
    expect(referred(code).map(left)).toEqual([null, null, null])
  })

  it.each([0, 1, 8, 11, 12, 14, 31, 0xd800, 0xdfff, 0xfffe, 0xffff, 0x110000])('leaves a reference in a title to the character %i, which XML does not take', (code) => {
    expect(referred(code).map(left)).toEqual(['entity', 'entity', 'entity'])
  })

  it.each([0xfffe, 0xffff])('leaves the character %i written as itself in a title or a comment', (code) => {
    const written = String.fromCharCode(code)
    expect(left(root(`<title>a${written}b</title>`))).toBe('unread')
    expect(left(root(`<!-- a${written}b -->${PATH}`))).toBe('comment')
    expect(left(root(`<title>a${String.fromCharCode(0xfffd)}b</title><!-- ${String.fromCharCode(0xfffd)} -->`))).toBeNull()
  })

  it.each<[string, (element: string) => string]>([
    ['in the root', (element) => root(`${PATH}${element}`)],
    ['in a group', (element) => root(`<g>${element}</g>`)],
    ['among the parts of a picture', (element) => root(`<defs>${element}</defs>`)],
    ['inside a title', (element) => root(`<title>${element}</title>`)],
    ['in a mask', (element) => root(`<mask id="m">${element}</mask>`)],
    ['after the root', (element) => `${root(PATH)}${element}`],
    ['as the only element of a file', (element) => element],
  ])('leaves an element by a name that every object has %s', (_, placed) => {
    expect(OF_EVERY_OBJECT).toContain('constructor')
    for (const name of OF_EVERY_OBJECT) for (const element of ELEMENTS) expect([name, left(placed(element(name)))]).toEqual([name, 'unknown'])
  })

  it('walks a long text once', () => {
    const long = root(`<path d="${'M0 0L4 4 '.repeat(20_000)}"/>`.repeat(4))
    expect(left(long)).toBeNull()
    expect(left(long.slice(0, -1))).toBe('unread')
    expect(left(`<svg${' a="1"'.repeat(30_000)}`)).toBe('unread')
    expect(left(`<svg>${'<!-- a '.repeat(30_000)}`)).toBe('unread')
  })
})
