import { vi } from 'vitest'

/**
 * Stands in for the browser's loading of a picture, which jsdom does not do: every `Image` of the page is loaded
 * as soon as it is given an address, and says this size of itself; `null`: the browser does not load it. Taken
 * back by `vi.unstubAllGlobals()`.
 */
export function picturesLoadAs(size: { width: number; height: number } | null = { width: 1, height: 1 }): void {
  class Loaded {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    naturalWidth = size?.width ?? 0
    naturalHeight = size?.height ?? 0
    set src(_address: string) {
      queueMicrotask(() => (size === null ? this.onerror : this.onload)?.())
    }
  }
  vi.stubGlobal('Image', Loaded)
}
