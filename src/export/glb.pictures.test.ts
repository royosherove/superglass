import { describe, expect, it } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../art/testing/madePictures'
import { givenUpByARoom } from '../art/testing/standInRoom'
import { picturesToLoad } from './glb'

/** The pictures that the 3D file hands to the browser to be decoded. */
describe('the pictures a 3D model shows', () => {
  it('are those of its image shapes within the bounds, each by its address', () => {
    const honest = svgAddress(HONEST)
    expect([...picturesToLoad(drawingWith(PNG_ADDRESS, honest))]).toEqual([PNG_ADDRESS, honest])
  })

  it.each(Object.entries(OVER_FULL))('leave out an SVG picture that breaks the bound "%s"', (_, text) => {
    expect([...picturesToLoad(drawingWith(svgAddress(text), PNG_ADDRESS))]).toEqual([PNG_ADDRESS])
  })

  it('leave out an SVG picture that a room of this page gave up', async () => {
    const slow = svgAddress(`${HONEST}<!-- slow -->`)
    expect([...picturesToLoad(drawingWith(slow, PNG_ADDRESS))]).toEqual([slow, PNG_ADDRESS])
    await givenUpByARoom(slow)
    expect([...picturesToLoad(drawingWith(slow, PNG_ADDRESS))]).toEqual([PNG_ADDRESS])
  })

  it('leave out the pictures of a hidden layer and of shapes that are not shown', () => {
    const doc = drawingWith(PNG_ADDRESS)
    expect([...picturesToLoad(doc, ['another-shape'])]).toEqual([])
    doc.layers[0].visible = false
    expect([...picturesToLoad(doc)]).toEqual([])
  })
})
