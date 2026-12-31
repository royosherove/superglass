import { nameInMarksWhole } from '../../api/labelSaid'
import { toast } from '../../commands/context'
import { layerById } from '../../model/layers'
import type { ID, Layer } from '../../model/types'
import { openMenuByKey } from '../../scene/overlay/menuByKey'
import { chordOf, ofRegistry, present, SEPARATOR } from '../../scene/overlay/menuRows'
import type { Point } from '../../scene/overlay/menuTarget'
import { isPressHeld } from '../../scene/overlay/stageDom'
import { isAboveCut, nameOf } from '../../scene/stage/sheets/layerCut'
import { tabUnderPointer, takeMenuPress } from '../../scene/stage/sheets/tabHit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../kit'
import { soloedLayerId } from './layerMath'
import { layerMenuItems } from './layerMenu'
import { activateForMenu, activateLayer, toggleLayerVisible } from './layerOps'

/**
 * A layer's name tag on the 3D stage is where the layer is hidden, shown and focused on: a click or a right
 * click on a layer's name hides the layer, or focuses on it, which hides all the others.
 * This file is what the tag offers: the words of the eye at its end, and the
 * rows of the menu a right click on it opens.
 *
 * Nothing here changes a layer itself. Hiding and showing is the eye of the layer's row in the pane
 * (`toggleLayerVisible`), "focus" is the pane's own row of that name (`layer.solo`: the other layers are hidden),
 * "Show all layers" is the command of the list, and every row under them is a row of the pane's "Layer options"
 * (`layerMenuItems`): one list, read here.
 */

/** The eye of a layer's tag carries this attribute (its value is the layer id): whose eye a button is. */
export const EYE_ATTRIBUTE = 'data-layer-eye'

/** What the focus row of a tag's menu says under its title (the title is the command's: ./focusWords.ts). The others are hidden, not dimmed. */
const FOCUS_SAYS = 'Hides the other layers. Their names stay.'

function isRow(row: MenuItem | undefined): row is MenuActionItem {
  return !!row && (row.type === undefined || row.type === 'item')
}

function isLine(row: MenuItem | undefined): boolean {
  return row?.type === 'separator'
}

/** Whether the focus on this layer has left it on its own: its eye and its rows are then the way back. */
function isAlone(id: ID): boolean {
  return soloedLayerId(useDoc.getState().doc.layers, useUI.getState().soloRestore) === id
}

/** The pane's own row for showing this layer alone: its words while the layer is alone, its key, its deed. */
function soloRow(pane: readonly MenuItem[]): MenuActionItem | undefined {
  return pane.filter(isRow).find((row) => row.id === 'solo')
}

/**
 * What a click on the eye at the end of a layer's tag does, named for whoever reads the button alone: "Hide the
 * layer Agents", "Show the layer Agents", and on the layer that is shown alone the way back, in the pane's words.
 */
export function eyeLabel(layer: Layer, alone: boolean): string {
  const wayBack = alone ? soloRow(layerMenuItems(layer.id))?.label : undefined
  return wayBack ?? `${layer.visible ? 'Hide' : 'Show'} the layer ${nameOf(layer.name)}`
}

/** What a click on the tick beside the name of a ticked layer does, named for whoever reads the button alone. */
export function untickLabel(layer: Layer): string {
  return `Untick the layer ${nameOf(layer.name)}`
}

/**
 * The command a layer's eye stands for, whose key it shows while its layer is in hand: on the layer that is
 * shown alone the eye is the way back to the others, as the row with the same words is; otherwise it hides and
 * shows. The eye of the pane's row shows the same keys (LayerRow.tsx).
 */
export function eyeCommand(alone: boolean): string {
  return alone ? 'layer.solo' : 'layer.toggleVisible'
}

/**
 * The layer the work goes to when `id` is hidden from its tag while it is in hand: the nearest layer beneath it
 * that is on the stage, the nearest above where none is beneath, and none where no other layer is on the stage.
 * A hidden layer is not on it, and neither is one that a cut has taken off (scene/stage/sheets/layerCut.ts).
 */
function nextToWorkOn(id: ID): Layer | undefined {
  const { layers } = useDoc.getState().doc
  const at = layers.findIndex((layer) => layer.id === id)
  const onStage = (layer: Layer) => layer.visible && !isAboveCut(layer.id)
  return layers.slice(0, at).findLast(onStage) ?? layers.slice(at + 1).find(onStage)
}

/**
 * Hides or shows a layer from its name tag: the eye at the tag's end (TabEye.tsx) and the first row of the tag's
 * menu. The deed is the pane's own (`toggleLayerVisible`: one rule of "this layer is hidden"). What is the tag's
 * own is where the work is afterwards. A layer is hidden from its tag to work on what lies beneath it, until
 * the layer above is wanted again, and a hidden
 * layer in hand refuses the next shape. So a layer that is hidden here while it is in hand hands the work on:
 * back to `workOn`, the layer it was on before a menu took this one in hand (`openTagMenu`), and otherwise to
 * the layer beneath (`nextToWorkOn`), which a message names in the words [ and ] say it with (`step` in
 * commands/defs/layers.ts): the work moved without being asked to. Where no other layer is on the stage it stays.
 *
 * The pane's eye and Shift+H leave the hidden layer in hand, and the next shape says how to show it: who works
 * in the pane knows it so. Showing a layer by its eye takes no work back: a layer comes in hand by a click on
 * its name, or as its menu opens.
 */
export function toggleFromTag(id: ID, workOn: ID = id): void {
  toggleLayerVisible(id)
  const { doc } = useDoc.getState()
  if (layerById(doc, id)?.visible !== false || useUI.getState().activeLayerId !== id) return
  if (workOn !== id && layerById(doc, workOn)) return activateLayer(workOn)
  const next = nextToWorkOn(id)
  if (!next) return
  activateLayer(next.id)
  toast(`Now on layer ${nameInMarksWhole(nameOf(next.name))}.`)
}

/**
 * The first row of a tag's menu: the eye's deed, by the tag's own way of doing it (`toggleFromTag`). Its key
 * works on the layer in hand, so only that layer's row shows it.
 */
function eyeRow(layer: Layer, workOn: ID): MenuActionItem {
  return {
    id: 'tag-eye',
    label: layer.visible ? 'Hide this layer' : 'Show this layer',
    shortcut: useUI.getState().activeLayerId === layer.id ? chordOf(eyeCommand(false)) : undefined,
    onSelect: () => toggleFromTag(layer.id, workOn),
  }
}

/**
 * The menu of a layer's name tag, built when it opens: hide or show the layer, focus on it, show all layers,
 * and under a line the rows of the pane's "Layer options" for the same layer.
 *
 * The layer that is shown alone has no row to hide it: its eye and the focus row are both the way back to the
 * other layers, and the row says so in the pane's words.
 *
 * `workOn` is the layer that was in hand before the menu was asked for (`eyeRow`): the layer in hand as it is,
 * for a menu that took none.
 */
export function tagMenuItems(id: ID, at: Point, workOn: ID = useUI.getState().activeLayerId): MenuItem[] {
  const layer = layerById(useDoc.getState().doc, id)
  if (!layer) return []
  const pane = layerMenuItems(id)
  const solo = soloRow(pane)
  const alone = isAlone(id)
  const first: MenuItem[] = [
    ...(alone ? [] : [eyeRow(layer, workOn)]),
    ...(solo ? [alone ? solo : { ...solo, description: FOCUS_SAYS }] : []),
    ...present([ofRegistry('layer.showAll', at)]),
    SEPARATOR,
  ]
  // The focus row stands first on a tag, so the pane's list follows without it.
  const rest = pane.filter((row) => row !== solo)
  // A line whose rows went with the ones left out has nothing to separate.
  return [...first, ...rest].filter((row, index, rows) => !(isLine(row) && isLine(rows[index - 1])))
}

/** The accessible name of a tag's menu. */
export const TAG_MENU_LABEL = 'Layer menu'

/** A tag that a menu is asked on, and where on the screen its menu opens. */
interface AskedTag {
  id: ID
  at: Point
}

/** The eye that is asking for its tag's menu, for as long as the asking lasts (`askTagMenu`). */
let askingEye: AskedTag | null = null

/**
 * The eye at a tag's end asks for its layer's menu, at `at`: a press of the other button on the eye, and the
 * menu's key while the eye has the keyboard (the browser and the app both ask what has the keyboard with a
 * `contextmenu` event at its middle: overlay/menuByKey.ts). A key acts where the keyboard is, so the eye
 * answers for its own layer wherever the pointer was left. One opening, whoever asks: the stage's menu opens
 * and finds here whose it is.
 */
export function askTagMenu(id: ID, at: Point): void {
  askingEye = { id, at }
  try {
    openMenuByKey()
  } finally {
    askingEye = null
  }
}

/**
 * The tag the stage's menu is being asked on, if any: the eye that asks (`askTagMenu`); else the tab a press of
 * the other button went down on, let go at `at` (that press is answered once: `takeMenuPress`); else the tab
 * that a press which is still down rests on (a menu asked for without that button: a Mac's Ctrl-click, a finger
 * held still). Each opens its menu where it was asked.
 *
 * The menu's key is the keyboard's and never asks by where the pointer was left: with no press down it finds a
 * tag through its eye alone, and otherwise opens what it always opened, the menu of what is selected or the
 * stage's own.
 */
function askedTag(at: Point): AskedTag | null {
  const { doc } = useDoc.getState()
  const pressed = takeMenuPress() ?? (isPressHeld() ? tabUnderPointer() : null)
  const asking = [askingEye, pressed ? { id: pressed, at } : null]
  return asking.find((tag) => tag !== null && layerById(doc, tag.id) !== undefined) ?? null
}

/**
 * Opens the menu of the layer whose name tag the stage's menu was asked on: the rows, their name and their place,
 * for the stage to show (scene/overlay/StageContextMenu.tsx); null when it was asked on no tag, and the stage then
 * shows its own. The layer comes in hand, as the layer of a row whose menu opens in the pane does: the pane's
 * rows show the keys of the layer in hand. The row that hides the layer gives the work back or hands it on
 * (`toggleFromTag`).
 */
export function openTagMenu(at: Point): { items: MenuItem[]; label: string; at: Point } | null {
  const asked = askedTag(at)
  if (!asked) return null
  const workOn = useUI.getState().activeLayerId
  activateForMenu(asked.id)
  return { items: tagMenuItems(asked.id, asked.at, workOn), label: TAG_MENU_LABEL, at: asked.at }
}
