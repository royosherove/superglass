import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme } from '../../art/registry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument } from '../../model/types'
import { BAR_CORNER, BAR_ROOM } from '../../scene/stage/constants'
import { layerSheet } from '../../scene/stage/sheets/sheetBox'
import { loadSample } from '../index'
import { boxOf, cameraOf, seenOn, stageOf } from './stageTestkit'
import type { Point, Stage } from './stageTestkit'

/** The examples whose saved view “Overview” shows the whole drawing. */
const OVERVIEWS = ['agentcore-on-aws', 'review-bottleneck', 'emails-filtered', 'workflow-3d'] as const

/** The windows a person may well have. */
const WINDOWS = [
  [1280, 720],
  [1280, 800],
] as const

/**
 * The stage of a window as measured in the app at both sizes: the bars above and below it take 30 px more than
 * `stageOf` says, so it is that much shorter.
 */
function stageToday(width: number, height: number): Stage {
  const stage = stageOf(width, height)
  return { width: stage.width, height: stage.height - 30 }
}

/** True where a point is seen on the stage, above the bars at its foot and out of the corner of the view bars. */
function inSight(point: Point, stage: Stage): boolean {
  const onStage = point.x > 0 && point.x < stage.width && point.y > 0 && point.y < stage.height - BAR_ROOM
  const underViewBars = point.x > stage.width - BAR_CORNER.width && point.y > stage.height - BAR_CORNER.height
  return onStage && !underViewBars
}

/** What of a drawing is not whole in sight from its saved view “Overview”: sheets by their layer's name, shapes by their own. */
function hiddenOn(drawn: ArchDocument, stage: Stage): string[] {
  const overview = drawn.views.find((view) => view.name === 'Overview')
  if (!overview) return ['no saved view “Overview”']
  const camera = cameraOf(overview.pose, stage)
  const sheets = drawn.layers.map((layer) => {
    const { minX, maxX, minZ, maxZ } = layerSheet(drawn, layer.id)
    const y = layerElevation(drawn, layer.id)
    return { name: `the sheet “${layer.name}”`, corners: [seenOn(camera, minX, y, minZ, stage), seenOn(camera, maxX, y, minZ, stage), seenOn(camera, maxX, y, maxZ, stage), seenOn(camera, minX, y, maxZ, stage)] }
  })
  const shapes = Object.values(drawn.nodes).map((node) => ({ name: `the shape “${node.label}”`, corners: boxOf(drawn, node, camera, stage) }))
  return [...sheets, ...shapes].filter(({ corners }) => !corners.every((corner) => inSight(corner, stage))).map(({ name }) => name)
}

describe.each(OVERVIEWS)('the saved view “Overview” of the example %s', (id) => {
  describe.each([CLASSIC_THEME, defaultShapeTheme()])('in the %s shapes', (theme) => {
    it.each(WINDOWS)('shows the sheet of every layer and every shape whole, clear of the bars at the foot of the stage, in a window %i by %i', (width, height) => {
      expect(hiddenOn(loadSample(id, theme) as ArchDocument, stageToday(width, height))).toEqual([])
    })
  })
})
