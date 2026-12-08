/**
 * Footprints for pictures armed on the place tool: a picture should land with its own proportions,
 * not squeezed into the default image shape. Sizes are read once per picture and remembered.
 */

import { sizeOfPicture } from '../../commands/images'

export interface Footprint {
  width: number
  depth: number
}

/** Fits a picture's pixel size into a footprint whose longer side is `longest` units. */
export function fitImage(naturalWidth: number, naturalHeight: number, longest = 240): Footprint | null {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return null
  const scale = longest / Math.max(naturalWidth, naturalHeight)
  return {
    width: Math.max(30, Math.round(naturalWidth * scale)),
    depth: Math.max(30, Math.round(naturalHeight * scale)),
  }
}

const known = new Map<string, Footprint>()
const loading = new Map<string, Promise<Footprint | null>>()

/** The footprint for a picture whose size has already been read, if it has. */
export function knownImageFootprint(src: string): Footprint | undefined {
  return known.get(src)
}

/**
 * Reads a picture's proportions (once), by the door's reader of a picture's size (src/commands/images.ts).
 * Resolves to null when the picture cannot be read, and for one that no browser is handed (src/art/imageText.ts):
 * no image is made of its address. An SVG picture is read by the one place that draws one, so where a frame
 * stands apart this page makes no image of it either.
 */
export function loadImageFootprint(src: string): Promise<Footprint | null> {
  const ready = known.get(src)
  if (ready) return Promise.resolve(ready)
  let job = loading.get(src)
  if (!job) {
    job = sizeOfPicture(src)
      .then((size) => {
        const fit = size === null ? null : fitImage(size.width, size.height)
        if (fit) {
          // Data URLs are long: remember only the last few pictures.
          if (known.size >= 8) known.clear()
          known.set(src, fit)
        }
        return fit
      })
      .finally(() => loading.delete(src))
    loading.set(src, job)
  }
  return job
}
