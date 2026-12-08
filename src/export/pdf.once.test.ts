// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { PNG_ADDRESS, svgAddress } from '../art/testing/madePictures'
import { NOT_WRITTEN_FORMS } from '../art/testing/notWrittenForms'
import { createLayer, createNode } from '../model/defaults'
import { buildPdf, CONVERTERS_PATTERN } from './pdf'

/*
 * What one making of a PDF asks the converter's pattern where the kept answers do not hold every address of the
 * drawing. The table of kept answers has a bound of characters, and the photos of a drawing may pass it together:
 * here it holds one of the row's two photos at a time, so an answer that the making does not keep itself is
 * reckoned again. The asking is megabytes of reading on a real drawing: it is held by its count, not by a clock.
 */
vi.mock('../art/keptByAddress', async (original) => {
  const real = await original<typeof import('../art/keptByAddress')>()
  return { keptByAddress: <Answer>(reckon: (address: string) => Answer) => real.keptByAddress(reckon, PNG_ADDRESS.length + 10) }
})

/** The made photo with one byte of its own behind its end: another address, as long as the first. */
const photoMarked = (mark: number): string => `data:image/png;base64,${Buffer.concat([Buffer.from(PNG_ADDRESS.slice(PNG_ADDRESS.indexOf(',') + 1), 'base64'), Buffer.from([mark])]).toString('base64')}`
const OTHER_PHOTO = photoMarked(7)

describe('one making of a PDF, of a drawing whose addresses are longer together than the kept answers hold', () => {
  it('asks the converter’s pattern once for an address, however many pages show it: the making keeps what the pattern read where it gathered its pictures', async () => {
    const photos = [PNG_ADDRESS, OTHER_PHOTO]
    const doc = drawingWith(...photos)
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    photos.forEach((imageSrc, at) => {
      const above = createNode({ id: `above-${at}`, layerId: 'upper', kind: 'image', label: 'Mark', imageSrc, x: at * 200, z: 0, size: { width: 120, depth: 80, height: 4 } })
      doc.nodes[above.id] = above
    })
    const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
    const pages = vi.spyOn(DOMParser.prototype, 'parseFromString')
    await buildPdf(doc)
    const askedOf = photos.map((photo) => asks.mock.calls.filter(([address]) => address === photo).length)
    const pagesThatShowBoth = pages.mock.calls.filter(([text]) => photos.every((photo) => text.includes(photo))).length
    vi.restoreAllMocks()

    expect(pagesThatShowBoth).toBeGreaterThan(2)
    expect(askedOf).toEqual([1, 1])
  })

  it('keeps no made text among the kept answers: after a making that asks the pattern of the plainest address as long as a picture for which the flat drawing writes no image, a photo whose answer was kept before is answered without an ask', async () => {
    const photo = photoMarked(11)
    const [, notWritten] = NOT_WRITTEN_FORMS[2]
    const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
    const askedOf = (text: string): number => asks.mock.calls.filter(([asked]) => asked === text).length
    await buildPdf(drawingWith(photo))
    const first = askedOf(photo)
    await buildPdf(drawingWith(photo, notWritten))
    await buildPdf(drawingWith(photo))
    const [inAll, madeTexts] = [askedOf(photo), askedOf(`data:,${'A'.repeat(notWritten.length)}`)]
    vi.restoreAllMocks()

    expect(first).toBe(1)
    expect(madeTexts).toBe(1)
    expect(inAll).toBe(1)
  })

  it('ends its set with the making: a second making asks the pattern of a photo that the first alone gathered, where its converter meets that photo inside a picture’s text', async () => {
    const [photo, other] = [photoMarked(21), photoMarked(22)]
    const inside = svgAddress(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="40" viewBox="0 0 40 40"><image href="${photo}" width="4" height="4"/></svg>`)
    const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
    const askedOfThePhoto = (): number => asks.mock.calls.filter(([asked]) => asked === photo).length
    // The first making gathers the photo and then another: the kept answers hold the other alone.
    await buildPdf(drawingWith(photo, other))
    const first = askedOfThePhoto()
    // The second making shows the photo inside an SVG picture alone: it gathered no such photo itself.
    await buildPdf(drawingWith(inside))
    const inAll = askedOfThePhoto()
    vi.restoreAllMocks()

    expect(first).toBe(1)
    expect(inAll).toBe(2)
  })
})
