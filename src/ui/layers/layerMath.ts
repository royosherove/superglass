import { nameInMarksWhole } from '../../api/labelSaid'
import { cutTo } from '../../model/line'
import { storeyPlaces } from '../../model/storey'
import type { ID, Layer, NodeItem } from '../../model/types'

/**
 * Pure maths for the layers panel.
 *
 * ORDER: `doc.layers` runs bottom → top, but the panel lists the top layer first (like every layers
 * panel, and like the stack looks in the 3D view). "Panel order" below always means top-first.
 */

/** DOM id of a layer's row: what the list points at (`aria-activedescendant`) to say which layer is active. */
export function layerRowId(id: ID): string {
  return `layers-row-${id}`
}

/** Layers in panel order: top of the stack first. */
export function panelOrder<T>(layers: readonly T[]): T[] {
  return layers.toReversed()
}

/** A row among the rows of its storey, where that storey holds two layers or more. */
export interface RowFloor<L> {
  /** Where the row stands among those rows as the panel lists them, the top of the stack first. */
  place: 'first' | 'middle' | 'last'
  /** The layer that the others of the storey stand beside; null on the row of that layer itself. */
  beside: L | null
}

/** The rows of layers that share a storey with another (model/storey.ts), by the id of the layer. A layer alone on its storey has none. */
export function rowFloors<L extends Pick<Layer, 'id' | 'beside'>>(layers: readonly L[]): Map<ID, RowFloor<L>> {
  const floors = new Map<ID, RowFloor<L>>()
  storeyPlaces(layers).forEach(({ run, at }, index) => {
    if (run.length < 2) return
    floors.set(layers[index].id, { place: at === run.length - 1 ? 'first' : at === 0 ? 'last' : 'middle', beside: at === 0 ? null : run[0] })
  })
  return floors
}

/** Converts a panel index to a stack index (bottom → top) and back: the mapping is its own inverse. */
export function flipIndex(count: number, index: number): number {
  return count - 1 - index
}

/**
 * The slot a dragged row is over: the panel index whose centre is nearest to `y` (the centre of the row in
 * hand), given the centre of every row's resting place in panel order. −1 for an empty list.
 */
export function nearestSlot(centres: readonly number[], y: number): number {
  let best = -1
  let distance = Number.POSITIVE_INFINITY
  centres.forEach((centre, index) => {
    const d = Math.abs(centre - y)
    if (d < distance) {
      distance = d
      best = index
    }
  })
  return best
}

/**
 * Which way the row at panel index `index` steps aside while the row taken from `from` hovers over slot `to`:
 * −1 = one place up, +1 = one place down, 0 = stays. The rows between the two places close the gap the
 * dragged row left and open one where it will land.
 */
export function stepAside(index: number, from: number, to: number): -1 | 0 | 1 {
  if (to > from && index > from && index <= to) return -1
  if (to < from && index >= to && index < from) return 1
  return 0
}

/**
 * Where the top edge of the row in hand comes to rest when it is dropped on slot `to`, in px from the top of
 * the list's content: where the drop indicator is drawn. `tops` are the rows' top edges and `ends` where each
 * row's place ends (its own bottom edge, or that of a line that hangs under it), both as they stand while the
 * row is carried; `pitch` is how far a row steps aside (the height of the row in hand and the gap between two
 * rows) and `gap` that gap. Carried up, the row takes the top edge of the row it lands on. Carried down, it
 * comes after that row's whole place, which has stepped up by the pitch: with nothing under the rows that is
 * the row's own top edge, and under a row with a line it is a line further down.
 */
export function landingTop(tops: readonly number[], ends: readonly number[], from: number, to: number, pitch: number, gap: number): number {
  return to > from ? ends[to] + gap - pitch : tops[to]
}

/**
 * Where a dragged row lands when it is dropped on slot `toPanelIndex` (see `nearestSlot`).
 * Returns the stack index (bottom → top) to hand to `moveLayer`, or null when the drop leaves the layer
 * where it is.
 */
export function dropStackIndex(count: number, fromPanelIndex: number, toPanelIndex: number): number | null {
  if (count < 2 || fromPanelIndex < 0 || fromPanelIndex >= count) return null
  const to = Math.max(0, Math.min(count - 1, Math.round(toPanelIndex)))
  return to === fromPanelIndex ? null : flipIndex(count, to)
}

/**
 * The layer to carry on with when `id` goes together with the others of `gone`: the nearest layer below it that
 * stays, else the nearest above. For one layer that is its neighbour, which is where deleting a layer carries on.
 * Null when there is no such layer or none stays.
 */
export function layerToCarryOn(layers: readonly Layer[], id: ID, gone: readonly ID[]): Layer | null {
  const index = layers.findIndex((l) => l.id === id)
  if (index < 0) return null
  const stays = (l: Layer) => !gone.includes(l.id)
  return layers.slice(0, index).findLast(stays) ?? layers.slice(index + 1).find(stays) ?? null
}

/** The layer one step up (toward the top of the stack) or down from `id`, or null at either end. */
export function neighbourLayer(layers: readonly Layer[], id: ID, direction: 'up' | 'down'): Layer | null {
  const index = layers.findIndex((l) => l.id === id)
  if (index < 0) return null
  return layers[direction === 'up' ? index + 1 : index - 1] ?? null
}

/** How many shapes sit on each layer: the count by which a layer that loses its last thing goes by itself. */
export { thingsOnLayers as shapeCounts } from '../../model/layersLeft'

/** How many of the selected shapes sit on each layer. Layers without selected shapes are absent. */
export function selectedCounts(nodes: Readonly<Record<ID, NodeItem>>, selectedIds: readonly ID[]): Record<ID, number> {
  const counts: Record<ID, number> = {}
  for (const id of selectedIds) {
    const node = nodes[id]
    if (node) counts[node.layerId] = (counts[node.layerId] ?? 0) + 1
  }
  return counts
}

/**
 * How many of the shapes that "show only" has left on the stage sit on each layer, or null while everything
 * is shown (`shownIds` is `useUI.shownNodeIds`). Layers with nothing shown are absent from the result.
 */
export function shownCounts(nodes: Readonly<Record<ID, NodeItem>>, shownIds: readonly ID[] | null): Record<ID, number> | null {
  return shownIds === null ? null : selectedCounts(nodes, shownIds)
}

/**
 * Which of these shapes "Move selection here" would move to `layerId`: every one that is not already there,
 * leaving out shapes that are locked or sit on a locked layer (those must not move). The row of the menu asks
 * it of the selection; the move asks it of the selection with what stands in its zones (layerOps.ts).
 */
export function movableToLayer(
  nodes: Readonly<Record<ID, NodeItem>>,
  layers: readonly Layer[],
  ids: readonly ID[],
  layerId: ID,
): ID[] {
  const lockedLayers = new Set(layers.filter((l) => l.locked).map((l) => l.id))
  return ids.filter((id) => {
    const node = nodes[id]
    return !!node && node.layerId !== layerId && !node.locked && !lockedLayers.has(node.layerId)
  })
}

/* -------------------------------------------------------------------- focus */

/** What a row shows about layer focus: null while no layer is in focus, otherwise whether this one is. */
export type RowFocus = 'in' | 'out' | null

export function rowFocus(focusIds: readonly ID[], id: ID): RowFocus {
  if (focusIds.length === 0) return null
  return focusIds.includes(id) ? 'in' : 'out'
}

/* --------------------------------------------------------------------- dive */

/**
 * What the 3D camera's zoom has done to a layer, as its row says it:
 * - 'faded': the camera zoomed through the layer and left it on the stage as a ghost
 * - 'waiting': the layer is not there yet; it appears once the camera has zoomed in far enough to reach it
 * - null: the layer is simply there
 */
export type RowDive = 'faded' | 'waiting' | null

/**
 * `ghostIds` are the layers the stage reports as out of reach (`useUI.ghostLayerIds`: faded, or not revealed
 * yet); `waitingIds` are the ones that are not revealed yet (`unrevealedLayerIds()`). A layer that is waiting
 * is not drawn at all, so that is what its row says, whatever else is true of it.
 */
export function rowDive(ghostIds: readonly ID[], waitingIds: readonly ID[], id: ID): RowDive {
  if (waitingIds.includes(id)) return 'waiting'
  return ghostIds.includes(id) ? 'faded' : null
}

/**
 * True where the row of a layer says that the layer is hidden in this window: its eye is open, it is not the
 * layer that is shown alone (whose eye is the way back to the others), and it is one of `hiddenHere`
 * (`useUI.asideLayerIds`). A layer with a closed eye has the row of a closed eye, hidden in this window or not.
 */
export function rowHiddenHere(layer: Pick<Layer, 'id' | 'visible'>, alone: ID | null, hiddenHere: readonly ID[]): boolean {
  return layer.visible && layer.id !== alone && hiddenHere.includes(layer.id)
}

/* ---------------------------------------------------------------------- cut */

/**
 * What a row shows about the cut (scene/stage/sheets/layerCut.ts): the cut is at its layer ('at': it is the
 * topmost layer on the stage, and carries the pin), its layer is one of those the cut has taken away ('above':
 * the row is muted), or null for every other row and while there is no cut.
 */
export type RowCut = 'at' | 'above' | null

/** `cutId` is the layer the cut is at (null: none) and `above` the layers it takes away. */
export function rowCut(cutId: ID | null, above: readonly ID[], id: ID): RowCut {
  if (cutId === null) return null
  if (id === cutId) return 'at'
  return above.includes(id) ? 'above' : null
}

/** What the status bar and the screen reader's region are given to say about a cut. */
export interface CutWords {
  /** The layer the cut is at. */
  name: string
  /** How many layers beneath it are shown. */
  beneath: number
  /** The layer is being held (the button is down); else the cut is pinned. */
  held: boolean
  /** While a layer is held over a cut pinned at another one: that one's name, which letting go gives back. */
  pinnedBelow?: string | null
  /** The layer's own eye is closed: the cut does not open it, so the sentence does not say that it shows. */
  hidden?: boolean
  /** The other layers of its storey that are shown, by their names: the cut leaves them on the stage. */
  mates?: readonly string[]
}

/** "Barn", "Barn and 2 others": the layers that stand beside the layer of a cut, one name and a count at the most. */
function matesSaid(mates: readonly string[]): string {
  const others = mates.length - 1
  return others === 0 ? mates[0] : `${mates[0]} and ${others === 1 ? '1 other' : `${others} others`}`
}

/** The layer of a cut as a sentence names it: by itself, or "Yard with Barn on the same floor" where layers beside it show. */
function onItsFloor(layer: string, mates: readonly string[]): string {
  return mates.length === 0 ? layer : `${layer} with ${matesSaid(mates)} on the same floor`
}

/** "it" for the layer of a cut alone, "them" for it and the layers beside it. */
function itOrThem(mates: readonly string[]): string {
  return mates.length === 0 ? 'it' : 'them'
}

/**
 * The letters that the state of a cut may take where layers beside its layer show: with "Esc shows everything."
 * after it the sentence has 74, the room that the foot line of the simple interface leaves a sentence in a
 * window 1280 px wide once the button of the layer stands at its least.
 */
const STATE_ROOM = 52

/** The fewest letters that a cut name keeps, its ellipsis among them. */
const NAME_LEAST = 6

/** A name in `room` letters: whole, or its beginning and the ellipsis. */
const nameIn = (name: string, room: number): string => (name.length <= room ? name : `${cutTo(name, room - 1).trimEnd()}…`)

/** Names in the letters that the words around them leave: an even share each, and a short name leaves its rest to a longer one. */
function namesIn(names: readonly string[], room: number): string[] {
  const said: string[] = []
  let left = room
  const shortestFirst = names.map((name, at) => ({ name, at })).sort((a, b) => a.name.length - b.name.length)
  shortestFirst.forEach(({ name, at }, done) => {
    said[at] = nameIn(name, Math.max(NAME_LEAST, Math.floor(left / (names.length - done))))
    left -= said[at].length
  })
  return said
}

/**
 * What is on the stage where layers beside the layer of a cut show, in short words, so that the way out after
 * them stands whole: "Showing Yard, Barn and the 3 layers beneath", "Showing Yard and Barn"; several beside it
 * are counted: "Showing Yard, 2 layers beside it and 3 beneath"; a layer whose own eye is closed: "Yard is
 * hidden: showing Barn and the layer beneath". A long name is cut in the name.
 */
function besideShowing(name: string, beneath: number, hidden: boolean, mates: readonly string[]): string {
  const one = mates.length === 1
  const under = beneath <= 0 ? '' : !one ? ` and ${beneath} beneath` : beneath === 1 ? ' and the layer beneath' : ` and the ${beneath} layers beneath`
  const words = (layer: string, mate: string): string => {
    const beside = one ? mate : `${mates.length} layers beside it`
    if (hidden) return `${layer} is hidden: showing ${beside}${under}`
    return under ? `Showing ${layer}, ${beside}${under}` : `Showing ${layer} and ${beside}`
  }
  const [layer, mate = ''] = namesIn(one ? [name, mates[0]] : [name], STATE_ROOM - 1 - words('', '').length)
  return words(layer, mate)
}

/**
 * "Showing Agents and the 3 layers beneath it", "…and the layer beneath it", "Showing Hardware alone". A layer
 * whose own eye is closed stays closed under a cut, and the sentence says what is on the stage: "Showing the 3
 * layers beneath Agents, which is hidden", "Nothing is showing: Hardware is hidden". Where layers that stand
 * beside it show (`mates`), the cut leaves them too and the sentence names them in short words (`besideShowing`).
 */
export function cutShowing(name: string, beneath: number, hidden = false, mates: readonly string[] = []): string {
  if (mates.length > 0) return besideShowing(name, beneath, hidden, mates)
  if (hidden) {
    if (beneath <= 0) return `Nothing is showing: ${name} is hidden`
    return beneath === 1 ? `Showing the layer beneath ${name}, which is hidden` : `Showing the ${beneath} layers beneath ${name}, which is hidden`
  }
  if (beneath <= 0) return `Showing ${name} alone`
  return beneath === 1 ? `Showing ${name} and the layer beneath it` : `Showing ${name} and the ${beneath} layers beneath it`
}

/**
 * The one sentence said while a cut stands, held or pinned: what is on the stage and how everything comes back.
 * Held over a cut that is pinned at another layer, letting go gives that one back, and the sentence says so.
 */
export function cutSentence(cut: CutWords): string {
  const how = !cut.held ? 'Esc shows everything.' : cut.pinnedBelow ? `Let go to go back to ${cut.pinnedBelow}.` : 'Let go to show everything.'
  return `${cutShowing(cut.name, cut.beneath, cut.hidden, cut.mates)}. ${how}`
}

/**
 * What the pin says: where to let go while its layer is held, and what a click does once the cut is pinned.
 * `mates` are the layers beside it that show.
 */
export function pinLabel(name: string, held: boolean, mates: readonly string[] = []): string {
  const kept = `${onItsFloor(name.trim() || 'this layer', mates)} and the layers beneath ${itOrThem(mates)}`
  return held ? `Let go here to keep showing only ${kept}` : `Only ${kept} are showing. Click to show every layer`
}

/** The row's menu, the Layers menu and the palette: one name for pinning the cut. */
export const CUT_TITLE = 'Show this layer and those beneath'

/** The same place in the row's menu while the cut is pinned at that row. */
export const CUT_OFF_TITLE = 'Show the layers above again'

/**
 * What a cut leaves on the stage, said to whoever asks for a layer above it: "only Yard and the layers beneath it
 * are", "only Yard with Barn on the same floor and the layers beneath them are". `mates` are the layers beside
 * the layer of the cut that show.
 */
export function onlyShowing(cutName: string, mates: readonly string[] = []): string {
  return `only ${onItsFloor(cutName, mates)} and the layers beneath ${itOrThem(mates)} are`
}

/** Said when a row above the cut is clicked: its layer is not on the stage, so it cannot be the one worked on. */
export function aboveCutMessage(name: string, cutName: string, mates: readonly string[] = []): string {
  return `${name.trim() || 'That layer'} is not showing: ${onlyShowing(cutName, mates)}. Hold its row to look at it, or press Esc to show everything.`
}

/**
 * What Escape does while the keyboard is in the list (the ring is on the active row). It unticks all before
 * anything else. With nothing ticked it leaves the list, as it always did; and while a cut is pinned the same
 * press also goes on to Escape's own order on the stage (an armed tool, the selection, "show only", then the
 * cut: `tool.cancel`). The status bar says "Esc shows everything." of a pinned cut, and a press spent on
 * leaving the list would make that two.
 */
export function escapeInList(ticked: number, cutPinned: boolean): 'untick' | 'leave' | 'leave-and-go-on' {
  if (ticked > 0) return 'untick'
  return cutPinned ? 'leave-and-go-on' : 'leave'
}

/** Tooltip of the mark on a row above the cut. */
export const ABOVE_CUT_TOOLTIP = 'Not showing: it is above the layer the view is cut at'

/* -------------------------------------------------------------------- ticks */

/**
 * The ticks that still name a layer of this stack, in the order they were made. The very same list when every
 * one of them does, so that whoever holds it can tell that nothing went.
 */
export function validTicks(layers: readonly Layer[], ticked: readonly ID[]): readonly ID[] {
  const there = new Set(layers.map((l) => l.id))
  return ticked.every((id) => there.has(id)) ? ticked : ticked.filter((id) => there.has(id))
}

/** The ticked layers of this stack, bottom → top like `doc.layers`, whatever order they were ticked in. */
export function tickedLayers(layers: readonly Layer[], ticked: readonly ID[]): Layer[] {
  return layers.filter((l) => ticked.includes(l.id))
}

/**
 * Every row from `from` to `to`, both included, in the order of `order`: what a Shift-click ticks, and what a
 * drag down the eye column crosses even when the pointer skips a row. Just `to` when `from` is not a row.
 */
export function rowRun(order: readonly ID[], from: ID | null, to: ID): ID[] {
  const end = order.indexOf(to)
  if (end < 0) return []
  const start = from === null ? -1 : order.indexOf(from)
  if (start < 0) return [to]
  return order.slice(Math.min(start, end), Math.max(start, end) + 1)
}

/** What the box above the list shows: empty, a dash while some layers are ticked, a tick when all are. */
export type HeadTick = 'none' | 'some' | 'all'

export function headTick(ticked: number, total: number): HeadTick {
  if (ticked <= 0 || total <= 0) return 'none'
  return ticked >= total ? 'all' : 'some'
}

/* --------------------------------------------------------------------- solo */

export type Visibility = Record<ID, boolean>

/**
 * True when exactly the layers `ids` show, layers made since "before" was remembered aside: such a layer (one
 * `restore` does not know: added, duplicated) shows beside the ones that were asked for and ends nothing, as a
 * layer added while one layer is soloed does not end solo.
 */
function onlyThese(layers: readonly Layer[], restore: Visibility, ids: readonly ID[]): boolean {
  const picked = tickedLayers(layers, ids)
  return (
    picked.length > 0 &&
    picked.every((l) => l.visible) &&
    layers.every((l) => !l.visible || ids.includes(l.id) || !Object.hasOwn(restore, l.id))
  )
}

/**
 * The layers that are being shown alone, or null while "show only" is not on. One mechanism for one layer
 * (solo: the eye's Alt-click, `layer.solo`) and for several (the ticked ones: `layer.showOnlyTicked`).
 *
 * It only counts while the visibility from before is remembered and the picture is still the one it made: one
 * layer showing, or the layers `several` names (what "Show only these" was asked for; the pane keeps it) with
 * any layer made since beside them. Once someone shows or hides a layer by hand, or a step through the history
 * brings another picture, nothing is shown alone any more.
 */
export function shownAloneIds(layers: readonly Layer[], restore: Visibility | null, several: readonly ID[] | null = null): ID[] | null {
  if (!restore) return null
  const visible = layers.filter((l) => l.visible).map((l) => l.id)
  if (visible.length === 1) return visible
  return several && onlyThese(layers, restore, several) ? visible : null
}

/**
 * True while the layers `ids` are the ones shown alone (a layer made since may show beside them): asking for
 * them alone once more gives back what was visible before. `several` is what `shownAloneIds` takes.
 */
export function showingOnly(
  layers: readonly Layer[],
  restore: Visibility | null,
  ids: readonly ID[],
  several: readonly ID[] | null = null,
): boolean {
  return !!restore && shownAloneIds(layers, restore, several) !== null && onlyThese(layers, restore, ids)
}

/**
 * True while the layers on the stage alone are there because "Show only these" was asked for them (`asked`: what
 * the pane noted then, one layer or several). Then "Show all layers" gives back what was visible before, and the
 * bar says how many layers are showing. A layer that solo left on its own (the eye's Alt-click, Shift+S) was not
 * asked for in that way: there "Show all layers" shows every layer and the pane says nothing new, as before
 * there were ticks.
 */
export function aloneByAsking(layers: readonly Layer[], restore: Visibility | null, asked: readonly ID[] | null): boolean {
  return !!restore && !!asked && onlyThese(layers, restore, asked)
}

/**
 * The layer that solo is currently showing on its own, or null.
 * Solo only counts while its remembered visibility exists and exactly one layer is visible: once someone
 * shows another layer by hand (or undoes the solo) there is nothing "soloed" any more.
 */
export function soloedLayerId(layers: readonly Layer[], restore: Visibility | null): ID | null {
  const alone = shownAloneIds(layers, restore)
  return alone && alone.length === 1 ? alone[0] : null
}

export interface SoloPlan {
  /** The visibility every layer should have afterwards. */
  visible: Visibility
  /** What to remember in `useUI.soloRestore` afterwards (null = "show only" is over). */
  restore: Visibility | null
}

/**
 * What "show only these layers" does to `targetIds` (one layer or several):
 * - nothing shown alone → remember everyone's visibility, then hide all but the targets
 * - the targets are the layers shown alone (a layer added since may show beside them) → put back the remembered
 *   visibility (layers added since stay visible)
 * - other layers are shown alone → switch to the targets, still remembering the visibility from before the first
 * `several` is what `shownAloneIds` takes: the layers the pane last showed alone, when they were several.
 */
export function planShowOnly(
  layers: readonly Layer[],
  restore: Visibility | null,
  targetIds: readonly ID[],
  several: readonly ID[] | null = null,
): SoloPlan {
  const alone = shownAloneIds(layers, restore, several)
  const targets = tickedLayers(layers, targetIds).map((l) => l.id)
  if (restore && showingOnly(layers, restore, targets, several)) {
    return {
      visible: Object.fromEntries(layers.map((l) => [l.id, restore[l.id] ?? true])),
      restore: null,
    }
  }
  return {
    visible: Object.fromEntries(layers.map((l) => [l.id, targets.includes(l.id)])),
    restore: restore && alone ? restore : Object.fromEntries(layers.map((l) => [l.id, l.visible])),
  }
}

/** What "show only this layer" does to `targetId`: `planShowOnly` for one layer. */
export function planSolo(layers: readonly Layer[], restore: Visibility | null, targetId: ID): SoloPlan {
  return planShowOnly(layers, restore, [targetId])
}

/* ------------------------------------------------------------------- eyes */

/**
 * A press on an eye that is dragged down or up the column, as in an image editor: every row the pointer
 * crosses takes the state the first one took. `rows` are the rows crossed so far, the first one included.
 */
export interface EyeDrag {
  /** What the first eye turned to, and so what every row crossed is set to. */
  visible: boolean
  rows: ID[]
  /** The row the pointer was on last: the next one is joined to it without a gap. */
  last: ID
}

/** The drag a press on the eye of `id` begins: that layer changes, and the rest follow it. Null for no such layer. */
export function beginEyeDrag(layers: readonly Layer[], id: ID): EyeDrag | null {
  const layer = layers.find((l) => l.id === id)
  return layer ? { visible: !layer.visible, rows: [id], last: id } : null
}

/**
 * The pointer is over the row `id` now (`order` is the panel's, top layer first): that row and every row
 * between it and the last one join the drag, so a fast pointer skips none. A row crossed stays crossed when the
 * pointer goes back. The same drag when nothing joined.
 */
export function crossEye(order: readonly ID[], drag: EyeDrag, id: ID): EyeDrag {
  if (id === drag.last || !order.includes(id)) return drag
  const joined = rowRun(order, drag.last, id).filter((row) => !drag.rows.includes(row))
  return { ...drag, rows: joined.length > 0 ? [...drag.rows, ...joined] : drag.rows, last: id }
}

/* -------------------------------------------------------------------- merge */

/** What a layer is called in a sentence: its name, or a stand-in for one that has none. */
function called(layer: Pick<Layer, 'name'>): string {
  return layer.name.trim() || 'Unnamed layer'
}

/** Why "Merge the ticked layers" has nothing to do with fewer than two of them. */
export const MERGE_NEEDS_TWO = 'Tick two or more layers to merge them'

/**
 * Why the ticked layers cannot be merged right now, as an instruction, or null when they can: fewer than two
 * are ticked, or one of them is locked (the topmost such layer is named).
 */
export function mergeRefusal(layers: readonly Layer[], ticked: readonly ID[]): string | null {
  const picked = tickedLayers(layers, ticked)
  if (picked.length < 2) return MERGE_NEEDS_TWO
  const locked = picked.findLast((l) => l.locked)
  return locked ? `${called(locked)} is locked: unlock it to merge it` : null
}

/**
 * Why the layer `id` cannot be merged into the one below it, or null when it can: layers are ticked (then
 * "Merge" is for them), it is the bottom layer, or one of the two is locked.
 */
export function mergeDownRefusal(layers: readonly Layer[], id: ID, ticked: number): string | null {
  if (ticked > 0) return 'Untick the layers to merge one layer down, or merge the ticked layers'
  const index = layers.findIndex((l) => l.id === id)
  if (index < 0) return 'There is no layer to merge down'
  const layer = layers[index]
  const below = layers[index - 1]
  if (!below) return `${called(layer)} is the bottom layer: there is no layer below to merge it into`
  if (layer.locked) return `${called(layer)} is locked: unlock it to merge it`
  if (below.locked) return `${called(below)} is locked: unlock it to merge into it`
  return null
}

/** Toast shown after the ticked layers were merged: what happened, and that it can be undone. */
export function mergedMessage(count: number, into: string, undoKeys: string | undefined): string {
  return `Merged ${plural(count, 'layer', 'layers')} into ${nameInMarksWhole(into)}. ${undoKeys ? `${undoKeys} brings them back.` : 'Undo brings them back.'}`
}

/** Toast shown after one layer was merged into the one below it. */
export function mergedDownMessage(name: string, into: string, undoKeys: string | undefined): string {
  return `Merged ${nameInMarksWhole(name)} into ${nameInMarksWhole(into)}. ${undoKeys ? `${undoKeys} brings it back.` : 'Undo brings it back.'}`
}

/* -------------------------------------------------------------------- split */

/** How many selected shapes stay where they are because they are locked, as the end of a sentence; nothing where none does. */
function lockedStay(locked: number): string {
  return locked > 0 ? `; ${plural(locked, 'locked shape stays', 'locked shapes stay')}` : ''
}

/** The line under "Split layer": what a split would send to the new layer (`goes` selected shapes; `locked` more stay). */
export function splitGoesLine(goes: number, locked: number): string {
  if (goes === 0) return `Adds an empty layer beside this one${lockedStay(locked)}`
  return `${plural(goes, 'selected shape goes', 'selected shapes go')} to a new layer beside this one${lockedStay(locked)}`
}

/** Toast shown after a layer was split: what went to the new layer `name` beside `from`, what stayed, and that it can be undone. */
export function splitMessage(goes: number, name: string, from: Pick<Layer, 'name'>, locked: number, undoKeys: string | undefined): string {
  const beside = `${nameInMarksWhole(name)} beside ${nameInMarksWhole(called(from))}`
  const what = goes === 0 ? `Added the empty layer ${beside}` : `Moved ${plural(goes, 'shape', 'shapes')} to the new layer ${beside}`
  return `${what}${lockedStay(locked)}. ${undoKeys ? `${undoKeys} takes it back.` : 'Undo takes it back.'}`
}

/**
 * Why the ticked layers cannot be deleted, or null when they can: none is ticked, or all of them are (a
 * diagram always has at least one layer).
 */
export function deleteTickedRefusal(layers: readonly Layer[], ticked: readonly ID[]): string | null {
  const picked = tickedLayers(layers, ticked)
  if (picked.length === 0) return TICK_FIRST
  return picked.length >= layers.length ? 'A diagram always has at least one layer: untick one to delete the others' : null
}

/** Toast shown after the ticked layers were deleted: how many went, with how many shapes, and how to get them back. */
export function deletedLayersMessage(count: number, shapeCount: number, undoKeys: string | undefined): string {
  if (count === 1) return `Deleted 1 layer${shapeCount === 0 ? '' : ` with ${plural(shapeCount, 'shape', 'shapes')}`}. ${undoKeys ? `Press ${undoKeys} to bring it back.` : 'Undo brings it back.'}`
  const what = shapeCount === 0 ? `Deleted ${count} layers.` : `Deleted ${count} layers with ${plural(shapeCount, 'shape', 'shapes')}.`
  return `${what} ${undoKeys ? `Press ${undoKeys} to bring them back.` : 'Undo brings them back.'}`
}

/** Why something that works on the ticked layers has nothing to work on. */
export const TICK_FIRST = 'Tick one or more layers first'

/* ------------------------------------------------------------------ wording */

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** "3 shapes", "1 shape", "No shapes yet". */
export function shapeCountLabel(count: number): string {
  return count === 0 ? 'No shapes yet' : plural(count, 'shape', 'shapes')
}

/**
 * What a row's count reads: the shapes on the layer, or, while "show only" is on, how many of them are
 * shown ("3 of 11"). `shown` is null while everything is shown.
 */
export function countText(count: number, shown: number | null = null): string {
  return shown === null || count === 0 ? String(count) : `${shown} of ${count}`
}

/**
 * Tooltip for a row's count: how many shapes, how many of them "show only" has left on the stage, and how
 * many are selected.
 */
export function countTooltip(count: number, selected: number, shown: number | null = null): string {
  if (shown !== null && count > 0) {
    const showing =
      shown === 0
        ? count === 1
          ? 'The shape on this layer is not shown'
          : `None of the ${count} shapes on this layer are shown`
        : shown === count
          ? `${count === 1 ? 'The shape' : `All ${count} shapes`} on this layer ${count === 1 ? 'is' : 'are'} shown`
          : `Showing ${shown} of ${plural(count, 'shape', 'shapes')}`
    return selected === 0 ? showing : `${showing}, ${selected} selected`
  }
  if (selected === 0) return shapeCountLabel(count)
  return selected === count
    ? `${count === 1 ? 'The shape' : `All ${count} shapes`} on this layer ${count === 1 ? 'is' : 'are'} selected`
    : `${selected} of ${plural(count, 'shape', 'shapes')} selected`
}

/** Toast shown after a layer is deleted: says what went with it and how to get it back. */
export function deletedLayerMessage(name: string, shapeCount: number, undoKeys: string | undefined): string {
  const what = shapeCount === 0 ? `Deleted layer ${nameInMarksWhole(name)}.` : `Deleted layer ${nameInMarksWhole(name)} with ${plural(shapeCount, 'shape', 'shapes')}.`
  return `${what} ${undoKeys ? `Press ${undoKeys} to bring it back.` : 'Undo brings it back.'}`
}

/** Tooltip of the tag on the ground layer's row. */
export const GROUND_TOOLTIP = 'The ground layer sits at height 0, or higher where a tall shape under it has moved the layers up. The others stack above and below it.'

/**
 * Tooltip of a row's name: the whole name when it is cut, and what the "ground" tag would say when that tag has
 * given its room to the name. Empty when the row shows everything. While the layer is in hand (./keyTakes.ts) it
 * ends with the key that deletes it, after the name at the least.
 */
export function nameTooltip(name: string, cut: boolean, tagGone: boolean, deletingKey?: string): string {
  const said = tagGone ? (cut ? `${name}. ${GROUND_TOOLTIP}` : GROUND_TOOLTIP) : cut ? name : ''
  if (!deletingKey) return said
  const first = said || name.trim() || 'This layer'
  return `${first}${first.endsWith('.') ? '' : '.'} ${deletingKey} deletes it.`
}

/** Toast shown when the only layer is asked to go. */
export const LAST_LAYER_MESSAGE = 'This is the only layer, so it stays. A diagram always has at least one.'

/** Toast shown when Backspace or Delete is pressed on a locked layer: the key takes nothing that is locked. */
export function lockedLayerMessage(layer: Pick<Layer, 'name'>): string {
  return `${called(layer)} is locked: unlock it to delete it.`
}

/** Toast shown after "Move selection here". */
export function movedSelectionMessage(count: number, layerName: string): string {
  return `Moved ${plural(count, 'shape', 'shapes')} to ${nameInMarksWhole(layerName)}.`
}

/** The click that ticks a layer beside the others, with the held key by its word on this keyboard: "Cmd-click" on a Mac, "Ctrl-click" elsewhere. */
export function modClickLabel(mod: string): string {
  return `${mod}-click`
}

/**
 * Tooltip of the marker on a row that is in focus. `focused` is how many layers are in focus. A layer joins or
 * leaves the focus from its menu, or with the shortcut shown beside this (which works on the active layer);
 * the click with Cmd or Ctrl ticks a layer now and no longer does it.
 */
export function focusMarkerTooltip(focused: number): string {
  if (focused <= 1) return 'Bright: the other layers are dimmed. The menu of another layer adds that layer to the bright ones.'
  const others = focused === 2 ? 'one other layer' : `${focused - 1} other layers`
  return `Bright with ${others}: the rest are dimmed. Its menu dims this one too.`
}

/** "3 layers", "1 layer". */
export function layerCountLabel(count: number): string {
  return plural(count, 'layer', 'layers')
}

/**
 * The words beside the box above the list: how many layers are ticked ("3 of 8"), or, while none is, what the
 * box stands for.
 */
export function tickAllLabel(ticked: number, total: number): string {
  if (ticked > 0) return `${ticked} of ${total}`
  return total === 1 ? '1 layer' : `All ${total} layers`
}

/** What the box above the list is called when it is read out. */
export function tickAllSummary(ticked: number, total: number): string {
  if (ticked <= 0) return total === 1 ? 'Tick the layer' : `Tick all ${total} layers`
  return `${ticked} of ${plural(total, 'layer', 'layers')} ticked`
}

/** What the bar of the ticked layers is called when it is read out: its count. */
export function tickedSummary(ticked: number): string {
  return `${plural(ticked, 'layer', 'layers')} ticked`
}

/** What the bar says while some layers are shown alone: "Showing 3 of 8 layers". */
export function showingLabel(shown: number, total: number): string {
  return `Showing ${shown} of ${plural(total, 'layer', 'layers')}`
}

/**
 * The words of the switch that dims the other layers: it works on the ticked layers when any are ticked ("Dim
 * all but 3 layers") and on the active layer otherwise ("Dim the others"). While the dimming is on it says how
 * many layers stay bright, when several.
 */
export function focusSwitchLabel(ticked: number, focused: number): string {
  const count = focused > 0 ? focused : ticked
  return count > (focused > 0 ? 1 : 0) ? `Dim all but ${plural(count, 'layer', 'layers')}` : 'Dim the others'
}

/** Tooltip of the Focus switch, for the same two cases. */
export function focusSwitchTooltip(ticked: number, focused: number): string {
  if (focused === 0 && ticked > 0) return `Dim every layer but the ${ticked === 1 ? 'ticked one' : `${ticked} ticked`}. Dimmed layers ignore the pointer`
  return 'Dim every layer but the active one. Dimmed layers ignore the pointer'
}

/**
 * The one name of the setting that fades layers as the 3D camera zooms down through them: the panel's switch,
 * the View menu and the `view.dive` command all say exactly this (review finding layers-17).
 */
export const FADE_SETTING = 'Fade layers as you zoom through them'

/** What is said of a layer that shares a storey with another (`rowFloors`), by the name of the layer that it stands beside: the one place that words a storey. */
export function onSameFloorAs(name: string): string {
  return `on the same floor as ${name}`
}

/**
 * What a row is called when it is read out: the layer's name, how many shapes it holds, the layer that it
 * stands beside, and the states a listener has to know about before acting on it. (Left to itself the row would be named by everything in it,
 * the label of every button included.)
 */
export function rowSummary(
  name: string,
  count: number,
  state: {
    hidden?: boolean
    locked?: boolean
    ground?: boolean
    ticked?: boolean
    cut?: RowCut
    hiddenHere?: boolean
    sheet?: string | null
    beside?: string | null
    /** On the row of the layer of a cut: the layers beside it that show. */
    cutMates?: readonly string[]
  } = {},
): string {
  const parts = [name, count === 0 ? 'no shapes' : plural(count, 'shape', 'shapes')]
  if (typeof state.beside === 'string') parts.push(onSameFloorAs(state.beside))
  if (state.ticked) parts.push('ticked')
  if (state.ground) parts.push('ground layer')
  if (state.hidden) parts.push('hidden')
  if (state.locked) parts.push('locked')
  if (state.hiddenHere) parts.push(HIDDEN_HERE_LABEL)
  else if (state.cut === 'above') parts.push('not showing')
  if (state.cut === 'at') parts.push(`only ${onItsFloor('this layer', state.cutMates ?? [])} and those beneath ${itOrThem(state.cutMates ?? [])} are showing`)
  // How solid its sheet is ("solid sheet", "sheet 60% solid"), said only of one that is not see-through.
  if (state.sheet) parts.push(state.sheet)
  return parts.join(', ')
}

/** Tooltip of the marker on a row whose layer the 3D camera has zoomed through. */
export const FADED_TOOLTIP = 'Faded while you zoom through it'

/**
 * The marker on a row whose layer has not been revealed yet, and its tooltip. The marker is the two words
 * that fit beside a layer's name and say what to do about it; the tooltip says the rest.
 */
export const WAITING_LABEL = 'zoom in'
export const WAITING_TOOLTIP = 'Not on the stage yet. It appears as you zoom in'

/** The marker on a row whose layer is hidden in this window (`rowHiddenHere`): the one thing the row says of why the layer is not showing. */
export const HIDDEN_HERE_LABEL = 'hidden here'

/** The spread slider's read-out: the distance between layers, or "Flat" when the stack is collapsed. */
export function spreadLabel(spacing: number): string {
  return spacing <= 0 ? 'Flat' : String(Math.round(spacing))
}

/* ------------------------------------------------------- the panel's room */

/** What the list measures of itself: the height of all its rows, of what shows of them, and how far it is scrolled. */
export interface ListRoom {
  content: number
  shown: number
  scrolled: number
}

export interface ListEdges {
  /** Rows are out of sight above what shows. */
  above: boolean
  /** Rows are out of sight below what shows. */
  below: boolean
}

/**
 * The edges of the layer list that cut it off: rows go on past them, out of sight until the list is scrolled.
 * `slack` is what may be out of sight without a row being touched: the list's own padding, and a pixel of
 * rounding.
 */
export function listEdges({ content, shown, scrolled }: ListRoom, slack = 4): ListEdges {
  return { above: scrolled > slack, below: content - shown - scrolled > slack }
}

/**
 * How far the list has to be scrolled for a row to show whole: no further than that takes, and where it is
 * when the row shows already. `top` and `bottom` are the row's edges, measured from the top of all the rows.
 *
 * `clear` is room to leave free at both edges of what shows: the height of the mark of a cut edge, for the
 * row that has the keyboard's ring or the name field, so that neither is drawn under a mark. At either end
 * of the list there is nothing to keep clear of and the row simply goes to that end; a list too short to
 * give the room on both sides gives what it has to each.
 */
export function scrollToShow(row: { top: number; bottom: number }, { content, shown, scrolled }: ListRoom, clear = 0): number {
  const room = Math.max(0, Math.min(clear, (shown - (row.bottom - row.top)) / 2))
  let next = scrolled
  if (row.top - room < scrolled) next = row.top - room
  else if (row.bottom + room > scrolled + shown) next = row.bottom + room - shown
  return Math.max(0, Math.min(content - shown, next))
}

/** Heading of the settings that only show in the 3D view: how far apart the layers are, their sheets, the zoom. */
export const VIEW_3D_SETTINGS = 'In the 3D view'

/** Whether the user opened or folded the 3D view's settings, kept apart for each view. Unset: not touched there. */
export type FoldChoice = Partial<Record<'2d' | '3d', boolean>>

/**
 * Whether the 3D view's settings are open. They are in the 3D view, where they do something, and folded to
 * one line in the 2D view, where they change nothing on the stage and their room goes to the layers; in either
 * view what the user chose there stands (review finding visual-chrome-3).
 */
export function viewSettingsOpen(viewMode: '2d' | '3d', choice: FoldChoice): boolean {
  return choice[viewMode] ?? viewMode === '3d'
}
