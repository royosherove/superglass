import { FIT_MARGIN } from '../geometry/fitMargin'
import { basesOf, footprintBounds, leastAndMost, sheetRect } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleEdges, visibleNodes } from '../model/layers'
import { connectorTextSize, TEXT_SIZE_BOUNDS } from '../model/textSize'
import type { ArchDocument, EdgeItem, Vec3 } from '../model/types'
import { eyeOf } from './hiddenIn3d'
import { NAME_FLOOR } from './pictureNames'

/**
 * THE WORDS OF CONNECTORS THAT A PICTURE DRAWS TOO SMALL TO READ, said with the picture. The name of a shape is
 * drawn again at a size that can be read, and the words of a connector are not: they are as small as the picture
 * makes them. How small is reckoned from the drawing and the size of the picture, with no route worked out: each
 * connector's words are taken where the middle between its two ends is.
 */

export interface PictureTaken {
  /** The size of the file, in pixels. */
  width: number
  height: number
  /** The flat view from above, else the 3D view that the diagram opens with. */
  flat: boolean
  /** The largest side that a picture may be asked with. */
  most: number
}

/** Words from this height on, in pixels, can still be read; smaller ones are said, with what draws them as high as a name is drawn again. */
const READ_FROM = 8
/** Words that would have to be so many times as large are asked of a larger picture and not of the drawing. */
const GROWS_AT_MOST = 3

/** How many pixels one unit of the drawing takes where the words of a connector stand. */
type ScaleAt = (at: Vec3) => number

/** A picture is never larger than its size, less the margin on each side, over what it frames. */
function flatScale(view: ArchDocument, { width, height }: PictureTaken): ScaleAt {
  const bounds = visibleNodes(view).map(footprintBounds)
  const long = (ends: number[]): number => {
    const { least, most } = leastAndMost(ends)
    return Math.max(most - least, 1)
  }
  const scale = (1 - FIT_MARGIN) * Math.min(width / long(bounds.flatMap((r) => [r.minX, r.maxX])), height / long(bounds.flatMap((r) => [r.minZ, r.maxZ])))
  return () => scale
}

function scaleIn3d(view: ArchDocument, baseOf: ReturnType<typeof basesOf>, picture: PictureTaken): ScaleAt | null {
  const corners = ({ minX, maxX, minZ, maxZ }: ReturnType<typeof footprintBounds>, y: number): Vec3[] => [minX, maxX].flatMap((x) => [minZ, maxZ].map((z) => ({ x, y, z })))
  const places = visibleNodes(view).flatMap((node) => [0, node.kind === 'zone' || node.kind === 'text' ? 0 : node.size.height].flatMap((up) => corners(footprintBounds(node), baseOf(node) + up)))
  if (view.settings.showLayerPlanes) {
    const heights = layerHeights(view, view.settings.layerSpacing)
    for (const layer of view.layers) if (layer.visible) places.push(...corners(sheetRect(view), heights.get(layer.id) ?? 0))
  }
  const eye = eyeOf(view, places, picture)
  return eye && ((at) => eye.seen(at)?.scale ?? Infinity)
}

/**
 * One sentence on the smallest words of connectors in a picture: how high they are, and what makes them large
 * enough. Null where all of them can be read. `view`: the diagram that the picture is of, as the open content of a document.
 */
export function smallWordsSaid(view: ArchDocument, picture: PictureTaken): string | null {
  const edges = visibleEdges(view).filter(({ label }) => label.trim() !== '')
  if (edges.length === 0) return null
  const baseOf = basesOf(view)
  const scaleAt = picture.flat ? flatScale(view, picture) : scaleIn3d(view, baseOf, picture)
  if (!scaleAt) return null
  const middle = ({ source, target }: EdgeItem): Vec3 => {
    const [a, b] = [view.nodes[source.nodeId], view.nodes[target.nodeId]]
    return { x: (a.position.x + b.position.x) / 2, y: (baseOf(a) + baseOf(b)) / 2, z: (a.position.z + b.position.z) / 2 }
  }
  const drawn = edges.map((edge) => ({ edge, high: connectorTextSize(edge, view.settings) * scaleAt(middle(edge)) }))
  const small = drawn.filter(({ high }) => high < READ_FROM)
  if (small.length === 0) return null
  const least = small.reduce((a, b) => (b.high < a.high ? b : a))
  const grow = NAME_FLOOR / least.high
  const own = small.some(({ edge }) => edge.style.fontSize !== undefined)
  const size = Math.ceil(connectorTextSize(least.edge, view.settings) * grow)
  const said = `The words of ${small.length === 1 ? '1 connector' : `${small.length} connectors`} are too small to read in this picture (about ${Math.max(1, Math.round(least.high))} px high)`
  if (!own && grow <= GROWS_AT_MOST && size <= TEXT_SIZE_BOUNDS.most) return `${said}: { "op": "setSettings", "connectorFontSize": ${size} } makes them ${NAME_FLOOR} px.`
  const [wide, high] = [picture.width, picture.height].map((side) => Math.ceil((side * grow) / 100) * 100)
  if (Math.max(wide, high) <= picture.most) return `${said}: a picture of ${wide} x ${high} px makes them ${NAME_FLOOR} px.`
  return `${said}: take the picture in parts ("shapes" or "layer").`
}

/** That sentence out of all that is said with a picture, where it is the last; null where it is not there. For a tool that says the rest in its own words. */
export const smallWordsAmong = (said: string | undefined): string | null => /The words of \d+ connectors? are too small to read in this picture \(about \d+ px high\): .*$/.exec(said ?? '')?.[0] ?? null
