import { act } from 'react'
import { vi } from 'vitest'

/**
 * What a browser tells a small picture of Settings that plays, stood in for the tests of such a picture: what is
 * in sight, the frames (a tenth of a second each), whether less motion is asked, and the 2D canvas that takes
 * each painting down. A test undoes it with `vi.unstubAllGlobals()` and `vi.restoreAllMocks()`.
 */

/** A frame of the stand-in, in milliseconds. */
export const FRAME = 100

export interface PictureBrowser {
  /** Whether the system asks for less motion: read by a dialog as it opens. */
  lessMotion: boolean
  /** Whether the page gives a 2D canvas. */
  canvasGiven: boolean
  /** Each painting of the picture: everything that was asked of its canvas, from where a painting begins to the next. */
  readonly paintings: string[][]
  lastPainting(): string[]
  /** How many frames are asked for and not yet drawn. */
  framesAsked(): number
  /** The browser says anew what is in sight; then frames pass, for as long as frames are asked. */
  framesPass(frames: number): void
}

/** Stands in for the browser. The pictures of one class alone are painted on: every other picture stays without a canvas. */
export function standInBrowser(pictureClass: string): PictureBrowser {
  const sights = new Set<{ tell(): void }>()
  const asked: Array<FrameRequestCallback | null> = []
  const paintings: string[][] = []
  let drawn = 0
  let clock = 1000
  const lastPainting = (): string[] => paintings[paintings.length - 1]
  const browser: PictureBrowser = {
    lessMotion: false,
    canvasGiven: true,
    paintings,
    lastPainting,
    framesAsked: () => asked.slice(drawn).filter(Boolean).length,
    framesPass(frames) {
      act(() => sights.forEach((sight) => sight.tell()))
      for (let frame = 0; frame < frames; frame++) {
        act(() => {
          clock += FRAME
          for (const until = asked.length; drawn < until; drawn++) asked[drawn]?.(clock)
        })
      }
    },
  }
  vi.stubGlobal('matchMedia', () => ({ matches: browser.lessMotion, addEventListener() {}, removeEventListener() {} }))

  class Sight {
    private watched: Element | null = null
    private readonly hears: (seen: Array<{ isIntersecting: boolean }>) => void
    constructor(hears: (seen: Array<{ isIntersecting: boolean }>) => void) {
      this.hears = hears
    }
    observe(watched: Element): void {
      this.watched = watched
      sights.add(this)
    }
    disconnect(): void {
      sights.delete(this)
    }
    tell(): void {
      this.hears([{ isIntersecting: !this.watched?.closest('[hidden]') }])
    }
  }
  vi.stubGlobal('IntersectionObserver', Sight)
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => asked.push(frame))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void (asked[id - 1] = null))

  const takesDown = new Proxy({}, {
    get: (_, name: string) => (...given: unknown[]) => {
      if (name === 'setTransform') paintings.push([])
      lastPainting().push(`${name}(${given.join(',')})`)
    },
    set: (_, name: string, value) => {
      lastPainting().push(`${name}=${value}`)
      return true
    },
  })
  const contextOf = function (this: HTMLCanvasElement) {
    return browser.canvasGiven && this.classList.contains(pictureClass) ? takesDown : null
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(contextOf as unknown as HTMLCanvasElement['getContext'])
  return browser
}
