import { LAYER_COLORS } from '../../model/defaults'
import { clamp } from '../../model/geometry'
import { layerById, layerIndex, nodesOnLayer } from '../../model/layers'
import { SHEET_SHAPES } from '../../model/layerSheet'
import type { SheetShape } from '../../model/layerSheet'
import type { ID, Layer } from '../../model/types'
import { takenToLayer } from '../../scene/handles/ridersInZone'
import { clearCut, cutNow, isAboveCut, toggleCut } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { leanInUse } from '../../store/shellChoice'
import { stands } from '../../store/stands'
import { useUI } from '../../store/uiStore'
import { NAME_ROOM_ALONE, shortName } from '../../ui/phases/words'
import { applyBurst } from '../burst'
import { currentDoc, pruneSelection, toast } from '../context'
import { activate, announce, named, plural, sendShapes } from '../layerSend'
import type { CommandDef } from '../meta'
import { shortcutLabel } from '../registry'
import { isSoloed, loneVisibleLayerId, toggleSolo } from '../solo'
import { flatStageSpeaksNow } from '../../ui/layerSign/speaks'
import {
  deleteTicked,
  deleteTickedRefusalNow,
  leaveShowOnly,
  mergeDownRefusalFor,
  mergeLayerDown,
  mergeTicked,
  mergeTickedRefusal,
  setTickedVisible,
  showAllLayers,
  showingOnlyTicked,
  shownAlone,
  showOnlyRefusal,
  showOnlyTicked,
  tickedAllLocked,
  tickedVisibleRefusal,
  toggleTickedLocked,
} from '../../ui/layers/tickedOps'
import { DIM_OTHER_LAYERS, FOCUS_ON_LAYER, FOCUS_ON_TICKED } from '../../ui/layers/focusWords'
import { deleteLayerByKey, layerTheKeyTakes } from '../../ui/layers/keyTakes'
import '../../ui/layers/leftEmpty'
import { CUT_TITLE, cutSentence } from '../../ui/layers/layerMath'
import { toggleLayerVisible } from '../../ui/layers/layerOps'
import { SPLIT_LAYER, splitLayerNow, splitRefusalFor } from '../../ui/layers/layerSplitDeed'
import {
  allGlow,
  anySheetGlows,
  COMMAND_GLOWING_EDGE,
  COMMAND_NO_GLOWING_EDGES,
  GLOWING_EDGE_HINT,
  GLOWING_EDGE_HINT_TICKED,
  HAS_GLOWING_EDGE,
  HAS_NO_GLOWING_EDGE,
  NO_GLOWING_EDGES_HINT,
  NO_GLOWING_EDGES_REASON,
  noSheetGlows,
  SHOWS_OUT_OF_HAND,
  turnGlows,
} from '../../ui/layers/sheetGlowTurn'
import {
  allOutline,
  allSheetsSeeThrough,
  allSolid,
  anySheetSolid,
  COMMAND_ALL_SEE_THROUGH,
  COMMAND_OUTLINE,
  COMMAND_SOLID,
  OUTLINE_ONLY,
  SHEETS_OFF,
  turnOutlines,
  turnSheets,
  turnTargets,
} from '../../ui/layers/sheetSolid'
import { shapeOfAll, shapeSheets, sheetShapeCommand, sheetShapeSaid, sheetShapeTitle } from '../../ui/layers/sheetShapes'
import { isTicked, noteShownAlone, tickAll, tickedIds, tickNone, toggleTick } from '../../ui/layers/ticks'

const SPREAD_STEP = 40
const SPREAD_MAX = 600

function activeLayer(): Layer | undefined {
  return layerById(currentDoc(), useUI.getState().activeLayerId)
}

function activeIndex(): number {
  return layerIndex(currentDoc(), useUI.getState().activeLayerId)
}

/* ------------------------------------------------------------------- sheets */

/** Alt+O: the active layer's sheet (or the ticked layers' sheets) solid, and see-through again. One undo step. */
function turnSheet(): void {
  const ids = turnTargets()
  if (ids.length === 0) return
  const toSeeThrough = allSolid(ids)
  turnSheets(ids)
  saySheets(ids, toSeeThrough ? 'see-through' : 'solid')
}

/** The active layer's sheet (or the ticked layers' sheets) outline only, and see-through again. One undo step. */
function turnOutline(): void {
  const ids = turnTargets()
  if (ids.length === 0) return
  const toSeeThrough = allOutline(ids)
  turnOutlines(ids)
  saySheets(ids, toSeeThrough ? 'see-through' : OUTLINE_ONLY)
}

/** Gives the active layer's sheet (or the ticked layers' sheets) that outline. One undo step. */
function shapeSheet(shape: SheetShape): void {
  const ids = turnTargets()
  if (ids.length === 0) return
  shapeSheets(ids, shape)
  saySheets(ids, sheetShapeSaid(shape, ids.length))
}

/**
 * Gives the active layer's sheet (or the ticked layers' sheets) a glowing edge, and takes it off again. One undo
 * step. The sheet of the layer in hand that has a surface is drawn with its own look, so where it alone was given
 * the edge and the stage would show the change of any other sheet, a toast says where this one shows.
 */
function turnGlow(): void {
  const ids = turnTargets()
  if (ids.length === 0) return
  const off = allGlow(ids)
  turnGlows(ids)
  const message = `${whoseSheets(ids, 'has', 'have')} ${off ? HAS_NO_GLOWING_EDGE : HAS_GLOWING_EDGE}`
  if (!off && !sheetsNote() && keepsItsLookInHand(ids)) toast(`${message}. ${SHOWS_OUT_OF_HAND}`)
  else announceSheets(`${message}${sheetsNote()}`)
}

/** True when these layers are the layer in hand alone and its sheet has a surface: the stage draws that sheet with its own light. */
function keepsItsLookInHand(ids: readonly ID[]): boolean {
  const inHand = activeLayer()
  return ids.length === 1 && inHand?.id === ids[0] && !inHand.outlineOnly
}

function everyEdgePlain(): void {
  noSheetGlows()
  announceSheets(`${NO_GLOWING_EDGES_REASON}${sheetsNote()}`)
}

/** The sheets of these layers as a sentence begins with them: "The sheet of “Agents” is", "The sheets of 3 layers are". */
function whoseSheets(ids: readonly ID[], one: string, several: string): string {
  const first = currentDoc().layers.find((layer) => layer.id === ids[0])
  return ids.length === 1 && first ? `The sheet of ${named(first)} ${one}` : `The sheets of ${plural(ids.length, 'layer')} ${several}`
}

/** Says what the sheets of these layers are now: "The sheet of “Agents” is solid", "The sheets of 3 layers are outline only". */
function saySheets(ids: readonly ID[], now: string): void {
  announceSheets(`${whoseSheets(ids, 'is', 'are')} ${now}${sheetsNote()}`)
}

function everySheetSeeThrough(): void {
  allSheetsSeeThrough()
  announceSheets(`Every sheet is see-through${sheetsNote()}`)
}

/** Where the stage cannot show it (the flat view has no sheets, and they can be switched off), the toast says so. */
function sheetsNote(): string {
  if (!currentDoc().settings.showLayerPlanes) return `. ${SHEETS_OFF}`
  return useUI.getState().viewMode === '3d' ? '' : '. Sheets show in the 3D view'
}

/** The stage shows a sheet change by itself in the 3D view; elsewhere, or with the pane hidden, a toast says it. */
function announceSheets(message: string): void {
  const { showUI, panels, viewMode } = useUI.getState()
  if (!showUI || !panels.layers || viewMode !== '3d' || !currentDoc().settings.showLayerPlanes) toast(message)
}

/* --------------------------------------------------------------------- solo */

/** Shift+S, and dropping whatever on the other layers was selected: it is out of sight now. */
function solo(): void {
  // Solo is not "Show only these": whatever the layers pane showed alone before, this layer was not asked for there.
  noteShownAlone(null)
  toggleSolo()
  pruneSelection()
}

/* ------------------------------------------------------------------ actions */

/**
 * Says that another layer came in hand, where nothing on the screen does: `announce`, but not where the flat
 * stage of AI factory says the layer on a sign of its own (ui/layerSign), which reads the same answer. So the
 * toast and the sign never speak together, and one of them always does while the layers pane is hidden.
 *
 * In the simple UI (UI-v2) no sign is mounted (src/App.tsx), and a layer is added and taken in hand from the
 * button at the foot, whatever stands at the right of the drawing: there the sentence is said straight, also
 * while the layers pane is shown. The choice is asked first: a page in the classic UI goes on as it always did.
 *
 * Only what the sign says comes through here. That shapes were MOVED to a layer is `sendShapes`' own to say: on
 * the flat stage a shape on another layer looks as it did, so nothing there shows it.
 */
function announceInHand(message: string): void {
  if (leanInUse()) toast(message)
  else if (!flatStageSpeaksNow()) announce(message)
}

function addLayer(where: 'above' | 'below'): void {
  const soloed = isSoloed()
  const id = useDoc.getState().addLayer({ relativeTo: useUI.getState().activeLayerId, where })
  if (!stands(id)) return
  activate(id, soloed)
  const layer = layerById(currentDoc(), id)
  if (layer) announceInHand(`Added ${named(layer)} ${where} and made it the active layer.`)
}

/**
 * Whether [ or ] has a layer to go to. While a cut stands, the layers above it are not on the stage: ] stops
 * at the top of what is shown.
 */
function canStep(direction: 1 | -1): boolean {
  const next = currentDoc().layers[activeIndex() + direction]
  return !!next && !isAboveCut(next.id)
}

function step(direction: 1 | -1): void {
  const next = currentDoc().layers[activeIndex() + direction]
  if (!next || isAboveCut(next.id)) return
  activate(next.id)
  const now = layerById(currentDoc(), next.id)
  announceInHand(`Now on layer ${named(next)}${now?.visible ? '' : ' (hidden)'}.`)
}

/**
 * The second line of the two commands in the list of commands: what the keys do at an end of the stack, and the
 * way with the pointer. Short enough for the row to show the whole of it beside the longest of the two titles
 * (309 px at the list's width; a row whose words are cut is worse than a clause less).
 */
const SEND_HINT = 'Adds a layer if needed. In 3D: Shift and drag up or down.'

/**
 * Moves the selected shapes one layer up or down, with what stands in a selected zone, as a drag of them does:
 * with a later phase in hand, what that phase draws in the zone (`takenToLayer`).
 * The rule is `sendShapes` (../layerSend.ts), which the carry with the pointer calls too. The keys hold no shape
 * in hand, so the selection leads, in its order: the layer in hand follows the last selected shape that goes,
 * never a shape that a locked layer kept where it was, nor one that only stands in a selected zone.
 */
function sendSelection(direction: 1 | -1): void {
  const selected = useUI.getState().selection.nodeIds
  sendShapes(takenToLayer(selected), direction, selected)
}

function reorder(direction: 1 | -1): void {
  const index = activeIndex()
  if (index < 0) return
  useDoc.getState().moveLayer(useUI.getState().activeLayerId, index + direction)
}

function canReorder(direction: 1 | -1): boolean {
  const index = activeIndex() + direction
  return index >= 0 && index < currentDoc().layers.length
}

/**
 * Shift+H: the eye of the layer in hand, by the eye's own function (ui/layers/layerOps.ts), and then said. On
 * the layer that is shown alone the eye is the way back to the others: the layer stays, and the stage shows it.
 */
function toggleVisible(): void {
  const layer = activeLayer()
  if (!layer) return
  toggleLayerVisible(layer.id)
  const now = activeLayer()
  if (now && now.visible !== layer.visible) announce(`Layer ${named(now)} is ${now.visible ? 'showing' : 'hidden'} now.`)
}

/**
 * Shift+A. While the layers "Show only these" was asked for are alone it gives back what was visible before, as
 * asking for them once more does; otherwise it shows every layer, as it always did (also after a solo). A cut
 * that is pinned is taken away as well: every layer means every layer.
 */
function showAll(): void {
  if (currentDoc().layers.some((l) => !l.visible)) showAllLayers()
  clearCut()
}

/* ---------------------------------------------------------------------- cut */

/**
 * Alt+B: only the active layer and the layers beneath it are on the stage (the cut, pinned), and the same
 * again takes the cut away. With the cut pinned at another layer it moves to the active one. Nothing is written
 * to the document: it is a way of looking, like "show only" (scene/stage/sheets/layerCut.ts). Escape takes it
 * away too, when nothing else has a use for the key: that is `tool.cancel`'s order (./tools.ts).
 */
function cut(): void {
  const layer = activeLayer()
  if (!layer) return
  toggleCut(layer.id)
  const now = cutNow()
  // The status bar says it while the interface is there; with the interface hidden, a toast does.
  if (!useUI.getState().showUI) toast(now ? cutSentence(now) : 'Showing every layer again.')
}

function toggleLock(): void {
  const layer = activeLayer()
  if (!layer) return
  useDoc.getState().updateLayer(layer.id, { locked: !layer.locked })
  pruneSelection()
  announce(`Layer ${named(layer)} is ${layer.locked ? 'unlocked' : 'locked'} now.`)
}

function rename(): void {
  const ui = useUI.getState()
  // The name is edited in its row of the layers panel, so the panel has to be there.
  if (!ui.showUI) ui.setShowUI(true)
  if (!ui.panels.layers) ui.togglePanel('layers')
  ui.setRenamingLayer(ui.activeLayerId)
}

/** Gives the active layer the next (or previous) of the tints new layers are given, round and round. */
function recolour(direction: 1 | -1): void {
  const layer = activeLayer()
  if (!layer) return
  const at = LAYER_COLORS.findIndex((color) => color.toLowerCase() === layer.color.toLowerCase())
  const count = LAYER_COLORS.length
  // From a colour of its own choosing, the first step lands on the first (or last) of the layer colours.
  const next = at < 0 ? (direction > 0 ? 0 : count - 1) : (at + direction + count) % count
  applyBurst(`layer.colour:${layer.id}`, (draft) => {
    const target = draft.layers.find((l) => l.id === layer.id)
    if (target) target.color = LAYER_COLORS[next]
  })
  announce(`Layer ${named(layer)} has a new colour.`)
}

/** What was copied and where the copy lies. A copy whose name has no room is not named: cut, it would read as the layer it was made from. */
function duplicatedSays(source: Pick<Layer, 'name'>, copy: Pick<Layer, 'name'>): string {
  const fits = shortName(copy.name, NAME_ROOM_ALONE) === copy.name
  return `Duplicated ${named(source)}${fits ? ` as ${named(copy)}, right above it.` : '. The copy is right above it.'}`
}

function duplicate(): void {
  const source = activeLayer()
  if (!source) return
  const soloed = isSoloed()
  const id = useDoc.getState().duplicateLayer(source.id)
  if (!id) return
  activate(id, soloed)
  const copy = layerById(currentDoc(), id)
  // In the 2D view the copy lies exactly over its original, so say that something happened.
  if (copy) toast(duplicatedSays(source, copy))
}

function remove(): void {
  const doc = currentDoc()
  const layer = activeLayer()
  if (!layer || doc.layers.length <= 1) return
  const index = layerIndex(doc, layer.id)
  const shapes = nodesOnLayer(doc, layer.id).length
  // Carry on with the neighbour rather than jumping to the ground layer.
  const next = doc.layers[index - 1] ?? doc.layers[index + 1]
  // Deleting a layer that is shown alone would leave the other layers hidden: bring them back first.
  if (shownAlone()) leaveShowOnly()
  const focused = focusIsOn()
  useDoc.getState().removeLayer(layer.id)
  activate(next.id, false)
  // The only layer in focus went with it: carry on focused on the neighbour rather than dropping out of focus.
  if (focused && !focusIsOn()) useUI.getState().setFocusLayers([next.id])
  const what = shapes === 0 ? `Deleted layer ${named(layer)}.` : `Deleted layer ${named(layer)} with ${plural(shapes, 'shape')}.`
  const undo = shortcutLabel('edit.undo')
  toast(`${what} ${undo ? `Press ${undo} to bring it back.` : 'Undo brings it back.'}`)
}

/* -------------------------------------------------------------------- focus */

function focusIsOn(): boolean {
  return useUI.getState().focusLayerIds.length > 0
}

/**
 * Shift+F: focus on the ticked layers, or on the active layer when none is ticked, dimming the others; with any
 * layer in focus, turn focus off instead.
 */
function toggleFocus(): void {
  const ui = useUI.getState()
  if (ui.focusLayerIds.length > 0) {
    ui.setFocusLayers([])
    return
  }
  const ticked = tickedIds()
  ui.setFocusLayers(ticked.length > 0 ? ticked : [ui.activeLayerId])
  // The dimmed layers stop answering to the pointer, so nothing on them stays selected.
  pruneSelection()
}

/**
 * Shift+Mod+F: adds the active layer to the layers in focus, or takes it out. Taking out the last one turns
 * focus off; otherwise the store moves the active layer to one that is still in focus.
 */
function toggleActiveLayerInFocus(): void {
  const ui = useUI.getState()
  ui.toggleFocusLayer(ui.activeLayerId)
  pruneSelection()
}

function spread(direction: 1 | -1): void {
  applyBurst('layer.spread', (draft) => {
    draft.settings.layerSpacing = clamp(draft.settings.layerSpacing + direction * SPREAD_STEP, 0, SPREAD_MAX)
  })
}

export function layerCommands(): CommandDef[] {
  return [
    {
      id: 'layer.addAbove',
      title: 'Add layer above',
      group: 'Layers',
      keys: ['L'],
      keywords: 'new create sheet storey floor level tier up',
      run: () => addLayer('above'),
    },
    {
      id: 'layer.addBelow',
      title: 'Add layer below',
      group: 'Layers',
      keys: ['Shift+L'],
      keywords: 'new create sheet storey floor level tier down under',
      run: () => addLayer('below'),
    },
    {
      id: 'layer.up',
      title: 'Go to the layer above',
      group: 'Layers',
      keys: [']'],
      keywords: 'active next upper switch select storey',
      run: () => step(1),
      enabled: () => canStep(1),
    },
    {
      id: 'layer.down',
      title: 'Go to the layer below',
      group: 'Layers',
      keys: ['['],
      keywords: 'active previous lower switch select storey',
      run: () => step(-1),
      enabled: () => canStep(-1),
    },
    {
      id: 'layer.sendUp',
      title: 'Move selection to the layer above',
      group: 'Layers',
      keys: ['Shift+]'],
      keywords: 'send shapes raise upper storey another change drag carry',
      run: () => sendSelection(1),
      enabled: () => useUI.getState().selection.nodeIds.length > 0,
      meta: { hint: SEND_HINT },
    },
    {
      id: 'layer.sendDown',
      title: 'Move selection to the layer below',
      group: 'Layers',
      keys: ['Shift+['],
      keywords: 'send shapes lower storey another change drag carry',
      run: () => sendSelection(-1),
      enabled: () => useUI.getState().selection.nodeIds.length > 0,
      meta: { hint: SEND_HINT },
    },
    {
      id: 'layer.reorderUp',
      title: 'Move layer up',
      group: 'Layers',
      keys: ['Alt+]'],
      keywords: 'reorder stack raise order',
      run: () => reorder(1),
      enabled: () => canReorder(1),
    },
    {
      id: 'layer.reorderDown',
      title: 'Move layer down',
      group: 'Layers',
      keys: ['Alt+['],
      keywords: 'reorder stack lower order',
      run: () => reorder(-1),
      enabled: () => canReorder(-1),
    },
    {
      id: 'layer.toggleVisible',
      title: 'Show layer',
      group: 'Layers',
      keys: ['Shift+H'],
      keywords: 'hide visible visibility eye toggle',
      run: toggleVisible,
      checked: () => activeLayer()?.visible ?? false,
      meta: { hint: 'Shows or hides the active layer', sheetTitle: 'Show or hide the layer' },
    },
    {
      id: 'layer.solo',
      title: FOCUS_ON_LAYER,
      group: 'Layers',
      keys: ['Shift+S'],
      keywords: 'solo isolate alone hide others single focus',
      run: solo,
      enabled: () => currentDoc().layers.length > 1,
      checked: () => loneVisibleLayerId(currentDoc()) === useUI.getState().activeLayerId,
      meta: { hint: 'Hides the other layers. Again to bring them back' },
    },
    {
      id: 'layer.showAll',
      title: 'Show all layers',
      group: 'Layers',
      keys: ['Shift+A'],
      keywords: 'unhide reveal visible everything',
      run: showAll,
      enabled: () => currentDoc().layers.some((l) => !l.visible) || useUI.getState().layerCutId !== null,
    },
    {
      id: 'layer.cut',
      title: CUT_TITLE,
      group: 'Layers',
      keys: ['Alt+B'],
      keywords: 'beneath below under lower cut peek pin hide above upper isolate only slice through hold',
      run: cut,
      checked: () => useUI.getState().layerCutId === useUI.getState().activeLayerId,
      meta: { hint: 'Hides the layers above it. Again to bring them back' },
    },
    {
      id: 'layer.showOnlyTicked',
      title: FOCUS_ON_TICKED,
      group: 'Layers',
      keys: ['Alt+S'],
      keywords: 'solo isolate alone hide others several many checkbox checked selected view',
      run: showOnlyTicked,
      enabled: () => showOnlyRefusal() === null,
      checked: showingOnlyTicked,
      meta: { hint: 'Again to bring the others back', unavailable: () => showOnlyRefusal() ?? undefined },
    },
    {
      id: 'layer.showTicked',
      title: 'Show the ticked layers',
      group: 'Layers',
      keys: ['Alt+Shift+A'],
      keywords: 'unhide reveal visible eye several many checkbox checked selected',
      run: () => setTickedVisible(true),
      enabled: () => tickedVisibleRefusal(true) === null,
      meta: { unavailable: () => tickedVisibleRefusal(true) ?? undefined },
    },
    {
      id: 'layer.hideTicked',
      title: 'Hide the ticked layers',
      group: 'Layers',
      keys: ['Alt+H'],
      keywords: 'invisible eye off several many checkbox checked selected',
      run: () => setTickedVisible(false),
      enabled: () => tickedVisibleRefusal(false) === null,
      meta: { unavailable: () => tickedVisibleRefusal(false) ?? undefined },
    },
    {
      id: 'layer.toggleLock',
      title: 'Lock layer',
      group: 'Layers',
      keys: ['Shift+K'],
      keywords: 'unlock freeze protect toggle',
      run: toggleLock,
      checked: () => activeLayer()?.locked ?? false,
      meta: { hint: 'Locks or unlocks the active layer', sheetTitle: 'Lock or unlock the layer' },
    },
    {
      id: 'layer.lockTicked',
      title: 'Lock the ticked layers',
      group: 'Layers',
      keys: ['Alt+K'],
      keywords: 'unlock freeze protect toggle several many checkbox checked selected',
      run: toggleTickedLocked,
      enabled: () => tickedIds().length > 0,
      checked: tickedAllLocked,
      meta: {
        hint: 'Locks them, or unlocks them when all are locked',
        sheetTitle: 'Lock or unlock the ticked layers',
        unavailable: 'Tick one or more layers first',
      },
    },
    {
      id: 'layer.focus',
      title: DIM_OTHER_LAYERS,
      group: 'Layers',
      keys: ['Shift+F'],
      keywords: 'dim fade others active concentrate spotlight isolate highlight in focus',
      run: toggleFocus,
      checked: focusIsOn,
      meta: {
        hint: () =>
          !focusIsOn() && tickedIds().length > 0
            ? 'Dims every layer but the ticked ones. Again to turn dimming off'
            : 'They stay, faint and out of the pointer’s reach. Again to turn dimming off',
      },
    },
    {
      id: 'layer.focusToggle',
      title: 'Keep this layer bright',
      group: 'Layers',
      keys: ['Shift+Mod+F'],
      keywords: 'add remove include several many also dim fade others spotlight',
      run: toggleActiveLayerInFocus,
      checked: () => {
        const { focusLayerIds, activeLayerId } = useUI.getState()
        return focusLayerIds.includes(activeLayerId)
      },
      meta: { hint: 'Adds the active layer to the layers that stay bright, or takes it out' },
    },
    {
      id: 'layer.rename',
      title: 'Rename layer',
      group: 'Layers',
      // The keys that rename (Shift+Enter is the one taught; F2 for the keyboards that have it). `edit.text` and
      // its two hidden twins stand before it on both, so it is heard with nothing selected and no shape in the hand.
      keys: ['Shift+Enter', 'F2'],
      keywords: 'name title label',
      run: rename,
    },
    ...[1, -1].map(
      (direction): CommandDef => ({
        id: direction > 0 ? 'layer.colour.next' : 'layer.colour.previous',
        title: direction > 0 ? 'Next layer colour' : 'Previous layer colour',
        group: 'Layers',
        keywords: 'color recolour recolor tint chip sheet change cycle swatch',
        run: () => recolour(direction as 1 | -1),
        meta: { hint: 'Steps the active layer through the layer colours' },
      }),
    ),
    {
      id: 'layer.duplicate',
      title: 'Duplicate layer',
      group: 'Layers',
      keywords: 'copy clone storey',
      run: duplicate,
    },
    {
      id: 'layer.delete',
      title: 'Delete layer',
      group: 'Layers',
      keywords: 'remove erase storey',
      run: remove,
      enabled: () => currentDoc().layers.length > 1,
    },
    {
      // Backspace and Delete, behind `edit.delete`: with nothing selected they take the layer that a click on
      // its tab or its row has just put in hand (ui/layers/keyTakes.ts), and no other layer.
      id: 'layer.delete.inHand',
      title: 'Delete the layer in hand',
      group: 'Layers',
      keys: ['Backspace', 'Delete'],
      hidden: true,
      run: () => {
        const id = layerTheKeyTakes()
        if (id) deleteLayerByKey(id)
      },
      enabled: () => layerTheKeyTakes() !== null,
    },
    {
      id: 'layer.merge',
      title: 'Merge the ticked layers',
      group: 'Layers',
      keys: ['Alt+Shift+M'],
      keywords: 'combine join flatten unite several many checkbox checked selected storey',
      run: () => mergeTicked(),
      enabled: () => mergeTickedRefusal() === null,
      meta: { hint: 'Into the topmost of them, which keeps its name', unavailable: () => mergeTickedRefusal() ?? undefined },
    },
    {
      id: 'layer.mergeDown',
      title: 'Merge layer down',
      group: 'Layers',
      keys: ['Alt+M'],
      keywords: 'combine join flatten unite below lower storey',
      run: () => mergeLayerDown(),
      enabled: () => mergeDownRefusalFor() === null,
      meta: { hint: 'Into the layer below, which keeps its name', unavailable: () => mergeDownRefusalFor() ?? undefined },
    },
    {
      id: 'layer.split',
      title: SPLIT_LAYER,
      group: 'Layers',
      keywords: 'divide separate halve part two beside side by side same floor height level storey selected shapes new',
      run: () => splitLayerNow(),
      enabled: () => splitRefusalFor() === null,
      meta: { hint: 'The selected shapes go to a new layer beside it, at the same height', unavailable: () => splitRefusalFor() ?? undefined },
    },
    {
      id: 'layer.deleteTicked',
      title: 'Delete the ticked layers',
      group: 'Layers',
      keys: ['Alt+Backspace', 'Alt+Delete'],
      keywords: 'remove erase several many checkbox checked selected storey',
      run: deleteTicked,
      enabled: () => deleteTickedRefusalNow() === null,
      meta: { unavailable: () => deleteTickedRefusalNow() ?? undefined },
    },
    {
      id: 'layer.tick',
      title: 'Tick this layer',
      group: 'Layers',
      keywords: 'check checkbox select pick mark several many untick',
      run: () => toggleTick(useUI.getState().activeLayerId),
      checked: () => isTicked(useUI.getState().activeLayerId),
      meta: { hint: 'Ticks the active layer, or unticks it', sheetTitle: 'Tick or untick the layer' },
    },
    {
      id: 'layer.tickAll',
      title: 'Tick all layers',
      group: 'Layers',
      keywords: 'check checkbox select pick mark every everything',
      run: tickAll,
      enabled: () => tickedIds().length < currentDoc().layers.length,
      meta: { unavailable: 'Every layer is ticked already' },
    },
    {
      id: 'layer.tickNone',
      title: 'Untick all layers',
      group: 'Layers',
      keywords: 'uncheck checkbox deselect clear none',
      run: tickNone,
      enabled: () => tickedIds().length > 0,
      meta: { unavailable: 'No layer is ticked' },
    },
    {
      // How solid a sheet is in the 3D view (ui/layers/sheetSolid.ts): this one turns the active layer's sheet,
      // or the ticked layers' sheets, into a floor that hides what lies under it, and back.
      id: 'layer.sheetSolid',
      title: COMMAND_SOLID,
      group: 'Layers',
      keys: ['Alt+O'],
      keywords: 'opaque opacity transparent transparency non-transparent see-through glass floor hide beneath under solid sheet surface plane ticked',
      run: turnSheet,
      checked: () => allSolid(turnTargets()),
      meta: {
        hint: () => (tickedIds().length > 0 ? 'Works on the ticked layers. Again to make them see-through' : 'Hides what lies under it in the 3D view. Again to make it see-through'),
        sheetTitle: 'Make the layer’s sheet solid or see-through',
      },
    },
    {
      // The far left of a sheet's slider: nothing of the active layer's sheet, or of the ticked layers' sheets,
      // but its striped outer edge and its name tag. Again brings the see-through sheet back.
      id: 'layer.sheetOutline',
      title: COMMAND_OUTLINE,
      group: 'Layers',
      keywords: 'invisible hide sheet transparent fully see-through outline edge dashed striped ticked',
      run: turnOutline,
      checked: () => allOutline(turnTargets()),
      meta: {
        hint: () =>
          tickedIds().length > 0
            ? 'Works on the ticked layers. Again to bring their see-through sheets back'
            : 'Leaves a striped line round the layer, and its name, in the 3D view. Again to bring the see-through sheet back',
      },
    },
    // The outline of the active layer's sheet, or of the ticked layers' sheets, in the 3D view: one command for each.
    ...SHEET_SHAPES.map(
      (shape): CommandDef => ({
        id: sheetShapeCommand(shape),
        title: sheetShapeTitle(shape),
        group: 'Layers',
        keywords: 'outline form round corners oval ellipse rhombus six sides rectangle box plane surface ticked',
        run: () => shapeSheet(shape),
        checked: () => shapeOfAll(turnTargets()) === shape,
        meta: { hint: () => (tickedIds().length > 0 ? 'Works on the ticked layers' : 'The outline of the layer’s sheet in the 3D view. Its shapes stay inside') },
      }),
    ),
    {
      id: 'layer.sheetsSeeThrough',
      title: COMMAND_ALL_SEE_THROUGH,
      group: 'Layers',
      keywords: 'transparent transparency glass reset clear opacity opaque solid all layers sheets surface',
      run: everySheetSeeThrough,
      enabled: anySheetSolid,
      meta: { hint: 'Puts every layer’s sheet back to see-through in one step', unavailable: 'Every sheet is see-through already' },
    },
    {
      // The glowing edge of a sheet in the 3D view (ui/layers/sheetGlowTurn.ts): this one gives it to the active
      // layer's sheet, or to the ticked layers' sheets, and takes it off again.
      id: 'layer.sheetGlow',
      title: COMMAND_GLOWING_EDGE,
      group: 'Layers',
      keywords: 'light lit neon border edge edges sheet plane ticked',
      run: turnGlow,
      checked: () => allGlow(turnTargets()),
      meta: { hint: () => (tickedIds().length > 0 ? GLOWING_EDGE_HINT_TICKED : GLOWING_EDGE_HINT) },
    },
    {
      // Its search words say taking off or every sheet, and nothing else: a typing that only names the edge finds the command above.
      id: 'layer.sheetsNoGlow',
      title: COMMAND_NO_GLOWING_EDGES,
      group: 'Layers',
      keywords: 'remove clear reset plain all',
      run: everyEdgePlain,
      enabled: anySheetGlows,
      meta: { hint: NO_GLOWING_EDGES_HINT, unavailable: NO_GLOWING_EDGES_REASON },
    },
    {
      id: 'layer.spreadMore',
      title: 'Spread layers apart',
      group: 'Layers',
      keys: ['Alt+='],
      keywords: 'spacing distance gap taller stack exploded view',
      repeat: true,
      run: () => spread(1),
      enabled: () => currentDoc().settings.layerSpacing < SPREAD_MAX,
      meta: { family: { id: 'layer.spread', title: 'Spread the layers apart, or bring them closer' } },
    },
    {
      id: 'layer.spreadLess',
      title: 'Bring layers closer',
      group: 'Layers',
      keys: ['Alt+-'],
      keywords: 'spacing distance collapse flatten gap stack',
      repeat: true,
      run: () => spread(-1),
      enabled: () => currentDoc().settings.layerSpacing > 0,
      meta: { family: { id: 'layer.spread', title: 'Spread the layers apart, or bring them closer' } },
    },
  ]
}
