import type { Mesh, Object3D, ShaderMaterial } from 'three'
import type { Box } from '../factory/plateLayout'
import { textBoxesOf } from '../factory/stageText'
import { WORK_NAME_OUTLINE_PX } from './constants'

/**
 * Far zoomed out the mark of a shape with work in hand is as small as the shape, and the largest thing the shape
 * has on the stage is its own readable name, which keeps its size. There the ring draws an outline round that
 * name, in its colour and beating with it, so that even in a large diagram seen from far out it is easy
 * to see which shape is working.
 *
 * The names are told nothing: no name moves or is lost for it. The ring reads where its shape's name stands from
 * what the names leave in the scene for whoever looks (scene/names/ShapeNames.tsx: a mesh `name:<shape id>` in
 * the group `shape-names`, whose `userData.box` is its box in pixels of the stage), and draws its line outside
 * that box, just outside the air a name keeps from a ring: on no letter of it. It gives way to every other name
 * as the ring does. Whether a shape's name wears it is the one rule's to say (onShape.ts: `nameOutlined`); here
 * is what that rule asks about the name: where it stands while it is shown, and whether another name stands
 * inside the outline round it.
 */

/** The group the readable names are drawn in, and what a name's object and a shape's group are called before the shape's id. */
const NAMES_GROUP = 'shape-names'
const NAME_PREFIX = 'name:'
const SHAPE_PREFIX = 'node:'

/** A readable name is shown once it is at least this strong, of 1: it comes and goes in 150 ms. */
const NAME_SHOWN = 0.5

/** The names' group of the drawing asked about last, and that drawing: looked for again when either has gone. */
let drawing: Object3D | null = null
let names: Object3D | null = null

/** Where the readable name of the shape a ring is round stands in the drawing about to be made, in pixels of the stage; null where it is not shown. */
export function ownName(ring: Object3D): Box | null {
  const shape = ring.parent
  if (!shape || !shape.name.startsWith(SHAPE_PREFIX)) return null
  let root: Object3D = shape
  while (root.parent) root = root.parent
  if (root !== drawing || names?.parent == null) {
    drawing = root
    names = root.getObjectByName(NAMES_GROUP) ?? null
  }
  if (!names) return null
  const id = shape.name.slice(SHAPE_PREFIX.length)
  const plate = names.children.find((child) => child.name.length === NAME_PREFIX.length + id.length && child.name.startsWith(NAME_PREFIX) && child.name.endsWith(id)) as Mesh<never, ShaderMaterial> | undefined
  if (!plate || !plate.visible || !((plate.material.uniforms?.opacity?.value ?? 0) >= NAME_SHOWN)) return null
  return (plate.userData.box as Box | undefined) ?? null
}

/**
 * Whether another name of the stage's book (those in hand and the rest) stands whole inside the outline round a
 * name: the line would go round both, and say two shapes.
 */
export function holdsAnotherName(name: Box, others: readonly (readonly Box[])[] = [textBoxesOf('hand'), textBoxesOf('names')]): boolean {
  const reach = WORK_NAME_OUTLINE_PX.gap
  const inside = (other: Box) => other.x >= name.x - reach && other.y >= name.y - reach && other.x + other.width <= name.x + name.width + reach && other.y + other.height <= name.y + name.height + reach
  return others.some((list) => list.some((other) => !same(other, name) && inside(other)))
}

/** Whether two boxes are one box of the stage. */
function same(a: Box, b: Box): boolean {
  return a === b || (a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}
