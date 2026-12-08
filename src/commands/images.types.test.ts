// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { standInImages } from '../art/testing/browserImages'
import { HONEST } from '../art/testing/madePictures'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { addImageFromFile, footprintOfPicture } from './images'

/**
 * The door of a picture file whose type names SVG beside another word. Such a type is no SVG picture's to the
 * count, so the file takes a photo's road; a browser that is handed the file under that type draws its text as
 * an SVG picture all the same, with no count and no room. So a photo's road hands the browser a copy of the
 * bytes that says no type: a photo is read under none, and an SVG text is not drawn under none.
 */

/** The types that a browser draws as an SVG picture by a file's address, and that name an image first. */
const BESIDE_A_WORD = ['image/svg+xml x', 'image/svg+xml(x', 'image/svg+xml (x)', 'image/svg+xml,x', 'image/png,image/svg+xml', 'image/png, image/svg+xml']
/** One more that a browser draws so, and that names no image first: the door turns it away before a browser sees it. */
const NO_IMAGE_FIRST = 'x,image/svg+xml'

beforeEach(() => {
  standInImages()
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const told = (type: string): File => new File([HONEST], 'told.png', { type })
/** The type that each file said which the browser was handed an address of. */
const typesHanded = (): string[] => vi.mocked(URL.createObjectURL).mock.calls.map(([handed]) => (handed as Blob).type)
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

describe('a file whose type names SVG beside another word', () => {
  it.each(BESIDE_A_WORD)('is handed to the browser at the door as a copy that says no type: "%s"', async (type) => {
    await addImageFromFile(told(type))
    expect(typesHanded()).toEqual([''])
  })

  it.each([...BESIDE_A_WORD, NO_IMAGE_FIRST])('is measured for a drop by a copy that says no type: "%s"', async (type) => {
    await footprintOfPicture(told(type))
    expect(typesHanded()).toEqual([''])
  })

  it(`is turned away at the door as no picture where its type names no image first, and the browser is handed nothing: "${NO_IMAGE_FIRST}"`, async () => {
    await addImageFromFile(told(NO_IMAGE_FIRST))
    expect(typesHanded()).toEqual([])
    expect(said()).toEqual(['That file is not a picture. Images such as PNG, JPEG, SVG or WebP can be added.'])
  })
})
