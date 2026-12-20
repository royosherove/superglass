import { describe, expect, it } from 'vitest'
import { drawnHere, hearingWhatADocumentLeavesOut, hearingWhatAPreviewLeavesOut } from './drawn'
import { brokenAddress, brokenBeforeHanded } from './imageText'
import { avifOf, photoAddress, UNSIZED_BOXES } from './testing/madePhotos'

/** What the drawers beside the stage are handed of a file of boxes whose first bytes say no size: nothing, and they hear why. */

const HONEST = photoAddress(avifOf(640, 480), 'image/avif')

describe('a file of boxes that says no size, where a drawer beside the stage asks for it', () => {
  it('is handed to none, and told as a picture whose size cannot be read: each of three such files', () => {
    for (const address of UNSIZED_BOXES) {
      expect([brokenAddress(address), brokenBeforeHanded(address)]).toEqual([null, 'no-size'])
      const told: [string, boolean][] = []
      expect(drawnHere(address, (why, picture) => told.push([why, picture === address]))).toBeUndefined()
      expect(told).toEqual([['no-size', true]])
    }
  })

  it('is handed on where its first bytes say its size, and nothing is told', () => {
    const told: string[] = []
    expect(drawnHere(HONEST, (why) => told.push(why))).toBe(HONEST)
    expect(told).toEqual([])
  })

  it('is counted in what a file and a preview say of the pictures that they leave out', async () => {
    const one = await hearingWhatADocumentLeavesOut(async (hear) => drawnHere(UNSIZED_BOXES[0], hear))
    expect(one.leftOut).toBe('A picture of the drawing is left out of this file: its size cannot be read. Save it again in a picture program.')
    const three = await hearingWhatAPreviewLeavesOut(async (hear) => UNSIZED_BOXES.forEach((address) => drawnHere(address, hear)))
    expect(three.leftOut).toBe("3 pictures of the drawing are left out of this preview: each picture's size cannot be read. Save each again in a picture program.")
  })
})
