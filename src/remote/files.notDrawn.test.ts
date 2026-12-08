// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HONEST, OVER_FULL, svgAddress } from '../art/testing/madePictures'
import { useUI } from '../store/uiStore'
import { withPicturesInHand } from './files'
import { useRemote } from './status'

const said = () => useUI.getState().toasts.map((toast) => toast.message)

beforeEach(() => {
  useRemote.setState({ connected: false })
  useUI.setState({ toasts: [] })
})

describe('withPicturesInHand: a picture that the export leaves out', () => {
  it('is said to the person, with the bound that it breaks', async () => {
    await withPicturesInHand(drawingWith(svgAddress(OVER_FULL.declares)), 'png')
    expect(said()).toEqual(['1 picture of the drawing is not drawn: its DOCTYPE declares more than names for plain texts. Replace it with a PNG of it.'])
  })

  it('is not said of a drawing whose pictures are within the bounds', async () => {
    await withPicturesInHand(drawingWith(svgAddress(HONEST)), 'png')
    expect(said()).toEqual([])
  })
})
