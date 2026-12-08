import { Vector3 } from 'three'
import type { Camera, Group, Mesh, Object3D, ShaderMaterial } from 'three'
import { nodeStandingTopY, rotateLocal } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../../model/types'
import { seenAt, shapeIsDrawn, takenBefore } from '../breakpoints/BreakMarks'
import { markCorners } from '../breakpoints/breakRules'
import type { PlateUniforms } from '../factory/plate'
import type { Box } from '../factory/plateLayout'
import { textBoxesOf } from '../factory/stageText'
import { badgeSpot } from '../nodes/badgeLayout'

/**
 * What stands at the north-east corner of a shape and is in no book: Build's warning mark and the chip of a
 * diagram inside. A flag covers neither (its own shape's or a neighbour's), so their boxes join what a flag
 * keeps off. Both are read where they are drawn: the warning marks as the last drawing left them in the scene
 * (as a mark reads its shape's name, ../breakpoints/nameOf.ts), the chip from its shape.
 *
 * And the two things every mark that chooses its place asks of a drawing (a flag, the tag of a decision): what
 * it never covers (`neverCovered`) and the room every shape takes on the page (`shapeRooms`).
 */

/** The stage as a drawing sees it: the scene, the group the marks stand in, the camera and the stage's size on the page. */
export interface StageSeen {
  scene: Object3D
  root: Group
  camera: Camera
  size: { width: number; height: number }
}

/** The names Build's marks have in the scene (../factory/StationBadges.tsx): their group is found by its first child. */
const MARKS_FIRST = 'badges:first'
const MARK_PREFIX = 'mark:'

/** The drawing asked about last, and the group of its marks: looked for again when either has gone. */
let drawing: Object3D | null = null
let marks: Object3D | null = null

const point = new Vector3()

/** The box of every warning mark the last drawing showed, in pixels of the stage. */
export function warningBoxes(scene: Object3D, camera: Camera, width: number, height: number): Box[] {
  if (scene !== drawing || marks?.parent == null) {
    drawing = scene
    marks = scene.getObjectByName(MARKS_FIRST)?.parent ?? null
  }
  const boxes: Box[] = []
  for (const child of marks?.children ?? []) {
    if (!child.visible || !child.name.startsWith(MARK_PREFIX)) continue
    const { anchor, size, shiftPixels } = ((child as Mesh).material as ShaderMaterial).uniforms as unknown as PlateUniforms
    const corner = seenAt(point.copy(anchor.value), marks as Group, camera, width, height)
    // The plate's middle stands on the corner, moved by its shift (y up).
    if (corner) boxes.push({ x: corner.x + shiftPixels.value.x - size.value.x / 2, y: corner.y - shiftPixels.value.y - size.value.y / 2, width: size.value.x, height: size.value.y })
  }
  return boxes
}

/** The box of the chip of a shape that holds a diagram, as it is seen on the shape's top; null behind the camera. */
export function chipBox(node: NodeItem, top: number, root: Group, camera: Camera, width: number, height: number): Box | null {
  const spot = badgeSpot(node.kind, node.size)
  let west = Number.POSITIVE_INFINITY
  let east = Number.NEGATIVE_INFINITY
  let north = Number.POSITIVE_INFINITY
  let south = Number.NEGATIVE_INFINITY
  for (const dx of [-spot.half, spot.half]) {
    for (const dz of [-spot.half, spot.half]) {
      const from = rotateLocal(node, spot.x + dx, spot.z + dz)
      const seen = seenAt(point.set(node.position.x + from.x, top, node.position.z + from.z), root, camera, width, height)
      if (!seen) return null
      west = Math.min(west, seen.x)
      east = Math.max(east, seen.x)
      north = Math.min(north, seen.y)
      south = Math.max(south, seen.y)
    }
  }
  return { x: west, y: north, width: east - west, height: south - north }
}

/**
 * The room a shape takes on the page, in pixels of the stage: round its corners (`markCorners`) as they are
 * seen at its top and at its foot; null where one of them is behind the camera.
 */
export function shapeBox(node: NodeItem, corners: readonly Vec2[], top: number, root: Group, camera: Camera, width: number, height: number): Box | null {
  let west = Number.POSITIVE_INFINITY
  let east = Number.NEGATIVE_INFINITY
  let north = Number.POSITIVE_INFINITY
  let south = Number.NEGATIVE_INFINITY
  for (const corner of corners) {
    for (const y of [top, top - node.size.height]) {
      const seen = seenAt(point.set(node.position.x + corner.x, y, node.position.z + corner.z), root, camera, width, height)
      if (!seen) return null
      west = Math.min(west, seen.x)
      east = Math.max(east, seen.x)
      north = Math.min(north, seen.y)
      south = Math.max(south, seen.y)
    }
  }
  return { x: west, y: north, width: east - west, height: south - north }
}

/**
 * The room every shape that is drawn takes on the page, by shape. Not a zone's: a zone holds other shapes, and
 * the mark of a shape inside one stands on it.
 */
export function shapeRooms(doc: ArchDocument, { root, camera, size }: StageSeen): Map<ID, Box> {
  const rooms = new Map<ID, Box>()
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'zone' || !shapeIsDrawn(doc, node)) continue
    const box = shapeBox(node, markCorners(node), nodeStandingTopY(doc, node), root, camera, size.width, size.height)
    if (box) rooms.set(node.id, box)
  }
  return rooms
}

/**
 * What a mark never covers where one of its places is clear of it, as the last drawing had it: every readable
 * name, every wait's sign, work at rest, the breakpoints' marks placed in THIS drawing, Build's warning marks
 * and the chips of diagrams inside (both stand at a north-east corner and are in no book).
 */
export function neverCovered(doc: ArchDocument, { scene, root, camera, size }: StageSeen): Box[] {
  const never: Box[] = [...takenBefore(doc, camera, size.width, size.height, scene), ...textBoxesOf('breaks'), ...warningBoxes(scene, camera, size.width, size.height)]
  for (const node of Object.values(doc.nodes)) {
    if (node.explodesTo === undefined || !shapeIsDrawn(doc, node)) continue
    const chip = chipBox(node, nodeStandingTopY(doc, node), root, camera, size.width, size.height)
    if (chip) never.push(chip)
  }
  return never
}
