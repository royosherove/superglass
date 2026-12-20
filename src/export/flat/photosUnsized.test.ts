// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hearingWhatIsLeftOut } from '../../art/drawn'
import { standInImages } from '../../art/testing/browserImages'
import { drawingWith } from '../../art/testing/drawingWith'
import { avifOf, photoAddress, UNSIZED_BOXES } from '../../art/testing/madePhotos'
import { picturesToLoad } from '../glb'
import { renderSvg } from '../svg'
import { deckPicture } from './pictures'

/** What an export writes and loads of a file of boxes whose first bytes say no size: nothing, and it says how many it left out. */

const HONEST = photoAddress(avifOf(640, 480), 'image/avif')
const SIXTEEN = photoAddress(avifOf(16_384, 16_384), 'image/avif')
const LEFT_OUT = "3 pictures of the drawing are left out of this file: each picture's size cannot be read. Save each again in a picture program."

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('an export of image shapes whose files of boxes say no size', () => {
  const drawing = drawingWith(...UNSIZED_BOXES, HONEST, SIXTEEN)

  it('writes none of the three into the flat text, the one that says its size by its address, and says the three', async () => {
    const { made, leftOut } = await hearingWhatIsLeftOut(async () => renderSvg(drawing).svg)
    for (const address of UNSIZED_BOXES) expect(made).not.toContain(address)
    expect(made).toContain(HONEST)
    expect(made).not.toContain(SIXTEEN)
    expect(made.match(/<image/g)).toHaveLength(1)
    expect(leftOut).toBe(LEFT_OUT)
  })

  it('asks a browser to load none of the three for a 3D model, and says the three', async () => {
    const { made, leftOut } = await hearingWhatIsLeftOut(async () => [...picturesToLoad(drawing)])
    expect(made).toEqual([HONEST])
    expect(leftOut).toBe(LEFT_OUT)
  })

  it('makes no image of one for a deck: nothing is handed to a browser', async () => {
    for (const address of UNSIZED_BOXES) expect(await deckPicture(address)).toBeNull()
    expect(handed).toEqual([])
  })
})
