import { amountSaid, readSankeys } from '../../model/sankey'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { lineWidth } from '../names/nameRules'
import { bandEdges, bandsStanding, type BandEdges, type BandsStanding } from './bandAt'
import { edgesBeside, platePlace } from './pickedOutline'

const { size: SIZE, platePad: PAD } = SANKEY_PICTURE.words

/** How far over the band the plate with its amount lies: the band is see-through and must not be painted over the plate. */
const PLATE_OVER = 1

/** How many times its size the plate is drawn at the most, to be read: seen nearly from its edge a lying plate is read at no size. */
export const PLATE_GROWS = 3

/** The edges that the outline of a band runs along: its own two edges, or for a band drawn as a line the two beside it; none for a band that is not seen. */
export function outlineOf(standing: readonly BandsStanding[], id: ID): BandEdges | null {
  const line = standing.flatMap(({ thin }) => thin).find((thin) => thin.id === id)
  return line ? edgesBeside(line) : bandEdges(standing, id)
}

/** The plate that says this amount on a band with these edges: its middle on the stage, as high as the band stands under the plate at its largest, and how wide its words are. */
export function plateOver(edges: BandEdges, amount: string): { at: Vec3; width: number } {
  const width = lineWidth(amount, SIZE, 'bold')
  const at = platePlace(edges, (width + PAD * 2) * PLATE_GROWS)
  return { at: { ...at, y: at.y + PLATE_OVER }, width }
}

/** The middle of the plate of a band as the band is drawn in this drawing; null for a connector that is no band and for a band that is not seen. */
export function amountPlateAt(doc: ArchDocument, id: ID): Vec3 | null {
  const read = readSankeys(doc)
  const band = doc.edges[id]
  if (!band || !read.isBand(band)) return null
  const edges = outlineOf(bandsStanding(doc), id)
  return edges && plateOver(edges, amountSaid(band.value, read.sankeyOf(id)?.unit)).at
}
