import { describe, expect, it } from 'vitest'
import { FIRST_ELEMENT } from './firstElement'
import { carriesDrawing } from './inPicture'
import { BEFORE, carrier, counting, FILE_VALUE, pictureOf, seeded, SIZE } from './testing/carrier'

const WORDS = Object.values(FIRST_ELEMENT)
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const carries = (picture: string): boolean => carriesDrawing(bytesOf(picture), WORDS)

/** How many times the walk read a byte of these. */
function looksAt(picture: Uint8Array): number {
  const counted = counting(picture)
  carriesDrawing(counted.bytes, WORDS)
  return counted.looked()
}

describe('the walk to the drawing that an SVG picture carries', () => {
  it('finds the attribute of the picture\'s own element, in either quote, with blanks round its equals sign', () => {
    expect(carries(carrier(FILE_VALUE))).toBe(true)
    expect(carries(carrier(FILE_VALUE.replaceAll('&quot;', '"'), "'"))).toBe(true)
    expect(carries(pictureOf(`content \n=\t"${FILE_VALUE}"`))).toBe(true)
    expect(carries(pictureOf(`content="${FILE_VALUE}" ${SIZE}`, ''))).toBe(true)
  })

  it('steps over a byte order mark, white space, declarations and comments in any order before the element', () => {
    const marked = new Uint8Array([0xef, 0xbb, 0xbf, ...bytesOf(carrier(FILE_VALUE))])
    expect(carriesDrawing(marked, WORDS)).toBe(true)
    expect(carries(carrier(FILE_VALUE, '"', ` \r\n<!-- one --><?first?>\t<!-- two -->${BEFORE}`))).toBe(true)
  })

  it('asks only for the words it is handed', () => {
    expect(carriesDrawing(bytesOf(carrier(FILE_VALUE)), [FIRST_ELEMENT.page])).toBe(false)
    expect(carriesDrawing(bytesOf(carrier(FILE_VALUE)), [])).toBe(false)
  })

  it.each([
    ['quotes', (n: number) => `<svg ${'"'.repeat(n - 5)}`],
    ['apostrophes in a value', (n: number) => `<svg a="${"'".repeat(n - 8)}`],
    ['equal signs', (n: number) => `<svg ${'='.repeat(n - 5)}`],
    ['blanks', (n: number) => `<svg${' '.repeat(n - 4)}`],
    ['the attribute behind a prefix, with empty values', (n: number) => `<svg${' a:content=""'.repeat((n - 4) / 13)}`],
    ['names that differ in their last letter', (n: number) => `<svg${' contenu=""'.repeat((n - 4) / 11)}`],
    ['the name inside the value of another attribute', (n: number) => `<svg a="${' content='.repeat((n - 8) / 9)}`],
    ['one comment that never ends', (n: number) => `<!--${'-'.repeat(n - 4)}`],
    ['declarations', (n: number) => '<?a?>'.repeat(n / 5)],
    ['a doctype that never ends', (n: number) => `<!DOCTYPE ${'<!DOCTYPE'.repeat((n - 10) / 9)}`],
    ['quoted parts of a doctype, each of one mark of the other quote', (n: number) => `<!DOCTYPE ${`"'"`.repeat((n - 10) / 3)}`],
  ])('reads the worst bytes of %s a few times each at the most, whatever their length', (_, worst) => {
    for (const length of [256, 1024, 4096]) expect(looksAt(bytesOf(worst(length)))).toBeLessThanOrEqual(3 * length + 16)
  })

  it('steps over the quoted parts of a doctype: a megabyte of quotes inside one is read a few times a byte at the most, and the element after it is found', () => {
    const quoted = `"${"'".repeat(1 << 19)}" '${'">['.repeat((1 << 19) / 3)}'`
    const picture = bytesOf(carrier(FILE_VALUE, '"', `<!DOCTYPE svg PUBLIC ${quoted}>\n`))
    expect(carriesDrawing(picture, WORDS)).toBe(true)
    expect(looksAt(picture)).toBeLessThanOrEqual(3 * picture.length + 16)
  })

  it('never throws and never reads a byte more than a few times: a thousand seeded heads of the pieces of a tag', () => {
    const PIECES = ['<svg', ' ', '\n', 'content', 'a:content', '=', '"', "'", '&lt;', 'mxfile', 'mxGraphModel', '&gt;', '/', '>', '<', '<!--', '-->', '<?', '?>', '<!DOCTYPE', '[', ']', 'x', '&', ';']
    const next = seeded(20_261_221)
    for (let row = 0; row < 1000; row++) {
      let head = '<svg '.repeat(next(2))
      for (let piece = next(40); piece > 0; piece--) head += PIECES[next(PIECES.length)]
      const picture = bytesOf(head)
      expect(looksAt(picture), JSON.stringify(head)).toBeLessThanOrEqual(3 * picture.length + 16)
    }
  })
})
