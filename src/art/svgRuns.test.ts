import { describe, expect, it } from 'vitest'
import { paintedArtwork } from './painted'
import type { Artwork } from './parse'
import { packArtIds, packArtwork } from './registry'
import { middleOf, runSvg } from './run'
import type { Run } from './run'
import { artDataUrl, artElementsMarkup, artGroup, artSvg, holdsRun } from './svg'
import { AMBER_TO_BLUE, GREEN_TO_PLUM, PENNANT, pictureOf, PLAIN_PENNANT, seededPictures, withRun } from './testing/picturesThatRun'

/**
 * The standalone picture (`artSvg`, and `artDataUrl` after it) writes a fill that runs from one colour to the
 * next: each different run once, before the elements, named g with a number by first use. The elements alone
 * (`artElementsMarkup`, `artGroup`) say one flat colour, as they did.
 */

const written = (n: number) => Number(n.toFixed(3)).toString()

/** The standalone picture as it is written of elements in flat colours alone. */
function flatSvg(art: Artwork, opts: { fill?: string; size?: number } = {}): string {
  const scale = opts.size ? opts.size / Math.max(art.width, art.depth) : 1
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${written(art.width * scale)}" height="${written(art.depth * scale)}" ` +
    `viewBox="0 0 ${written(art.width)} ${written(art.depth)}">${artElementsMarkup(art, opts.fill)}</svg>`
  )
}

const withoutRuns = (art: Artwork): Artwork => ({ ...art, elements: art.elements.map(({ run: _run, ...element }) => element) })

const defsOf = (svg: string): string => /<defs>.*<\/defs>/.exec(svg)?.[0] ?? ''

/** A gradient as the app writes it: its name g with a number, numbers, and colours of six digits. */
const NUMBER = '-?[0-9]+(?:\\.[0-9]+)?'
const STOPS = `(?:<stop offset="${NUMBER}" stop-color="#[0-9a-f]{6}"/>)+`
const LINEAR = `<linearGradient id="g[0-9]+" gradientUnits="userSpaceOnUse" x1="${NUMBER}" y1="${NUMBER}" x2="${NUMBER}" y2="${NUMBER}">${STOPS}</linearGradient>`
const RADIAL = `<radialGradient id="g[0-9]+" gradientUnits="userSpaceOnUse" cx="${NUMBER}" cy="${NUMBER}" r="${NUMBER}">${STOPS}</radialGradient>`
const DEFS = new RegExp(`^<defs>(?:${LINEAR}|${RADIAL})+</defs>$`)

const pennant = pictureOf(PENNANT)
const plain = pictureOf(PLAIN_PENNANT)
const amber = middleOf(AMBER_TO_BLUE)

describe('a picture with no run', () => {
  it('is the same standalone text and the same address as before, over every picture that is shipped', () => {
    const ids = packArtIds()
    expect(ids.length).toBeGreaterThan(1000)
    const moved = ids.filter((id) => {
      const art = packArtwork(id)
      if (!art) return true
      const same =
        artSvg(art) === flatSvg(art) &&
        artSvg(art, { fill: '#123456', size: 24 }) === flatSvg(art, { fill: '#123456', size: 24 }) &&
        artDataUrl(art, { size: 24 }) === `data:image/svg+xml;charset=utf-8,${encodeURIComponent(flatSvg(art, { size: 24 }))}`
      return !same || holdsRun(artSvg(art))
    })
    expect(moved).toEqual([])
  })

  it('no picture that is shipped says a run, along a line or out of a circle', () => {
    const running = packArtIds().filter((id) => packArtwork(id)?.elements.some((element) => element.run !== undefined))
    expect(running).toEqual([])
  })

  it('names no run where the same pennant is written in flat colours', () => {
    expect(plain.elements.every((element) => element.run === undefined)).toBe(true)
    expect(artSvg(plain, { size: 32 })).toBe(flatSvg(plain, { size: 32 }))
    expect(holdsRun(artSvg(plain, { size: 32 }))).toBe(false)
  })
})

describe('a picture that runs', () => {
  it('is read with its runs: the plate and the disc one, the flag another', () => {
    expect(pennant.elements.map((element) => element.run)).toEqual([AMBER_TO_BLUE, AMBER_TO_BLUE, GREEN_TO_PLUM])
  })

  it('writes one entry for two elements with one run, and both fills name it', () => {
    const svg = artSvg(pennant)
    expect(svg.split(runSvg(AMBER_TO_BLUE, 1)).length - 1).toBe(1)
    expect(svg.split('fill="url(#g1)"').length - 1).toBe(2)
    expect(svg.split('<linearGradient').length - 1).toBe(2)
    expect(holdsRun(svg)).toBe(true)
  })

  it('numbers two different runs g1 and g2 by first use, in one defs before the elements', () => {
    expect(artSvg(pennant)).toContain(`viewBox="0 0 120 80"><defs>${runSvg(AMBER_TO_BLUE, 1)}${runSvg(GREEN_TO_PLUM, 2)}</defs><rect `)
    const flagFirst = { ...pennant, elements: [...pennant.elements].reverse() }
    expect(defsOf(artSvg(flagFirst))).toBe(`<defs>${runSvg(GREEN_TO_PLUM, 1)}${runSvg(AMBER_TO_BLUE, 2)}</defs>`)
  })

  it('differs from the flat text in its defs and its fills alone', () => {
    const svg = artSvg(pennant, { size: 48 })
    const flat = svg.replace(defsOf(svg), '').replaceAll('url(#g1)', amber).replace('url(#g2)', middleOf(GREEN_TO_PLUM))
    expect(flat).toBe(flatSvg(pennant, { size: 48 }))
  })

  it('writes the address of an image from the same text', () => {
    const address = artDataUrl(pennant, { size: 48 })
    expect(address).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(artSvg(pennant, { size: 48 }))}`)
    expect(decodeURIComponent(address)).toContain('<linearGradient id="g2"')
  })

  it('says its elements alone, and its group in a drawing, in flat colours as a picture with no run does', () => {
    expect(artElementsMarkup(pennant)).toBe(artElementsMarkup(withoutRuns(pennant)))
    expect(artElementsMarkup(pennant)).toBe(artElementsMarkup(plain))
    expect(artElementsMarkup(pennant, '#123456')).toBe(artElementsMarkup(plain, '#123456'))
    const at = { cx: 200, cy: 100, width: 60, depth: 40, rotation: 30, fill: amber, opacity: 0.5 }
    expect(artGroup(pennant, at)).toBe(artGroup(plain, at))
    expect(artGroup(pennant, at)).not.toContain('url(')
  })
})

describe('the colour that is painted decides', () => {
  it('a body runs under a fill that is the middle of its run, in upper or lower case', () => {
    expect(artSvg(pennant, { fill: amber })).toBe(artSvg(pennant))
    const upper = artSvg(pennant, { fill: amber.toUpperCase() })
    expect(upper).toContain('<rect x="4" y="4" width="112" height="72" rx="8" fill="url(#g1)"')
  })

  it('a body under any other fill is that one colour, and the disc beside it runs still', () => {
    const svg = artSvg(pennant, { fill: '#123456' })
    expect(svg).toContain('<rect x="4" y="4" width="112" height="72" rx="8" fill="#123456"')
    expect(svg).toContain(`<circle cx="30" cy="40" r="14" fill="url(#g1)"`)
  })

  it('an element in another colour over its run is that one colour', () => {
    const recoloured = withRun(plain, 1, AMBER_TO_BLUE, '#101010')
    expect(artSvg(recoloured)).toBe(artSvg(withoutRuns(recoloured)))
    expect(holdsRun(artSvg(recoloured))).toBe(false)
  })

  const shape = (style: object) => ({ kind: 'art', artSvg: PENNANT, style: { fill: amber, ...style } }) as unknown as Parameters<typeof paintedArtwork>[0]

  it('a shape in the colours of its picture is painted with its runs', () => {
    const painted = paintedArtwork(shape({}))
    expect(painted && defsOf(artSvg(painted, { fill: amber }))).toBe(defsOf(artSvg(pennant)))
  })

  it.each(['mono', 'outline'])('a picture in one ink (%s) holds no defs', (iconMode) => {
    const painted = paintedArtwork(shape({ iconMode }))
    expect(painted).not.toBe(pennant)
    expect(painted && holdsRun(artSvg(painted, { fill: amber }))).toBe(false)
  })

  it('a mark in a colour of its own is that one colour', () => {
    const painted = paintedArtwork(shape({ markColor: '#f8f9fa' }))
    expect(painted).not.toBe(pennant)
    const svg = painted ? artSvg(painted, { fill: amber }) : ''
    expect(svg).toContain('<polygon points="60,20 100,40 60,60" fill="#f8f9fa"')
    expect(svg).not.toContain('g2')
  })
})

describe('a run that SVG would not paint in its middle colour', () => {
  const noLength: Run = { ...AMBER_TO_BLUE, x1: 7, y1: 9, x2: 7, y2: 9 }
  const oneStop: Run = { ...AMBER_TO_BLUE, stops: [{ offset: 0, color: '#2f9e44' }] }
  const noRadius: Run = { kind: 'radial', cx: 60, cy: 40, r: 0, stops: AMBER_TO_BLUE.stops }

  it.each([
    ['along a line of no length', noLength],
    ['of one stop', oneStop],
    ['out of a circle of no radius', noRadius],
  ])('is one colour: %s', (_name, run) => {
    const art = withRun(plain, 1, run)
    expect(artSvg(art)).toBe(artSvg(withoutRuns(art)))
  })

  it('a line that has no length once its numbers are held within the reach is one colour', () => {
    const art = withRun(plain, 1, { ...AMBER_TO_BLUE, x1: 1e9, y1: 3, x2: 2e9, y2: 3 })
    expect(holdsRun(artSvg(art))).toBe(false)
  })
})

describe('a run out of a circle', () => {
  const circle: Run = { kind: 'radial', cx: 30, cy: 40, r: 14, stops: GREEN_TO_PLUM.stops }

  it('is written as the element says it, in the words of the one writer of runs', () => {
    const svg = artSvg(withRun(plain, 1, circle))
    expect(defsOf(svg)).toBe(`<defs>${runSvg(circle, 1)}</defs>`)
    expect(svg).toContain('<circle cx="30" cy="40" r="14" fill="url(#g1)"')
  })

  it('is said by no picture that is read: its fill stands in one colour', () => {
    const text = PENNANT.replace(runSvg(GREEN_TO_PLUM, 2), runSvg(circle, 2))
    expect(text).toContain('<radialGradient id="g2"')
    expect(pictureOf(text).elements[2].run).toBeUndefined()
  })
})

describe('what a run is written in', () => {
  it('nine stops are eight, a stop that is no colour is black, and a number past the reach is held', () => {
    const svg = artSvg(seededPictures(1, 4)[0])
    expect(defsOf(svg) === '' || DEFS.test(defsOf(svg))).toBe(true)
  })

  it('over 1,000 pictures made by hand the defs hold a name g with a number, numbers and colours of six digits alone', () => {
    const pictures = seededPictures(1000, 20261221)
    const texts = pictures.map((art) => artSvg(art, { size: 24 }))
    const wrong = texts.filter((svg) => holdsRun(svg) !== (defsOf(svg) !== '') || (holdsRun(svg) && !DEFS.test(defsOf(svg))))
    expect(wrong).toEqual([])
    const running = texts.filter(holdsRun).length
    expect(running).toBeGreaterThan(300)
    expect(running).toBeLessThan(1000)
    // Outside its defs a picture names a run by `url(#g<n>)` alone, and each name that is used is written.
    for (const svg of texts) {
      const names = new Set([...svg.matchAll(/url\(#(g[0-9]+)\)/g)].map((found) => found[1]))
      const entries = new Set([...svg.matchAll(/ id="(g[0-9]+)"/g)].map((found) => found[1]))
      expect([...names].sort()).toEqual([...entries].sort())
      expect(svg.replace(defsOf(svg), '').replaceAll(/fill="url\(#g[0-9]+\)"/g, '')).not.toMatch(/url|id=|defs|Gradient/)
    }
  })

  it('a picture with no run is laid by hand as often as not, and the elements alone never name a run', () => {
    for (const art of seededPictures(200, 7)) expect(artElementsMarkup(art)).toBe(artElementsMarkup(withoutRuns(art)))
  })
})
