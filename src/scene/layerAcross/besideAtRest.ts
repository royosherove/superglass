import { sheetBoxKept } from '../../model/layerSheet'
import type { ArchDocument, ID } from '../../model/types'
import { isNodeShown } from '../../store/selectors'
import { movesFromPhaseOn } from '../handles/laterShape'
import { barStopsOf } from '../interaction/gestures/barStops'
import { moveSet } from '../interaction/zones'
import { sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { acrossFrom } from './across'

/**
 * Whether a plain drag of the selected shapes, as they stand at rest, could take all of them to a layer beside
 * theirs: the status bar says so before anything is held. The question is the one that a drag asks as it begins
 * (./across.ts), with what a drag by the body would hand it: the shapes that would move, zones with what stands
 * in them, and a selected shape of those as the shape in hand. So the bar never reckons a sheet of its own.
 *
 * No where the drag would not cross, or would leave some of the selection behind: no selected shape may move;
 * one bar of a Sankey keeps to the room of its Sankey; the shapes that would move stand on more than one layer,
 * of which only those of the shape in hand would go; no layer beside takes a thing (a locked one answers the
 * drag only to say that it is locked); and the layer of the shapes keeps no box of its sheet while every such
 * sheet lies around the whole drawing, where that one sheet holds every place a thing could be dragged to.
 */
export function besideTakes(doc: ArchDocument, selected: readonly ID[]): boolean {
  const moving = moveSet(doc, selected, true).filter(isNodeShown)
  const inHand = new Set(moving)
  const lead = selected.find((id) => inHand.has(id))
  // The Sankey's answer has a sentence for a bar that stops: nobody is told it here.
  if (lead === undefined || barStopsOf(doc, moving, () => {})) return false
  const across = acrossFrom(doc, moving, lead, movesFromPhaseOn(moving))
  if (!across || across.block.length < moving.length) return false
  const keepsBox = doc.layers.some((layer) => layer.id === across.from && sheetBoxKept(layer) !== null)
  return (sheetsFitOwnShapes() || keepsBox) && across.sheets.some((sheet) => sheet.id !== across.from)
}
