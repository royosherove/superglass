import { factoryGraph, stageScope } from '../../factory/runStore'
import { layerElevation } from '../../model/layers'
import { lanesOf } from '../../lanes'
import type { ArchDocument, ID } from '../../model/types'
import { laidHere } from '../../ui/lanes/memory'
import { NO_TEAM_LANE, teamLanes } from '../../ui/lanes/teams'
import { stackSheet } from '../stage/sheets/sheetBox'
import { lanesToDraw } from './laneRules'
import type { DrawnLane } from './laneRules'

/** The layers whose eye is open, each with the height of its sheet, from the lowest up. */
export function shownSheets(doc: ArchDocument): Array<{ id: ID; y: number }> {
  return doc.layers
    .filter((layer) => layer.visible)
    .map((layer) => ({ id: layer.id, y: layerElevation(doc, layer.id) }))
    .sort((a, b) => a.y - b.y)
}

/**
 * The lanes of the drawing on the stage: of a drawing that a press of this browser laid in lanes and that still
 * stands so (`laidHere`: one whose teams only happen to stand in rows claims no lanes), read from where its
 * shapes stand. The shapes that stay aside at the
 * press do not count here either: locked ones, those on a hidden or locked layer, and those off the stage
 * under "Show only" (`shown`: null when everything is shown).
 */
export function lanesOnStage(doc: ArchDocument, shown: readonly ID[] | null): DrawnLane[] {
  const scope = stageScope()
  if (laidHere(doc, scope) === null) return []
  const { lanes, laneOf } = teamLanes(doc, factoryGraph(), scope)
  const open = new Set(doc.layers.filter((layer) => layer.visible && !layer.locked).map((layer) => layer.id))
  const onStage = shown === null ? null : new Set(shown)
  const standing = lanesOf(doc, (node) => (!node.locked && open.has(node.layerId) && (onStage === null || onStage.has(node.id)) ? laneOf(node) : null), lanes)
  const lowestFirst = shownSheets(doc).map((sheet) => sheet.id)
  return lanesToDraw(standing, stackSheet(doc), lowestFirst, (key) => (key === NO_TEAM_LANE ? null : (lanes.find((lane) => lane.key === key)?.title ?? null)))
}
