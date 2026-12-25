import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme } from '../../art/registry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, CameraPose } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { BAR_CORNER, BAR_ROOM, CUBE_CORNER } from '../../scene/stage/constants'
import { layerSheet } from '../../scene/stage/sheets/sheetBox'
import { orbitPose } from '../builder'
import { boxOf, cameraOf, seenOn, stageOf } from '../factory/stageTestkit'
import type { Point, Stage } from '../factory/stageTestkit'
import { loadSample } from '../index'
import keptDrawing from './pageLine.json'
import { FACTORY_FOLDER_EXAMPLES } from './ticketLine'

/**
 * The page line of a handbook team opens on a saved view of its own, “Overview”, laid over its kept drawing.
 * These rows hold, by sums and with no scene, what that view shows in the two windows a person may well have,
 * and that the drawing under it is the kept file.
 */
const WINDOWS = [
  [1280, 720],
  [1280, 800],
] as const

/** The stage of a window as measured in the app at both sizes: 30 px lower than `stageOf` says. */
function stageToday(width: number, height: number): Stage {
  const stage = stageOf(width, height)
  return { width: stage.width, height: stage.height - 30 }
}

/** The room that every sheet and shape keeps to the edges of the stage and to the strip of the bars, in px. */
const ROOM = 5
/** The least side of a picture that a shape wears, in px: under it the app draws no sign of its own. */
const SIGN_FLOOR = 14

/**
 * Where the message that names the opened example stands for a few seconds, as measured in the app at both
 * sizes: 256 px across in the middle of the stage, its head 134 px above the foot of the stage.
 */
const OPENING_MESSAGE = { width: 256, above: 134 } as const

/** True where a point stands on the stage with the room, above the bars at its foot and out of the corners of the view bars and of the view cube and of the place of the message of the opening. */
function inSight({ x, y }: Point, stage: Stage): boolean {
  const onStage = x >= ROOM && x <= stage.width - ROOM && y >= ROOM && y <= stage.height - BAR_ROOM - ROOM
  const underViewBars = x > stage.width - BAR_CORNER.width - ROOM && y > stage.height - BAR_CORNER.height - ROOM
  const underViewCube = x > stage.width - CUBE_CORNER.width - ROOM && y < CUBE_CORNER.height + ROOM
  const underMessage = Math.abs(x - stage.width / 2) < OPENING_MESSAGE.width / 2 + ROOM && y > stage.height - OPENING_MESSAGE.above - ROOM
  return onStage && !underViewBars && !underViewCube && !underMessage
}

/** What of the drawing is not whole in sight from a camera: sheets by their layer's name, shapes by their id. */
function cutFrom(drawn: ArchDocument, pose: CameraPose, stage: Stage): string[] {
  const camera = cameraOf(pose, stage)
  const sheets = drawn.layers.map((layer) => {
    const { minX, maxX, minZ, maxZ } = layerSheet(drawn, layer.id)
    const y = layerElevation(drawn, layer.id)
    return { name: `the sheet “${layer.name}”`, corners: [seenOn(camera, minX, y, minZ, stage), seenOn(camera, maxX, y, minZ, stage), seenOn(camera, maxX, y, maxZ, stage), seenOn(camera, minX, y, maxZ, stage)] }
  })
  const shapes = Object.values(drawn.nodes).map((node) => ({ name: `the shape ${node.id}`, corners: boxOf(drawn, node, camera, stage) }))
  return [...sheets, ...shapes].filter(({ corners }) => !corners.every((corner) => inSight(corner, stage))).map(({ name }) => name)
}

/** The shorter side of the box of every shape that wears a picture, in px, the least first. */
function pictureSides(drawn: ArchDocument, pose: CameraPose, stage: Stage): number[] {
  const camera = cameraOf(pose, stage)
  return Object.values(drawn.nodes)
    .filter((node) => node.kind === 'art' || node.kind === 'image')
    .map((node) => {
      const [topLeft, topRight, bottomRight] = boxOf(drawn, node, camera, stage)
      return Math.min(topRight.x - topLeft.x, bottomRight.y - topRight.y)
    })
    .sort((a, b) => a - b)
}

/** The same camera, a part of its way nearer to what it looks at. */
function nearer(pose: CameraPose, part: number): CameraPose {
  const at = (axis: 0 | 1 | 2): number => pose.target[axis] + (pose.position[axis] - pose.target[axis]) * (1 - part)
  return { ...pose, position: [at(0), at(1), at(2)] }
}

const ID = 'open-factory-page-line'
/** The camera of the view, as the pose maker of the examples reckons it. */
const OVERVIEW = orbitPose([74, 60, 122], 35, 40, 4100)
const overviewOf = (drawn: ArchDocument): CameraPose | undefined => drawn.views.find((view) => view.name === 'Overview')?.pose

describe('the saved view “Overview” of the page line of a handbook team', () => {
  describe.each([CLASSIC_THEME, defaultShapeTheme()])('in the %s shapes', (theme) => {
    const drawn = loadSample(ID, theme) as ArchDocument

    it.each(WINDOWS)('shows the sheet of every layer and every shape whole, with room, clear of the bars, the view cube and the message of the opening, in a window %i by %i', (width, height) => {
      const pose = overviewOf(drawn)
      expect(pose).toBeDefined()
      expect(cutFrom(drawn, pose!, stageToday(width, height))).toEqual([])
    })

    it.each(WINDOWS)('shows every picture that a shape wears 14 px or more on its shorter side, in a window %i by %i', (width, height) => {
      const pose = overviewOf(drawn)
      expect(pose).toBeDefined()
      expect(pictureSides(drawn, pose!, stageToday(width, height)).filter((side) => side < SIGN_FLOOR)).toEqual([])
    })

    it.each(WINDOWS)('has no room to spare for a camera one part in five nearer, in a window %i by %i', (width, height) => {
      const pose = overviewOf(drawn)
      expect(pose).toBeDefined()
      expect(cutFrom(drawn, nearer(pose!, 1 / 5), stageToday(width, height))).not.toEqual([])
    })
  })

  it('is held to pictures on all 22 shapes in the shapes that the example opens in', () => {
    const drawn = loadSample(ID) as ArchDocument
    expect(pictureSides(drawn, overviewOf(drawn)!, stageToday(1280, 720))).toHaveLength(22)
  })

  it('looks from 35 degrees round and 40 up, 4,100 units from the point that it looks at', () => {
    expect(overviewOf(loadSample(ID) as ArchDocument)).toEqual(OVERVIEW)
  })
})

describe('the drawing of the page line of a handbook team', () => {
  const { build } = FACTORY_FOLDER_EXAMPLES.pageLine

  it('is the kept drawing with one saved view more and nothing else', () => {
    const { views, id: _id, ...rest } = build()
    const { views: keptViews, id: _keptId, ...keptRest } = keptDrawing
    expect(rest).toEqual(keptRest)
    expect(keptViews).toEqual([])
    expect(views.map(({ id, name }) => ({ id, name }))).toEqual([{ id: 'v_overview', name: 'Overview' }])
  })

  it('gives its saved view an id that nothing of the kept drawing bears', () => {
    expect(JSON.stringify(keptDrawing)).not.toContain('"v_overview"')
  })

  it('hands every load a view of its own: a change of one is not seen in the next', () => {
    const first = build()
    first.views[0].pose.position[0] += 1
    first.views[0].name = 'Turned'
    expect(build().views[0]).toEqual({ id: 'v_overview', name: 'Overview', pose: OVERVIEW })
  })

  it('reads the kept drawing as its file holds it, with no saved view, with no repair and no warning', () => {
    const read = parseDocument(JSON.stringify(keptDrawing))
    expect([read.repairs, read.warnings]).toEqual([0, []])
    expect(read.doc.views).toEqual([])
  })

  it('lays no saved view over the ticket line of a help desk', () => {
    expect(FACTORY_FOLDER_EXAMPLES.ticketLine.build().views).toEqual([])
  })
})
