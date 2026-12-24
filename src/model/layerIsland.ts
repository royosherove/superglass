import { footprintBounds, rectUnion } from './geometry'
import type { Rect2 } from './geometry'
import { addLayerBeside } from './layerList'
import { keepSheetBox, sheetBoxKept, sheetShapeOf } from './layerSheet'
import type { SheetBox } from './layerSheet'
import { boxToKeep } from './layerSplit'
import { ownEntry } from './ownEntry'
import { onSheet, sheetOfShapes, sheetOutline, sheetPlaces } from './sheetPlace'
import { storeyRuns } from './storey'
import type { ArchDocument, ID, Layer, NodeItem, Vec2 } from './types'
import { LIMITS } from './validate'

/**
 * An island: a layer that shapes sent to another floor get for themselves, beside the layers of that floor
 * (./storey), where they would land on open ground. Only on a floor where every layer keeps a box of its sheet
 * (./layerSheet): there a sheet stays where a person laid it, so the ground between the sheets is a place of its
 * own. On a floor where a sheet follows its shapes there is no such ground: the sheet of the layer that takes
 * the shapes grows to them.
 *
 * The rule first, which says the box that the island would keep or that there is none, then its carrying out:
 * one implementation for whoever sends shapes along the stack.
 *
 * Pure.
 */

/** The part of a drawing that an island reads and writes. */
type Drawn = Pick<ArchDocument, 'layers' | 'nodes' | 'settings'>

/** Where a send makes an island. */
export interface Island {
  /** The floor that it joins, the lowest 0. */
  floor: number
  /** The box that it keeps of its sheet: the sheet around the shapes that go, where they stand. */
  box: SheetBox
}

/**
 * The box that an island on that floor would keep for the shapes `going`, whose leading shape has its middle at
 * `place`; null where no island is made. One is made where every layer of the floor keeps a box, the place lies
 * on the sheet of none of them (a hidden and a locked layer count; a sheet with an outline of its own counts by
 * its rim; the sheets lie as they do without the shapes that go) and the drawing may hold a layer more.
 *
 * It asks where the sheets of the floor lie once, however many shapes go.
 */
export function islandBox(drawn: Drawn, floor: readonly Layer[], going: ReadonlySet<ID>, place: Vec2): SheetBox | null {
  if (drawn.layers.length >= LIMITS.layers || floor.some((layer) => sheetBoxKept(layer) === null)) return null
  const onFloor = new Set(floor.map((layer) => layer.id))
  let gone: Rect2 | null = null
  const stay: Record<ID, NodeItem> = {}
  for (const node of Object.values(drawn.nodes)) {
    if (going.has(node.id)) gone = rectUnion(gone, footprintBounds(node))
    else if (onFloor.has(node.layerId)) stay[node.id] = node
  }
  if (!gone) return null
  const sheets = sheetPlaces({ layers: [...floor], nodes: stay, settings: drawn.settings }, true).layers
  const holds = (layer: Layer): boolean => {
    const rect = sheets.get(layer.id)
    return rect !== undefined && onSheet({ rect, rim: sheetOutline(sheetShapeOf(layer), rect) }, place.x, place.z)
  }
  return floor.some(holds) ? null : boxToKeep(sheetOfShapes(gone, drawn.settings.gridSize))
}

/**
 * Makes the island on a drawing that may be changed in place: `layer` joins the list as the last of its floor
 * and stands beside, it keeps the box, and the shapes `going` name it, each where it stood. No other layer and
 * no place of a shape changes. Nothing is written where the drawing has no such floor or holds as many layers
 * as it may.
 */
export function applyIsland(drawn: Drawn, island: Island, going: readonly ID[], layer: Layer): void {
  const run = storeyRuns(drawn.layers)[island.floor]
  if (!run || drawn.layers.length >= LIMITS.layers) return
  const last = run[run.length - 1].id
  keepSheetBox(layer, island.box)
  addLayerBeside(
    drawn.layers,
    drawn.layers.findIndex((one) => one.id === last),
    layer,
  )
  for (const id of going) {
    const node = ownEntry(drawn.nodes, id)
    if (node) node.layerId = layer.id
  }
}
