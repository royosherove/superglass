import { describe, expect, it } from 'vitest'
import { hearingWhatIsLeftOut, tellNobody } from '../art/drawn'
import type { Hears } from '../art/drawn'
import { drawingWith } from '../art/testing/drawingWith'
import { anExportUnderWay } from '../art/testing/exportUnderWay'
import { PNG_ADDRESS } from '../art/testing/madePictures'
import { NOT_WRITTEN, NOT_WRITTEN_FORMS } from '../art/testing/notWrittenForms'
import { isEmbeddedImage } from '../model/validate'
import { buildFlatDiagram } from './flat/build'
import { shownPicture } from './flat/solid'
import { renderFlatSvg, renderSvg } from './svg'

/**
 * The picture of an image shape for which the flat drawing writes no image: an address that the count takes, so
 * the stage shows the picture, out of which the count reads no picture to write anew, and that the writer of an
 * attribute would change. The text holds no image for it, and whoever makes the text is told: an SVG file says it
 * once it is made. No door of the app brings such an address: a row holds that the model's door refuses each.
 */

/** The flat drawing's text of a drawing of these pictures, as the SVG file's export asks for it, and what that file says of what it leaves out. */
async function fileOf(...addresses: string[]): Promise<{ images: number; says: string }> {
  const { made, leftOut } = await hearingWhatIsLeftOut(async () => renderSvg(drawingWith(...addresses)))
  return { images: made.svg.split('<image').length - 1, says: leftOut }
}

describe.each(NOT_WRITTEN_FORMS)('an SVG file of a drawing with %s', (_, address) => {
  it('is a picture that the stage shows and for which the flat drawing writes no image', () => {
    expect(buildFlatDiagram(drawingWith(address), { tell: tellNobody }).layers[0].shapes[0].image?.href).toBe(address)
    expect(shownPicture(address, null)).toBeNull()
  })

  it('holds the photo beside it and no image of that picture, and says once that the picture is left out, though two shapes show it', async () => {
    expect(await fileOf(PNG_ADDRESS, address, address)).toEqual({ images: 1, says: NOT_WRITTEN.file })
  })

  it('comes by no file of a drawing: the model’s door refuses the address', () => {
    expect(isEmbeddedImage(address)).toBe(false)
  })
})

describe('the flat drawing’s text, of pictures for which it writes no image', () => {
  const [[, one], [, other]] = NOT_WRITTEN_FORMS.slice(-2)

  it('says how many are left out where there are several', async () => {
    expect(await fileOf(one, other)).toEqual({
      images: 0,
      says: '2 pictures of the drawing are left out of this file: they cannot be written as they are stored. Replace each with a PNG or a JPEG of it.',
    })
  })

  it('says nothing of a photo that it writes, as before', async () => {
    expect(await fileOf(PNG_ADDRESS)).toEqual({ images: 1, says: '' })
  })

  it('tells the hearer that its maker names, and nobody else: an export that is made meanwhile hears nothing', async () => {
    const file = anExportUnderWay()
    const told: string[] = []
    const tell: Hears = (why, picture) => told.push(`${why}: ${picture}`)
    renderSvg(drawingWith(one), { tell })
    expect(told).toEqual([`not-written: ${one}`])
    expect(await file.made()).toBe('')
  })

  it('tells nobody where the writer is asked by itself, as a diagram’s small picture and a PDF’s pages ask it: an export that is made meanwhile hears nothing', async () => {
    const file = anExportUnderWay()
    expect(renderFlatSvg(buildFlatDiagram(drawingWith(one), { tell: tellNobody })).svg).not.toContain('<image')
    expect(await file.made()).toBe('')
  })
})
