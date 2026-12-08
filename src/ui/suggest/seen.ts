import { Vector3 } from 'three'
import type { Object3D } from 'three'
import { footprintBounds, footprintCorners, nodeBaseY, nodeStandingTopY, nodeTopY, rotateLocal } from '../../model/geometry'
import { isNodeEditable, layerById } from '../../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { bridge, worldToScreen } from '../../scene/bridge'
import { DOT_REACH } from '../../scene/factory/badgeRules'
import { stageBars, textBoxes } from '../../scene/factory/stageText'
import { gizmoStand } from '../../scene/handles/crowding'
import { heightDraws, heightHandleAt, plateSide } from '../../scene/handles/heightStand'
import { ARROW_HEAD, AXIS_TO, CORNER_SIZE, KNOB_EAST, KNOB_SIZE } from '../../scene/handles/metrics'
import { DOT_SIDES } from '../../scene/interaction/dots'
import { placeDot } from '../../scene/interaction/view/dotPlacement'
import { nameRoom } from '../../scene/nodes/labelLayout'
import { EYE_HOST_ATTRIBUTE } from '../../scene/stage/sheets/eyeHost'
import { HIT_SLOP } from '../../scene/stage/sheets/tabHit'
import { raisedOnScreen, screenBounds } from '../inspector/anchor'
import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'
import { layerSignBox } from '../layerSign/box'
import { asBox, shapeOnScreen, stageOnScreen } from '../whatIs/onStage'
import type { Room } from './place'

/**
 * What the window shows around a shape, gathered and never guessed, in pixels of the window: what ./place.ts
 * chooses the offers' place among. THE SHAPE'S OWN THINGS ARE COUNTED WHETHER THEY ARE DRAWN NOW OR NOT (its
 * dots, its grips and turn handle, the room of its name, and in 3D its move arrows and the handle of its height
 * with its plate), so that the offers stand in one place while its name is typed and after. A CONNECTOR IS NOT
 * COUNTED: the box of a slanted line is the whole rectangle round it, and an offer's ground is opaque.
 *
 * The dots and the name's room are read as src/ui/whatIs/WhatIsCard.tsx reads them (`dotsOnScreen`,
 * `nameUnderOnScreen`, private there), and the layers' name tags as src/scene/names/ShapeNames.tsx reads them
 * (in its frame, private there): second writings, named to the lead for the craft list.
 */

/** A box round a point of the window. */
const round = (at: { x: number; y: number }, reach: number): Box => ({ left: at.x - reach, top: at.y - reach, width: 2 * reach, height: 2 * reach })

const grown = (box: Box, by: number): Box => ({ left: box.left - by, top: box.top - by, width: box.width + 2 * by, height: box.height + 2 * by })

/** The points of the world as a box of the window; null while the camera sees none of them. */
const onScreen = (points: readonly Vec3[]): Box | null => asBox(screenBounds(points, worldToScreen))

/** The shape's body alone, without the name under it. */
function bodyOnScreen(doc: ArchDocument, node: NodeItem): Box | null {
  const corners = footprintCorners(node)
  return onScreen([nodeBaseY(doc, node), nodeTopY(doc, node)].flatMap((y) => corners.map((corner) => ({ x: corner.x, y, z: corner.z }))))
}

/** The room of the name that lies under the shape, where the scene draws that name at any zoom. */
function nameOnScreen(doc: ArchDocument, node: NodeItem): Box | null {
  const room = nameRoom(node)
  if (!room) return null
  const y = nodeBaseY(doc, node)
  const corners = [-room.halfWidth, room.halfWidth].flatMap((x) => [room.top, room.bottom].map((z) => rotateLocal(node, x, z)))
  return onScreen(corners.map((corner) => ({ x: node.position.x + corner.x, y, z: node.position.z + corner.z })))
}

const dotAt = new Vector3()

/** The shape's four connection dots, each as far as a dot reaches, by the side it stands on. */
function dotsOnScreen(doc: ArchDocument, node: NodeItem): Box[] {
  const root = bridge.root
  if (!root) return []
  return DOT_SIDES.flatMap((side) => {
    placeDot(doc, node, side, root.camera, root.size, dotAt)
    const seen = worldToScreen(dotAt)
    return seen && !seen.behind ? [round(seen, DOT_REACH)] : []
  })
}

/** The turn handle, which stands outside the north-east corner of the shape's top: as far round that corner as it reaches. */
function knobOnScreen(doc: ArchDocument, node: NodeItem): Box | null {
  const corner = rotateLocal(node, node.size.width / 2, -node.size.depth / 2)
  const seen = worldToScreen({ x: node.position.x + corner.x, y: nodeTopY(doc, node), z: node.position.z + corner.z })
  return seen && !seen.behind ? round(seen, KNOB_EAST + KNOB_SIZE / 2) : null
}

/** In 3D: the three move arrows, as far round their foot as the longest reaches. */
function arrowsOnScreen(doc: ArchDocument, node: NodeItem): Box | null {
  const root = bridge.root
  if (!root) return null
  const turn = root.camera.matrixWorld.elements
  const stand = gizmoStand(footprintBounds(node))
  const foot = raisedOnScreen({ x: stand.corner.x, y: nodeStandingTopY(doc, node), z: stand.corner.z }, 0, { x: turn[0], y: turn[1], z: turn[2] }, worldToScreen, stand.outset)
  return foot ? round(foot, AXIS_TO + ARROW_HEAD) : null
}

/** In 3D: the handle of the shape's height and its plate, at their most. */
function heightOnScreen(doc: ArchDocument, node: NodeItem, stage: Box): Box[] {
  const root = bridge.root
  const handle = root && heightHandleAt(node, nodeTopY(doc, node), { camera: root.camera, viewportHeight: root.size.height })
  const foot = handle ? worldToScreen(handle.foot) : null
  if (!foot || foot.behind) return []
  return heightDraws(foot, plateSide(foot.x - stage.left, stage.width)).flatMap((rect) => asBox(rect) ?? [])
}

/** How often the scene is asked which name tags of layers it holds; where each stands is read anew every time. */
const TAGS_EVERY = 500
let tags: { at: number; held: Object3D[] } = { at: -Infinity, held: [] }

/** The name tags of the layers that the 3D scene holds (scene/stage/sheets/NameTab.tsx names each `sheet-tab`). */
function tagsOfScene(): Object3D[] {
  const now = performance.now()
  if (now - tags.at > TAGS_EVERY || now < tags.at) {
    const held: Object3D[] = []
    bridge.root?.scene.traverse((object) => {
      if (object.name === 'sheet-tab') held.push(object)
    })
    tags = { at: now, held }
  }
  return tags.held
}

const tagCorner = new Vector3()

/** A layer's name tag as the window shows it, with the edge that forgives a press beside it; null while it is not drawn. */
function tagOnScreen(tag: Object3D): Box | null {
  for (let object: Object3D | null = tag; object; object = object.parent) {
    if (!object.visible) return null
  }
  const wide = Number(tag.userData.width)
  const high = Number(tag.userData.height)
  if (!(wide > 0) || !(high > 0)) return null
  const corners = [
    [0, 0],
    [wide, 0],
    [wide, high],
    [0, high],
  ].map(([x, y]) => {
    tagCorner.set(x, y, 0).applyMatrix4(tag.matrixWorld)
    return { x: tagCorner.x, y: tagCorner.y, z: tagCorner.z }
  })
  const box = onScreen(corners)
  return box && grown(box, HIT_SLOP)
}

/**
 * What a person presses on the 3D stage beside the shapes: every layer's name tag (a click takes the layer in
 * hand, the other button opens its menu) and the buttons at a tag's end (its eye, its pin).
 */
function layerTagsOnScreen(): Box[] {
  const buttons = [...document.querySelectorAll(`[${EYE_HOST_ATTRIBUTE}] button`)]
  return [...tagsOfScene().flatMap((tag) => tagOnScreen(tag) ?? []), ...buttons.flatMap((button) => boxOf(button) ?? [])]
}

const rightOf = (box: Box): number => box.left + box.width
const bottomOf = (box: Box): number => box.top + box.height

/** How near under a shape's own things a text must begin to be one of them: the line of what it does in a run hangs under its name. */
const HANGS_UNDER = 24

/** The lowest of what stands under the shape: from `bottom` down through every text that hangs in the shape's column right under it. */
function lowestUnder(body: Box, bottom: number, texts: readonly Box[]): number {
  let lowest = bottom
  for (const text of [...texts].sort((a, b) => a.top - b.top)) {
    const inColumn = text.left < rightOf(body) && rightOf(text) > body.left
    if (inColumn && text.top >= body.top && text.top <= lowest + HANGS_UNDER) lowest = Math.max(lowest, bottomOf(text))
  }
  return lowest
}

/**
 * Every other shape of the open diagram as the screen shows it, with the name under it. ZONES APART: an offer
 * may stand on a zone's ground, or a sandbox round the shape would send the offers away. Shapes of a layer that
 * is not shown are not there.
 */
export function othersOnScreen(doc: ArchDocument, hostId: ID): Box[] {
  return Object.values(doc.nodes).flatMap((node) => {
    if (node.id === hostId || node.kind === 'zone' || !layerById(doc, node.layerId)?.visible) return []
    return shapeOnScreen(node.id) ?? []
  })
}

/**
 * The room round a shape as the window shows it now; null where there is no stage or the camera does not see
 * the shape. `others`: the other shapes on the screen (`othersOnScreen`), which whoever asks keeps for as long
 * as the drawing and the camera are the same.
 */
export function roomOf(doc: ArchDocument, node: NodeItem, others: readonly Box[], in3d: boolean): Room | null {
  const stage = stageOnScreen()
  const body = bodyOnScreen(doc, node)
  if (!stage || !body) return null
  const onWindow = (box: { x: number; y: number; width: number; height: number }): Box => ({ left: stage.left + box.x, top: stage.top + box.y, width: box.width, height: box.height })
  const handles = isNodeEditable(doc, node)
  const dots = dotsOnScreen(doc, node)
  const grips = grown(body, CORNER_SIZE)
  const knob = handles ? knobOnScreen(doc, node) : null
  const name = nameOnScreen(doc, node)
  const arrows = in3d && handles ? arrowsOnScreen(doc, node) : null
  const height = in3d && handles ? heightOnScreen(doc, node, stage) : []
  const texts = textBoxes().map(onWindow)
  const sign = layerSignBox()
  const beside = [grips, ...dots, ...(knob ? [knob] : [])]
  const own = [...beside, ...(name ? [name] : []), ...(arrows ? [arrows] : []), ...height]
  return {
    stage,
    shape: body,
    reach: {
      right: Math.max(...beside.map(rightOf)),
      left: Math.min(...beside.map((box) => box.left), arrows?.left ?? Infinity),
      top: Math.min(...own.map((box) => box.top)),
      bottom: lowestUnder(body, Math.max(bottomOf(grips), ...dots.map(bottomOf), name ? bottomOf(name) : 0), texts),
    },
    taken: [...own, ...others, ...texts, ...stageBars().map(onWindow), ...(sign ? [sign] : []), ...layerTagsOnScreen()],
  }
}
