import { currentDoc, dropPoint, snapPoint } from '../../commands/context'
import { adviseFactory } from '../../factory/advice'
import { readFactory } from '../../factory/engine'
import type { InsertHints } from '../../model/block'
import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import { phaseOfNew } from '../../model/phases'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../../model/types'
import { bridge, screenToPlane, stageOnPage } from '../../scene/bridge'
import { BADGE_HEIGHT } from '../../scene/factory/badgePaint'
import { BADGE_UNDER } from '../../scene/factory/badgeRules'
import { textBoxesOf } from '../../scene/factory/stageText'
import { nameBox, nameOnStage } from '../../scene/nodes/labelLayout'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'
import { stepsThatCannot } from '../wrap/commands'

/** The box round some points of a layer. */
function boxRound(points: readonly Vec2[]): Rect2 {
  const xs = points.map((point) => point.x)
  const zs = points.map((point) => point.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** Where the name written under a shape lies in plan (`nameOnStage`); null where it has none there. */
function nameInPlan(node: NodeItem): Rect2 | null {
  const name = nameOnStage(node)
  return name ? nameBox(name) : null
}

/**
 * Where the lines under shapes lie in plan on a layer, as the stage drew them last. A line is of the screen
 * (as many pixels at every zoom and every slant), so the room it takes of a layer is the camera's to say: in
 * 3D a line covers several times the depth it covers in the flat view.
 */
function linesInPlan(doc: ArchDocument, layerId: ID): Rect2[] {
  const stage = stageOnPage()
  if (!stage) return []
  const height = layerElevation(doc, layerId)
  return textBoxesOf('badges').flatMap((box) => {
    const corners = [box.x, box.x + box.width].flatMap((x) =>
      [box.y, box.y + box.height].flatMap((y) => {
        const page = stage.toPage(x, y)
        return screenToPlane(page.x, page.y, height) ?? []
      }),
    )
    // A line with a corner the camera sees no point of the layer under lies on nothing of it.
    return corners.length === 4 ? [boxRound(corners)] : []
  })
}

/** As wide as the line under a shape usually is ("3 at once, 10 min"), in pixels of the stage: what lands has no line drawn yet to measure. */
const LINE_WIDE = 120

/**
 * The room in plan, on a layer, that the line under a shape that lands will take, measured at the middle of
 * what is seen: under its name, as wide and as deep as a line is on the screen. Null while no stage is up.
 */
function lineRoom(doc: ArchDocument, node: NodeItem, layerId: ID): Rect2 | null {
  const stage = stageOnPage()
  if (!stage) return null
  const height = layerElevation(doc, layerId)
  const seen = (right: number, down: number): Vec2 | null => {
    const page = stage.toPage(stage.width / 2 + right, stage.height / 2 + down)
    return screenToPlane(page.x, page.y, height)
  }
  const [middle, east, south] = [seen(0, 0), seen(LINE_WIDE / 2, 0), seen(0, BADGE_UNDER + BADGE_HEIGHT)]
  if (!middle || !east || !south) return null
  const half = Math.hypot(east.x - middle.x, east.z - middle.z)
  const top = (nameInPlan(node) ?? footprintBounds(node)).maxZ
  return { minX: node.position.x - half, maxX: node.position.x + half, minZ: top, maxZ: top + Math.hypot(south.x - middle.x, south.z - middle.z) }
}

/**
 * Where a block that is wired to nothing is asked for on a layer: under the pointer where it was last seen
 * within the stage, else the middle of what is seen. `dropPoint` alone will not do: the list of commands and
 * the dialog lie over the stage, and the stage counts a pointer that rests under them as gone.
 */
export function pointedAt(layerId: ID): Vec2 {
  const stage = stageOnPage()
  const { clientX, clientY } = bridge.pointer
  const corner = stage?.toPage(0, 0)
  const within = stage && corner && clientX > corner.x && clientX < corner.x + stage.width && clientY > corner.y && clientY < corner.y + stage.height
  const hit = within ? screenToPlane(clientX, clientY, layerElevation(currentDoc(), layerId)) : null
  return hit ? snapPoint({ x: hit.x, z: hit.z }) : dropPoint(layerId)
}

/**
 * What only the app knows of an insert, handed to the model (model/block.ts reads no engine and no camera): the
 * engine's count of the steps that cannot happen, by the reader the app has for Unwrap, the grid, and where the
 * names and the lines under shapes lie. Basic tells no story and draws no line: neither is counted there. And
 * the phase in hand, as the store hands it: what the dialog and the toast say is of the plan that is carried out.
 */
export function insertHints(doc: ArchDocument): InsertHints {
  const phase = phaseOfNew(doc, undefined, useDoc.getState().phaseForNew)
  return {
    ...(phase ? { phase } : {}),
    ...(useUI.getState().appMode === 'basic' ? {} : { cannotHappen: stepsThatCannot, written: (layerId: ID) => linesInPlan(doc, layerId), lineUnder: (node: NodeItem, layerId: ID) => lineRoom(doc, node, layerId) }),
    ...(doc.settings.snapToGrid ? { grid: doc.settings.gridSize } : {}),
    names: nameInPlan,
  }
}

/**
 * The open diagram with each shape under the name that the stage draws, and nothing else changed; the diagram
 * itself where the stage draws the names of the file. For the sentences of an insert alone: the insert is planned
 * on the diagram itself, and what it writes has the names of the file.
 */
export function namedAsDrawn(doc: ArchDocument): ArchDocument {
  const drawn = withShapesOnStage(doc)
  const renamed = Object.values(doc.nodes).filter((shape) => drawn.nodes[shape.id].label !== shape.label)
  if (renamed.length === 0) return doc
  return { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(renamed.map((shape) => [shape.id, { ...shape, label: drawn.nodes[shape.id].label }])) } }
}

/** What Build lists under "Will not run" and "Worth fixing", each in its own words, of the drawing of the store by the names that the stage draws. None where the engine cannot read the drawing. */
export function toFix(doc: ArchDocument): string[] {
  try {
    return adviseFactory(doc, graphAsDrawn(readFactory(doc)))
      .filter((row) => row.level === 'error' || row.level === 'warning')
      .map((row) => row.say)
  } catch {
    return []
  }
}
