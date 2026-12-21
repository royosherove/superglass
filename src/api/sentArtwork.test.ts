import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { ART_LIMITS, parseArtwork, serializeArtwork } from '../art/parse'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { judgeSentArtwork } from './sentArtwork'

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
  const ONE_COLOUR = '"artSvg": a gradient is kept and drawn in its middle colour.'

  it('keeps a gradient along a line in the units of the picture, and warns once that it is drawn in one colour', () => {
    const judged = judgeSentArtwork(KEPT)
    expect(judged).toEqual({ artSvg: expect.stringContaining('fill="url(#g1)"'), warnings: [ONE_COLOUR] })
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
