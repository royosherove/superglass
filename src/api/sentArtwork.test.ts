import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { LETTERS_RAISE, LETTERS_SAY } from '../art/lettersPath'
import { ART_LIMITS, parseArtwork, serializeArtwork } from '../art/parse'
import { buildRelief } from '../art/relief'
import { unitsLookedAt } from '../art/testing/lookedAt'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { judgeSentArtwork, laidSentence, moreLeftOut, SENT_TEXT_SAYS, wordsAsPaths } from './sentArtwork'

/** How much a refusal says of a picture that cannot be used: a few of its problems, however many it has. */

const ENDS = ' Artwork is SVG text with a viewBox and plain shapes (path, rect, circle, ellipse, polygon, polyline, line) with fills; docs/api.md shows one.'
const NOTHING = 'There is nothing to draw in the artwork.'

/** A picture of nothing but elements the artwork format does not know, each with a name of its own. */
const unknown = (count: number, name = (i: number): string => `q${i}`): string => `<svg viewBox="0 0 10 10">${Array.from({ length: count }, (_, i) => `<${name(i)}/>`).join('')}</svg>`

const ignored = (i: number): string => `<q${i}> is not part of the artwork format and was ignored.`
const firstFour = [0, 1, 2, 3].map(ignored).join(' ')

function refusalOf(sent: string): string {
  const judged = judgeSentArtwork(sent)
  return 'refusal' in judged ? judged.refusal : ''
}

function refusedBy(op: Record<string, unknown>): string {
  const doc = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'X', artSvg: '<svg viewBox="0 0 10 10"><rect width="5" height="5" fill="#112233"/></svg>' }]).doc
  try {
    applyOps(doc, [op])
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

describe('a picture that cannot be used is refused in a few sentences', () => {
  it('says every problem of a picture that has five or fewer, as it always did', () => {
    expect(refusalOf('<p>hello</p>')).toBe(`"artSvg" cannot be used as artwork: There is no <svg> element.${ENDS}`)
    expect(refusalOf(unknown(1))).toBe(`"artSvg" cannot be used as artwork: ${ignored(0)} ${NOTHING}${ENDS}`)
    expect(refusalOf(unknown(4))).toBe(`"artSvg" cannot be used as artwork: ${firstFour} ${NOTHING}${ENDS}`)
  })

  it('says the first four problems of a picture that has more, how many it does not list, and the last one: why nothing can be drawn', () => {
    expect(refusalOf(unknown(5))).toBe(`"artSvg" cannot be used as artwork: ${firstFour} 1 more problem is not listed. ${NOTHING}${ENDS}`)
    expect(refusalOf(unknown(30_000))).toBe(`"artSvg" cannot be used as artwork: ${firstFour} 29996 more problems are not listed. ${NOTHING}${ENDS}`)
  })

  it.each([
    ['30,000 unknown elements in 258,921 characters', unknown(30_000), 258_921],
    ['8,000 unknown elements with names of 30 letters in 264,031 characters', unknown(8_000, (i) => `${'obey-this-order-now-'.padEnd(25, 'x')}${String(i).padStart(5, '0')}`), 264_031],
  ])('answers a picture of %s in under 700 units, from addShape and from updateShape', (_, picture, length) => {
    expect(picture).toHaveLength(length)
    for (const op of [{ op: 'addShape', artSvg: picture }, { op: 'updateShape', shape: 'X', artSvg: picture }]) {
      const refusal = refusedBy(op)
      expect(refusal).toMatch(/^ops\[0\] \((addShape|updateShape)\): "artSvg" cannot be used as artwork: /)
      expect(refusal).toContain(`${NOTHING}${ENDS}`)
      expect(refusal.length).toBeLessThan(700)
    }
  })
})

describe('a picture that is sent with a gradient', () => {
  const stops = '<stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/>'
  const picture = (says: string): string =>
    `<svg viewBox="0 0 100 40"><defs><linearGradient id="sky" ${says}>${stops}</linearGradient></defs><rect width="100" height="40" fill="url(#sky)"/></svg>`
  const KEPT = picture('gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"')

  it('keeps a gradient along a line in the units of the picture and warns of nothing: it is drawn as it runs', () => {
    const judged = judgeSentArtwork(KEPT)
    expect(judged).toEqual({ artSvg: expect.stringContaining('fill="url(#g1)"'), warnings: [] })
    expect(JSON.stringify(judged)).not.toContain('sky')
    expect(JSON.stringify(judged)).not.toContain('black')
  })

  it('says why another gradient is one colour, and never black', () => {
    const judged = judgeSentArtwork(picture('x2="100%" gradientTransform="rotate(45)"'))
    expect(judged).toEqual({
      artSvg: expect.stringContaining('fill="#800080"'),
      warnings: ['"artSvg": A gradient with a gradientTransform is not kept; its middle colour was used.'],
    })
  })

  it('warns of nothing where a picture has no gradient', () => {
    expect(judgeSentArtwork('<svg viewBox="0 0 10 10"><rect width="5" height="5" fill="#112233"/></svg>')).toMatchObject({ warnings: [] })
  })

  it('the drawing keeps the gradient: what addShape lays is read back from the saved drawing as the same text', () => {
    const { doc } = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'X', artSvg: KEPT }])
    const kept = doc.nodes.X.artSvg
    expect(kept).toContain('<linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">')
    const opened = parseDocument(serializeDocument(doc))
    expect(opened.doc.nodes.X.artSvg).toBe(kept)
    expect(opened.warnings.join(' ')).not.toContain('artwork')
  })
})

describe('a picture is kept only where it will open again: its written text is held to the limit', () => {
  const LIMIT = ART_LIMITS.text
  const tooLong = (written: number): string =>
    `"artSvg" is too long as it would be kept (${written} characters; the limit is ${LIMIT}): the drawing keeps a picture written out plain, which can be longer than the text that was sent.`

  /** Path data of exactly so many characters, four at the least. */
  const data = (length: number): string => `M0 0${'L1 1'.repeat(Math.floor((length - 4) / 4))}${'1'.repeat((length - 4) % 4)}`

  /** A picture that is `length` characters as it is sent: so many paths, each written by `path`, their data as long as that takes. */
  function sentOf(length: number, paths: number, path: (d: string, at: number) => string, defs = ''): string {
    const whole = (all: readonly string[]): string => `<svg viewBox="0 0 10 10">${defs}${all.map(path).join('')}</svg>`
    const room = length - whole(Array.from({ length: paths }, () => '')).length
    const each = Math.floor(room / paths)
    return whole(Array.from({ length: paths }, (_, at) => data(at < paths - 1 ? each : room - each * (paths - 1))))
  }

  const stops = Array.from({ length: 8 }, (_, at) => `<stop offset="${at / 8}" stop-color="#${at}0${at}0${at}0"/>`).join('')
  const runs = Array.from({ length: ART_LIMITS.elements }, (_, at) => `<linearGradient id="k${at}" gradientUnits="userSpaceOnUse" x2="${at + 1}">${stops}</linearGradient>`).join('')
  const pictures: Array<[name: string, sent: (length: number) => string]> = [
    ['plain paths with no gradient', (length) => sentOf(length, 20, (d) => `<path d="${d}"/>`)],
    ['paths with a stroke and no gradient', (length) => sentOf(length, 20, (d) => `<path d="${d}" stroke="#222222"/>`)],
    ['sixty paths that each name a kept gradient of eight stops', (length) => sentOf(length, ART_LIMITS.elements, (d, at) => `<path d="${d}" fill="url(#k${at})"/>`, runs)],
  ]
  const writtenOf = (sent: string): string => serializeArtwork(parseArtwork(sent).artwork!)

  it.each(pictures)('%s, within the limit as they came and past it as written: refused by addShape and updateShape, not kept', (_name, sent) => {
    const came = sent(LIMIT)
    expect(came).toHaveLength(LIMIT)
    const written = writtenOf(came).length
    expect(written).toBeGreaterThan(LIMIT)
    expect(refusalOf(came)).toBe(tooLong(written))
    expect(refusedBy({ op: 'addShape', id: 'Y', artSvg: came })).toContain(tooLong(written))
    expect(refusedBy({ op: 'updateShape', shape: 'X', artSvg: came })).toContain(tooLong(written))
  })

  it.each(pictures)('%s, as long as the limit when written: kept, and the saved drawing opens with the same text; one character more is refused', (_name, sent) => {
    const near = LIMIT - 20_000
    const came = sent(near + LIMIT - writtenOf(sent(near)).length)
    const { doc } = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'Y', artSvg: came }])
    const kept = doc.nodes.Y.artSvg
    expect(kept).toHaveLength(LIMIT)
    const opened = parseDocument(serializeDocument(doc))
    expect(opened.doc.nodes.Y.artSvg).toBe(kept)
    expect(opened.doc.nodes.Y.kind).toBe('art')
    expect(refusalOf(sent(came.length + 1))).toBe(tooLong(LIMIT + 1))
  })
})

describe('the words of a picture that is sent become paths before the parser reads it', () => {
  const BODY = '<rect width="200" height="100" fill="#223344" data-role="body"/>'
  const picture = (inside: string, root = 'viewBox="0 0 200 100"'): string => `<svg ${root}>${inside}</svg>`
  const word = (words: string, says = 'x="100" y="60" font-size="20"'): string => `<text ${says}>${words}</text>`
  const mark = (code: number): string => String.fromCodePoint(code)

  function kept(sent: string): { artSvg: string; warnings: string[] } {
    const judged = judgeSentArtwork(sent)
    if ('refusal' in judged) throw new Error(judged.refusal)
    return judged
  }
  const tagsOf = (artSvg: string): string[] => parseArtwork(artSvg).artwork!.elements.map((element) => element.tag)

  it('lays a word as a path at the place of its element in the drawing order, and says so first', () => {
    const { artSvg, warnings } = kept(picture(`${BODY}${word('Queue', 'x="100" y="60" font-size="20" text-anchor="middle" fill="#ffffff"')}<circle cx="20" cy="20" r="5" fill="#ff0000"/>`))
    expect(tagsOf(artSvg)).toEqual(['rect', 'path', 'circle'])
    expect(artSvg).toMatch(/^<svg [^<>]*>\n( {2}<(rect|path|circle) [^<>]*\/>\n)+<\/svg>\n$/)
    expect(artSvg).toContain('fill="#ffffff"')
    expect(artSvg).not.toContain('Queue')
    expect(warnings).toEqual(['"artSvg": 1 <text> element was laid as 1 path of the outlines of 5 letters in the app\'s monospace font; the words are not kept as text.'])
    // What is kept reads back as itself.
    expect(serializeArtwork(parseArtwork(artSvg).artwork!)).toBe(artSvg)
    expect(parseArtwork(artSvg).problems).toEqual([])
  })

  it('stands in the middle where the element says so: as far to the left of x as to the right', () => {
    const { artSvg } = kept(picture(`${BODY}${word('HIH', 'x="100" y="60" font-size="20" text-anchor="middle"')}`))
    const xs = Array.from(parseArtwork(artSvg).artwork!.elements[1].geometry.d.matchAll(/[MLQ ](-?[\d.]+) -?[\d.]+/g), (found) => Number(found[1]))
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(100, 1)
  })

  it('says what was done to the words before anything else of the picture, within the four that an answer spells out', () => {
    const { warnings } = kept(picture(`${BODY}<q0/><q1/><q2/><q3/><q4/>${word('ok')}${word('')}`))
    expect(warnings).toEqual([`"artSvg": ${laidSentence(1, 1, 2)}`, `"artSvg": ${LETTERS_SAY.empty}`, `"artSvg": ${ignored(0)}`, `"artSvg": ${ignored(1)}`])
  })

  it('says a sentence once with how often it holds, however many elements it is true of', () => {
    const { said, text } = wordsAsPaths(picture(`${BODY}${word('').repeat(3)}${'<text/>'.repeat(2)}${word('a')}${word('&#65;')}`))
    expect(said).toEqual([laidSentence(1, 1, 1), `${LETTERS_SAY.empty} (5 times)`, LETTERS_SAY.reference])
    expect(text).not.toContain('text')
    expect(wordsAsPaths(picture(BODY + '<text/>'.repeat(20_000))).said).toEqual([`${LETTERS_SAY.empty} (20000 times)`])
  })

  it('hands the attributes by their names in lower case, the tag in any case, and the words as they were written', () => {
    const lower = kept(picture(`${BODY}${word('a &amp; b')}`))
    const upper = kept(picture(`${BODY}<TEXT X="100" Y="60" Font-Size="20">a &amp; b</Text >`))
    expect(upper).toEqual(lower)
    expect(lower.warnings).toEqual([`"artSvg": ${laidSentence(1, 1, 5)}`])
  })

  describe('a word that says no raise', () => {
    const forty = 'the quick brown fox jumps over lazy dogs'
    const wide = (inside: string): string => kept(picture(inside, 'viewBox="0 0 400 100"')).artSvg
    const line = (says = ''): string => word(forty, `x="2" y="50" font-size="8"${says}`)
    const part = (says = ''): string => `<rect width="390" height="60" fill="#445566"${says}/>`
    /** The raise of every path of a kept picture: the letters of its words. */
    const raises = (inside: string): Array<number | null> =>
      parseArtwork(wide(inside)).artwork!.elements.filter((element) => element.tag === 'path').map((element) => element.raise)
    const three = (raise: number): number[] => [raise, raise, raise]

    it('stands one step above the highest part before it, all its paths alike, and never above the most of the format', () => {
      expect(raises(line())).toEqual(three(LETTERS_RAISE))
      expect(raises(BODY + line())).toEqual(three(LETTERS_RAISE))
      expect(raises(BODY + part(' data-raise="3"') + line())).toEqual(three(3 + LETTERS_RAISE))
      // Two parts that say no raise stand as high as their place: 1 and 2.
      expect(raises(BODY + part() + part() + line())).toEqual(three(2 + LETTERS_RAISE))
      expect(raises(BODY + part().repeat(12) + line())).toEqual(three(ART_LIMITS.raise))
      expect(raises(`${BODY}<g fill="#ffffff">${part(' data-raise="2"')}${line()}</g>`)).toEqual(three(2 + LETTERS_RAISE))
    })

    it('keeps the raise that the element says, whatever stands before it', () => {
      expect(raises(BODY + part(' data-raise="3"') + line(' data-raise="1"'))).toEqual(three(1))
    })

    it('stands on the parts of a picture and never on another word: the words of one plate are one height', () => {
      expect(raises(BODY + line() + line(' data-raise="4"') + line())).toEqual([...three(LETTERS_RAISE), ...three(4), ...three(LETTERS_RAISE)])
      expect(raises(BODY + line() + part(' data-raise="2"') + line())).toEqual([...three(LETTERS_RAISE), ...three(2 + LETTERS_RAISE)])
    })

    it('is one height in the relief with its forty letters late in a picture', () => {
      const { layers } = buildRelief(parseArtwork(wide(BODY + part() + part(' data-raise="2"') + line())).artwork!, { width: 400, depth: 100, height: 10 })
      const step = layers[1].top - layers[0].top
      expect(step).toBeGreaterThan(0)
      const word = 10 + (2 + LETTERS_RAISE) * step
      expect(layers.map((layer) => layer.top)).toEqual([10, 10 + step, 10 + 2 * step, word, word, word])
    })
  })

  it('holds the letters of a picture by the sum of its elements: 200 are laid, the element that would pass them is left out', () => {
    const forty = 'the quick brown fox jumps over lazy dogs'
    const line = (at: number): string => word(forty, `x="2" y="${10 + at * 10}" font-size="8"`)
    const { said } = wordsAsPaths(picture(BODY + [0, 1, 2, 3, 4, 5].map(line).join('') + word('a'), 'viewBox="0 0 400 100"'))
    expect(said).toEqual([laidSentence(5, 15, 200), `${LETTERS_SAY.picture} (2 times)`])
  })

  it('counts the paths of a word among the 60 elements of a picture: a word that would pass them is left out whole', () => {
    const forty = 'the quick brown fox jumps over lazy dogs'
    const rects = (count: number): string => '<rect width="5" height="5" fill="#112233"/>'.repeat(count)
    const line = word(forty, 'x="2" y="50" font-size="8"')
    const fits = kept(picture(rects(57) + line, 'viewBox="0 0 400 100"'))
    expect(tagsOf(fits.artSvg)).toHaveLength(ART_LIMITS.elements)
    expect(fits.warnings).toEqual([`"artSvg": ${laidSentence(1, 3, 40)}`])
    const past = kept(picture(rects(58) + line, 'viewBox="0 0 400 100"'))
    expect(tagsOf(past.artSvg)).toEqual(Array.from({ length: 58 }, () => 'rect'))
    expect(past.warnings).toEqual(['"artSvg": A <text> element was left out: with its paths the picture would have more than 60 elements.'])
  })

  it('leaves out a text that is not drawn: inside defs, a gradient, a mask and their kin, or with display none', () => {
    for (const around of ['defs', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'pattern', 'symbol', 'switch', 'foreignObject', 'title', 'desc']) {
      const { said, text } = wordsAsPaths(picture(`${BODY}<${around}>${word('hidden')}</${around}>${word('seen')}`))
      expect(said, around).toEqual([laidSentence(1, 1, 4), SENT_TEXT_SAYS.notDrawn])
      expect(text, around).not.toContain('text')
    }
    expect(wordsAsPaths(picture(`${BODY}${word('gone', 'x="10" y="50" display=" None "')}`)).said).toEqual([SENT_TEXT_SAYS.hidden])
  })

  it('lays a text inside a group that says something as if it stood alone, and says so', () => {
    expect(wordsAsPaths(picture(`${BODY}<g transform="translate(40 0)">${word('moved')}</g>${word('alone')}<g>${word('bare')}</g>`)).said).toEqual([laidSentence(3, 3, 14), SENT_TEXT_SAYS.group])
  })

  it('leaves out a text that is never closed and reads on behind its tag; a second one is not looked for to the end', () => {
    const { said, text } = wordsAsPaths(picture(`${BODY}${word('closed')}<text x="10" y="50">open<circle cx="20" cy="20" r="5" fill="#ff0000"/><text>again`))
    expect(said).toEqual([laidSentence(1, 1, 6), `${SENT_TEXT_SAYS.unclosed} (2 times)`])
    expect(tagsOf(kept(text).artSvg)).toEqual(['rect', 'path', 'circle'])
  })

  it('reads the picture as the parser will: a text inside a comment is none, and a comment between the words is not of them', () => {
    const open = mark(0x3c)
    const { said } = wordsAsPaths(picture(`${BODY}${open}!-- ${word('not this')} --${mark(0x3e)}${word(`a${open}!-- between --${mark(0x3e)}b`)}`))
    expect(said).toEqual([laidSentence(1, 1, 2)])
  })

  it('lays nothing in a picture that the parser will not take, and leaves a picture without a text as it was sent', () => {
    const noBox = `<svg>${word('word')}</svg>`
    expect(wordsAsPaths(noBox)).toEqual({ text: noBox, said: [] })
    expect(refusalOf(noBox)).toBe(`"artSvg" cannot be used as artwork: The <svg> element has no usable viewBox.${ENDS}`)
    const plain = picture(`${BODY}<!-- a comment --><q0/>`)
    expect(wordsAsPaths(plain)).toEqual({ text: plain, said: [] })
    const long = picture(word('word') + ' '.repeat(ART_LIMITS.text))
    expect(wordsAsPaths(long)).toEqual({ text: long, said: [] })
  })

  it('refuses a picture of nothing but words that were left out, and says of the words first', () => {
    expect(refusalOf(picture(word('')))).toBe(`"artSvg" cannot be used as artwork: ${LETTERS_SAY.empty} ${NOTHING}${ENDS}`)
  })

  it('takes a picture of words alone: the first of its paths takes the colour of the shape', () => {
    const { artSvg, warnings } = kept(picture(word('Hi')))
    expect(warnings).toEqual([`"artSvg": ${laidSentence(1, 1, 2)}`])
    expect(parseArtwork(artSvg).artwork!.elements.map((element) => element.role)).toEqual(['body'])
  })

  it('refuses a picture that is too long once its words are paths, with the count', () => {
    const heavy = (at: number): string => word('%'.repeat(40), `x="1000.55" y="${1100.55 + at * 100}" font-size="16"`)
    const filler = `<path d="M0 0${'L1 1'.repeat(4_900)}"/>`.repeat(3)
    const sent = picture(filler + [0, 1, 2, 3, 4].map(heavy).join(''), 'viewBox="0 0 2000 2000"')
    expect(sent.length).toBeLessThan(ART_LIMITS.text)
    const written = wordsAsPaths(sent).text.length
    expect(written).toBeGreaterThan(ART_LIMITS.text)
    expect(refusalOf(sent)).toBe(`"artSvg" is too long once the words of its <text> elements are paths (${written} characters; the limit is 300000): a letter is about 300 characters of path, and a picture takes 200 letters at the most.`)
  })

  it('keeps nothing of words that are markup once their entities are read, nor of what stands beside them', () => {
    const [open, close, quote] = [mark(0x3c), mark(0x3e), mark(0x22)]
    const hostile = `&lt;script&gt;x()&lt;/script&gt;`
    const beside = `x="10" y="50" font-size="8" onload=${quote}x()${quote} style=${quote}fill:url(a)${quote} href=${quote}javascript:x${quote}`
    const { artSvg, warnings } = kept(picture(`${BODY}${word(hostile, beside)}${word(`a${open}tspan${close}b${open}/tspan${close}`)}`))
    expect(artSvg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 200 100">\n( {2}<(rect|path) [^<>]*\/>\n)+<\/svg>\n$/)
    for (const word of ['script', 'onload', 'style', 'href', 'javascript', 'tspan', 'text']) expect(artSvg).not.toContain(word)
    expect(warnings).toEqual([`"artSvg": ${laidSentence(1, 2, 20)}`, `"artSvg": ${LETTERS_SAY.unread}`, `"artSvg": ${LETTERS_SAY.child}`])
  })

  it('the example of docs/api.md is taken as the page says: one path for its word, said first', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8')
    const example = page.split('\n').filter((line) => line.startsWith('{ "op": "addShape"') && line.includes('<text'))
    expect(example).toHaveLength(1)
    const sent = (JSON.parse(example[0]) as { artSvg: string }).artSvg
    const { artSvg, warnings } = kept(sent)
    expect(tagsOf(artSvg)).toEqual(['rect', 'path'])
    expect(warnings).toEqual([`"artSvg": ${laidSentence(1, 1, 5)}`])
  })

  it('the drawing keeps the paths: addShape and updateShape lay them, and the saved drawing opens with the same text', () => {
    const sent = picture(`${BODY}${word('Queue')}`)
    const { doc } = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'X', artSvg: sent }])
    expect(doc.nodes.X.artSvg).toBe(kept(sent).artSvg)
    const opened = parseDocument(serializeDocument(doc))
    expect(opened.doc.nodes.X.artSvg).toBe(doc.nodes.X.artSvg)
    const turned = applyOps(doc, [{ op: 'updateShape', shape: 'X', artSvg: picture(`${BODY}${word('Topic')}`) }]).doc
    expect(turned.nodes.X.artSvg).toBe(kept(picture(`${BODY}${word('Topic')}`)).artSvg)
    expect(turned.nodes.X.artSvg).not.toBe(doc.nodes.X.artSvg)
  })

  it('looks for the end of a text once where none follows: a thousand elements that are never closed ask once', () => {
    const real = RegExp.prototype.exec
    let asked = 0
    RegExp.prototype.exec = function (this: RegExp, text: string): RegExpExecArray | null {
      if (this.source.includes('text')) asked += 1
      return real.call(this, text)
    }
    try {
      expect(wordsAsPaths(picture(BODY + '<text x="1">'.repeat(1_000))).said).toEqual([`${SENT_TEXT_SAYS.unclosed} (1000 times)`])
    } finally {
      RegExp.prototype.exec = real
    }
    expect(asked).toBe(1)
  })

  it.each([
    ['texts that are never closed', '<text x="1">'],
    ['empty texts', '<text></text>'],
    ['brackets that open no tag', mark(0x3c)],
    ['closing tags of no text', '</text'],
  ])('walks the tags of a picture once, from left to right: %s to the limit of a picture', (_what, piece) => {
    const sent = picture(BODY + piece.repeat(Math.floor((ART_LIMITS.text - 200) / piece.length)))
    expect(sent.length).toBeLessThanOrEqual(ART_LIMITS.text)
    expect(unitsLookedAt(() => void wordsAsPaths(sent))).toBeLessThan(2 * ART_LIMITS.text)
  })
})

describe('a sent picture whose comments or instructions nest', () => {
  const rect = 'ct width="5" height="5" fill="#112233"/>'
  const word = '<text x="5" y="50" font-size="8">word</text>'
  /** A part that only a second taking-out of asides shows: the parser reads none in the picture as it was sent. */
  const nesting = {
    comments: `<re<!-<!---->- -->${rect}`,
    instructions: `<re<<??>? ?>${rect}`,
    'the document type': `<re<!doc<!doctype >type >${rect}`,
  }

  it.each(Object.entries(nesting))('goes on as it was sent where %s nest: no word is said laid whose path may not be kept', (_what, hidden) => {
    const sent = `<svg viewBox="0 0 100 100"><rect width="9" height="9" fill="#445566"/>${hidden.repeat(ART_LIMITS.elements)}${word}</svg>`
    expect(wordsAsPaths(sent)).toEqual({ text: sent, said: [] })
    const judged = judgeSentArtwork(sent)
    if ('refusal' in judged) throw new Error(judged.refusal)
    // As without the word: the one part that the parser reads in the picture as it was sent.
    expect(parseArtwork(judged.artSvg).artwork?.elements).toHaveLength(1)
    expect(judged.warnings.join(' ')).not.toMatch(/(was|were) laid as/)
    expect(judged.warnings).toContain('"artSvg": <text> is not part of the artwork format and was ignored: artwork keeps a word as paths of its letters. A picture sent as "artSvg" with addShape or updateShape has the words of its <text> elements laid out as such paths.')
  })

  it('still lays the words of a picture whose comments do not nest', () => {
    const { text, said } = wordsAsPaths(`<svg viewBox="0 0 100 100"><!-- a note --><?a note?>${word}</svg>`)
    expect(text).toContain('<path')
    expect(said).toEqual([laidSentence(1, 1, 4)])
  })
})

describe('a value sent as a picture that is no text', () => {
  it.each([[undefined], [null], [5], [{}], [[]]])('is refused in the words of the parser, and nothing is thrown: %j', (value) => {
    const judged = judgeSentArtwork(value as unknown as string)
    expect(judged).toEqual({ refusal: expect.stringContaining('"artSvg" cannot be used as artwork: ') })
  })
})

describe('the texts of a sent picture that were left out for more reasons than an answer spells out', () => {
  const text = (inside: string, attributes = ''): string => `<text x="5" y="50" font-size="8"${attributes}>${inside}</text>`
  const long = text('w'.repeat(41))
  /** Six texts left out, the fifth reason twice. */
  const leftOut = ['<text x="500" y="50" font-size="8">word</text>', text('<tspan>word</tspan>'), text('&#119;ord'), text('word', ' fill="red"'), long, long]
  const warned = (inside: string): string[] => {
    const judged = judgeSentArtwork(`<svg viewBox="0 0 100 100"><rect width="9" height="9" fill="#445566"/>${inside}</svg>`)
    if ('refusal' in judged) throw new Error(judged.refusal)
    return judged.warnings
  }

  it('are counted in a last warning, each element once', () => {
    expect(warned(leftOut.join(''))).toEqual([LETTERS_SAY.frame, LETTERS_SAY.child, LETTERS_SAY.reference, LETTERS_SAY.fill, moreLeftOut(2)].map((sentence) => `"artSvg": ${sentence}`))
    expect(moreLeftOut(2)).toBe('2 more <text> elements were left out for reasons that are not listed.')
    expect(moreLeftOut(1)).toBe('1 more <text> element was left out for reasons that are not listed.')
  })

  it('are counted behind the sentence of what was laid, and a sentence about a text that was laid is not counted', () => {
    const laid = text('word', ' font-family="serif"')
    expect(warned(`${laid}${leftOut.join('')}`)).toEqual(
      [laidSentence(1, 1, 4), LETTERS_SAY.unread, LETTERS_SAY.frame, LETTERS_SAY.child, moreLeftOut(4)].map((sentence) => `"artSvg": ${sentence}`),
    )
  })

  it('are not counted where every reason is spelled out', () => {
    expect(warned(leftOut.slice(0, 4).join(''))).toHaveLength(4)
    expect(warned(leftOut.slice(0, 4).join('')).join(' ')).not.toContain('not listed')
  })
})
