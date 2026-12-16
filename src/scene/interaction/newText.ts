import { FONT_STEPS } from '../../commands/styleOps'
import { joinsLook } from '../../look/joins'
import { createNode } from '../../model/defaults'
import { layerElevation } from '../../model/layers'
import type { ID, NodeItem, Vec2 } from '../../model/types'
import { getDoc } from '../../store/docStore'
import type { PlacingSpec } from '../../store/uiStore'
import { worldToScreen } from '../bridge'
import { viewScale } from '../overlay/labelPlacement'

/**
 * A NEW FREE TEXT IS AS LARGE AS ITS WORDS READ WHERE IT IS DROPPED.
 *
 * A free text is nothing but its words, drawn at their size in the drawing's units: it has no name that is
 * drawn once more at a size that reads (../names), and the field its words are typed in is never under 11 px
 * (`MIN_FONT_PX` of ../overlay/labelPlacement.ts). So on a drawing that is seen whole the words would be typed
 * in a field that reads and then stand a few px tall on the drawing. A text that a person drops is therefore
 * made so much larger that its words stand `NEW_TEXT_PX` tall on the page where it lands, its box with them:
 * the field is the text's own size, and what was typed stands there at that size when the field closes.
 *
 * Only as it is dropped: afterwards the text is a shape of the drawing like any other, small when the view is
 * far and large when it is near, and its size is the person's to change. A text that lands where its words read
 * already is as it is made, and so is every other kind: a sticky note has a body to be found by.
 */

/** How tall the words of a free text stand on the page at the least where it is dropped, in px. */
export const NEW_TEXT_PX = 16

/** The largest size of the words that a drop gives: what the field of a text's size takes at the most (`FONT_SIZE_MAX` of src/ui/inspector/quickActions.ts). */
export const NEW_TEXT_MOST = 200

/**
 * The size and the style of a text whose words read at `scale` px a unit: the first step of the ladder of text
 * sizes (`FONT_STEPS`) at which they stand `NEW_TEXT_PX` tall, past the ladder the whole number at which they
 * do, and `NEW_TEXT_MOST` at the most; the box grows by as much as the words. Undefined where the words read
 * as they are, and where the view gives no scale.
 */
export function grownToRead(text: Pick<NodeItem, 'size' | 'style'>, scale: number | null): Pick<NodeItem, 'size' | 'style'> | undefined {
  if (scale === null || !Number.isFinite(scale) || scale <= 0) return undefined
  const { fontSize } = text.style
  const reads = NEW_TEXT_PX / scale
  if (fontSize >= reads - 1e-6) return undefined
  const grown = Math.min(NEW_TEXT_MOST, FONT_STEPS.find((step) => step >= reads - 1e-6) ?? Math.ceil(reads - 1e-6))
  const by = grown / fontSize
  return {
    size: { ...text.size, width: Math.round(text.size.width * by), depth: Math.round(text.size.depth * by) },
    style: { ...text.style, fontSize: grown },
  }
}

/**
 * What a free text is given as it is dropped at a point of a layer, for whoever drops it (a press with the text
 * in the hand, Enter with it in the hand, the stage's own menu): its whole size and style where the words would
 * not read there, to be laid over what the drop makes. Undefined for every other shape, for a text that reads
 * as it is made, and for a text of a person's own, which lands as it was kept.
 */
export function newTextLook(spec: PlacingSpec, layerId: ID, at: Vec2): Pick<NodeItem, 'size' | 'style'> | undefined {
  if (spec.kind !== 'text' || spec.own || spec.concept || spec.imageSrc) return undefined
  const where = { x: at.x, y: layerElevation(getDoc(), layerId), z: at.z }
  return grownToRead(joinsLook(createNode({ kind: 'text', layerId, drawing: getDoc().settings }), getDoc().settings), viewScale(where, worldToScreen))
}
