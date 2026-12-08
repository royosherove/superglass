import { describe, expect, it } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../art/testing/madePictures'
import { forExport } from './pack'

const read = async () => null

/** What an export says of the pictures that it leaves out because a browser is not handed them. */
describe('forExport: the pictures that are not drawn', () => {
  it('says one picture with the bound that it breaks', async () => {
    const doc = drawingWith(svgAddress(OVER_FULL['too-many']), PNG_ADDRESS)
    expect((await forExport(doc, 'svg', read)).notDrawn).toBe('1 picture of the drawing is not drawn: it has more than 50,000 elements. Replace it with a PNG of it.')
  })

  it('says several pictures by their number', async () => {
    const doc = drawingWith(svgAddress(OVER_FULL['too-deep']), svgAddress(OVER_FULL.declares))
    expect((await forExport(doc, 'pdf', read)).notDrawn).toBe('2 pictures of the drawing are not drawn. The first: its elements stand more than 500 deep, one in the other. Replace each with a PNG of it.')
  })

  it('says nothing of a drawing whose pictures are within the bounds, and nothing where no picture is drawn', async () => {
    expect((await forExport(drawingWith(svgAddress(HONEST), PNG_ADDRESS), 'svg', read)).notDrawn).toBe('')
    for (const format of ['json', 'md']) expect((await forExport(drawingWith(svgAddress(OVER_FULL['too-many'])), format, read)).notDrawn).toBe('')
  })
})
