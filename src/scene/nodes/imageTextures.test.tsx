// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { Texture, TextureLoader } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rasterOf } from '../../art/drawn'
import type { NotDrawn } from '../../art/drawn'
import { brokenAddress } from '../../art/imageText'
import { standInImages } from '../../art/testing/browserImages'
import { HUGE_PHOTO, LARGE_PHOTO } from '../../art/testing/madePhotos'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../../art/testing/madePictures'
import { useUI } from '../../store/uiStore'
import { usePicture } from './imageTextures'
import type { PictureState } from './imageTextures'

/**
 * What the stage makes of an image shape's address: a texture, but for an SVG picture that asks a browser for
 * more than it is handed and for a photo of more pixels than a page draws. A photo goes to the loader of textures,
 * which is stood in for: what it was handed is what a browser would read. An SVG picture is asked of the one place
 * that draws one (src/art/drawn.ts), which is counted here and runs as it is.
 */

vi.mock('../../art/drawn', async (original) => {
  const real = await original<typeof import('../../art/drawn')>()
  return { ...real, rasterOf: vi.fn(real.rasterOf) }
})

vi.mock('../../art/imageText', async (original) => {
  const real = await original<typeof import('../../art/imageText')>()
  return { ...real, brokenAddress: vi.fn(real.brokenAddress) }
})

let root: Root
const load = vi.spyOn(TextureLoader.prototype, 'load')

function Shape({ src, drawn }: { src: string; drawn: number }) {
  return <output data-drawn={drawn}>{usePicture(src).status}</output>
}

const draw = (src: string, drawn = 1): void => act(() => root.render(<Shape src={src} drawn={drawn} />))
const status = () => document.querySelector('output')?.textContent
/** Waits until the one place has answered its first ask, and what the shape makes of the answer is drawn. */
const answered = (): Promise<void> => act(async () => void (await vi.mocked(rasterOf).mock.results[0].value))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  load.mockReset().mockImplementation(() => new Texture())
  vi.mocked(brokenAddress).mockClear()
  vi.mocked(rasterOf).mockReset()
  useUI.setState({ toasts: [] })
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
})

describe.each(Object.entries(OVER_FULL))('an image shape whose picture breaks the bound "%s"', (_, text) => {
  it('stands without its picture, and no texture is made of its address', () => {
    draw(svgAddress(text))
    expect(status()).toBe('over-full')
    expect(load).not.toHaveBeenCalled()
  })
})

describe('an image shape whose photo says more pixels than a page draws in its first bytes', () => {
  it('stands without its picture, and the loader is handed nothing: the browser decodes no pixel of it', () => {
    draw(HUGE_PHOTO)
    expect(status()).toBe('over-full')
    expect(load).not.toHaveBeenCalled()
  })

  it('is handed to the loader of textures where it is within the bound', () => {
    draw(LARGE_PHOTO)
    expect(load.mock.calls.map(([handed]) => handed)).toEqual([LARGE_PHOTO])
  })
})

describe('what the card is handed for the picture of an image shape', () => {
  const OUTLINES = svgAddress(HONEST)
  let seen: PictureState = { status: 'loading', image: null }
  let texture: Texture<HTMLImageElement> | null = null
  function Seen({ src }: { src: string }) {
    seen = usePicture(src)
    return null
  }
  /** Draws a shape whose picture loads at once and says this size; answers the picture as the loader made it. */
  function loaded(address: string, width: number, height: number): HTMLImageElement {
    const picture = Object.assign(document.createElement('img'), { width, height })
    load.mockImplementation((_, onLoad) => {
      const made = new Texture(picture)
      texture = made
      onLoad?.(made)
      return made
    })
    act(() => root.render(<Seen src={address} />))
    return picture
  }
  const pen = { drawImage: vi.fn() }
  /** Draws a shape whose SVG picture a browser reads at once and says this size; answers when the one place has drawn it. */
  async function drawnOnce(width: number, height: number): Promise<void> {
    standInImages({ width, height })
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(pen as unknown as CanvasRenderingContext2D)
    act(() => root.render(<Seen src={OUTLINES} />))
    await answered()
  }

  beforeEach(() => {
    pen.drawImage.mockClear()
    seen = { status: 'loading', image: null }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockRestore()
  })

  it.each([
    ['24 by 24', 24, 24, 24, 24],
    ['20,000 by 20,000', 20_000, 20_000, 4096, 4096],
    ['27,000 by 9,000', 27_000, 9_000, 4096, 1365],
  ])('is a canvas of the picture\'s own size, within the longest side, on which the one place drew it once, where an SVG picture says %s', async (_, width, height, drawnWidth, drawnHeight) => {
    await drawnOnce(width, height)
    const handed = seen.image?.texture.image as HTMLCanvasElement
    expect(handed).toBeInstanceOf(HTMLCanvasElement)
    expect({ width: handed.width, height: handed.height }).toEqual({ width: drawnWidth, height: drawnHeight })
    expect(pen.drawImage.mock.calls).toEqual([[expect.any(Image), 0, 0, drawnWidth, drawnHeight]])
    expect(load).not.toHaveBeenCalled()
  })

  it('is a canvas within the longest side on which the picture is drawn once, where a photo says 10,000 by 10,000', () => {
    const picture = loaded(LARGE_PHOTO, 10_000, 10_000)
    const handed = seen.image?.texture.image as HTMLCanvasElement
    expect(handed).toBeInstanceOf(HTMLCanvasElement)
    expect({ width: handed.width, height: handed.height }).toEqual({ width: 4096, height: 4096 })
    expect(pen.drawImage.mock.calls).toEqual([[picture, 0, 0, 4096, 4096]])
  })

  it('keeps the proportion of the picture for the shape, whatever the card is handed', async () => {
    await drawnOnce(27_000, 9_000)
    expect(seen.image?.aspect).toBe(3)
  })

  it('is the picture itself where it is within the longest side: no canvas is asked for', () => {
    const picture = loaded(PNG_ADDRESS, 4096, 2048)
    expect(seen.image?.texture.image).toBe(picture)
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
  })

  it.each([
    ['a photo whose bytes say a smaller size', PNG_ADDRESS],
    ['a photo of a kind whose bytes are not read here', 'data:image/avif;base64,AAAAHGZ0eXBhdmlm'],
  ])('is nothing where the browser read more pixels than a page draws out of %s: the shape stands without its picture and nothing draws it', (_, address) => {
    loaded(address, 12_000, 10_001)
    expect(seen).toEqual({ status: 'over-full', image: null })
    expect(texture?.image).toBeNull()
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
  })
})

describe('an image shape on the stage', () => {
  it('asks once of an address, however often the shape is drawn again', () => {
    const address = svgAddress(`${OVER_FULL['too-deep']}<!-- drawn again -->`)
    for (const drawn of [1, 2, 3]) draw(address, drawn)
    expect(brokenAddress).toHaveBeenCalledTimes(1)
    expect(load).not.toHaveBeenCalled()
  })

  it('hands a PNG to the loader of textures as before', () => {
    draw(PNG_ADDRESS)
    expect(status()).toBe('loading')
    expect(load.mock.calls.map(([handed]) => handed)).toEqual([PNG_ADDRESS])
    expect(rasterOf).not.toHaveBeenCalled()
  })
})

describe('an image shape whose picture is an honest SVG picture', () => {
  const address = svgAddress(HONEST)
  /** Draws the shape with the one place answering that it did not draw the picture, and why. */
  async function notDrawn(why: NotDrawn): Promise<void> {
    vi.mocked(rasterOf).mockResolvedValueOnce({ ok: false, why })
    draw(address)
    await answered()
  }

  it('asks the one place once for its drawing, and hands the loader of textures nothing', () => {
    draw(address)
    expect(status()).toBe('loading')
    expect(vi.mocked(rasterOf).mock.calls.map(([asked]) => asked)).toEqual([address])
    expect(load).not.toHaveBeenCalled()
  })

  it('lets the ask go where the shape leaves before the answer', () => {
    draw(address)
    const [, , signal] = vi.mocked(rasterOf).mock.calls[0]
    expect(signal?.aborted).toBe(false)
    act(() => root.render(null))
    expect(signal?.aborted).toBe(true)
  })

  it('cannot be shown where a browser reads no picture out of it, and the console says so', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await notDrawn('unreadable')
    expect(status()).toBe('failed')
    expect(said.mock.calls).toEqual([['Superglass: an image shape holds a picture that could not be read.']])
    said.mockRestore()
  })

  it.each(['failed', 'too-deep'] as const)('is not drawn where the one place answers "%s"', async (why) => {
    await notDrawn(why)
    expect(status()).toBe('over-full')
  })

  it.each([
    ['too-slow', 'A picture of the drawing is not drawn: it took too long to draw. Replace it with a PNG of it.'],
    ['no-room', 'A picture of the drawing is not drawn: the browser was too busy to draw it. Load the page again to see it.'],
  ] as const)('keeps the reason where the one place answers "%s", and the page says once what a person can do', async (why, sentence) => {
    await notDrawn(why)
    expect(status()).toBe(why)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([sentence])
  })
})
