import { describe, expect, it } from 'vitest'
import { drawingWith } from '../src/art/testing/drawingWith'
import { HONEST, OVER_FULL, svgAddress } from '../src/art/testing/madePictures'
import { withStoredPictures } from './files'

describe('withStoredPictures: a picture that the export leaves out', () => {
  it('is told with the export, with the bound that it breaks', async () => {
    const { told } = await withStoredPictures(drawingWith(svgAddress(OVER_FULL['too-deep'])), undefined, 'svg')
    expect(told).toEqual({ said: '1 picture of the drawing is not drawn: its elements stand more than 500 deep, one in the other. Replace it with a PNG of it.' })
  })

  it('is not told of a drawing whose pictures are within the bounds', async () => {
    expect((await withStoredPictures(drawingWith(svgAddress(HONEST)), undefined, 'svg')).told).toEqual({})
  })
})
