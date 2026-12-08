// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { notRead } from '../art/imageText'
import { artworkShapeFromFile } from '../art/importSvg'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { COPIES_OF_COPIES, HONEST, TOO_DEEP } from '../art/testing/madePictures'
import { installClipboard } from './clipboard'
import { doc, resetApp, toasts } from './defs/testkit'

/**
 * A pasted SVG picture that the reader calls too big is added as a flat picture, which hands its text to the
 * browser as an image (src/commands/images.ts). One that breaks a bound of the count is not.
 */

vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn() }))

let uninstall = () => {}
beforeAll(() => {
  uninstall = installClipboard()
})
afterAll(() => uninstall())

let handed: string[] = []
let before: string[] = []

beforeEach(() => {
  resetApp()
  handed = standInImages()
  before = Object.keys(doc().nodes)
  vi.mocked(artworkShapeFromFile).mockReset().mockResolvedValue({ failure: 'too-big', message: 'It is too big.' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function paste(text: string): void {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files: [new File([text], 'scribble.svg', { type: 'image/svg+xml' })], items: [], getData: () => '' } })
  document.body.dispatchEvent(event)
}

const pasted = () => Object.values(doc().nodes).filter((node) => !before.includes(node.id))

describe('a pasted SVG picture that is too big to turn into a shape', () => {
  it('is not added flat where its text breaks a bound of the count: the browser is handed nothing', async () => {
    paste(TOO_DEEP)
    await vi.waitFor(() => expect(toasts()).toEqual([notRead('“scribble.svg”', 'too-deep')]))
    expect(pasted()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is not added flat where it would paint more than the bound: the browser is handed nothing', async () => {
    paste(COPIES_OF_COPIES)
    await vi.waitFor(() => expect(toasts()).toEqual([notRead('“scribble.svg”', 'paints-too-much')]))
    expect(pasted()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is added flat as before where its text is within the bounds', async () => {
    paste(HONEST)
    await vi.waitFor(() => expect(toasts()).toEqual(['“scribble.svg” is too big to turn into a shape, so it was added as a flat picture.']))
    expect(pasted()).toMatchObject([{ kind: 'image', imageSrc: DRAWN }])
    expect(handed).toEqual(['blob:made-1'])
  })
})
