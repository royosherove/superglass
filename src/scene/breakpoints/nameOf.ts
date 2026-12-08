import type { Object3D } from 'three'
import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { textBoxesOf } from '../factory/stageText'

/**
 * Where the readable name of a shape stands, for whoever stands beside it or keeps off it (a start or an end
 * flag, the marker of a selection, a message): read off what the names leave in the scene for whoever looks
 * (scene/names/ShapeNames.tsx: a mesh `name:<shape id>` in the group `shape-names`, whose `userData.box` is
 * its box in pixels of the stage), as the outline of a working shape's name does (scene/nodes/ownName.ts). A
 * name counts while the stage's book of texts has that box (stageText.ts: the names in hand and the others):
 * a name whose plate is drawn where the book has it no longer is on its way, to another place or out, and
 * nothing stands at it. The sign of a breakpoint asks none of this: the names keep off it (./markRooms.ts).
 */

const NAMES_GROUP = 'shape-names'
const NAME_PREFIX = 'name:'

/** The names' group of the drawing asked about last, and that drawing: looked for again when either has gone. */
let drawing: Object3D | null = null
let names: Object3D | null = null

const same = (a: Box, b: Box): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

/** The names' group of the drawing `scene`; null where the stage has none. */
function namesOf(scene: Object3D): Object3D | null {
  if (scene !== drawing || names?.parent == null) {
    drawing = scene
    names = scene.getObjectByName(NAMES_GROUP) ?? null
  }
  return names
}

/** Where the readable name of a shape stands in the drawing `scene`, in pixels of the stage; null where the stage has none of it. */
export function shownNameBox(scene: Object3D, id: ID): Box | null {
  const box = plateBox(scene, id)
  return box && inBook(box) ? box : null
}

/** Where the plate of a shape's readable name is drawn in the drawing `scene`; null where none is drawn. */
function plateBox(scene: Object3D, id: ID): Box | null {
  const plate = namesOf(scene)?.children.find((child) => child.name === NAME_PREFIX + id)
  return (plate?.visible ? (plate.userData.box as Box | undefined) : undefined) ?? null
}

/** True where the stage's book of texts has a name at `box`, among the names in hand or the others. */
function inBook(box: Box): boolean {
  return textBoxesOf('hand').some((other) => same(other, box)) || textBoxesOf('names').some((other) => same(other, box))
}

/**
 * The names in hand that REST: those of the selected shapes, where the book of the names in hand has them.
 * That book holds the name of the shape the pointer is on, and of those it has just left, as well, and says of
 * no box whose it is. A name lit by the pointer's hover alone is a passing thing: no flag and no tag leaves
 * its seat for it.
 */
export function selectedNameBoxes(scene: Object3D, selected: readonly ID[]): Box[] {
  const hand = textBoxesOf('hand')
  const boxes: Box[] = []
  if (hand.length === 0 || selected.length === 0) return boxes
  const chosen = new Set(selected)
  for (const plate of namesOf(scene)?.children ?? []) {
    if (!plate.visible || !plate.name.startsWith(NAME_PREFIX) || !chosen.has(plate.name.slice(NAME_PREFIX.length))) continue
    const box = plate.userData.box as Box | undefined
    if (box && hand.some((other) => same(other, box))) boxes.push(box)
  }
  return boxes
}
