import { officialArtwork, officialArtworkAtHand } from '../../art'
import type { Artwork } from '../../art/parse'
import { signOf } from '../../cornerMark/signs'
import { zoneSignSide } from '../../geometry/zoneTitle'
import { answersRadius, radiusDrawn } from '../../model/radiusWord'
import type { NodeItem, Size3 } from '../../model/types'
import { cornerTitle, LABEL_LIFT } from '../nodes/labelLayout'
import { lineHeightOf } from '../nodes/textFit'
import { markSeen } from './markRules'
import type { MarkSeat } from './markRules'

/**
 * The picture that a zone wears before its title, on the stage: which picture, how large, where it sits and
 * where it ends. It is one of the marks of the stage (./markMesh.ts), printed from the paths of the picture
 * that the app ships, in the picture's own colours.
 *
 * While the set of the picture has not come the zone wears nothing and its title begins where the title of a
 * plain zone does: nothing is ever drawn in the place of the picture.
 */

/** What of a zone says which picture it wears and how large. */
export type SignedZone = Pick<NodeItem, 'kind' | 'concept' | 'label' | 'style'>

/** The picture of a zone as the stage draws it. */
export interface StageSign {
  /** The id of the picture among those the app ships. */
  artwork: string
  art: Artwork
  /** The side of the square it is drawn in, in units of the drawing: a line and a half of the title. */
  side: number
  /** The size of the letters of that title, in units of the drawing. */
  letters: number
  /** The corner radius that the style of the zone says, for a kind whose corners follow it: the picture stands past the arc of that corner. */
  corner?: number
}

/** The picture this shape wears before its title, or null: a shape that wears none, and a zone whose picture has not come. */
export function signOnStage(zone: SignedZone): StageSign | null {
  const sign = signOf(zone)
  if (!sign) return null
  // Asking for the picture starts the download of its set. What is answered meanwhile is not drawn.
  officialArtwork(sign.artwork)
  const art = officialArtworkAtHand(sign.artwork)
  const letters = zone.style.fontSize
  const corner = answersRadius(zone.kind) ? zone.style.radius : undefined
  return art && { artwork: sign.artwork, art, side: zoneSignSide(letters * lineHeightOf(zone.label, zone.style.font)), letters, corner }
}

/** How wide the picture before the title of this shape is on the stage: 0 where it wears none. */
export function signSide(zone: SignedZone): number {
  return signOnStage(zone)?.side ?? 0
}

/** The corner radius that a zone draws where it stands this wide and deep and its style says `corner`: at most half its short side. */
export const signCorner = (stands: Size3, corner: number | undefined): number | undefined => radiusDrawn('zone', stands, { radius: corner })

/** How far the picture stands in from the west edge of a zone that stands this wide: past the arc of a corner of `radius`, before a title with these `letters`. */
const inset = (stands: Size3, side: number, radius?: number, letters = 0): number => cornerTitle(stands, letters, side, radius).sign + stands.width / 2

/**
 * The seat of the picture in a zone that stands this wide and deep: its north-west corner where the rule of
 * the title puts a sign, as wide as `side`. Zoomed out it grows from that corner so that it stays readable, as
 * every mark does, for as long as the zone has room for it beside the same inset on the far side. `radius`: the
 * corner radius that the zone draws, where its style says one. `letters`: the size of the letters of the title
 * that it stands before, by which the rule of the title seats both in a narrow zone.
 */
export function signSeat(stands: Size3, side: number, radius?: number, letters = 0): MarkSeat {
  const corner = cornerTitle(stands, letters, side, radius)
  const room = Math.max(side, Math.min(stands.width, stands.depth) - 2 * inset(stands, side, radius, letters))
  return { x: corner.sign, y: stands.height + LABEL_LIFT, z: corner.z, towardX: -1, towardZ: -1, across: side, room }
}

/**
 * How far east of the north-west corner of its zone the picture ends, in pixels of a stage where one unit of
 * the zone covers `pixelsPerUnit`: a readable title in that corner begins past it. 0 where the zone wears no
 * picture, and where the zone is too small on the screen for the picture to be drawn.
 */
export function signEndsAt(zone: SignedZone, stands: Size3, pixelsPerUnit: number): number {
  const side = signSide(zone)
  if (side === 0) return 0
  const radius = radiusDrawn(zone.kind, stands, zone.style)
  const letters = zone.style.fontSize
  const seen = markSeen(signSeat(stands, side, radius, letters), pixelsPerUnit)
  return seen.strength > 0 ? inset(stands, side, radius, letters) * pixelsPerUnit + seen.across : 0
}
