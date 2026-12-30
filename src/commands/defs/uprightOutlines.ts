/**
 * A STANDING PICTURE AS A FLAT ONE: a figure whose parts are all outlines that stand upright and face the reader
 * is a picture, as ../../solid/fromArtwork.ts stands one up, and is written here as an SVG text again. What the
 * picture had before it stood and no outline holds (a stroke, a gradient) is not in it.
 *
 * A part draws in its own colour, and one with none in the fill of the shape. Outlines of one colour, all solid, that
 * stand one after the other are one element, and one that is seen through is an element of its own: each is wound so that where two of them meet nothing is cut out.
 */
import { flattenPath, ringArea, toRegions } from '../../art/flatten'
import type { Point } from '../../art/flatten'
import { ART_LIMITS } from '../../art/parse'
import type { Color } from '../../model/types'
import type { ShapeParts } from '../../solid/parts'

/** The longer side of the picture that is written. */
const LONGER = 240

type Outline = Extract<ShapeParts['parts'][number], { is: 'outline' }>

const isUpright = (part: ShapeParts['parts'][number]): part is Outline => part.is === 'outline' && part.turn !== undefined && part.turn[0] === 90 && part.turn[1] === 0 && part.turn[2] === 0

/** Whether a figure is a picture that stands: nothing but outlines, all upright. */
export const isStandingPicture = ({ parts }: ShapeParts): boolean => parts.every(isUpright)

export interface FlatPicture {
  artSvg: string
  width: number
  depth: number
  /** The colour of what is drawn first, which the format takes for the body of a picture. */
  body: Color
}

/** The figure as a picture, seen from its front: what stands furthest out is drawn last. Null where it is no standing picture, or one that the format of a picture does not hold. */
export function flatPicture(figure: ShapeParts, fill: Color): FlatPicture | null {
  if (!isStandingPicture(figure)) return null
  const front = ({ at, height }: Outline): number => at[2] + height
  const outlines = figure.parts.filter(isUpright).sort((a, b) => front(a) - front(b))
  const drawn = outlines.map(({ at, path, colour, opacity = 1 }) => ({
    colour: colour ?? fill,
    opacity,
    rings: toRegions(flattenPath(path)).flatMap(({ outer, holes }) => [wound(outer, 1), ...holes.map((hole) => wound(hole, -1))]).map((ring) => ring.map(({ x, y }) => ({ x: x + at[0], y: y - at[1] }))),
  }))
  const points = drawn.flatMap(({ rings }) => rings.flat())
  if (points.length === 0) return null
  const box = points.reduce(
    ({ left, top, right, bottom }, { x, y }) => ({ left: Math.min(left, x), top: Math.min(top, y), right: Math.max(right, x), bottom: Math.max(bottom, y) }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  )
  const scale = LONGER / Math.max(box.right - box.left, box.bottom - box.top)
  const [width, depth] = [box.right - box.left, box.bottom - box.top].map((side) => Math.max(ART_LIMITS.minSize, short(side * scale)))
  const written = (ring: readonly Point[]): string => `M${ring.map(({ x, y }) => `${short((x - box.left) * scale)} ${short((y - box.top) * scale)}`).join(' ')}Z`

  const elements: { colour: Color; opacity: number; d: string }[] = []
  for (const { colour, opacity, rings } of drawn) {
    const d = rings.map(written).join('')
    const last = elements.at(-1)
    if (last?.colour === colour && last.opacity === 1 && opacity === 1 && last.d.length + d.length <= ART_LIMITS.pathData) last.d += d
    else elements.push({ colour, opacity, d })
  }
  if (elements.length > ART_LIMITS.elements || elements.some(({ d }) => d.length > ART_LIMITS.pathData)) return null
  const paths = elements.map(({ colour, opacity, d }, index) => `<path d="${d}" fill="${colour}"${opacity < 1 ? ` opacity="${opacity}"` : ''}${index === 0 ? ' data-role="body"' : ''}/>`)
  return { artSvg: `<svg viewBox="0 0 ${width} ${depth}">${paths.join('')}</svg>`, width, depth, body: elements[0].colour }
}

/** A ring that runs the way that is asked for. */
const wound = (ring: Point[], way: 1 | -1): Point[] => (Math.sign(ringArea(ring)) === way ? ring : [...ring].reverse())
const short = (n: number): number => Math.round(n * 100) / 100 || 0
