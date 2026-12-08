import { readShape } from './shape'
import type { ShapeLists, ShapeRead } from './shape'

/**
 * A shape's file of a pack that a person copied into a workspace. It is read by the app's own reader, and then
 * held to the bounds a drawing holds any shape to: the file is a stranger's, and its shape will stand in a
 * drawing. The server reads a file this way before it counts the shape, and the page reads it this way again
 * before it lays one.
 */

/** The least each side of a shape may be in a drawing. */
const LEAST = { width: 1, depth: 1, height: 0 } as const
const SIDES = Object.keys(LEAST) as (keyof typeof LEAST)[]
/**
 * The most a side may be: the validator's `EXTENT`, written here a second time because this folder loads nothing
 * of the model's catalogue (the model reads its own shapes through it as it loads). A case holds the two equal.
 */
const MOST = 100_000

const upTo = (least: number): string => `a number from ${least} to ${MOST.toLocaleString('en-US')}`

export function readCopiedShape<Kind extends string, Group extends string>(id: string, text: string, lists: ShapeLists<Kind, Group>): ShapeRead<Kind, Group> {
  const read = readShape(id, text, lists)
  if (!read.ok) return read
  const faults: string[] = []
  for (const side of SIDES) {
    const units = read.shape.size?.[side]
    if (units !== undefined && (units < LEAST[side] || units > MOST)) faults.push(`"size.${side}" must be ${upTo(LEAST[side])}; it is ${units}.`)
  }
  if (read.order !== undefined && read.order > MOST) faults.push(`"order" must be ${upTo(0)}; it is ${read.order}.`)
  return faults.length > 0 ? { ok: false, faults } : read
}
