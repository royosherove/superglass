import { paintedArtwork } from '../../art/painted'
import { artworkParts } from '../../geometry/shapes3d'
import { nodeLabelPlacement } from '../../model/defaults'
import { nodeStandingHeight } from '../../model/geometry'
import type { Color, NodeItem } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import { artFaceSpot, standingFaceSpot } from '../nodes/labelLayout'
import { standingBlock } from './textsAndNotes'
import type { LabelView, WordsBlock } from './textsAndNotes'

/** The tag that carries the name of a shape over it, and where its foot stands from the middle of the shape, on the ground. */
export type TagBlock = WordsBlock & { x: number; z: number }

/**
 * The tag of the name of a shape where the names of the drawing float: in the 3D view a name that belongs on
 * the face of its shape stands on a tag over the shape (`FloatingLabel`). An artwork shape carries it over the
 * whole of its relief, at the spot of the name on its face. `canvas`: what the drawing is drawn on. Null for a
 * text or a note, for a name with another place (under its shape, in the corner of a zone), for no words, and
 * where the names lie: a name that only a low camera lifts onto a tag is not on it by the drawing's word.
 */
export function tagStanding(node: NodeItem, view: LabelView, canvas: Color): TagBlock | null {
  if (!view.in3d || !view.floats || wordsAreAll(node) || nodeLabelPlacement(node) !== 'face') return null
  const art = node.kind === 'art' ? paintedArtwork(node, canvas) : null
  const relief = art && artworkParts(art, node.size, node.style.fill)
  const block = standingBlock(node, Math.max(nodeStandingHeight(node), relief?.height ?? 0))
  const spot = relief && standingFaceSpot(node, artFaceSpot(relief.relief, node.size, node.style.fontSize))
  return block && { ...block, x: spot?.x ?? 0, z: spot?.z ?? 0 }
}
