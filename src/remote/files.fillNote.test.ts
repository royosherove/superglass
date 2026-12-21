// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { dataUrl } from '../files/base64'
import { entry, factsOf } from '../files/table'
import type { ArchDocument } from '../model/types'
import { useUI } from '../store/uiStore'
import { withPicturesInHand } from './files'
import { useRemote } from './status'

const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20])
const files = { fern: entry('fern.webp', factsOf(WEBP), { data: dataUrl('image/webp', WEBP) }) }
const doc = { settings: { backgroundPicture: 'fern' }, nodes: {}, files } as unknown as ArchDocument

const said = () => useUI.getState().toasts.map((toast) => toast.message)

beforeEach(() => {
  useRemote.setState({ connected: false })
  useUI.setState({ toasts: [] })
})

describe('withPicturesInHand: a picture that fills the canvas, in a file that leaves it out', () => {
  it('is said to the person once for an SVG', async () => {
    await withPicturesInHand(doc, 'svg')
    expect(said()).toEqual(['A picture that fills the canvas or a shape is not in this file: the colour under it is drawn instead.'])
  })

  it.each(['json', 'png'])('is not said for a %s', async (format) => {
    await withPicturesInHand(doc, format)
    expect(said()).toEqual([])
  })
})
