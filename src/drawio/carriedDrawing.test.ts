import { describe, expect, it } from 'vitest'
import { svgIsFirst } from '../drop/svgFirst'
import { tell, TELL_BYTES, textOfHead } from '../drop/tell'
import { FILE_LIMITS } from '../files/limits'
import { XML_MOST_VALUE_BYTES, XmlWalk } from '../solid/model/xml'
import { DRAWIO_LIMITS } from './limits'
import { asValue, BEFORE, carrier, carrying, counting, FILE_VALUE, pictureOf, seeded, SIZE } from './testing/carrier'
import { arrow, box, bytesOf, drawn, file, packed, page, read, withoutIds } from './testing/file'
import { drawingOf } from './unpack'

/** What is taken out of a picture, as text; or the word of its refusal. */
function taken(picture: string | Uint8Array): string {
  const out = drawingOf(typeof picture === 'string' ? bytesOf(picture) : picture)
  return 'bytes' in out ? new TextDecoder().decode(out.bytes) : out.refused
}

/** The bytes that are taken out of a picture that carries a drawing. */
function bytesOut(picture: string | Uint8Array): Uint8Array {
  const out = drawingOf(typeof picture === 'string' ? bytesOf(picture) : picture)
  if ('refused' in out) throw new Error(`refused: ${out.refused}`)
  return out.bytes
}

const said = (bytes: Uint8Array): string => tell(bytes.subarray(0, TELL_BYTES), bytes.length)

const EURO = String.fromCodePoint(0x20ac)
const RECEIPT = String.fromCodePoint(0x1f9fe)
const PLAN = drawn(box('a', 'Orders', 40, 40), box('b', 'Billing', 300, 40), arrow('c', 'a', 'b'))
/** A drawing that holds each mark that is escaped, a line feed, a tab, a letter of three bytes and one of four. */
const MARKED = `<mxfile host="hand"><diagram name="Bills & 'rent' > food">\n\t<mxCell value="5 ${EURO} ${RECEIPT}"/></diagram></mxfile>`

describe('the drawing that an SVG picture carries is taken out of its one attribute', () => {
  it('comes out byte for byte: each of the five escapes, a number in tens and in sixteens, a letter of four bytes, in either quote', () => {
    const numbered = asValue(MARKED).replaceAll("'", '&apos;').replaceAll('\t', '&#x9;').replaceAll(EURO, '&#8364;').replaceAll(RECEIPT, '&#x1F9FE;')
    expect(numbered).not.toMatch(/[<>"'\n\t]|[^ -~]/)
    expect(bytesOut(carrier(numbered))).toEqual(bytesOf(MARKED))
    expect(bytesOut(carrier(asValue(MARKED)))).toEqual(bytesOf(MARKED))
    expect(bytesOut(carrier(asValue(MARKED).replaceAll('&quot;', '"').replaceAll("'", '&apos;'), "'"))).toEqual(bytesOf(MARKED))
  })

  it('reads a numbered escape in either case of its digits, with noughts before them, up to the last character', () => {
    expect(taken(carrier('&#xa;&#xA;&#x000041;&#0000066;&#x3c;&#62;'))).toBe('\n\nAB<>')
    expect(bytesOut(carrier('&#x10FFFF;&#1114111;&#xD7FF;&#xE000;&#xFFFD;&#xA0;'))).toEqual(bytesOf([0x10ffff, 0x10ffff, 0xd7ff, 0xe000, 0xfffd, 0xa0].map((point) => String.fromCodePoint(point)).join('')))
  })

  it('takes the first attribute of that name, and reads the opening tag to its end', () => {
    expect(taken(pictureOf('content="&lt;a/&gt;" width="8" content="&lt;b/&gt;"'))).toBe('<a/>')
    expect(taken('<svg content="&lt;a/&gt;"/>')).toBe('<a/>')
    expect(taken("<svg content='&lt;a/&gt;'\n>")).toBe('<a/>')
  })

  it('hands on a tab, a line end and a mark of the other quote that stand in the value as they are', () => {
    expect(taken(carrier('&lt;a b=\'c\'&gt;\r\n\t&lt;/a&gt;'))).toBe("<a b='c'>\r\n\t</a>")
    expect(taken(carrier('&lt;a b="c"/&gt;', "'"))).toBe('<a b="c"/>')
  })

  const REFUSED: ReadonlyArray<readonly [word: string, pictures: readonly string[]]> = [
    ['noSvgFirst', ['', 'words', `<html><svg content="${FILE_VALUE}"/></html>`, '<svg', '<svg/>', `<svgs content="${FILE_VALUE}">`, `<!-- never ends <svg content="${FILE_VALUE}">`, '<?never ends', '<!DOCTYPE svg', carrier(FILE_VALUE).replace('<svg ', '<SVG '), carrier(FILE_VALUE, '"', '<!doctype svg>'), `${String.fromCharCode(0xa0)}${carrier(FILE_VALUE)}`]],
    ['doctypeDeclares', [carrier(FILE_VALUE, '"', '<!DOCTYPE svg [<!ENTITY made "by hand">]>\n'), carrier(FILE_VALUE, '"', '<!DOCTYPE svg [')]],
    ['tagNotRead', [pictureOf(`width="8"content="${FILE_VALUE}"`), pictureOf(`content=${FILE_VALUE}`), pictureOf(`hidden content="${FILE_VALUE}"`), pictureOf(`a="<" content="${FILE_VALUE}"`), pictureOf(`="8" content="${FILE_VALUE}"`), `<svg / content="${FILE_VALUE}">`, pictureOf(`content="${FILE_VALUE}"width="8"`), pictureOf(`content="${FILE_VALUE}" hidden`), `<svg content="${FILE_VALUE}"<rect/></svg>`]],
    ['noDrawingInside', [pictureOf(SIZE), '<svg>', '<svg />', pictureOf(`${SIZE} a:content="${FILE_VALUE}"`), pictureOf(`xcontent="${FILE_VALUE}"`), pictureOf(`Content="${FILE_VALUE}"`), pictureOf(`data-kept=' content="${FILE_VALUE}" '`), pictureOf(SIZE, BEFORE, `<g content="${FILE_VALUE}"/>`)]],
    ['notClosed', ['<svg ', '<svg width', '<svg width=', '<svg width="8', '<svg width="8" /', `<svg content="${FILE_VALUE}`, `<svg content='${FILE_VALUE}"></svg>`, '<svg content="', `<svg content="${FILE_VALUE}"`, `<svg content="${FILE_VALUE}" width="8`, `<svg content="${FILE_VALUE}" /`]],
    ['valueNotRead', ['&nbsp;', '&', '&;', '&lt', 'a&amp', '&LT;', '&amp ;', '&#;', '&#x;', '&#0;', '&#8;', '&#x7F;', '&#x9F;', '&#xD800;', '&#xDFFF;', '&#xFFFE;', '&#x110000;', '&#1114112;', '&#XA;', '&#1a;', '&#-1;', '&#00000065;', '&#x0000041;', '<mxfile/>', '&lt;a&gt;<'].map((value) => carrier(value))],
    ['emptyDrawing', [carrier(''), carrier('', "'")]],
  ]
  it.each(REFUSED)('refuses by the word %s', (word, pictures) => {
    expect(pictures.map((picture) => taken(picture))).toEqual(pictures.map(() => word))
  })

  it('refuses a picture of one byte more than an SVG picture may have with no byte looked at, and reads one of that many', () => {
    expect(DRAWIO_LIMITS.pictureBytes).toBe(FILE_LIMITS.pictureBytes)
    const larger = counting(new Uint8Array(DRAWIO_LIMITS.pictureBytes + 1))
    expect([taken(larger.bytes), larger.looked()]).toEqual(['pictureTooLarge', 0])
    const short = carrier(FILE_VALUE, '"', '')
    const filled = bytesOf(`<!--${' '.repeat(DRAWIO_LIMITS.pictureBytes - short.length - 7)}-->${short}`)
    expect(filled.length).toBe(DRAWIO_LIMITS.pictureBytes)
    expect(taken(filled)).toBe(taken(short))
  })

  it.each([
    ['quotes', (n: number) => `<svg a=${'"'.repeat(n)}`],
    ['ampersands', (n: number) => `<svg content="${'&'.repeat(n)}"/>`],
    ['the name of the attribute inside other values', (n: number) => `<svg a="${' content='.repeat(n / 18)}" b='${' content="'.repeat(n / 20)}'/>`],
    ['names that differ from it in their last letter', (n: number) => `<svg${' contenu=""'.repeat(n / 11)}/>`],
    ['the shortest escape', (n: number) => carrier('&lt;'.repeat(n / 4))],
    ['the longest escape', (n: number) => carrier('&#x10FFFF;'.repeat(n / 10))],
    ['the escape that is asked for last', (n: number) => carrier('&apos;'.repeat(n / 6))],
    ['a value that never closes', (n: number) => `<svg content="${'x'.repeat(n)}`],
    ['attributes after the value', (n: number) => `<svg content="&lt;a/&gt;"${' a="b"'.repeat(n / 6)}>`],
    ['dashes of a comment that never ends', (n: number) => `<!--${'-'.repeat(n)}`],
  ])('looks at each byte of a megabyte of %s a few times at the most', (_, worst) => {
    const picture = bytesOf(worst(1 << 20))
    const counted = counting(picture)
    drawingOf(counted.bytes)
    expect(counted.looked()).toBeLessThanOrEqual(4 * picture.length + 64)
  })

  it('never comes out longer than it was written, and reads an escape as the walk of the reader does: a thousand seeded values', () => {
    const READ = ['a', 'mx', ' ', '\n', '>', "'", '&lt;', '&gt;', '&amp;', '&quot;', '&apos;', '&#10;', '&#x41;', '&#8364;', '&#x1F9FE;', '&#xD7FF;', '&#xE000;', '&#0000065;', EURO, RECEIPT]
    const NOT_READ = ['&#0;', '&#xD800;', '&#x110000;', '&#x7f;', '&#x9f;', '&nbsp;', '&', '&#', '&#x;', '&lt', '&LT;', '&#XA;', '&#00000065;', '<', ';', '#']
    const next = seeded(347)
    let cameOut = 0
    for (let row = 0; row < 1000; row++) {
      let value = ''
      for (let pieces = 1 + next(12); pieces > 0; pieces--) value += next(12) === 0 ? NOT_READ[next(NOT_READ.length)] : READ[next(READ.length)]
      const picture = bytesOf(`<svg content="${value}"/>`)
      const out = drawingOf(picture)
      const walked = valueWalked(picture)
      if ('bytes' in out) {
        cameOut++
        expect(out.bytes.length, value).toBeLessThanOrEqual(bytesOf(value).length)
        expect(Array.from(out.bytes), value).toEqual(walked)
      } else expect(walked === null || walked.length === 0, value).toBe(true)
    }
    expect(cameOut).toBeGreaterThan(300)
  })

  it('reads the same characters of a numbered escape as the walk of the reader, at every edge of what XML allows', () => {
    const EDGES = [0, 8, 9, 0xa, 0xb, 0xc, 0xd, 0xe, 0x1f, 0x20, 0x7e, 0x7f, 0x80, 0x9f, 0xa0, 0xd7ff, 0xd800, 0xdfff, 0xe000, 0xfffd, 0xfffe, 0xffff, 0x10000, 0x10ffff, 0x110000]
    for (const point of EDGES) {
      for (const written of [`&#${point};`, `&#x${point.toString(16)};`]) {
        const picture = bytesOf(`<svg content='a${written}'/>`)
        const out = drawingOf(picture)
        expect('bytes' in out ? Array.from(out.bytes) : null, written).toEqual(valueWalked(picture))
      }
    }
  })
})

/** The value of the first attribute as the walk of the reader of draw.io files keeps it, with numbered escapes read; null where it keeps none whole. */
function valueWalked(xml: Uint8Array): number[] | null {
  let kept: number[] | null = null
  let told = false
  const walk = new XmlWalk(
    {
      begins: () => true,
      attribute: (_, value) => {
        if (!told && value.whole) kept = Array.from(value.bytes.subarray(0, value.length))
        told = true
        return true
      },
      begun: () => true,
      ends: () => true,
    },
    { numbered: true, valueBytes: XML_MOST_VALUE_BYTES },
  )
  walk.take(xml)
  return kept
}

describe('what is taken out of a picture goes to the reader of draw.io files as it is', () => {
  it('opens as the file that was written into the picture opens', async () => {
    const out = bytesOut(carrying(PLAN))
    expect(out).toEqual(bytesOf(PLAN))
    const opened = await read(out)
    expect('refused' in opened ? [] : Object.values(opened.pages[0].doc.nodes).map((shape) => shape.label)).toEqual(['Orders', 'Billing'])
    expect(withoutIds(opened)).toEqual(withoutIds(await read(PLAN)))
  })

  it('opens a compressed page inside as it opens in a file', async () => {
    const compressed = file(await packed(page(box('a', 'Orders', 40, 40), box('b', 'Ledger', 300, 40), arrow('c', 'a', 'b'))))
    const opened = await read(bytesOut(carrying(compressed)))
    expect('refused' in opened ? [] : Object.values(opened.pages[0].doc.nodes).map((shape) => shape.label)).toEqual(['Orders', 'Ledger'])
    expect(withoutIds(opened)).toEqual(withoutIds(await read(compressed)))
  })

  it('is told by the one teller: a drawing as a draw.io file, and a picture that carried a picture that carries a drawing as such a picture again', () => {
    const inner = carrying(PLAN)
    const outer = carrying(inner)
    expect([said(bytesOf(inner)), said(bytesOut(inner))]).toEqual(['svg-drawio', 'drawio'])
    expect(bytesOut(outer)).toEqual(bytesOf(inner))
    expect([said(bytesOf(outer)), said(bytesOut(outer)), said(bytesOut(bytesOut(outer)))]).toEqual(['svg', 'svg-drawio', 'drawio'])
  })
})

describe('the walk steps over the quoted parts of a doctype, in either quote', () => {
  const INSIDE = '<mxfile host="address"/>'
  const OWN = '<mxGraphModel><root><mxCell id="own"/></root></mxGraphModel>'
  /** An svg tag with a drawing, as it may stand inside a quoted part: its value in the other quote. */
  const tagIn = (quote: string): string => `<svg content=${quote}${asValue(INSIDE)}${quote}>`
  /** The element of the picture itself after a doctype, with a drawing of its own or with none. */
  const after = (doctype: string, own: string | null = OWN): string => pictureOf(own === null ? SIZE : `${SIZE} content="${asValue(own)}"`, `${doctype}\n`)

  it.each([
    ['an address that holds a greater-than sign and a tag with a drawing, before an element that carries none', after(`<!DOCTYPE svg SYSTEM '>${tagIn('"')}'>`, null), 'noDrawingInside', 'svg'],
    ['the same before an element that carries another drawing', after(`<!DOCTYPE svg SYSTEM '>${tagIn('"')}'>`), OWN, 'svg-drawio'],
    ['a public name and then such an address', after(`<!DOCTYPE svg PUBLIC "-//Hand//Drawn 1.0//EN" "ledger>${tagIn("'")}">`), OWN, 'svg-drawio'],
    ['an address in double quotes that holds an apostrophe and a greater-than sign', after(`<!DOCTYPE svg SYSTEM "o'clock>${tagIn("'")}">`), OWN, 'svg-drawio'],
    ['an address whose quote never closes', after(`<!DOCTYPE svg SYSTEM '>${tagIn('"')}`), 'noSvgFirst', 'svg'],
    ['an address that holds an opening bracket alone', after('<!DOCTYPE svg SYSTEM "ledger[2026">'), OWN, 'unknown'],
    ['the doctype that draw.io writes', carrying(OWN), OWN, 'svg-drawio'],
  ])('%s', (_, picture, out, word) => {
    expect([taken(picture), said(bytesOf(picture))]).toEqual([out, word])
  })

  /** Where a doctype ends that opened before `from`, by a pattern of its own: the place after it, or why it has none. */
  function doctypeEnds(text: string, from: number): number | 'doctypeDeclares' | 'noSvgFirst' {
    const part = /"[^"]*"|'[^']*'|["'>[]/y
    for (let at = from; at < text.length; ) {
      part.lastIndex = at
      const [met] = part.exec(text) ?? [null]
      if (met === '>') return at + 1
      if (met === '[') return 'doctypeDeclares'
      if (met === '"' || met === "'") return 'noSvgFirst'
      at += met === null ? 1 : met.length
    }
    return 'noSvgFirst'
  }

  it('takes out what the element after the doctype carries: a thousand seeded doctypes of the pieces of such pictures', () => {
    const PIECES = ['"', "'", '>', '[', ']', ' ', 'SYSTEM', 'PUBLIC', 'ledger', tagIn('"'), tagIn("'"), '<', '\n', 'content=']
    const next = seeded(20_261_222)
    const met = { own: 0, declares: 0, unended: 0 }
    for (let row = 0; row < 1000; row++) {
      let doctype = '<!DOCTYPE svg'
      for (let piece = next(8); piece > 0; piece--) doctype += PIECES[next(PIECES.length)]
      const own = `<mxfile host="row ${row}"/>`
      const picture = `${doctype}>\n<svg content="${asValue(own)}"><rect/></svg>`
      const ends = doctypeEnds(picture, '<!DOCTYPE'.length)
      const reckoned = typeof ends === 'number' ? taken(picture.slice(ends)) : ends
      expect(taken(picture), JSON.stringify(doctype)).toBe(reckoned)
      if (reckoned === own) met.own++
      else if (reckoned === 'doctypeDeclares') met.declares++
      else if (reckoned === 'noSvgFirst') met.unended++
    }
    expect(Math.min(met.own, met.declares, met.unended)).toBeGreaterThan(100)
  })
})

describe('the teller and the taking out ask one walk of the opening tag: a thousand seeded small files', () => {
  const BEFORES = ['', BEFORE, '\n \t', '<?xml version="1.0"?>', '<!-- content="&lt;mxfile " -->', '<!DOCTYPE svg>', '<!-- a --><?b?>\r\n<!DOCTYPE svg SYSTEM "c">\n']
  const NO_ELEMENT = ['<!DOCTYPE svg [<!ENTITY a "b">]>', 'words ', '<html>', '<!-- never ends ', '<!doctype svg>', String.fromCharCode(0xa0)]
  const OTHERS = ['width="8"', "height='6'", 'a:content="&lt;mxfile "', `data-kept=' content="&lt;mxfile " '`, 'xcontent="&lt;mxfile "', 'contents = "1"', `style="${'stroke:none;'.repeat(90)}"`]
  const BROKEN = ['hidden', 'a=1', 'b="<"', '"', '=']
  const BEGINS = ['&lt;mxfile ', '&lt;mxfile/', '&lt;mxfile&gt;', '&lt;mxGraphModel&gt;', '&lt;mxGraphModel\n', '&lt;mxfile', '&lt;mxfiles ', ' &lt;mxfile ', '&#60;mxfile ', '&lt;svg ', '', '&lt;mxfile>', 'mxfile ']
  const RESTS = ['', 'host=&quot;hand&quot;/&gt;', '&amp;&#10;', '&nbsp;', '<', '&#0;']
  const AS_ASKED = /^&lt;(mxfile|mxGraphModel)([ \t\r\n/]|&gt;)/
  const next = seeded(2283)
  const one = <Piece>(pieces: readonly Piece[]): Piece => pieces[next(pieces.length)]

  it('says the word wherever the attribute is found with a value that begins as asked within the head, and nowhere else; and what is taken for the element is an SVG to the teller', () => {
    const met = { word: 0, out: 0, refused: new Set<string>() }
    for (let row = 0; row < 1000; row++) {
      const sound = { before: next(6) > 0, others: next(6) > 0 }
      const has = next(5) > 0
      const quote = one(['"', "'"])
      const tag = `${sound.before ? one(BEFORES) : one(NO_ELEMENT)}<svg${Array.from({ length: next(4) }, () => ` ${one(OTHERS)}`).join('')}${sound.others ? '' : ` ${one(BROKEN)}`}`
      const value = `${one(BEGINS)}${one(RESTS)}`
      const closes = next(8) > 0
      const text = `${tag}${has ? ` content=${quote}${value}${next(8) > 0 ? quote : ''}` : ''}${closes ? '>' : ''}<rect/></svg>`
      const bytes = bytesOf(text)
      const found = sound.before && sound.others && has
      const asAsked = found && AS_ASKED.test(text.slice(0, TELL_BYTES).slice(tag.length + ' content="'.length))
      const out = drawingOf(bytes)
      const refused = 'refused' in out ? out.refused : ''
      expect(said(bytes) === 'svg-drawio', text).toBe(asAsked)
      // The attribute is found: what is refused then is its value, or a tag that does not end after it.
      if (found) expect(['', 'notClosed', 'valueNotRead', 'emptyDrawing', ...(closes ? [] : ['tagNotRead'])], text).toContain(refused)
      if (asAsked) expect(refused, text).not.toBe('emptyDrawing')
      if (sound.before && !sound.others) expect(refused, text).toBe('tagNotRead')
      const noElement = refused === 'noSvgFirst' || refused === 'doctypeDeclares'
      if (!sound.before) expect(noElement, text).toBe(true)
      if (!noElement) expect(svgIsFirst(textOfHead(bytes)), text).toBe(true)
      met.refused.add(refused)
      met.word += asAsked ? 1 : 0
      met.out += refused === '' ? 1 : 0
    }
    expect(met.word).toBeGreaterThan(100)
    expect(met.out).toBeGreaterThan(100)
    expect([...met.refused].sort()).toEqual(['', 'doctypeDeclares', 'emptyDrawing', 'noDrawingInside', 'noSvgFirst', 'notClosed', 'tagNotRead', 'valueNotRead'])
  })
})
