import { useUI } from '../../store/uiStore'
import { stageOnPage, worldToScreen } from '../bridge'
import { cubeCornerOf, freeNow, legendCornerOf } from '../stage/freeNow'
import { drawnAtRest } from '../stage/Rig'
import { takenCorners } from '../stage/rig/keep'
import type { StageSeen } from './landing'

/**
 * The stage as ./landing.ts reads it: as the camera will draw it once a move of its own that is under way is
 * over. Null where there is no stage. Whoever asks whether shapes can be seen before asking the camera reads it
 * here: a send to another layer (./follow.ts) and the arrangement of one layer (ui/connectors/arrange).
 */
export function stageSeen(): StageSeen | null {
  const stage = stageOnPage()
  if (!stage) return null
  const corner = stage.toPage(0, 0)
  const onPage = drawnAtRest() ?? worldToScreen
  const { showUI, exporting, viewMode } = useUI.getState()
  return {
    width: stage.width,
    height: stage.height,
    // Where a thing can be seen is the camera rig's to say, and it is asked as the page is now: what the bars and
    // cards leave free of the stage, and the corners its own least move keeps a shape out of (the view buttons'
    // in the 3D view while the interface shows, the legend's, the view cube's).
    free: freeNow(true),
    corners: takenCorners(stage, showUI && !exporting && viewMode === '3d', [legendCornerOf(stage), cubeCornerOf(stage)]),
    draws: (point) => {
      const at = onPage(point)
      return at && !at.behind ? { x: at.x - corner.x, y: at.y - corner.y } : null
    },
  }
}
