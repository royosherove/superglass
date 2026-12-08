import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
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
