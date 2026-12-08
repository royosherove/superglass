// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notRead } from '../../art/imageText'
import { DRAWN, standInImages } from '../../art/testing/browserImages'
import { COPIES_OF_COPIES, HONEST, TOO_MANY } from '../../art/testing/madePictures'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeChosenFiles } from './FileDrop'

/**
 * A file that goes the drop's road and is larger than the reader of SVG pictures reads: it is added as a flat
 * picture, which hands its text to the browser as an image. One that breaks a bound of the count is not.
 */

/** The text made longer than the reader of SVG pictures reads (5,000,000 bytes), by a comment. */
const tooBigToRead = (text: string): string => `${text}<!--${' '.repeat(5_000_001)}-->`

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.values(useDoc.getState().doc.nodes)

describe('an SVG file that is too big to turn into a shape', () => {
  it('is not added flat where its text breaks a bound of the count: the browser is handed nothing', async () => {
    await takeChosenFiles([new File([tooBigToRead(TOO_MANY)], 'scribble.svg', { type: 'image/svg+xml' })])
    expect(said()).toEqual([notRead('“scribble.svg”', 'too-many')])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is not added flat where it would paint more than the bound: the browser is handed nothing', async () => {
    await takeChosenFiles([new File([tooBigToRead(COPIES_OF_COPIES)], 'scribble.svg', { type: 'image/svg+xml' })])
    expect(said()).toEqual([notRead('“scribble.svg”', 'paints-too-much')])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is added flat as before where its text is within the bounds', async () => {
    await takeChosenFiles([new File([tooBigToRead(HONEST)], 'poster.svg', { type: 'image/svg+xml' })])
    expect(shapes()).toMatchObject([{ kind: 'image', imageSrc: DRAWN }])
    expect(said()).toContain('“poster.svg” is too big to turn into a shape, so it was added as a flat picture.')
    expect(handed).toEqual(['blob:made-1'])
  })
})
