// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { Texture, TextureLoader } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rasterOf } from '../../art/drawn'
import type { NotDrawn } from '../../art/drawn'
import { brokenFor } from '../../art/imageText'
import { standInImages } from '../../art/testing/browserImages'
import { avifHead, avifOf, HUGE_PHOTO, iconHead, jpegComment, jpegHead, LARGE_PHOTO, photoAddress, pngHead } from '../../art/testing/madePhotos'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../../art/testing/madePictures'
import { MAX_IMAGE_SIDE } from '../../commands/images'
import { FILE_LIMITS } from '../../files/limits'
import { NAME } from '../../name.mjs'
import { useUI } from '../../store/uiStore'
import { A_STICKY_NOTE, AN_IMAGE_SHAPE, picturesOnTheirWay, usePicture, usePictureComes } from './imageTextures'
import type { PictureAsker, PictureState } from './imageTextures'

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
  return { ...real, brokenFor: vi.fn(real.brokenFor) }
})

let root: Root
const load = vi.spyOn(TextureLoader.prototype, 'load')

function Shape({ src, drawn }: { src: string; drawn: number }) {
  return <output data-drawn={drawn}>{usePicture(src, AN_IMAGE_SHAPE).status}</output>
}

const draw = (src: string, drawn = 1): void => act(() => root.render(<Shape src={src} drawn={drawn} />))
const status = () => document.querySelector('output')?.textContent
/** Waits until the one place has answered its first ask, and what the shape makes of the answer is drawn. */
const answered = (): Promise<void> => act(async () => void (await vi.mocked(rasterOf).mock.results[0].value))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  load.mockReset().mockImplementation(() => new Texture())
  vi.mocked(brokenFor).mockClear()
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

  it('stands without it too where they say fewer than a page draws and more than a shape draws: the loader is handed nothing', () => {
    draw(LARGE_PHOTO)
    expect(status()).toBe('over-full')
    expect(load).not.toHaveBeenCalled()
  })

  it('is handed to the loader of textures where they say as many pixels as a shape draws', () => {
    const largest = photoAddress(pngHead(4_096, 4_096))
    draw(largest)
    expect(load.mock.calls.map(([handed]) => handed)).toEqual([largest])
  })
})

describe('a JPEG whose first bytes say no size', () => {
  const NO_SIZE = photoAddress(jpegHead(64, 64, [...jpegComment(), 0x41, 0x42]), 'image/jpeg')

  it('cannot be shown by an image shape, and the loader is handed nothing: no browser decodes a pixel of it', () => {
    draw(NO_SIZE)
    expect(status()).toBe('failed')
    expect(load).not.toHaveBeenCalled()
  })

  it('is refused alike where it is a file of boxes that says no size, and handed over where its properties say one within what a shape draws', () => {
    draw(photoAddress(avifHead(), 'image/avif'))
    expect(status()).toBe('failed')
    expect(load).not.toHaveBeenCalled()
    const honest = photoAddress(avifOf(640, 480), 'image/avif')
    draw(honest)
    expect(load.mock.calls.map(([handed]) => handed)).toEqual([honest])
  })

  it('cannot be shown by a sticky note either', () => {
    function Note() {
      return <output>{usePicture(NO_SIZE, A_STICKY_NOTE).status}</output>
    }
    act(() => root.render(<Note />))
    expect(status()).toBe('failed')
    expect(load).not.toHaveBeenCalled()
  })

  it('is handed to the loader where its frame stands behind what a camera wrote', () => {
    const honest = photoAddress(jpegHead(64, 64, jpegComment(2_000)), 'image/jpeg')
    draw(honest)
    expect(load.mock.calls.map(([handed]) => handed)).toEqual([honest])
  })
})

describe('a picture that is asked for under a bound of pixels of the asker', () => {
  function Asker({ name, asker, src = PNG_ADDRESS }: { name: string; asker: PictureAsker; src?: string }) {
    return <output data-asker={name}>{usePicture(src, asker).status}</output>
  }
  const statusOf = (name: string) => document.querySelector(`output[data-asker="${name}"]`)?.textContent
  /** The loader answers at once with a picture of this size: what a browser read of it, whatever its first bytes said. */
  function reads(width: number, height: number): Texture[] {
    const made: Texture[] = []
    load.mockImplementation((_, onLoad) => {
      const texture = new Texture(Object.assign(document.createElement('img'), { width, height }))
      made.push(texture)
      onLoad?.(texture)
      return texture
    })
    return made
  }

  it('is let go where the browser read more pixels than the asker draws, though its first bytes said fewer: nothing is handed to the card', () => {
    const made = reads(3000, 3000)
    act(() => root.render(<Asker name="note" asker={A_STICKY_NOTE} />))
    expect(statusOf('note')).toBe('over-full')
    expect(made.map((texture) => texture.image)).toEqual([null])
  })

  it('is let go where the browser read another picture than its first bytes say, and drawn where it read the same at another density', async () => {
    const said = photoAddress(jpegHead(4_000, 3_000), 'image/jpeg')
    const made = reads(300, 300)
    act(() => root.render(<Asker name="shape" asker={AN_IMAGE_SHAPE} src={said} />))
    expect(statusOf('shape')).toBe('over-full')
    expect(made.map((texture) => texture.image)).toEqual([null])
    act(() => root.render(null))
    await act(async () => undefined)
    reads(1_000, 750)
    act(() => root.render(<Asker name="shape" asker={AN_IMAGE_SHAPE} src={said} />))
    expect(statusOf('shape')).toBe('ready')
  })

  it('is drawn where the browser read as many pixels as the asker draws', () => {
    reads(2048, 2048)
    act(() => root.render(<Asker name="note" asker={A_STICKY_NOTE} />))
    expect(statusOf('note')).toBe('ready')
  })

  it('is drawn for an image shape beside an asker that stands without it', () => {
    reads(3000, 3000)
    act(() =>
      root.render(
        <>
          <Asker name="note" asker={A_STICKY_NOTE} />
          <Asker name="shape" asker={AN_IMAGE_SHAPE} />
        </>,
      ),
    )
    expect(statusOf('note')).toBe('over-full')
    expect(statusOf('shape')).toBe('ready')
  })

  it.each([
    ['an image shape', AN_IMAGE_SHAPE],
    ['a sticky note', A_STICKY_NOTE],
  ])('says in the console that %s holds a picture that could not be read', (called, asker) => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    load.mockImplementation((_, __, ___, onError) => {
      onError?.(new Error('unread'))
      return new Texture()
    })
    act(() => root.render(<Asker name="one" asker={asker} />))
    expect(statusOf('one')).toBe('failed')
    expect(said.mock.calls).toEqual([[`${NAME.display}: ${called} holds a picture that could not be read.`]])
    said.mockRestore()
  })

  it('is handed to the loader once where its one asker lets it go and asks again in the same turn', async () => {
    const made = reads(40, 30)
    const small = photoAddress(pngHead(40, 30))
    act(() => root.render(<Asker key="first" name="one" asker={A_STICKY_NOTE} src={small} />))
    act(() => root.render(<Asker key="again" name="one" asker={A_STICKY_NOTE} src={small} />))
    await act(async () => undefined)
    expect(made).toHaveLength(1)
    expect(statusOf('one')).toBe('ready')
    // Let go for good, it is given back at the end of the turn and loaded anew when it is asked for again.
    act(() => root.render(null))
    await act(async () => undefined)
    act(() => root.render(<Asker name="one" asker={A_STICKY_NOTE} src={small} />))
    expect(made).toHaveLength(2)
  })

  it('is one texture for every asker under one bound', () => {
    const made = reads(40, 30)
    act(() =>
      root.render(
        <>
          <Asker name="one" asker={A_STICKY_NOTE} />
          <Asker name="other" asker={A_STICKY_NOTE} />
        </>,
      ),
    )
    expect(made).toHaveLength(1)
  })
})

describe('what the card is handed for the picture of an image shape', () => {
  const OUTLINES = svgAddress(HONEST)
  let seen: PictureState = { status: 'loading', image: null }
  let texture: Texture<HTMLImageElement> | null = null
  function Seen({ src }: { src: string }) {
    seen = usePicture(src, AN_IMAGE_SHAPE)
    return null
  }
  /** Draws a shape whose photo says this size in its first bytes and loads at once as that; answers the picture as the loader made it. */
  function loaded(width: number, height: number, address = photoAddress(pngHead(width, height))): HTMLImageElement {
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

  it('is a canvas within the longest side on which the picture is drawn once, where a photo says 8,000 by 2,000', () => {
    const picture = loaded(8_000, 2_000)
    const handed = seen.image?.texture.image as HTMLCanvasElement
    expect(handed).toBeInstanceOf(HTMLCanvasElement)
    expect({ width: handed.width, height: handed.height }).toEqual({ width: 4096, height: 1024 })
    expect(pen.drawImage.mock.calls).toEqual([[picture, 0, 0, 4096, 1024]])
  })

  it.each([
    ['kept inside the drawing', MAX_IMAGE_SIDE],
    ['kept by the server', FILE_LIMITS.pictureSide],
  ])('is the largest picture that the door of pictures keeps, where it is %s', (_, side) => {
    const picture = loaded(side, side)
    expect(seen.status).toBe('ready')
    expect(seen.image?.texture.image).toBe(picture)
  })

  it('keeps the proportion of the picture for the shape, whatever the card is handed', async () => {
    await drawnOnce(27_000, 9_000)
    expect(seen.image?.aspect).toBe(3)
  })

  it('is the picture itself where it is within the longest side: no canvas is asked for', () => {
    const picture = loaded(4096, 2048)
    expect(seen.image?.texture.image).toBe(picture)
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
  })

  it.each([
    ['a photo whose bytes say a smaller size', PNG_ADDRESS],
    ['a photo of a kind whose bytes are not read here', photoAddress(iconHead(), 'image/x-icon')],
  ])('is nothing where the browser read more pixels than an image shape draws out of %s: the shape stands without its picture and nothing draws it', (_, address) => {
    loaded(4097, 4096, address)
    expect(seen).toEqual({ status: 'over-full', image: null })
    expect(texture?.image).toBeNull()
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
  })
})

describe('an image shape on the stage', () => {
  it('asks once of an address, however often the shape is drawn again', () => {
    const address = svgAddress(`${OVER_FULL['too-deep']}<!-- drawn again -->`)
    for (const drawn of [1, 2, 3]) draw(address, drawn)
    expect(brokenFor).toHaveBeenCalledTimes(1)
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

  it('lets the ask go at the end of the turn in which the shape leaves before the answer', async () => {
    draw(address)
    const [, , signal] = vi.mocked(rasterOf).mock.calls[0]
    expect(signal?.aborted).toBe(false)
    act(() => root.render(null))
    await act(async () => undefined)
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

describe('the pictures that a stage still waits for', () => {
  function Shape({ stage, comes }: { stage: object; comes: boolean }) {
    usePictureComes(stage, comes)
    return null
  }

  it('are counted while a shape of it says that its picture comes, and no longer once each says otherwise or has left; another stage waits for none', () => {
    const [stage, other] = [{}, {}]
    expect(picturesOnTheirWay(stage)).toBe(false)
    act(() =>
      root.render(
        <>
          <Shape key="one" stage={stage} comes />
          <Shape key="two" stage={stage} comes />
        </>,
      ),
    )
    expect([picturesOnTheirWay(stage), picturesOnTheirWay(other)]).toEqual([true, false])
    act(() =>
      root.render(
        <>
          <Shape key="one" stage={stage} comes={false} />
          <Shape key="two" stage={stage} comes />
        </>,
      ),
    )
    expect(picturesOnTheirWay(stage)).toBe(true)
    act(() => root.render(<Shape key="one" stage={stage} comes={false} />))
    expect(picturesOnTheirWay(stage)).toBe(false)
  })

  it('are said in the commit in which the shape is drawn, before any effect that runs after it', () => {
    const stage = {}
    const seen: boolean[] = []
    function Asks() {
      useLayoutEffect(() => void seen.push(picturesOnTheirWay(stage)))
      return null
    }
    act(() =>
      root.render(
        <>
          <Shape stage={stage} comes />
          <Asks />
        </>,
      ),
    )
    expect(seen).toEqual([true])
  })
})
