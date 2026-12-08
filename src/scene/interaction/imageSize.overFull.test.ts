// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { standInImages } from '../../art/testing/browserImages'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../../art/testing/madePictures'
import { drawApart } from '../../art/drawn'
import { givenUpByARoom, standInRooms } from '../../art/testing/standInRoom'
import { loadImageFootprint } from './imageSize'

/** The measure of a picture that is armed on the place tool: an SVG picture that breaks a bound of the count is not handed to the browser. */

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the footprint of an armed picture', () => {
  it.each(Object.entries(OVER_FULL))('is not read of an SVG picture that breaks the bound "%s"', async (_, text) => {
    expect(await loadImageFootprint(svgAddress(text))).toBeNull()
    expect(handed).toEqual([])
  })

  it('is read of a PNG as before', async () => {
    expect(await loadImageFootprint(PNG_ADDRESS)).toEqual({ width: 240, depth: 120 })
    expect(handed).toEqual([PNG_ADDRESS])
  })

  it('is read of an honest SVG picture by the one place that draws one: in a page without a room, by one image of its address', async () => {
    expect(await loadImageFootprint(svgAddress(HONEST))).toEqual({ width: 240, depth: 120 })
    expect(handed).toEqual([svgAddress(HONEST)])
  })

  it('is read of an honest SVG picture by a room, where one stands apart: the size that the room says is the one that comes, and the page makes no image', async () => {
    const stoodIn = standInRooms()
    drawApart(stoodIn.lay, stoodIn.hold)
    const asked = loadImageFootprint(svgAddress(`${HONEST}<!-- measured by a room -->`))
    // The room says a square, which no stand-in image of the page says: the page's own image would be 300 by 150.
    await stoodIn.answers(await stoodIn.standsApart(1), { width: 50, height: 50 })
    expect(await stoodIn.ended(asked)).toEqual({ width: 240, depth: 240 })
    expect(handed).toEqual([])
  })

  it('is not read of an SVG picture that a room of this page gave up: no image is made of its address', async () => {
    const slow = svgAddress(`${HONEST}<!-- slow -->`)
    await givenUpByARoom(slow)
    expect(await loadImageFootprint(slow)).toBeNull()
    expect(handed).toEqual([])
  })
})
