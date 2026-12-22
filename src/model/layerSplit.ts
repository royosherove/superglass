import { createLayer } from './defaults'
import type { Rect2 } from './geometry'
import { addLayerBeside } from './layerList'
import { keepSheetBox, layerCopied, sheetBoxKept } from './layerSheet'
import type { SheetBox } from './layerSheet'
import { rectSheetBox, sheetPlaces, sheetsTakingIn } from './sheetPlace'
import { storeyPlaces } from './storey'
import type { ArchDocument, ID, Layer } from './types'
import { EXTENT, LIMITS, WORLD } from './validate'

/**
 * A split of a layer: the selected shapes of the layer go to a new layer that stands beside it on the same
 * storey (./storey), and with none selected the new layer is empty. Each of the two keeps a box of its sheet
 * from then on, so the two sheets lie apart whatever a sheet is set to fit, and neither shifts when a shape of
 * the other moves. A merge of the two (./layers) is the way back: whoever merges for a person lets go first of
 * the box that a split wrote on the layer that was split (`letGoOfSplitBox`), so the layer is then the layer
 * that it was, after one split and after several. While a half of an earlier split still stands beside it, the
 * layer keeps the box of that split.
 *
 * What a split writes is what a file keeps: a name no longer than a name may be, a box no wider than a sheet may
 * be and inside the world, and no layer more than a drawing may hold.
 *
 * A plan first, which says what a split would do or why it cannot be done, then its carrying out: one
 * implementation for whoever splits.
 *
 * Pure.
 */

/** The part of a drawing that a split reads and writes. */
type Split = Pick<ArchDocument, 'layers' | 'nodes' | 'settings'>

/** What a split of a layer comes to. */
export interface LayerSplit {
  /** The layer that is split. */
  from: ID
  /** The shapes that go to the new layer, in the order they were named. */
  goes: ID[]
  /** How many of the named shapes of the layer stay on it because they are locked. */
  locked: number
  /** What the new layer is called. */
  name: string
}

/** Why a layer cannot be split, in one sentence that says what to do. */
export interface LayerSplitRefused {
  refusal: string
}

/** What a layer is called in a sentence: its name, or a stand-in for one that has none. */
function called(layer: Pick<Layer, 'name'>): string {
  return `“${layer.name.trim() || 'Unnamed layer'}”`
}

/** The head of a text that takes no more room than that, with no letter cut in two. */
function headOf(text: string, room: number): string {
  let head = ''
  for (const letter of text) {
    if (head.length + letter.length > room) break
    head += letter
  }
  return head.trimEnd()
}

/**
 * A name for the half of a layer that no layer of the list bears: the name of the layer without a number at its
 * end, with the least number from 2 on that makes it new. "Mill" gives "Mill 2", and so does "Mill 7" where no
 * layer is called that; where one is, "Mill 3". A name that would be longer than a name may be loses its last
 * letters before the number.
 */
function halfName(layers: readonly Layer[], of: Layer): string {
  const taken = new Set(layers.map((layer) => layer.name))
  const base = of.name.replace(/\s+\d+$/, '').trim() || 'Layer'
  for (let number = 2; ; number += 1) {
    const numbered = ` ${number}`
    const name = `${headOf(base, LIMITS.name - numbered.length)}${numbered}`
    if (!taken.has(name)) return name
  }
}

/**
 * Plans a split of the layer `layerId`. The shapes that go are those of `selected` that stand on that layer and
 * are not locked, each alone: a shape of another layer is not touched, and a zone goes without the shapes that
 * stand in it. Refused: a layer that is not there, a locked layer, a drawing that holds as many layers as it
 * may, and a split that would take every shape of the layer (a layer that loses its last shape does not stay).
 */
export function planLayerSplit(diagram: Pick<Split, 'layers' | 'nodes'>, layerId: ID, selected: readonly ID[]): LayerSplit | LayerSplitRefused {
  const layer = diagram.layers.find((one) => one.id === layerId)
  if (!layer) return { refusal: 'There is no layer to split' }
  if (layer.locked) return { refusal: `${called(layer)} is locked: unlock it to split it` }
  if (diagram.layers.length >= LIMITS.layers) {
    return { refusal: `A diagram holds ${LIMITS.layers} layers at the most: remove or merge one to split ${called(layer)}` }
  }
  const named = [...new Set(selected)].filter((id) => diagram.nodes[id]?.layerId === layerId)
  const goes = named.filter((id) => !diagram.nodes[id].locked)
  let onLayer = 0
  for (const node of Object.values(diagram.nodes)) if (node.layerId === layerId) onLayer += 1
  if (goes.length > 0 && goes.length === onLayer) {
    return { refusal: `Every shape on ${called(layer)} is selected: leave one out, or drag the layer by its name to move it whole` }
  }
  return { from: layerId, goes, locked: named.length - goes.length, name: halfName(diagram.layers, layer) }
}

/** The new layer of a split: shown and unlocked, with the look and the outline of the sheet of `from` and a colour that is not its colour. */
function halfOf(from: Layer, name: string, id: ID, layers: number): Layer {
  const own = (index: number) => createLayer(name, index, id).color
  const color = own(layers) === from.color ? own(layers + 1) : own(layers)
  return { ...layerCopied(from, id), name, color }
}

function sharePoint(a: Rect2, b: Rect2): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ
}

/** Where a stretch of that length that begins at `low` lies when it is held inside the world. */
function heldInWorld(low: number, length: number): number {
  return Math.max(-WORLD, Math.min(low, WORLD - length))
}

/**
 * Where the sheet of an empty half lies: a sheet of the size of `least` on the side of growing x of the sheet
 * `from`, one step of the grid clear of it and level with its middle. Where it would share a point with another
 * sheet of the storey there (`mates`), it lies past that one, one step clear. Where that passes the end of the
 * world it lies on the other side of `from` by the same rule, and where that passes the world too it is held
 * at that end of the world: a sheet inside the world under every drawing.
 */
function laidBeside(least: Rect2, from: Rect2, mates: readonly Rect2[], gridSize: number): Rect2 {
  const step = Math.max(1, gridSize)
  const width = least.maxX - least.minX
  const depth = least.maxZ - least.minZ
  const minZ = heldInWorld((from.minZ + from.maxZ) / 2 - depth / 2, depth)
  const at = (minX: number): Rect2 => ({ minX, maxX: minX + width, minZ, maxZ: minZ + depth })
  const past = (mate: Rect2, east: boolean): Rect2 => at(east ? mate.maxX + step : mate.minX - step - width)
  const onSide = (east: boolean): Rect2 => {
    let sheet = past(from, east)
    // Each sheet in the way sends it on past its own far side, so each does so once at the most.
    for (let inTheWay = mates.find((mate) => sharePoint(mate, sheet)); inTheWay; inTheWay = mates.find((mate) => sharePoint(mate, sheet))) {
      sheet = past(inTheWay, east)
    }
    return sheet
  }
  const east = onSide(true)
  if (east.maxX <= WORLD) return east
  const west = onSide(false)
  return west.minX >= -WORLD ? west : at(heldInWorld(west.minX, width))
}

/** A sheet as the box that a layer may keep of it: no wider and no deeper than a file may say. */
function boxToKeep(sheet: Rect2): SheetBox {
  const box = rectSheetBox(sheet)
  return { ...box, width: Math.min(box.width, EXTENT), depth: Math.min(box.depth, EXTENT) }
}

/**
 * Carries a planned split out on a drawing that may be changed in place: the new layer, under the id `id`, is
 * the next of the list after the layer that is split and stands beside it; the shapes that go name it, each
 * where it stood. Each of the two keeps a box of its sheet: the layer that is split the box that it kept, else
 * the sheet around the shapes that stay; the new layer the sheet around the shapes that went, and with none the
 * least sheet beside the other (`laidBeside`).
 */
export function applyLayerSplit(diagram: Split, split: LayerSplit, id: ID): void {
  const at = diagram.layers.findIndex((layer) => layer.id === split.from)
  const from = diagram.layers[at]
  if (!from) return
  const half = halfOf(from, split.name, id, diagram.layers.length)
  addLayerBeside(diagram.layers, at, half)
  for (const nodeId of split.goes) diagram.nodes[nodeId].layerId = id
  const sheets = sheetPlaces(diagram, true).layers
  const sheetOf = (layer: Layer): Rect2 => sheets.get(layer.id)!
  if (!sheetBoxKept(from)) keepSheetBox(from, boxToKeep(sheetOf(from)))
  const mates = storeyPlaces(diagram.layers)[at].run.filter((layer) => layer.id !== id)
  const sheet = split.goes.length > 0 ? sheetOf(half) : laidBeside(sheetOf(half), sheetOf(from), mates.map(sheetOf), diagram.settings.gridSize)
  keepSheetBox(diagram.layers[at + 1], boxToKeep(sheet))
}

/**
 * The way back, before a merge (./layers, which cannot ask where a sheet lies: ./geometry reads it) moves a
 * shape: where the layer that stays takes in layers of its own storey, it lets go of a box that a split wrote on
 * it. So splits and a merge back, with no sheet moved or sized between, leave the layer that was split as it
 * was.
 *
 * A split writes, on a layer that kept no box, the sheet around the shapes that stay, and puts the new half next
 * after the layer. So the box of a first split is the sheet around the shapes of the layer with those of the
 * halves that were split off later, which stand in the list between the layer and its first half. The box is let
 * go where it is that sheet for the layers that go: the sheet around the shapes of the layer alone, or with
 * those of the first one, two and so on of the layers that go and stand after it, but not with those of all of
 * them. A box that says anything else stays: a person moved or sized that sheet, or a half that is not merged
 * holds shapes of it.
 *
 * Where another layer of the storey stays beside, the box may have stood before the split to keep the two
 * sheets apart, and no word of the file says which. It is let go only where the merge would change the sheet,
 * which a box written before a split with those shapes inside it does not allow; where the layers that go bring
 * nothing that changes the sheet (an empty half, shapes that lay inside the sheet), the box stays.
 *
 * One walk of the shapes, however many layers go.
 */
export function letGoOfSplitBox(diagram: Split, keep: ID, gone: readonly ID[]): void {
  const at = diagram.layers.findIndex((layer) => layer.id === keep)
  const kept = at < 0 ? null : sheetBoxKept(diagram.layers[at])
  if (!kept) return
  const { run, at: here } = storeyPlaces(diagram.layers)[at]
  const going = new Set(gone)
  const goingOf = (mates: readonly Layer[]): ID[] => mates.filter((mate) => going.has(mate.id)).map((mate) => mate.id)
  const [after, before] = [goingOf(run.slice(here + 1)), goingOf(run.slice(0, here))]
  if (after.length + before.length === 0) return
  const sheets = sheetsTakingIn(diagram, keep, [...after, ...before]).map(boxToKeep)
  const isKept = (box: SheetBox): boolean => box.x === kept.x && box.z === kept.z && box.width === kept.width && box.depth === kept.depth
  const ofSplit = sheets.slice(0, Math.max(1, after.length)).some(isKept)
  const besideStill = run.length - 1 > after.length + before.length
  if (ofSplit && !(besideStill && isKept(sheets[sheets.length - 1]))) keepSheetBox(diagram.layers[at], null)
}
