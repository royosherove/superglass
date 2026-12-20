import type { ArchDocument } from '../../model/types'
import { makeDoc } from './drawing'
import type { EdgeSpec, NodeSpec } from './drawing'

/**
 * Large drawings made by a rule, for the rows that count the work of a drag: boxes in rows of fifty with
 * right-angled connectors, each from a shape to the one seven times its number on. The same drawing at every
 * run and on every machine.
 */

/** How many shapes and connectors a sheet has. */
export interface SheetSize {
  shapes: number
  connectors: number
}

/** The size that the router's work is told for. */
export const LARGE: SheetSize = { shapes: 750, connectors: 1000 }

const COLUMNS = 50
const PITCH = { x: 200, z: 140 }
const BOX = { width: 160, depth: 100 }

export const idOfLarge = (index: number): string => `n${index}`

function sheetOf({ shapes, connectors }: SheetSize, sizeOf: (index: number) => { width: number; depth: number }): ArchDocument {
  const nodes: NodeSpec[] = Array.from({ length: shapes }, (_, index) => ({
    id: idOfLarge(index),
    kind: 'roundedBox',
    label: `S${index}`,
    x: (index % COLUMNS) * PITCH.x,
    z: Math.floor(index / COLUMNS) * PITCH.z,
    size: sizeOf(index),
  }))
  const edges: EdgeSpec[] = Array.from({ length: connectors }, (_, index) => ({
    id: `e${index}`,
    source: idOfLarge(index % shapes),
    target: idOfLarge((index * 7 + 1) % shapes),
  }))
  return makeDoc(nodes, edges)
}

/** Boxes of one size in open rows: a lane stays free between every two rows and every two columns. */
export const openSheet = (size: SheetSize = LARGE): ArchDocument => sheetOf(size, () => BOX)

/** The same sheet with every seventh box above its last row as wide and as deep as a turned box takes: each closes the lanes beside it and under it. */
export function sheetOfClosedLanes(size: SheetSize = LARGE): ArchDocument {
  return sheetOf(size, (index) => {
    if (index % 7 !== 3 || index >= size.shapes - COLUMNS) return BOX
    const turn = ((((index * 17) % 360) || 17) * Math.PI) / 180
    const [across, along] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))]
    return { width: BOX.width * across + BOX.depth * along, depth: BOX.width * along + BOX.depth * across }
  })
}
