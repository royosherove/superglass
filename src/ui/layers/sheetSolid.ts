import { create } from 'zustand'
import { keepSheet, OUTLINE_ONLY, sheetMark } from '../../model/layerSheet'
import type { SheetKept } from '../../model/layerSheet'
import type { ID, Layer } from '../../model/types'
import { browserKey, saveSwitch, savedSwitch } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { validTicks } from './layerMath'
import { tickedIds } from './ticks'

/**
 * How solid a layer's sheet is: a layer can be made less see-through, each by its own setting or all at
 * once, by a level between see-through and solid.
 *
 * In the 3D view every layer has a sheet. A layer keeps one number for it, `Layer.solid`: 0 is the see-through
 * sheet every layer has by itself, 1 a floor that hides what lies under it, and in between a mix. It is the
 * document's, like the layer's colour: saved, undone, sent with the file. One notch left of 0 on the slider the
 * sheet is OUTLINE ONLY (`Layer.outlineOnly`, in place of a number): no surface at all, its outer edge a striped
 * line, its name tag as it is. This file has the words, the sums
 * and the actions of the pane and of the commands; the sheet itself is drawn in scene/stage/sheets.
 */

/** The slider counts in hundredths and moves in steps of this many. */
export const SOLID_STEP = 5
export const SEE_THROUGH = 'See-through'
export const SOLID = 'Solid'
/**
 * The far left of the slider, one notch left of 0%: the sheet that is outline only (invisible but for its
 * outer edges, which become striped lines, while the labels stay in sight). A layer
 * that was never set stands one notch right of it, at 0, where it always stood, and every number keeps its place.
 */
export const OUTLINE_POSITION = -SOLID_STEP
/** The far right of the slider: a floor. */
export const SOLID_POSITION = 100
/** What it is called. The word is the model's (`layerSheet.ts`), so that the outline and the diff a script reads say the pane's. */
export { OUTLINE_ONLY }

/** Left of 0% the slider has its one notch more. A slider for layers that differ may stand between the two: there it reads as the far left. */
function isFarLeft(position: number): boolean {
  return position < 0
}

/** A layer's number, 0 … 1: none, or anything that is no number, is 0. */
export function solidOf(layer: Pick<Layer, 'solid'> | undefined): number {
  const solid = layer?.solid
  return typeof solid === 'number' && solid > 0 ? Math.min(1, solid) : 0
}

/** The number as the slider holds it: hundredths, whole. */
export function toPercent(solid: number): number {
  return Math.round(Math.max(0, Math.min(1, solid)) * 100)
}

/** The number as it is said beside a slider: "60%". */
export function percentText(percent: number): string {
  return `${Math.round(percent)}%`
}

/**
 * THE PAIR that turns what a layer keeps into the slider's position and back: the one place that knows the
 * notch at the far left. A position is the layer's hundredths, and `OUTLINE_POSITION` for a sheet that is
 * outline only.
 */
export function positionOf(layer: SheetKept | undefined): number {
  return layer?.outlineOnly ? OUTLINE_POSITION : toPercent(solidOf(layer))
}

/**
 * What a layer keeps at a position: left of 0 that it is outline only, and no number; at 0 nothing, as a layer
 * that was never set; above 0 the number, in hundredths.
 */
export function keptAt(position: number): SheetKept {
  if (isFarLeft(position)) return { outlineOnly: true }
  const percent = toPercent(position / 100)
  return percent > 0 ? { solid: percent / 100 } : {}
}

/** A position as it is said beside a slider: "outline only" at the far left, else the number ("60%"). */
export function positionText(position: number): string {
  return isFarLeft(position) ? OUTLINE_ONLY : percentText(position)
}

/** A step by Page Up, or by Shift with an arrow, is this long: ten notches, as the kit's slider counts it. */
const BIG_STEP = 10 * SOLID_STEP

/**
 * Where a step by a key lands. The far left is one notch left of 0%, so ten notches up from it would be 45%:
 * such a step is counted from 0%, and Page Up lands on the tens, 50% and then 100%, as it does from 0%.
 */
export function keyStep(from: number, to: number): number {
  return isFarLeft(from) && to - from === BIG_STEP ? to + SOLID_STEP : to
}

/**
 * A sheet counts as solid, for the words and for the command that turns, when its number is all the way up in
 * hundredths: the number the row's tag says and the outline says, and the one the stage draws and picks by
 * (`solidity`, scene/stage/sheets/palette.ts). So "solid" means one thing wherever it is said: a floor.
 */
export function isSolid(layer: Pick<Layer, 'solid'> | undefined): boolean {
  return toPercent(solidOf(layer)) >= 100
}

/** The tag on a row whose sheet is not see-through: "outline only", "solid", or how solid ("60% solid"). Null for a see-through one. */
export function solidTag(layer: SheetKept): string | null {
  return sheetMark(layer)
}

/** What a row says of its sheet when it is read out. Null for a see-through one: that is every layer's sheet. */
export function solidSummary(layer: SheetKept): string | null {
  if (layer.outlineOnly) return `sheet ${OUTLINE_ONLY}`
  const percent = toPercent(solidOf(layer))
  if (percent <= 0) return null
  return percent >= 100 ? 'solid sheet' : `sheet ${percent}% solid`
}

/**
 * The three looks a row's menu puts a sheet into in one go, each a position of the slider: a floor, the
 * see-through sheet every layer starts with, and the outline alone.
 */
export const SHEET_LOOKS = ['solid', 'see-through', 'outline'] as const
export type SheetLook = (typeof SHEET_LOOKS)[number]
const LOOK_POSITION: Record<SheetLook, number> = { solid: SOLID_POSITION, 'see-through': 0, outline: OUTLINE_POSITION }

/** True when a sheet has that look to the full: a number short of 1 is not solid yet, and any number is not see-through. */
export function hasLook(layer: SheetKept, look: SheetLook): boolean {
  if (look === 'outline') return layer.outlineOnly === true
  if (layer.outlineOnly) return false
  return look === 'solid' ? solidOf(layer) >= 1 : solidOf(layer) <= 0
}

/**
 * The items of a row's menu, those of the three that apply: "Make the sheet solid" for the row's own sheet,
 * "Make the 3 ticked sheets solid" where the row sets several layers together (`rowTargets`), and "Show only
 * the outline of the sheet".
 */
export function makeSheetsLabel(count: number, look: SheetLook): string {
  const sheets = count > 1 ? `the ${count} ticked sheets` : 'the sheet'
  return look === 'outline' ? `Show only the ${count > 1 ? 'outlines' : 'outline'} of ${sheets}` : `Make ${sheets} ${look}`
}

/** The two commands that turn, and the way back in one step. */
export const COMMAND_SOLID = 'Make this layer’s sheet solid'
export const COMMAND_OUTLINE = 'Show only the outline of this layer’s sheet'
export const COMMAND_ALL_SEE_THROUGH = 'Make every sheet see-through'

/** What the one slider for several layers shows. */
export interface SheetsReading {
  /** Where the slider stands (`positionOf`): the layers' position, or the middle of the lowest and the highest. */
  position: number
  /** The layers differ. */
  mixed: boolean
  /** How many layers it sets. */
  count: number
}

/** Where the slider for these layers stands. With no layer it stands at see-through. */
export function readSheets(layers: readonly SheetKept[]): SheetsReading {
  if (layers.length === 0) return { position: 0, mixed: false, count: 0 }
  const all = layers.map(positionOf)
  const low = Math.min(...all)
  const high = Math.max(...all)
  return { position: Math.round((low + high) / 2), mixed: low !== high, count: layers.length }
}

/** The read-out beside that slider: the number, "outline only", or "mixed" where the layers differ. */
export function sheetsText(reading: SheetsReading): string {
  return reading.mixed ? 'mixed' : positionText(reading.position)
}

/** Which layers that slider sets: "3 layers" when only the ticked ones, null when every layer of the diagram. */
export function sheetsScope(ticked: number): string | null {
  return ticked > 0 ? `${ticked} ${ticked === 1 ? 'layer' : 'layers'}` : null
}

/** What the far left of a sheet's slider does, as its tooltip says it before a person has tried. */
const FAR_LEFT = 'All the way left leaves only the outline'

/** What the slider for several layers is for, as its tooltip says it. */
export function sheetsTooltip(ticked: number): string {
  return ticked > 0
    ? `How solid the sheets of the ${ticked === 1 ? 'ticked layer' : `${ticked} ticked layers`} are in the 3D view. Solid hides what lies under a sheet. ${FAR_LEFT}`
    : `How solid every layer’s sheet is in the 3D view. Solid hides what lies under a sheet. ${FAR_LEFT}`
}

/** The ticked layers a row sets together, as a sentence names them: "both ticked layers", "all 3 ticked layers". */
export function tickedTogether(count: number): string {
  return count === 2 ? 'both ticked layers' : `all ${count} ticked layers`
}

/**
 * What a row's slider is for, as its tooltip says it. `count` is how many layers it sets (`rowTargets`): where
 * they are several the sentence says so before anything moves, and how to set this layer by itself.
 */
export function rowSliderTooltip(count: number): string {
  return count > 1
    ? `Sets the sheets of ${tickedTogether(count)} together: how solid they are in the 3D view. Untick this layer to set its sheet alone`
    : `How solid this layer’s sheet is in the 3D view. Solid hides what lies under it. ${FAR_LEFT}`
}

/** What a row's slider is called when it is read out: its layer, and how many layers it sets where they are several. */
export function rowSliderLabel(name: string, count: number): string {
  const own = `How solid the sheet of ${name} is`
  return count > 1 ? `${own}. Sets ${tickedTogether(count)} together` : own
}

/**
 * Why the sliders are greyed while "Show sheets" is off: no sheet is drawn then, so a slider would change the
 * document with nothing to see on the stage. The command says the same sentence in its toast.
 */
export const SHEETS_OFF = 'Sheets are switched off: “Show sheets” brings them back'

/* ------------------------------------------------- a slider under every row */

/**
 * Where the rows' sliders show. By itself only the layer being worked on has its slider under its row (a
 * slider under every row makes every row twice as tall); "Sheet sliders", at the head of the list in the 3D
 * view, puts one under every row, so that each layer is set by itself without making it the one worked on.
 * It is the pane's own state, like its ticks: nothing of it is in a document. It is remembered in this browser,
 * as the pane's other switches are.
 */
const SHEET_ROWS_KEY = browserKey('sheetSliders')

export const useSheetRows = create<{
  /** "Sheet sliders" is on: every row has its slider under it. */
  every: boolean
  /** The layers whose line stays under their row though they are not the one worked on: see `keepSheetLine`. */
  kept: readonly ID[]
}>(() => ({ every: savedSwitch(SHEET_ROWS_KEY, false), kept: [] }))

export function setSheetRows(every: boolean): void {
  saveSwitch(SHEET_ROWS_KEY, every)
  useSheetRows.setState({ every })
}

/** The switch at the head of the list, and what it is for. */
export const SHEET_ROWS = 'Sheet sliders'
export const SHEET_ROWS_TOOLTIP = 'Show a slider under every layer, to set how solid each sheet is without making that layer the one you work on'
export const SHEET_ROWS_OFF_TOOLTIP = 'Show the slider under the layer you work on only'

/* ------------------------------------------ the line that stays under a row */

/**
 * A line that stays where it is. A press on a row makes its layer the one worked on, and the line of its sheet
 * comes under that row at once. The line of the layer that was worked on until then does not go at that press:
 * if it went, every row under it would move up by a line under the pointer, and the second click of a double
 * click on a name would land on the new line, move its slider and rename nothing.
 * It stays, plain, as under any row while "Sheet sliders" is on, until the pointer has left the list.
 */
export function keepSheetLine(id: ID): void {
  const { kept } = useSheetRows.getState()
  if (!kept.includes(id)) useSheetRows.setState({ kept: [...kept, id] })
}

/**
 * Starts keeping lines for the list: whenever another layer becomes the one worked on while `pressing()` says a
 * press on the list is on, the line of the layer before stays. With no press (the keyboard, a command, a name
 * tab on the stage) the line goes with the layer at once, as it always did. Returns what stops it.
 */
export function followSheetLines(pressing: () => boolean): () => void {
  return useUI.subscribe((now, was) => {
    if (now.activeLayerId !== was.activeLayerId && pressing()) keepSheetLine(was.activeLayerId)
  })
}

/** A finger or a pen "leaves" the list the moment it lifts: the lines that stayed wait this long, for a second tap. */
export const SECOND_TAP_MS = 500

let going: ReturnType<typeof setTimeout> | null = null

/** A press on the list has begun: lines that were about to go stay for it. */
export function holdSheetLines(): void {
  if (going !== null) clearTimeout(going)
  going = null
}

/**
 * The pointer has left the list: the lines that stayed go, and only the layer being worked on keeps its own
 * (no row moves under a pointer that is not there). `wait` puts it off by so many milliseconds.
 */
export function letSheetLinesGo(wait = 0): void {
  holdSheetLines()
  const go = () => {
    going = null
    if (useSheetRows.getState().kept.length > 0) useSheetRows.setState({ kept: [] })
  }
  if (wait > 0) going = setTimeout(go, wait)
  else go()
}

/* ------------------------------------------------------------------ actions */

/** The layers of the open diagram the pane's one slider and the turning command work on: the ticked ones, else all. */
export function sheetTargets(): ID[] {
  const { layers } = useDoc.getState().doc
  const ticked = validTicks(layers, tickedIds())
  return ticked.length > 0 ? [...ticked] : layers.map((layer) => layer.id)
}

/**
 * Which layers a row's control acts on, the slider under it (by the pointer and by its keys) and the two items
 * of its menu alike: the row's own layer; and, where that row is ticked and at least one other row is ticked
 * too, every ticked layer (what is set for one ticked layer is set for all of them).
 * A row that is not ticked acts on its own layer alone, whatever else is ticked.
 *
 * Every door hands it the same two things, the open diagram's layers and the pane's ticks as their store holds
 * them, and the rule holds the one against the other itself: a tick that names no layer of this diagram counts
 * for nothing, whichever door asks.
 */
export function rowTargets(id: ID, layers: readonly Layer[], ticks: readonly ID[]): readonly ID[] {
  const ticked = validTicks(layers, ticks)
  return ticked.length > 1 && ticked.includes(id) ? ticked : [id]
}

/** The layers the turning command works on: the ticked ones, else the active one. */
export function turnTargets(): ID[] {
  const { layers } = useDoc.getState().doc
  const ticked = validTicks(layers, tickedIds())
  if (ticked.length > 0) return [...ticked]
  const active = useUI.getState().activeLayerId
  return layers.some((layer) => layer.id === active) ? [active] : []
}

/**
 * Puts the sheets of these layers at a position of the slider (`keptAt`), in one change of the document (one
 * undo step by itself; wrap a drag in `beginSheets` / `endSheets` to make the whole drag one). A layer keeps a
 * number or that it is outline only, never both; a see-through sheet keeps neither.
 */
export function slideSheets(ids: readonly ID[], position: number): void {
  const kept = keptAt(position)
  const wanted = new Set(ids)
  useDoc.getState().apply((d) => {
    for (const layer of d.layers) {
      if (!wanted.has(layer.id) || (solidOf(layer) === (kept.solid ?? 0) && (layer.outlineOnly ?? false) === (kept.outlineOnly ?? false))) continue
      keepSheet(layer, kept)
    }
  })
}

/** Sets how solid the sheets of these layers are, 0 … 1: `slideSheets` in the layer's own number. */
export function setSheets(ids: readonly ID[], solid: number): void {
  slideSheets(ids, solid * 100)
}

/** Puts the sheets of these layers into a look. One undo step. */
export function lookSheets(ids: readonly ID[], look: SheetLook): void {
  slideSheets(ids, LOOK_POSITION[look])
}

export function beginSheets(): void {
  useDoc.getState().begin()
}

export function endSheets(): void {
  useDoc.getState().commit()
}

/** True when these are layers of the open diagram, at least one, and each of them passes. */
function eachOf(ids: readonly ID[], passes: (layer: Layer) => boolean): boolean {
  const wanted = useDoc.getState().doc.layers.filter((layer) => ids.includes(layer.id))
  return wanted.length > 0 && wanted.every(passes)
}

/** True when the turning command would make these layers' sheets see-through: every one of them is solid. */
export function allSolid(ids: readonly ID[]): boolean {
  return eachOf(ids, isSolid)
}

/** True when the outline command would bring these layers' see-through sheets back: every one of them is outline only. */
export function allOutline(ids: readonly ID[]): boolean {
  return eachOf(ids, (layer) => hasLook(layer, 'outline'))
}

/** Leaves only the outline of these layers' sheets, or brings their see-through sheets back when every one is outline only already. One undo step. */
export function turnOutlines(ids: readonly ID[]): void {
  lookSheets(ids, allOutline(ids) ? 'see-through' : 'outline')
}

/** Makes these layers' sheets solid, or see-through when every one of them is solid already. One undo step. */
export function turnSheets(ids: readonly ID[]): void {
  setSheets(ids, allSolid(ids) ? 0 : 1)
}

/** True when a sheet of the open diagram is not see-through: it has a number, or is outline only. */
export function anySheetSolid(): boolean {
  return useDoc.getState().doc.layers.some((layer) => !hasLook(layer, 'see-through'))
}

/** The way back in one step: every sheet of the open diagram see-through again. */
export function allSheetsSeeThrough(): void {
  setSheets(
    useDoc.getState().doc.layers.map((layer) => layer.id),
    0,
  )
}
