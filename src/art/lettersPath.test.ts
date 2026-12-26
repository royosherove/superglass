import { describe, expect, it } from 'vitest'
import { MONO_OUTLINES } from '../assets/fonts/dejavu-sans-mono/monoOutlines'
import { MONO_ADVANCE } from '../look/mono'
import { flattenPath, toRegions } from './flatten'
import { LETTERS_LIMITS, LETTERS_RAISE, LETTERS_SAY, lettersPath, pathElements } from './lettersPath'
import type { LaidLetters } from './lettersPath'
import { ART_LIMITS, parseArtwork } from './parse'
import { buildRelief } from './relief'
import { unitsLookedAt } from './testing/lookedAt'

const FRAME = { width: 400, depth: 200 }
/** A place and a size at which every sign of forty lies inside the frame: a sign is 4.93 units wide. */
const SMALL = { x: '10', y: '100', 'font-size': '8.192' }

const asked = (inside: string, attrs: Record<string, string> = SMALL, before = 0): ReturnType<typeof lettersPath> => lettersPath({ attrs, inside }, FRAME, before)

function laid(inside: string, attrs: Record<string, string> = SMALL, before = 0): LaidLetters {
  const answer = asked(inside, attrs, before)
  if ('refused' in answer) throw new Error(answer.refused)
  return answer
}

/** The box around every point of a path. */
function boxOf(d: string): { left: number; right: number; top: number; bottom: number } {
  const points = flattenPath(d).flatMap((ring) => ring.points)
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

/** A character by its number, so that no line of this file holds it. */
const mark = (code: number): string => String.fromCodePoint(code)

describe('the letters of a text element laid out as paths', () => {
  it('makes path data of M, L, Q, Z and numbers alone, whatever the words are', () => {
    const { paths, letters } = laid('Hello, World! &lt;LQ 42&gt; {~}')
    expect(letters).toBe(25)
    expect(paths).toHaveLength(2)
    for (const d of paths) {
      expect(d).toMatch(/^[MLQZ\d. -]+$/)
      expect(d.startsWith('M')).toBe(true)
      expect(d.endsWith('Z')).toBe(true)
    }
  })

  it('measures by the advance of the font: each sign stands one advance after the one before it', () => {
    expect(MONO_OUTLINES.regular.advance / MONO_OUTLINES.unitsPerEm).toBe(MONO_ADVANCE)
    expect(MONO_OUTLINES.bold.advance / MONO_OUTLINES.unitsPerEm).toBe(MONO_ADVANCE)
    // A font size of 102.4 is a twentieth of a unit of the picture for each unit of the font.
    const [first, second, third] = flattenPath(laid('lll', { x: '0', y: '150', 'font-size': '102.4' }).paths.join(''))
    expect(second.points.map((p, at) => p.x - first.points[at].x)).toEqual(second.points.map(() => expect.closeTo(MONO_ADVANCE * 102.4, 2)))
    expect(third.points.map((p, at) => p.x - first.points[at].x)).toEqual(third.points.map(() => expect.closeTo(2 * MONO_ADVANCE * 102.4, 2)))
    expect(third.points.map((p) => p.y)).toEqual(first.points.map((p) => p.y))
  })

  it('stands the letters on the base line at y, rising towards the head of the picture', () => {
    // A capital of the font is 1,493 of its 2,048 units high.
    const box = boxOf(laid('H', { x: '50', y: '150', 'font-size': '20.48' }).paths.join(''))
    expect(box.bottom).toBe(150)
    expect(box.top).toBe(135.07)
    expect(box.left).toBeGreaterThan(50)
    expect(box.right).toBeLessThan(50 + MONO_ADVANCE * 20.48)
  })

  it('begins, centres or ends the words at x by text-anchor, their width the count of letters by the advance', () => {
    const at = (x: string, anchor?: string): string => laid('HIHI', { x, y: '150', 'font-size': '20.48', ...(anchor ? { 'text-anchor': anchor } : {}) }).paths.join('')
    // Four letters of 12.33 units each.
    expect(at('100', 'start')).toBe(at('100'))
    expect(at('124.66', 'middle')).toBe(at('100'))
    expect(at('149.32', 'end')).toBe(at('100'))
    expect(at('100', 'middle')).not.toBe(at('100'))
  })

  it('draws the regular cut where no weight is said, for normal and for 400, and the bold one for bold and for 700', () => {
    const weighing = (weight?: string): string => laid('Rag', weight === undefined ? SMALL : { ...SMALL, 'font-weight': weight }).paths.join('')
    expect(weighing('normal')).toBe(weighing())
    expect(weighing('400')).toBe(weighing())
    expect(weighing('700')).toBe(weighing('bold'))
    expect(weighing('bold')).not.toBe(weighing())
  })

  it.each([
    ['O', 1, 1],
    ['A', 1, 1],
    ['P', 1, 1],
    ['8', 1, 2],
    ['B', 1, 2],
    ['i', 2, 0],
    ['OAP8', 4, 5],
  ])('keeps the direction of the rings of the font, so that the holes of %s are cut in both cuts', (words, regions, holes) => {
    for (const weight of ['normal', 'bold']) {
      const found = toRegions(flattenPath(laid(words, { x: '20', y: '150', 'font-size': '64', 'font-weight': weight }).paths.join('')), 'nonzero')
      expect(found, weight).toHaveLength(regions)
      expect(found.reduce((sum, region) => sum + region.holes.length, 0), weight).toBe(holes)
    }
  })

  it('reads the five named entities, each as its one sign', () => {
    const signs = ['&amp;', '&lt;', '&gt;', '&quot;', '&apos;'].map((entity) => laid(entity))
    expect(signs.map((sign) => sign.letters)).toEqual([1, 1, 1, 1, 1])
    expect(new Set(signs.map((sign) => sign.paths[0])).size).toBe(5)
    expect(laid('a&amp;&lt;b').letters).toBe(4)
    expect(laid('&gt;').paths.join('')).toBe(laid('>').paths.join(''))
    expect(laid('&quot;&apos;').paths.join('')).toBe(laid(`"'`).paths.join(''))
  })

  it('folds a run of white space to one space and trims the ends, and counts the letters after that', () => {
    const folded = laid('  a \n\t  b\r\n ')
    expect(folded.letters).toBe(3)
    expect(folded.paths.join('')).toBe(laid('a b').paths.join(''))
    expect(laid(`${' '.repeat(500)}${'word '.repeat(8)}${'\n'.repeat(500)}`).letters).toBe(39)
  })

  it('draws nothing for a space and keeps its place', () => {
    expect(laid('a  b').paths.join('')).toBe(laid('a').paths.join('') + laid('b', { ...SMALL, x: String(10 + 2 * 4.932) }).paths.join(''))
  })

  it.each([
    ['a child element', 'a<tspan>b</tspan>', LETTERS_SAY.child, 'A <text> element was left out: it holds another element, and only plain words are read.'],
    ['a link around the words', '<a href="x">b</a>', LETTERS_SAY.child, 'A <text> element was left out: it holds another element, and only plain words are read.'],
    ['a CDATA section', 'a<![CDATA[b]]>', LETTERS_SAY.cdata, 'A <text> element was left out: it holds a CDATA section, and only plain words are read.'],
    ['a reference by a decimal number', 'a&#65;', LETTERS_SAY.reference, 'A <text> element was left out: it holds a character reference by number; of the entities only amp, lt, gt, quot and apos are read.'],
    ['a reference by a hexadecimal number', '&#x202e;abc', LETTERS_SAY.reference, 'A <text> element was left out: it holds a character reference by number; of the entities only amp, lt, gt, quot and apos are read.'],
    ['an entity of HTML', 'a&nbsp;b', LETTERS_SAY.entity, 'A <text> element was left out: it holds an entity other than amp, lt, gt, quot and apos.'],
    ['an entity without its semicolon', 'a &amp b', LETTERS_SAY.entity, 'A <text> element was left out: it holds an entity other than amp, lt, gt, quot and apos.'],
    ['an ampersand alone', 'a & b', LETTERS_SAY.entity, 'A <text> element was left out: it holds an entity other than amp, lt, gt, quot and apos.'],
    ['a letter with an accent', `caf${mark(0xe9)}`, LETTERS_SAY.outside, 'A <text> element was left out: it holds a character outside printable ASCII.'],
    ['a direction override', `a${mark(0x202e)}b`, LETTERS_SAY.outside, 'A <text> element was left out: it holds a character outside printable ASCII.'],
    ['a space that does not break', `a${mark(0xa0)}b`, LETTERS_SAY.outside, 'A <text> element was left out: it holds a character outside printable ASCII.'],
    ['a control character', `a${mark(0x00)}b`, LETTERS_SAY.outside, 'A <text> element was left out: it holds a character outside printable ASCII.'],
    ['the character after the tilde', mark(0x7f), LETTERS_SAY.outside, 'A <text> element was left out: it holds a character outside printable ASCII.'],
    ['a sign outside the first plane', mark(0x1f600), LETTERS_SAY.outside, 'A <text> element was left out: it holds a character outside printable ASCII.'],
    ['nothing', '', LETTERS_SAY.empty, 'A <text> element was left out: it has no letters.'],
    ['white space alone', ' \n\t ', LETTERS_SAY.empty, 'A <text> element was left out: it has no letters.'],
    ['one letter past the bound', 'a'.repeat(41), LETTERS_SAY.long, 'A <text> element was left out: it has more than 40 letters.'],
    ['words past the bound by their spaces', 'a '.repeat(21), LETTERS_SAY.long, 'A <text> element was left out: it has more than 40 letters.'],
  ])('leaves out an element whose words hold %s, with one fixed sentence', (_what, inside, sentence, toTheLetter) => {
    expect(sentence).toBe(toTheLetter)
    expect(asked(inside)).toEqual({ refused: sentence })
  })

  it('takes 40 letters an element and 200 a picture, and no more', () => {
    expect(LETTERS_LIMITS).toMatchObject({ element: 40, picture: 200 })
    expect(laid('x'.repeat(40)).letters).toBe(40)
    expect(laid(`${'a b '.repeat(10)} `).letters).toBe(39)
    expect(laid('x'.repeat(40), SMALL, 160).letters).toBe(40)
    expect(asked('x'.repeat(40), SMALL, 161)).toEqual({ refused: 'A <text> element was left out: a picture takes 200 letters at the most.' })
    expect(asked('a', SMALL, 200)).toEqual({ refused: LETTERS_SAY.picture })
  })

  it.each([
    ['x', '1 2'],
    ['x', '1,2'],
    ['y', '10 20 30'],
    ['x', '12px'],
    ['font-size', '12pt'],
    ['font-size', '1e1'],
    ['font-size', 'large'],
    ['y', 'NaN'],
    ['y', 'Infinity'],
    ['x', ''],
    ['x', '0x10'],
    ['x', '1.2.3'],
    ['x', '--1'],
    ['y', '9'.repeat(8)],
    ['x', '1'.repeat(300_000)],
  ])('leaves out an element whose %s is not one plain number', (name, said) => {
    expect(asked('word', { ...SMALL, [name]: said })).toEqual({ refused: 'A <text> element was left out: x, y and font-size are one plain number each.' })
  })

  it('reads a plain number with a sign, a point and white space around it', () => {
    expect(laid('word', { x: ' +10.0 ', y: '100.', 'font-size': '8.192' }).paths.join('')).toBe(laid('word').paths.join(''))
    expect(laid('word', { x: '.5', y: '100', 'font-size': '8.192' }).paths.join('')).toBe(laid('word', { x: '0.5', y: '100', 'font-size': '8.192' }).paths.join(''))
  })

  it('stands the words at 0 0 with a font size of 16 where none is said', () => {
    expect(LETTERS_LIMITS.unsaidSize).toBe(16)
    // At 0 0 every letter rises out of the frame: said as its own number, the same is refused for the same reason.
    expect(asked('word', {})).toEqual(asked('word', { x: '0', y: '0', 'font-size': '16' }))
    expect(laid('word', { y: '100' }).paths.join('')).toBe(laid('word', { x: '0', y: '100', 'font-size': '16' }).paths.join(''))
  })

  it('holds x and y within 2,000 units of the corner and the font size from 4 to the depth of the picture', () => {
    expect(LETTERS_LIMITS).toMatchObject({ place: ART_LIMITS.maxSize, leastSize: 4 })
    const place = 'A <text> element was left out: x and y lie between -2000 and 2000.'
    expect(asked('word', { ...SMALL, x: '2000.01' })).toEqual({ refused: place })
    expect(asked('word', { ...SMALL, x: '-2000.01' })).toEqual({ refused: place })
    expect(asked('word', { ...SMALL, y: '2001' })).toEqual({ refused: place })
    expect(asked('word', { ...SMALL, y: '-9999999' })).toEqual({ refused: place })
    expect(asked('word', { ...SMALL, x: '2000', 'text-anchor': 'end' })).toEqual({ refused: LETTERS_SAY.frame, letters: 4 })
    const size = 'A <text> element was left out: font-size lies between 4 and the depth of the picture.'
    expect(asked('word', { ...SMALL, 'font-size': '3.99' })).toEqual({ refused: size })
    expect(asked('word', { ...SMALL, 'font-size': '0' })).toEqual({ refused: size })
    expect(asked('word', { ...SMALL, 'font-size': '-8' })).toEqual({ refused: size })
    expect(asked('word', { ...SMALL, 'font-size': '200.01' })).toEqual({ refused: size })
    expect(laid('word', { ...SMALL, 'font-size': '4' }).letters).toBe(4)
    expect(laid('H', { x: '10', y: '190', 'font-size': '200' }).letters).toBe(1)
  })

  it('takes a fill that is a hex colour, black where none is said, and leaves out an element with any other', () => {
    expect(laid('word').fill).toBe('#000000')
    expect(laid('word', { ...SMALL, fill: '#ABCDEF' }).fill).toBe('#abcdef')
    expect(laid('word', { ...SMALL, fill: ' #1a2 ' }).fill).toBe('#11aa22')
    for (const said of ['red', 'none', 'currentColor', 'url(#g)', 'rgb(1,2,3)', '#12345', '#1234567', '', `#fff" onload="x`]) {
      expect(asked('word', { ...SMALL, fill: said }), said).toEqual({ refused: 'A <text> element was left out: its fill is not a hex colour.' })
    }
  })

  it('leaves out an element whose text-anchor or font-weight is not of its list', () => {
    for (const said of ['left', 'center', 'Middle', 'inherit', '', 'constructor']) {
      expect(asked('word', { ...SMALL, 'text-anchor': said }), said).toEqual({ refused: 'A <text> element was left out: text-anchor is start, middle or end.' })
    }
    for (const said of ['600', 'bolder', 'lighter', 'Bold', '', 'toString']) {
      expect(asked('word', { ...SMALL, 'font-weight': said }), said).toEqual({ refused: 'A <text> element was left out: font-weight is normal, bold, 400 or 700.' })
    }
  })

  it('leaves out the letters that reach outside the frame and says so once', () => {
    // Twelve letters of 12.33 units from 370: the first two lie inside the 400 units, the third crosses the edge.
    const cut = laid('HHHHHHHHHHHH', { x: '370', y: '150', 'font-size': '20.48' })
    expect(cut.paths.join('')).toBe(laid('HH', { x: '370', y: '150', 'font-size': '20.48' }).paths.join(''))
    expect(cut.letters).toBe(12)
    expect(cut.said).toEqual(['Letters of a <text> element that reach outside the frame of the picture were left out.'])
    expect(laid('HH', { x: '370', y: '150', 'font-size': '20.48' }).said).toEqual([])
    // A tail below the base line at the foot of the picture.
    expect(laid('Hg', { x: '10', y: '200', 'font-size': '20.48' }).paths.join('')).toBe(laid('H', { x: '10', y: '200', 'font-size': '20.48' }).paths.join(''))
  })

  it('leaves out an element none of whose letters lies inside the frame, and says how many letters it laid out to find that', () => {
    const outside = 'A <text> element was left out: none of its letters lies inside the frame of the picture.'
    expect(asked('word', { x: '-100', y: '100', 'font-size': '16' })).toEqual({ refused: outside, letters: 4 })
    expect(asked('word', { x: '10', y: '-5', 'font-size': '16' })).toEqual({ refused: outside, letters: 4 })
    expect(asked('word', { x: '500', y: '100', 'font-size': '16' })).toEqual({ refused: outside, letters: 4 })
  })

  it('says once that other attributes are not read, and draws as if they were not there', () => {
    const others = { 'font-family': 'serif', style: 'font-size:90px', class: 'big', transform: 'rotate(90)', dx: '5', dy: '5', rotate: '45', direction: 'rtl', textlength: '900', onclick: 'x()', id: 'a' }
    const withOthers = laid('word', { ...SMALL, ...others })
    expect(withOthers.paths.join('')).toBe(laid('word').paths.join(''))
    expect(withOthers.said).toEqual(['Attributes of a <text> element other than x, y, font-size, fill, text-anchor, font-weight, data-role and data-raise are not read.'])
    expect(laid('word').said).toEqual([])
  })

  it('reads the role and the raise as the parser reads them of any element', () => {
    expect(laid('word')).toMatchObject({ role: 'detail', raise: null })
    expect(laid('word', { ...SMALL, 'data-role': 'mark', 'data-raise': '2' })).toMatchObject({ role: 'mark', raise: 2 })
    expect(laid('word', { ...SMALL, 'data-role': 'Body', 'data-raise': '9' })).toMatchObject({ role: 'detail', raise: ART_LIMITS.raise })
    expect(laid('word', { ...SMALL, 'data-raise': 'high' })).toMatchObject({ raise: 0 })
    expect(laid('word', { ...SMALL, 'data-role': 'mark', 'data-raise': '2' }).said).toEqual([])
  })

  it('cuts an element into paths of fifteen letters, between letters and never inside one', () => {
    expect(LETTERS_LIMITS.path).toBe(15)
    const line = 'the quick brown fox jumps over lazy dogs'
    expect(line).toHaveLength(LETTERS_LIMITS.element)
    const { paths, letters } = laid(line)
    expect(letters).toBe(40)
    expect(paths).toHaveLength(3)
    const ringsOf = (words: string): number => Array.from(words, (sign) => MONO_OUTLINES.regular.signs[sign].split('M').length - 1).reduce((sum, rings) => sum + rings, 0)
    expect(paths.map((d) => d.split('M').length - 1)).toEqual([ringsOf(line.slice(0, 15)), ringsOf(line.slice(15, 30)), ringsOf(line.slice(30))])
    for (const d of paths) expect(d).toMatch(/^(M[^MZ]+Z)+$/)
    expect(laid('a'.repeat(15)).paths).toHaveLength(1)
    expect(laid('a'.repeat(16)).paths).toHaveLength(2)
  })

  it('cuts by a count that fits the room of a path wherever the letters stand: fifteen of the longest sign with every number of seven characters', () => {
    expect(ART_LIMITS.pathData).toBe(20_000)
    // Inside a frame of 2000 units no number of a path is longer than 1999.99.
    expect(ART_LIMITS.maxSize).toBe(2000)
    let longest = 0
    for (const cut of [MONO_OUTLINES.regular, MONO_OUTLINES.bold]) {
      for (const outline of Object.values(cut.signs)) {
        let characters = 0
        for (const [, numbers] of outline.matchAll(/[MLQZ]([^MLQZ]*)/g)) {
          const count = numbers.trim() === '' ? 0 : numbers.trim().split(' ').length
          characters += 1 + count * 7 + Math.max(0, count - 1)
        }
        longest = Math.max(longest, characters)
      }
    }
    expect(longest).toBe(1285)
    expect(LETTERS_LIMITS.path * longest).toBeLessThanOrEqual(ART_LIMITS.pathData)
  })

  it.each(['normal', 'bold'])('lays forty of the sign with the longest outline at the largest place of the largest picture, %s', (weight) => {
    const answer = lettersPath({ attrs: { x: '1000.55', y: '1500.55', 'font-size': '16', 'font-weight': weight }, inside: '%'.repeat(40) }, { width: 2000, depth: 2000 })
    if ('refused' in answer) throw new Error(answer.refused)
    expect(answer).toMatchObject({ letters: 40, said: [] })
    expect(answer.paths).toHaveLength(3)
    for (const d of answer.paths) expect(d.length).toBeLessThanOrEqual(ART_LIMITS.pathData)
    expect(Math.max(...answer.paths.map((d) => d.length))).toBeGreaterThan(15_000)
    const { artwork, problems } = parseArtwork(`<svg viewBox="0 0 2000 2000">${pathElements(answer)}</svg>`)
    expect(problems).toEqual([])
    expect(artwork?.elements.map((element) => element.geometry.d)).toEqual(answer.paths)
  })

  it('lays the same forty digits in a small and in a large picture, cut alike', () => {
    const digits = '0123456789'.repeat(4)
    const small = lettersPath({ attrs: { x: '10', y: '40', 'font-size': '8' }, inside: digits }, { width: 400, depth: 64 })
    const large = lettersPath({ attrs: { x: '1000.55', y: '1500.55', 'font-size': '16' }, inside: digits }, { width: 2000, depth: 2000 })
    const rings = [small, large].map((answer) => {
      if ('refused' in answer) throw new Error(answer.refused)
      expect(answer).toMatchObject({ letters: 40, said: [] })
      return answer.paths.map((d) => d.split('M').length - 1)
    })
    expect(rings[0]).toHaveLength(3)
    expect(rings[1]).toEqual(rings[0])
  })

  it('leaves out an element of a picture whose frame is not one that the parser takes', () => {
    const sentence = 'A <text> element was left out: the frame of the picture is not between 0 and 2000 units on each side.'
    for (const frame of [{ width: 2000.01, depth: 100 }, { width: 100, depth: 1e6 }, { width: 0, depth: 100 }, { width: 100, depth: -1 }, { width: Number.NaN, depth: 100 }, { width: 100, depth: Number.POSITIVE_INFINITY }, {} as { width: number; depth: number }]) {
      expect(lettersPath({ attrs: SMALL, inside: 'word' }, frame)).toEqual({ refused: sentence })
    }
    expect('refused' in lettersPath({ attrs: { x: '10', y: '1900', 'font-size': '8' }, inside: 'word' }, { width: 2000, depth: 2000 })).toBe(false)
  })

  const regionsOf = (answer: LaidLetters): number => answer.paths.reduce((sum, d) => sum + toRegions(flattenPath(d), 'nonzero').length, 0)

  it.each(['normal', 'bold'])('keeps every underscore of a run a region of its own in relief, %s', (weight) => {
    const big = { x: '20', y: '100', 'font-size': '16', 'font-weight': weight }
    for (const run of [2, 3, 8]) {
      const answer = laid('_'.repeat(run), big)
      expect(answer.paths, `${run}`).toHaveLength(run)
      expect(regionsOf(answer), `${run}`).toBe(run)
    }
    const name = laid('__init__', big)
    expect(name.paths).toHaveLength(3)
    expect(regionsOf(name)).toBe(10)
    // Through the parser and the relief: eight slabs of one region each.
    const { artwork } = parseArtwork(`<svg viewBox="0 0 400 200">${pathElements(laid('_'.repeat(8), { ...big, 'data-raise': '1' }))}</svg>`)
    const relief = buildRelief(artwork!, { width: 400, depth: 200, height: 10 })
    expect(relief.layers.map((layer) => layer.regions.length)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
    expect(new Set(relief.layers.map((layer) => layer.top)).size).toBe(1)
  })

  it('cuts between two signs only where the pair as one path would lose a region: of every pair of both cuts, two underscores alone', () => {
    const signs = Object.keys(MONO_OUTLINES.regular.signs).filter((sign) => sign !== ' ')
    expect(signs).toHaveLength(94)
    const escaped = (sign: string): string => (sign === '&' ? '&amp;' : sign === '<' ? '&lt;' : sign)
    for (const weight of ['normal', 'bold']) {
      const at = { x: '20', y: '100', 'font-size': '16', 'font-weight': weight }
      const alone = new Map(signs.map((sign) => [sign, regionsOf(laid(escaped(sign), at))]))
      const cut: string[] = []
      for (const first of signs) {
        for (const second of signs) {
          const pair = laid(escaped(first) + escaped(second), at)
          if (pair.paths.length > 1) cut.push(first + second)
          if (regionsOf(pair) !== alone.get(first)! + alone.get(second)!) throw new Error(`${weight} ${first}${second}`)
        }
      }
      expect(cut, weight).toEqual(['__'])
    }
  })

  it('takes the white space of the words alone from around a value: a space, a tab, a line break', () => {
    const plain = laid('word', { ...SMALL, fill: '#abc', 'text-anchor': 'end', 'font-weight': 'bold', x: '100' })
    expect(laid('word', { y: ' \t100\n\r', 'font-size': '\n8.192 ', fill: '\t#abc ', 'text-anchor': ' end\r', 'font-weight': '\nbold\t', x: ' 100 ' })).toEqual(plain)
    // Other white space that a trim would take: each makes the value unsound.
    for (const code of [0x0b, 0x0c, 0xa0, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]) {
      const odd = mark(code)
      expect(asked('word', { ...SMALL, x: `10${odd}` }), `${code}`).toEqual({ refused: LETTERS_SAY.number })
      expect(asked('word', { ...SMALL, 'font-size': `${odd}8` }), `${code}`).toEqual({ refused: LETTERS_SAY.number })
      expect(asked('word', { ...SMALL, fill: `#abc${odd}` }), `${code}`).toEqual({ refused: LETTERS_SAY.fill })
      expect(asked('word', { ...SMALL, fill: `${odd}#abc` }), `${code}`).toEqual({ refused: LETTERS_SAY.fill })
      expect(asked('word', { ...SMALL, 'text-anchor': `end${odd}` }), `${code}`).toEqual({ refused: LETTERS_SAY.anchor })
      expect(asked('word', { ...SMALL, 'font-weight': `${odd}bold` }), `${code}`).toEqual({ refused: LETTERS_SAY.weight })
    }
  })

  it('rounds data-raise as the parser rounds it of a path that says the same', () => {
    const said = ['2.4996', '2.4999', '0.4996', '4.4999', '2.5', '0.4995', '0.49949', '1.5', '3.49951', '5.9', '-1', '-0.4', '1e1', ' 3 ', '4.5x', 'high', '', '.5', '0.5', '2.49949999']
    for (const raise of said) {
      const byParser = parseArtwork(`<svg viewBox="0 0 400 200"><path d="M0 0L10 0L10 10Z" data-raise="${raise}"/></svg>`).artwork?.elements[0].raise
      expect(laid('word', { ...SMALL, 'data-raise': raise }).raise, raise).toBe(byParser)
    }
  })

  it('says what stands between the words where it is no element: a comment, a processing instruction, a declaration, CDATA in any case', () => {
    const open = mark(0x3c)
    const close = mark(0x3e)
    expect(asked(`a${open}!-- b --${close}c`)).toEqual({ refused: 'A <text> element was left out: it holds a comment, and only plain words are read.' })
    expect(asked(`a${open}?b c?${close}`)).toEqual({ refused: 'A <text> element was left out: it holds a processing instruction, and only plain words are read.' })
    expect(asked(`a${open}!DOCTYPE b${close}`)).toEqual({ refused: 'A <text> element was left out: it holds a declaration, and only plain words are read.' })
    expect(asked(`a${open}!doctype b${close}`)).toEqual({ refused: LETTERS_SAY.declaration })
    for (const cdata of ['![CDATA[b]]', '![cdata[b]]', '![CData[b]]']) expect(asked(`a${open}${cdata}${close}`), cdata).toEqual({ refused: LETTERS_SAY.cdata })
    expect(asked(`a${open}b${close}c${open}/b${close}`)).toEqual({ refused: LETTERS_SAY.child })
  })

  it('leaves out an element where the count of the letters before it is no number of nought or more', () => {
    const sentence = 'A <text> element was left out: the count of the letters before it in the picture is not a number of 0 or more.'
    for (const before of [-1, -1000, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '170' as unknown as number]) {
      expect(asked('word', SMALL, before), `${before}`).toEqual({ refused: sentence })
    }
    expect('refused' in asked('word', SMALL, 0)).toBe(false)
    expect('refused' in asked('word', SMALL, 196)).toBe(false)
    expect(asked('word', SMALL, 197)).toEqual({ refused: LETTERS_SAY.picture })
  })

  it('lays every path of an element at one raise: the one that it says, or the low raise of letters above what stands before it', () => {
    const line = 'the quick brown fox jumps over lazy dogs'
    expect(laid(line)).toMatchObject({ raise: null, said: [] })
    expect(laid('__').said).toEqual([])
    const raises = (elements: string): string[] => elements.match(/data-raise="\d"/g) ?? []
    const three = (raise: number): string[] => Array.from({ length: 3 }, () => `data-raise="${raise}"`)
    expect(raises(pathElements(laid(line)))).toEqual(three(LETTERS_RAISE))
    expect(raises(pathElements(laid(line), () => 2))).toEqual(three(2 + LETTERS_RAISE))
    expect(raises(pathElements(laid(line), () => ART_LIMITS.raise))).toEqual(three(ART_LIMITS.raise))
    const neverAsked = (): number => {
      throw new Error('asked')
    }
    expect(raises(pathElements(laid(line, { ...SMALL, 'data-raise': '4' }), neverAsked))).toEqual(three(4))
    // In the relief the three paths are slabs of one height, above the plate.
    const { artwork } = parseArtwork(`<svg viewBox="0 0 400 200"><rect width="400" height="200" fill="#222222"/>${pathElements(laid(line))}</svg>`)
    const tops = buildRelief(artwork!, { width: 400, depth: 200, height: 10 }).layers.map((layer) => layer.top)
    expect(tops).toEqual([10, tops[1], tops[1], tops[1]])
    expect(tops[1]).toBeGreaterThan(10)
  })
})

describe('the path of the letters as an element of the artwork', () => {
  it('is a path that the parser of artwork reads without a word, holes cut by the direction of the rings', () => {
    const letters = laid('OK', { x: '20', y: '150', 'font-size': '64', fill: '#ABC', 'data-role': 'mark', 'data-raise': '1' })
    const element = pathElements(letters)
    expect(element).toMatch(/^<path d="[MLQZ\d. -]+" fill="#aabbcc" data-role="mark" data-raise="1"\/>$/)
    const { artwork, problems } = parseArtwork(`<svg viewBox="0 0 400 200"><rect width="400" height="200" fill="#222222" data-role="body"/>${element}</svg>`)
    expect(problems).toEqual([])
    expect(artwork?.elements).toHaveLength(2)
    expect(artwork?.elements[1]).toMatchObject({ tag: 'path', geometry: { d: letters.paths[0] }, fill: '#aabbcc', stroke: null, fillRule: 'nonzero', role: 'mark', raise: 1 })
  })

  it('a text element that reaches the parser itself is ignored with a sentence that names the way', () => {
    const { artwork, problems } = parseArtwork('<svg viewBox="0 0 10 10"><rect width="5" height="5" fill="#112233"/><text x="1" y="5">word</text><text>again</text><q0/></svg>')
    expect(artwork?.elements).toHaveLength(1)
    expect(problems).toEqual([
      '<text> is not part of the artwork format and was ignored: artwork keeps a word as paths of its letters. A picture sent as "artSvg" with addShape or updateShape has the words of its <text> elements laid out as such paths.',
      '<q0> is not part of the artwork format and was ignored.',
    ])
  })

  it('says no role where the element said none, and the low raise of letters where it said no raise', () => {
    expect(pathElements(laid('a'))).toMatch(new RegExp(`^<path d="[MLQZ\\d. -]+" fill="#000000" data-raise="${LETTERS_RAISE}"/>$`))
  })

  it('holds nothing of what was sent: an element made to break out of an attribute is a fixed sentence or a path of its own letters', () => {
    const quote = mark(0x22)
    const breaking = `${quote}${mark(0x3e)}${mark(0x3c)}x y=${quote}`
    const attempts: Array<[string, Record<string, string>]> = [
      ['word', { ...SMALL, fill: `#fff${breaking}` }],
      ['word', { ...SMALL, x: `1${breaking}` }],
      ['word', { ...SMALL, 'text-anchor': `end${breaking}` }],
      ['word', { ...SMALL, 'font-weight': `bold${breaking}` }],
      ['word', { ...SMALL, 'data-role': `mark${breaking}`, 'data-raise': `2${breaking}` }],
      ['word', { ...SMALL, [`on${breaking}`]: breaking }],
      [`word${mark(0x3c)}x${mark(0x3e)}`, SMALL],
      [`&quot;&gt;&lt;x y=&quot;`, SMALL],
    ]
    const sentences: string[] = Object.values(LETTERS_SAY)
    for (const [inside, attrs] of attempts) {
      const answer = asked(inside, attrs)
      if ('refused' in answer) {
        expect(sentences).toContain(answer.refused)
        continue
      }
      expect(pathElements(answer)).toMatch(/^<path d="[MLQZ\d. -]+" fill="#[0-9a-f]{6}"( data-role="(body|accent|mark)")? data-raise="[0-5]"\/>$/)
      for (const sentence of answer.said) expect(sentences).toContain(sentence)
    }
  })
})

describe('the work of laying the letters, by what is looked at of what was sent', () => {
  const MOST = ART_LIMITS.text
  const looked = (inside: string, attrs: Record<string, string> = SMALL): number => unitsLookedAt(() => void lettersPath({ attrs, inside }, FRAME))

  it('walks white space once: ten times the white space is looked at ten times as much', () => {
    expect(looked(' '.repeat(MOST))).toBeLessThanOrEqual(MOST + 10)
    expect(looked(`a${'\n'.repeat(MOST)}b`)).toBeLessThanOrEqual(MOST + 20)
    expect(looked(' '.repeat(MOST))).toBeLessThan(11 * looked(' '.repeat(MOST / 10)))
  })

  it.each([
    ['letters', 'a'.repeat(MOST)],
    ['entities', '&amp;'.repeat(MOST / 5)],
    ['ampersands', '&'.repeat(MOST)],
    ['references', '&#'.repeat(MOST / 2)],
    ['opening brackets', mark(0x3c).repeat(MOST)],
    ['letters and spaces by turns', 'a '.repeat(MOST / 2)],
    ['letters outside the set', mark(0xe9).repeat(MOST)],
  ])('reads the words up to the bound and no further: %s to the limit of a picture', (_what, inside) => {
    // Forty letters, each an entity of six characters asked by the five names at the most.
    expect(looked(inside)).toBeLessThan(41 * 30)
  })
})
