import { FIT_MARGIN } from '../geometry/fitMargin'
import { basesOf, footprintBounds, rectUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleEdges, visibleNodes } from '../model/layers'
import { liesApart, openLaidApart } from '../model/layersApart'
import { connectorTextSize, TEXT_SIZE_BOUNDS } from '../model/textSize'
import type { ArchDocument, CameraPose, EdgeItem, Vec3 } from '../model/types'
import { rowNameGrowth, rowNames, rowNamesBox } from '../scene/stage/sheets/rowNames'
import { fittedScale } from './fittedScale'
import type { ScaleAt } from './fittedScale'
import { NAME_FLOOR, READ_FROM } from './pictureNames'
import { inPartsTaken, sizeToRead } from './smallNames'
import type { NamesPictured, WordsPictured } from './smallNames'

/**
 * THE WORDS OF CONNECTORS THAT A PICTURE DRAWS TOO SMALL TO READ, said with the picture. The name of a shape is
 * drawn again at a size that can be read, and the words of a connector are not: they are as small as the picture
 * makes them. How small is reckoned from the drawing and the size of the picture, with no route worked out: each
 * connector's words are taken where the middle between its two ends is.
 */

export interface PictureTaken extends Omit<NamesPictured, 'words'> {
  /** The flat view from above, else the 3D view. */
  flat: boolean
  /** The camera of a 3D picture that was asked with one; the usual view where it has none. */
  pose?: CameraPose
}

/** Words that would have to be so many times as large are asked of parts of the drawing and not of a larger text. */
const GROWS_AT_MOST = 3

/** How often the scale is reckoned again with the names of the layers as large as the scale before has them, as the picture itself is fitted. */
const NAME_ROUNDS = 5

/**
 * A flat picture is never larger than its size, less the margin on each side, over what it frames: the shapes where
 * the picture has them, and left of them the names of the layers where those are laid apart.
 */
function flatScale(view: ArchDocument, { width, height, layerNames }: PictureTaken): ScaleAt | null {
  const drawn = openLaidApart(view)
  const shapes = visibleNodes(drawn).reduce<Rect2 | null>((all, shape) => rectUnion(all, footprintBounds(shape)), null)
  if (shapes === null) return null
  const fitted = ({ minX, maxX, minZ, maxZ }: Rect2): number => (1 - FIT_MARGIN) * Math.min(width / Math.max(maxX - minX, 1), height / Math.max(maxZ - minZ, 1))
  const names = layerNames && liesApart(view) ? rowNames(drawn) : []
  let scale = fitted(shapes)
  for (let round = 0; names.length > 0 && round < NAME_ROUNDS; round++) scale = fitted(rectUnion(shapes, rowNamesBox(names, shapes.minX, rowNameGrowth(names, scale))!))
  return () => scale
}

/**
 * The words of connectors that a picture draws too small to read. What is said of them is how high the smallest are,
 * and what makes them large enough: a larger picture, and a larger text of the drawing only where no picture that may be
 * asked is large enough. Null where all of them can be read. `view`: the diagram that the picture is of, as the open content of a document.
 */
export function wordsPictured(view: ArchDocument, picture: PictureTaken): WordsPictured | null {
  const edges = visibleEdges(view).filter(({ label }) => label.trim() !== '')
  if (edges.length === 0) return null
  const baseOf = basesOf(view)
  const scaleAt = picture.flat ? flatScale(view, picture) : fittedScale(view, picture, picture.pose)
  if (!scaleAt) return null
  const middle = ({ source, target }: EdgeItem): Vec3 => {
    const [a, b] = [view.nodes[source.nodeId], view.nodes[target.nodeId]]
    return { x: (a.position.x + b.position.x) / 2, y: (baseOf(a) + baseOf(b)) / 2, z: (a.position.z + b.position.z) / 2 }
  }
  const drawn = edges.map((edge) => ({ edge, high: connectorTextSize(edge, view.settings) * scaleAt(middle(edge)) }))
  const small = drawn.filter(({ high }) => high < READ_FROM)
  if (small.length === 0) return null
  const least = small.reduce((a, b) => (b.high < a.high ? b : a))
  const found = `The words of ${small.length === 1 ? '1 connector' : `${small.length} connectors`} are too small to read in this picture (about ${Math.max(1, Math.floor(least.high))} px high)`
  const grow = NAME_FLOOR / least.high
  const own = small.some(({ edge }) => edge.style.fontSize !== undefined)
  const size = Math.ceil(connectorTextSize(least.edge, view.settings) * grow)
  const inTheDrawing = !own && grow <= GROWS_AT_MOST && size <= TEXT_SIZE_BOUNDS.most
  const noPicture = (): string => (inTheDrawing ? `{ "op": "setSettings", "connectorFontSize": ${size} } makes them ${NAME_FLOOR} px and changes the drawing: labels may then need more room.` : inPartsTaken(picture))
  const said = (step?: string): string => `${found}: ${step ?? sizeToRead(grow, picture) ?? noPicture()}`
  return { count: small.length, grow, said }
}

const SMALL_AT = /The (?:(?:names? of (?:(?:all |\d+ of the )?\d+) shapes? (?:is|are)|words of \d+ connectors? are) too small to read in this picture \(about \d+ px high\)[:.,]|names? of \d+ shapes? (?:is|are) partly hidden in this picture by the shapes before them:|titles? of \d+ zones? (?:is|are) (?:partly )?hidden in this picture by the shapes before (?:it|them):|(?:titles? of \d+ zones?|names? of \d+ layers?)(?: and the names? of \d+ layers?)? cannot be read in this picture:).*$/

/** What is said of hidden titles, small names and small words out of all that is said with a picture, where it stands last; null where it is not there. For a tool that says the rest in its own words. */
export const smallWordsAmong = (said: string | undefined): string | null => SMALL_AT.exec(said ?? '')?.[0] ?? null
