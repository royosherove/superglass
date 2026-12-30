import { flattenElement, pointInRing, toRegions } from './flatten'
import type { Artwork } from './parse'
import { artFootprint, raisedParts } from './relief'

/** So much of the outline of a picture has to be under its slabs. */
const WHOLE = 0.9
/** A slab that is seen through hides nothing. */
const OPAQUE = 0.9
/** The outline is asked in this many places, each at a height and a side of its own, so that no edge has a row of them. */
const PLACES = 180
const GOLDEN = (Math.sqrt(5) - 1) / 2

const known = new WeakMap<Artwork, boolean>()

/**
 * Whether a picture stands in 3D as one block, up to the height of its shape: its slabs, each as high as the shape
 * or higher (./relief.ts), fill its outline. A picture of parts that stand apart, such as a small head over wide
 * shoulders, has gaps that its outline closes. Told from the picture alone, and remembered.
 */
export function standsSolid(art: Artwork): boolean {
  let solid = known.get(art)
  if (solid === undefined) known.set(art, (solid = shareFilled(art) >= WHOLE))
  return solid
}

/** The part of its outline that the slabs of a picture fill. */
function shareFilled(art: Artwork): number {
  const outline = artFootprint(art, art.width, art.depth).map(({ x, z }) => ({ x: x + art.width / 2, y: z + art.depth / 2 }))
  const slabs = raisedParts(art).flatMap(({ element }) => (element.opacity >= OPAQUE ? toRegions(flattenElement(element.tag, element.geometry), element.fillRule) : []))
  const places = Array.from({ length: PLACES }, (_, i) => ({ x: ((i + 0.5) / PLACES) * art.width, y: ((i * GOLDEN) % 1) * art.depth })).filter((at) => pointInRing(outline, at))
  const filled = places.filter((at) => slabs.some(({ outer, holes }) => pointInRing(outer, at) && !holes.some((hole) => pointInRing(hole, at))))
  return places.length === 0 ? 0 : filled.length / places.length
}
