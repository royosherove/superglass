import { describe, expect, it } from 'vitest'
import { mendXml, MOST_PREFIXES } from './mendXml'
import { unitsLookedAt } from './testing/lookedAt'
import { unitsWritten } from './testing/written'

/** The reader's own bound of a picture's text. */
const MOST = 5_000_000
const mended = (text: string): string | null => mendXml(text, MOST)

/** So many elements, each of a prefix of its own that nobody declared. */
const prefixed = (count: number): string => Array.from({ length: count }, (_, i) => `<p${i}:mark/>`).join('')

describe('the mender of a picture that is not XML to the letter', () => {
  it('keeps the picture, and leaves out what stands before it and after it', () => {
    const page = '\n<?xml version="1.0"?>\n<!-- by hand: <svg> --><!doctype html><p>Our logo</p><svg viewBox="0 0 1 1"><g><svg/></g></svg><p>and more</p></body>'
    expect(mended(page)).toBe('<svg viewBox="0 0 1 1"><g><svg/></g></svg>')
  })

  it('declares on the picture each prefix that is used and that the picture does not declare', () => {
    const cut = '<svg xmlns:xlink="x" xml:lang="en"><use xlink:href="#a" inkscape:label="b"/><sodipodi:view inkscape:zoom="1"/></svg>'
    expect(mended(cut)).toBe(
      '<svg xmlns:inkscape="urn:undeclared" xmlns:sodipodi="urn:undeclared" xmlns:xlink="x" xml:lang="en"><use xlink:href="#a" inkscape:label="b"/><sodipodi:view inkscape:zoom="1"/></svg>',
    )
  })

  it.each([
    ['salt & pepper', 'salt &amp; pepper'],
    ['?a=1&b=2&', '?a=1&amp;b=2&amp;'],
    ['&nbsp;&copy;&copy', '&amp;nbsp;&amp;copy;&amp;copy'],
    ['&amp;&lt;&gt;&quot;&apos;', '&amp;&lt;&gt;&quot;&apos;'],
    ['&#160;&#xA0;&#x10FFFF;&#1114111;', '&#160;&#xA0;&#x10FFFF;&#1114111;'],
    ['&#;&#x;&#xZ;&#12345678;&#X41;&#1', '&amp;#;&amp;#x;&amp;#xZ;&amp;#12345678;&amp;#X41;&amp;#1'],
  ])('writes an "&" that begins no reference of XML as "&amp;", in a text and in a value: %s', (written, wanted) => {
    expect(mended(`<svg a="${written}">${written}</svg>`)).toBe(`<svg a="${wanted}">${wanted}</svg>`)
  })

  it('writes a "<" that begins no tag as "&lt;", in a text and in a value', () => {
    expect(mended('<svg a="x<y" b=\'<\'><t>1 < 2 <3 <</t></svg>')).toBe('<svg a="x&lt;y" b=\'&lt;\'><t>1 &lt; 2 &lt;3 &lt;</t></svg>')
  })

  it('puts quotation marks around a value that has none, and gives an attribute without a value an empty one', () => {
    const loose = '<svg width=100 height = 50 hidden fill=#fff a=b"c&d d=\'e\'f="g" =><rect x=1/><rect y=2 / z /><rect w= ></rect></svg>'
    expect(mended(loose)).toBe('<svg width="100" height="50" hidden="" fill="#fff" a="b&quot;c&amp;d" d=\'e\' f="g"><rect x="1"/><rect y="2" z=""/><rect w=""></rect></svg>')
  })

  it('closes an element of a web page that never has an end tag where it stands, and leaves an end tag of it out', () => {
    const copied = '<svg><foreignObject><div>one<br>two<BR><img src="a.png"><hr/><input disabled></br></div></foreignObject></svg>'
    expect(mended(copied)).toBe('<svg><foreignObject><div>one<br/>two<BR/><img src="a.png"/><hr/><input disabled=""/></div></foreignObject></svg>')
  })

  it('keeps a comment, a CDATA section, an instruction and a declaration as they stand', () => {
    const kept = '<svg><!-- a & b < c --><![CDATA[ a & b < c ]]><?p a & b < c?><!ELEMENT a & b><style>a > b {}</style></svg>'
    expect(mended(kept)).toBe(kept)
  })

  it.each([
    ['holds no picture', 'just some words'],
    ['is empty', ''],
    ['names a picture in a comment alone', '<!-- <svg></svg> -->'],
    ['holds a picture that never ends', '<svg><g></g>'],
    ['holds a tag that never ends', '<svg><rect x="1" '],
    ['holds a quoted value that never ends', '<svg a="1><rect/></svg>'],
    [`uses ${MOST_PREFIXES + 1} prefixes that the picture does not declare`, `<svg>${prefixed(MOST_PREFIXES + 1)}</svg>`],
  ])('answers nothing for a text that %s', (_, text) => {
    expect(mended(text)).toBeNull()
  })

  it(`declares ${MOST_PREFIXES} prefixes for one picture`, () => {
    expect(mended(`<svg>${prefixed(MOST_PREFIXES)}</svg>`)?.match(/ xmlns:p\d+="urn:undeclared"/g)).toHaveLength(MOST_PREFIXES)
  })

  it('answers nothing where the mended text would be longer than its bound, the declared prefixes counted', () => {
    const text = `<svg>${'&'.repeat(10)}<a:b/></svg>`
    const whole = `<svg xmlns:a="urn:undeclared">${'&amp;'.repeat(10)}<a:b/></svg>`
    expect(mendXml(text, whole.length)).toBe(whole)
    expect(mendXml(text, whole.length - 1)).toBeNull()
  })
})

describe('the work of the mender', () => {
  /** The units that the mender looks at while it mends a text, with a bound that it does not meet. */
  const lookedAt = (text: string): number => unitsLookedAt(() => void mendXml(text, 10 * text.length))

  const UNITS = 30_000
  /** So many units of one piece, said over and over. */
  const full = (piece: string): string => piece.repeat(UNITS / piece.length)

  it.each([
    ['a page before the picture', `${full('<p>')}<svg/>`],
    ['comments before the picture', `${full('<!---->')}<svg/>`],
    ['names that only begin as the picture does', `${full('<svgs>')}<svg/>`],
    ['a page after the picture', `<svg/>${full('<p>')}`],
    ['prefixes that the picture declares', `<svg ${full('xmlns:a="" ')}>`],
    ['prefixes that nobody declared', `<svg>${full('<a:b c:d="">')}`],
    ['ampersands', `<svg>${full('&')}`],
    ['numbers of characters that never end', `<svg>${full('&#1')}`],
    ['signs that begin no tag', `<svg>${full('< ')}`],
    ['values that hold what must be written anew', `<svg>${full('<g a="&<&<&<&<">')}`],
    ['values without quotation marks', `<svg>${full('<g a=1 b=2 c=3>')}`],
    ['attributes without a value', `<svg>${full('<g a b c d e f>')}`],
    ['equals signs that belong to nothing', `<svg>${full('<g = = = = = =>')}`],
    ['blanks in a tag', `<svg>${full(`<g${' '.repeat(40)}>`)}`],
    ['elements that never have an end tag', `<svg>${full('<br>')}`],
    ['end tags of such elements', `<svg>${full('</br>')}`],
    ['tags that open and close', `<svg>${full('<g></g>')}`],
    ['comments that never close', `<svg>${full('<!--')}`],
    ['declarations that never close', `<svg>${full('<!a')}`],
  ])('looks at each unit of a text 25 times at the most, where the text is full of %s', (_, text) => {
    expect(lookedAt(text)).toBeLessThanOrEqual(25 * text.length)
  })

  it.each([
    ['an "&" that begins no reference', `<svg>${'&'.repeat(50_000)}</svg>`],
    ['an attribute without a value', `<svg ${'a '.repeat(50_000)}></svg>`],
    ['a value without quotation marks', `<svg><g a=${'&'.repeat(50_000)}></g></svg>`],
  ])('writes no more once the mended text is past a bound of 1,000 units, where the text is full of %s', (_, text) => {
    expect(mendXml(text, 1_000)).toBeNull()
    expect(unitsWritten(() => void mendXml(text, 1_000))).toBeLessThan(1_100)
  })

  it(`writes no more once more than ${MOST_PREFIXES} prefixes stand undeclared after the picture's top element`, () => {
    const text = `<svg>${prefixed(50_000)}</svg>`
    expect(mendXml(text, 10 * text.length)).toBeNull()
    expect(unitsWritten(() => void mendXml(text, 10 * text.length))).toBeLessThan(500)
  })

  it('looks at a text of twice the length no more than twice as much, where one quotation mark never closes', () => {
    const open = (units: number): string => `<svg><g a="${'x '.repeat(units / 2)}`
    expect(lookedAt(open(2 * UNITS))).toBeLessThanOrEqual(2 * lookedAt(open(UNITS)) + 100)
  })
})
