import * as THREE from 'three'
import { zoneWallTop } from '../../../geometry/zoneWall'
import { zoneWallsInUse } from '../../../ui/settings/zoneWallChoices'
import { nodeBaseY, nodeTopY } from '../../../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../../../model/types'
import { readableNameBox } from '../../names'
import { NAME_SIDE } from '../../nodes/labelLayout'
import { DOT_OFFSET_PX, dotUnderName, hasTallWalls, sideAnchor } from '../dots'
import type { DotSide } from '../dots'
import { unitsPerPixel } from './screen'

/**
 * Where a connection dot is in the scene, for the camera in use. Shared by the dot's drawing and its hit test
 * so that the two can never disagree.
 */

/** Where the readable name of a shape stands under it, in pixels of the viewport that a dot is placed in; null where none does. */
export type NameUnder = (id: ID) => { x: number; y: number; width: number; height: number } | null

/** A side seen nearly end-on would push its dot far out into the scene; it is allowed this much extra at most. */
const MAX_STRETCH = 3

const anchor = new THREE.Vector3()
const a = new THREE.Vector3()
const b = new THREE.Vector3()

/** How many screen pixels one world unit covers at `from` in the direction (dx, 0, dz). */
function pixelsPerUnitAlong(
  camera: THREE.Camera,
  viewport: { width: number; height: number },
  from: THREE.Vector3,
  dx: number,
  dz: number,
  probe: number,
): number {
  a.copy(from).project(camera)
  b.set(from.x + dx * probe, from.y, from.z + dz * probe).project(camera)
  return Math.hypot(((b.x - a.x) * viewport.width) / 2, ((b.y - a.y) * viewport.height) / 2) / probe
}

/** A wall seen this close to end-on (the sine of the angle, on the screen, between its foot and the way it stands up: about a degree) leans to neither side: nothing rounded decides. */
const END_ON = 0.02

/**
 * True where what stands up along a side of a shape (a zone's wall) is seen from within the shape: on the screen
 * its top lies beyond the side, on the side's outer side. `from` is the middle of the side, (dx, 0, dz) the way
 * the side faces. Asked of the picture and not of the view's name: the flat view's camera looks straight down
 * from a height, so a wall off the middle of the window leans outward there by a pixel or two.
 */
function seenFromWithin(camera: THREE.Camera, viewport: { width: number; height: number }, from: THREE.Vector3, dx: number, dz: number): boolean {
  a.copy(from).project(camera)
  const step = (x: number, y: number, z: number) => {
    b.set(from.x + x, from.y + y, from.z + z).project(camera)
    return { x: (b.x - a.x) * viewport.width, y: (b.y - a.y) * viewport.height }
  }
  const [out, along, up] = [step(dx, 0, dz), step(-dz, 0, dx), step(0, 1, 0)]
  const outward = along.x * out.y - along.y * out.x
  const leans = along.x * up.y - along.y * up.x
  return outward * leans > 0 && Math.abs(leans) > END_ON * Math.hypot(along.x, along.y) * Math.hypot(up.x, up.y)
}

/**
 * Puts the centre of a side's dot into `out` and returns how many world units a screen pixel covers there.
 *
 * The dot sits DOT_OFFSET_PX screen pixels outside the middle of the side, measured on screen: the gap to the
 * shape looks the same however the view is zoomed or turned, so the dot never slides under the handle on that
 * side. Its height is one of three: the shape's top face (level with the selection frame and its handles), the
 * sheet under a name, or the foot of a tall shape's wall.
 *
 * The south dot of a shape with its name underneath stands below the name instead, on the sheet the name lies
 * on: at the height of the top face it would be drawn over the name from most angles, and take the clicks
 * meant for the name. And where the shape's readable name stands under it (`readableNameBox` of the scene's
 * names, in pixels of the stage: `viewport` is the stage), the south dot stands under that name's box, as far
 * from the eye as the spot it hangs from otherwise (`dotUnderName`). `nameUnder` is for who places a dot in another
 * viewport than the one that the names are laid out in.
 *
 * A zone's wall stands up along its sides (zoneWall.ts). On a side seen from within the zone the wall's top lies
 * where a dot level with the floor would: a press on the wall, which takes the zone, would add a shape. There
 * the dot stands level with the wall's top, so DOT_OFFSET_PX outside that top as it is seen. On a side seen from
 * outside the wall lies on the zone's side of the dot, which stays level with the floor.
 *
 * A shape that stands tall (`hasTallWalls`) is a wall before the eye, and a connector leaves it near its foot
 * (`edgeAttachY`): a dot at its top is pressed far from where the line then appears. On a side whose wall faces
 * the eye, or is seen end-on, the dot stands on the sheet at the foot of that wall, DOT_OFFSET_PX in front of it
 * and clear of the shape. On a far side it stays at the top: at the foot it would be drawn through the shape's
 * body. From straight above the foot and the top are one place, so the flat view shows no difference.
 */
export function placeDot(
  doc: ArchDocument,
  node: NodeItem,
  side: DotSide,
  camera: THREE.Camera,
  viewport: { width: number; height: number },
  out: THREE.Vector3,
  nameUnder: NameUnder = readableNameBox,
): number {
  const { point, normal, faces, belowName, standOff } = sideAnchor(node, side)
  anchor.set(point.x, belowName ? nodeBaseY(doc, node) : nodeTopY(doc, node), point.z)
  if (node.kind === 'zone' && seenFromWithin(camera, viewport, anchor, faces.x, faces.z)) anchor.y = nodeBaseY(doc, node) + zoneWallTop(node.size, zoneWallsInUse())
  if (!belowName && hasTallWalls(node)) {
    // Asked at the foot, where the dot would stand: to a camera lower than the shape's top the same question at the top has the opposite answer.
    anchor.y = nodeBaseY(doc, node)
    if (seenFromWithin(camera, viewport, anchor, faces.x, faces.z)) anchor.y = nodeTopY(doc, node)
  }
  const scale = unitsPerPixel(camera, viewport.height, anchor)
  const named = side === NAME_SIDE && viewport.width > 0 && viewport.height > 0 ? nameUnder(node.id) : null
  if (named) {
    a.copy(anchor).project(camera)
    b.set(anchor.x + normal.x * scale * 10, anchor.y, anchor.z + normal.z * scale * 10).project(camera)
    const under =
      a.z > -1 && a.z < 1 ? dotUnderName(named, { x: (b.x - a.x) * viewport.width, y: (a.y - b.y) * viewport.height }) : null
    if (under) {
      out.set((under.x / viewport.width) * 2 - 1, 1 - (under.y / viewport.height) * 2, a.z).unproject(camera)
      return unitsPerPixel(camera, viewport.height, out)
    }
  }
  const along = pixelsPerUnitAlong(camera, viewport, anchor, normal.x, normal.z, scale * 10)
  const furthest = DOT_OFFSET_PX * standOff * scale * MAX_STRETCH
  // `along` is not a number when the side is behind the camera: fall back to the furthest the dot may go.
  const offset = along > 1e-9 ? Math.min((DOT_OFFSET_PX * standOff) / along, furthest) : furthest
  out.set(anchor.x + normal.x * offset, anchor.y, anchor.z + normal.z * offset)
  return unitsPerPixel(camera, viewport.height, out)
}
