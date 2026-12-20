import { describe, expect, it } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HUGE_PHOTO, LARGE_PHOTO } from '../art/testing/madePhotos'
import { forExport } from './pack'

const read = async () => null

/** What an export says of a photo that it leaves out because a browser would decode more pixels than a page draws. */
describe('forExport: a photo that is not drawn', () => {
  it('says the photo with what to do about it', async () => {
    expect((await forExport(drawingWith(HUGE_PHOTO, LARGE_PHOTO), 'svg', read)).notDrawn).toBe(
      '1 picture of the drawing is not drawn: it may unpack to more than 120 million pixels. Replace it with a smaller copy.',
    )
  })

  it('keeps the photo in a file that holds the drawing itself, to the byte', async () => {
    const { doc, notDrawn } = await forExport(drawingWith(HUGE_PHOTO), 'json', read)
    expect(Object.values(doc.nodes).map((node) => node.imageSrc)).toEqual([HUGE_PHOTO])
    expect(notDrawn).toBe('')
  })
})
