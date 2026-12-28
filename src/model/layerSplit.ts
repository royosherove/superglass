import { createLayer } from './defaults'
import { rectUnion } from './geometry'
import type { Rect2 } from './geometry'
import { addLayerBeside } from './layerList'
import { keepSheetBox, layerCopied, sheetBoxKept, sheetShapeOf } from './layerSheet'
import type { SheetBox } from './layerSheet'
import { keptSheetMargin, rectSheetBox, sheetOfShapes, sheetPlaces, takingIn } from './sheetPlace'
import { placeMoved } from './shapeDiffers'
import { storeyPlaces } from './storey'
import type { ArchDocument, ID, Layer } from './types'
import { EXTENT, LIMITS, WORLD } from './validate'

/**
 * A split of a layer: the selected shapes of the layer go to a new layer that stands beside it on the same
 * storey (./storey), and with none selected the new layer is empty. Each of the two keeps a box of its sheet
 * from then on, so the two sheets lie apart whatever a sheet is set to fit, and neither shifts when a shape of
 * the other moves. Where the shapes that go stand to one side of the shapes that stay, the two sheets lie side by
 * side (`sheetsSideBySide`). A merge of the two (./layers) is the way back: whoever merges for a person lets go first of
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

/** How many lines to a unit the fine grid has on which a facing side lies that is on no line of the grid. */
const FINE = 1024

/**
 * Where the two sides lie that face each other across the gap between two sets of shapes, of which the one ends
 * at `low` and the other begins at `high`: the side of the sheet of the lower set, then that of the higher.
 *
 * Each side keeps the margin of a kept box, one step of the grid, from its own shapes, and the two lie one step
 * apart where the gap has room for that: two margins and a step. They then lie on two neighbouring lines of the
 * grid, the pair whose middle is nearest the middle of the gap and of two pairs as near the lower one; where no
 * two lines of the grid stand the margin from both sets (shapes off the grid), half a step each side of the
 * middle of the gap. In a narrower gap each side lies at the margin from its own shapes, so the two sheets share
 * a band of two steps less the gap at the most.
 *
 * A side on no line of the grid goes on to the next line of a fine grid toward the other sheet. A box is kept by
 * its middle and its size, and on a grid of whole units it gives such a side back to the bit; a side given back
 * the least bit nearer than the margin would go out to the next line of the grid wherever the sheet is asked
 * for (./sheetPlace).
 */
function facingSides(low: number, high: number, gridSize: number): [number, number] {
  const step = Math.max(1, gridSize)
  const margin = keptSheetMargin(gridSize)
  const [nearLow, nearHigh] = [low + margin, high - margin]
  let sides = [nearLow, nearHigh]
  if (high - low >= 2 * margin + step) {
    const [first, last] = [Math.ceil(nearLow / step) * step, Math.floor(nearHigh / step) * step - step]
    const middle = (low + high) / 2
    // The line of the grid nearest half a step under the middle of the gap, the lower of two as near.
    const line = Math.min(last, Math.max(first, Math.ceil((middle - step / 2) / step - 0.5) * step))
    sides = first <= last ? [line, line + step] : [middle - step / 2, middle + step / 2]
  }
  return [Math.ceil(Math.max(sides[0], nearLow) * FINE) / FINE, Math.floor(Math.min(sides[1], nearHigh) * FINE) / FINE]
}

/**
 * The sheets that a split writes for the layer `of` and its half where the shapes of the one stand to one side
 * of the shapes of the other and the layer kept no box: for each the sheet around its shapes (`a`, `b`: the box
 * around the shapes of each), with the two sides that face each other drawn back toward their own shapes
 * (`facingSides`) along the axis on which the two sets stand further apart, x where they stand as far on both.
 * The other three sides of each sheet stay, and a facing side never moves away from its own shapes.
 *
 * Null where a split writes the sheet around the shapes of each as it is: one of the two has no shape, the sheet
 * has an outline of its own (it grows about its middle), those two sheets share no point, or the two sets share
 * ground on both axes, where no straight line parts them.
 *
 * It says the same sheet of a set whichever of the two is named first, so the way back knows the box of either.
 */
function sheetsSideBySide(of: Layer, a: Rect2 | null | undefined, b: Rect2 | null | undefined, gridSize: number): [Rect2, Rect2] | null {
  if (!a || !b || sheetShapeOf(of) !== 'square') return null
  const [sheetA, sheetB] = [sheetOfShapes(a, gridSize), sheetOfShapes(b, gridSize)]
  const [gapX, gapZ] = [Math.max(b.minX - a.maxX, a.minX - b.maxX), Math.max(b.minZ - a.maxZ, a.minZ - b.maxZ)]
  if (!sharePoint(sheetA, sheetB) || Math.max(gapX, gapZ) < 0) return null
  const [min, max] = gapX >= gapZ ? (['minX', 'maxX'] as const) : (['minZ', 'maxZ'] as const)
  const drawnBack = (low: Rect2, high: Rect2, lowSheet: Rect2, highSheet: Rect2): [Rect2, Rect2] => {
    const [lowSide, highSide] = facingSides(low[max], high[min], gridSize)
    return [{ ...lowSheet, [max]: Math.min(lowSheet[max], lowSide) }, { ...highSheet, [min]: Math.max(highSheet[min], highSide) }]
  }
  if (b[min] - a[max] >= a[min] - b[max]) return drawnBack(a, b, sheetA, sheetB)
  const [ofB, ofA] = drawnBack(b, a, sheetB, sheetA)
  return [ofA, ofB]
}

/** A sheet as the box that a layer may keep of it: no wider, no deeper and with its middle no farther out than a file may say. */
export function boxToKeep(sheet: Rect2): SheetBox {
  const box = rectSheetBox(sheet)
  return { ...placeMoved(box, { x: 0, z: 0 }, WORLD), width: Math.min(box.width, EXTENT), depth: Math.min(box.depth, EXTENT) }
}

/**
 * Carries a planned split out on a drawing that may be changed in place: the new layer, under the id `id`, is
 * the next of the list after the layer that is split and stands beside it; the shapes that go name it, each
 * where it stood. Each of the two keeps a box of its sheet: the layer that is split the box that it kept, else
 * the sheet around the shapes that stay; the new layer the sheet around the shapes that went, and with none the
 * least sheet beside the other (`laidBeside`). Where the layer kept no box and the shapes that went stand to one
 * side of the shapes that stay, the two sheets lie side by side (`sheetsSideBySide`).
 */
export function applyLayerSplit(diagram: Split, split: LayerSplit, id: ID): void {
  const at = diagram.layers.findIndex((layer) => layer.id === split.from)
  const from = diagram.layers[at]
  if (!from) return
  const half = halfOf(from, split.name, id, diagram.layers.length)
  addLayerBeside(diagram.layers, at, half)
  for (const nodeId of split.goes) diagram.nodes[nodeId].layerId = id
  const { layers: sheets, shapes } = sheetPlaces(diagram, true)
  const sheetOf = (layer: Layer): Rect2 => sheets.get(layer.id)!
  const grid = diagram.settings.gridSize
  const sideBySide = sheetBoxKept(from) ? null : sheetsSideBySide(from, shapes.get(from.id), shapes.get(id), grid)
  if (!sheetBoxKept(from)) keepSheetBox(from, boxToKeep(sideBySide?.[0] ?? sheetOf(from)))
  const mates = storeyPlaces(diagram.layers)[at].run.filter((layer) => layer.id !== id)
  const sheet = split.goes.length > 0 ? (sideBySide?.[1] ?? sheetOf(half)) : laidBeside(sheetOf(half), sheetOf(from), mates.map(sheetOf), grid)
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
 * them. Where those shapes stand to one side of the shapes of all the layers that go and are not taken in yet,
 * a split lays that sheet side by side with theirs (`sheetsSideBySide`), and the box is let go where it is
 * either of the two: the half of a layer that kept a box has the sheet around its shapes as it is, and no word
 * of the file says which a split wrote. A half may have been split again since, and its own halves stand next
 * after it in the list, so the shapes that the sheet was laid beside may come back in steps: the box is let go
 * as well where it is that sheet side by side with the shapes of the first one, two and so on of the layers that
 * stand next in the run, whether they go or stay, once a layer that goes and brings a shape is among them. A box
 * that says anything else stays: a person moved or sized that sheet, a shape of the two was moved, or a half
 * that is not merged holds shapes of it.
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
  const layer = diagram.layers[at]
  const kept = layer ? sheetBoxKept(layer) : null
  if (!kept) return
  const { run, at: here } = storeyPlaces(diagram.layers)[at]
  const going = new Set(gone)
  const idsOf = (mates: readonly Layer[], go: boolean): ID[] => mates.filter((mate) => going.has(mate.id) === go).map((mate) => mate.id)
  const [after, before, staying] = [idsOf(run.slice(here + 1), true), idsOf(run.slice(0, here), true), idsOf(run.slice(here + 1), false)]
  if (after.length + before.length === 0) return
  const taken = [...after, ...before]
  const { sheets: all, shapes } = takingIn(diagram, keep, [...taken, ...staying])
  const sheets = all.slice(0, taken.length + 1)
  const shapesOf = new Map([...taken, ...staying].map((id, turn) => [id, shapes[turn + 1]]))
  const isKept = (sheet: Rect2 | undefined): boolean => {
    if (!sheet) return false
    const box = boxToKeep(sheet)
    return box.x === kept.x && box.z === kept.z && box.width === kept.width && box.depth === kept.depth
  }
  const around = (boxes: readonly (Rect2 | null)[]): Rect2 | null => boxes.reduce<Rect2 | null>((all, box) => (box ? rectUnion(all, box) : all), null)
  /** Whether the box is the sheet around the shapes `own`, side by side with the sheet around the shapes `theirs`. */
  const isBeside = (own: Rect2 | null, theirs: Rect2 | null): boolean => isKept(sheetsSideBySide(layer, own, theirs, diagram.settings.gridSize)?.[0])
  /** Whether it is so with the shapes of the first one, two and so on of those layers, from the first that goes and brings a shape on. */
  const isBesideFirstOf = (own: Rect2 | null, mates: readonly ID[]): boolean => {
    let theirs: Rect2 | null = null
    let comesBack = false
    return mates.some((id) => {
      const more = shapesOf.get(id)
      if (!more) return false
      theirs = rectUnion(theirs, more)
      comesBack ||= going.has(id)
      return comesBack && isBeside(own, theirs)
    })
  }
  const afterInRun = run.slice(here + 1).map((mate) => mate.id)
  const ofSplit = sheets.slice(0, Math.max(1, after.length)).some((sheet, step) => {
    const own = around(shapes.slice(0, step + 1))
    const takenIn = new Set(after.slice(0, step))
    return isKept(sheet) || isBeside(own, around(shapes.slice(step + 1, taken.length + 1))) || isBesideFirstOf(own, afterInRun.filter((id) => !takenIn.has(id)))
  })
  const besideStill = run.length - 1 > taken.length
  if (ofSplit && !(besideStill && isKept(sheets[sheets.length - 1]))) keepSheetBox(layer, null)
}
