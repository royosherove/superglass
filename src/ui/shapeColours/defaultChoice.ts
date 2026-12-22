import { shapeIntoLook, shapeOutOfLook } from '../../look/palette'
import type { LookOf } from '../../look/palette'
import { withFillChosen } from '../../model/fillRun'
import { colourParts, defaultFillPatch, drawnFill, wearsDefaultFill } from '../../model/shapeColours'
import type { NodeItem } from '../../model/types'
import type { FirstChoice } from '../kit'
import { DEFAULT, DEFAULT_SAYS } from './words'
import { restyle } from './write'

/**
 * The shape as "Default" leaves it: as it was drawn it takes the background a new shape of its kind comes in
 * (model/shapeColours.ts), and then comes in the look of its drawing as a new shape does (look/joins.ts).
 */
function byDefault(node: NodeItem, drawing: LookOf): NodeItem {
  const drawn = shapeOutOfLook(node, drawing)
  const patch = defaultFillPatch(drawn)
  return patch ? shapeIntoLook({ ...drawn, style: withFillChosen(drawn, patch).style }, drawing) : node
}

/**
 * "Default", the first choice of every palette that picks the background of shapes: each shape gives up the
 * colour a person gave it and wears the one a new shape of its kind has in this drawing, in one undo step
 * however unlike the shapes. Null where no shape has a background.
 */
export function defaultChoice(nodes: readonly NodeItem[], drawing: LookOf): FirstChoice | null {
  const filled = nodes.filter((node) => colourParts(node).background.field !== null)
  if (filled.length === 0) return null
  const colours = new Set(filled.map((node) => drawnFill(byDefault(node, drawing)).toLowerCase()))
  const ids = filled.map((node) => node.id)
  return {
    word: DEFAULT,
    title: DEFAULT_SAYS,
    color: colours.size === 1 ? [...colours][0] : undefined,
    checked: filled.every((node) => wearsDefaultFill(shapeOutOfLook(node, drawing))),
    pick: () => restyle(ids, (node) => byDefault(node, drawing).style, drawing.palette !== undefined),
  }
}
