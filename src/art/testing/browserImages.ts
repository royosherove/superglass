import { vi } from 'vitest'

/** What the stand-in draws of every picture it is handed. */
export const DRAWN = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

/**
 * Stands in for the browser's ways of making an image of an address, for a case in a DOM without layout: an
 * `Image` of 300 × 150, or of the size `says`, that loads at once, blob addresses "blob:made-1", "blob:made-2" …,
 * and a canvas that draws `DRAWN`. Answers the list of every address an image was made of: it stays empty where
 * the browser must be handed nothing. Laid in a `beforeEach`; `vi.unstubAllGlobals()` and `vi.restoreAllMocks()`
 * take it down.
 */
export function standInImages(says = { width: 300, height: 150 }): string[] {
  const handed: string[] = []
  class StandInImage {
    onload: (() => void) | null = null
    naturalWidth = says.width
    naturalHeight = says.height
    set src(address: string) {
      handed.push(address)
      queueMicrotask(() => this.onload?.())
    }
    decode(): Promise<void> {
      return Promise.resolve()
    }
  }
  vi.stubGlobal('Image', StandInImage)
  let made = 0
  URL.createObjectURL = vi.fn(() => `blob:made-${(made += 1)}`)
  URL.revokeObjectURL = vi.fn()
  const pen = { drawImage: vi.fn(), fillRect: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(DRAWN)
  return handed
}
