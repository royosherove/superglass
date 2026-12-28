import { toast } from '../../commands/context'
import { HIDE_LAYER_HERE, HIDE_LAYER_HERE_HINT, listCannotStand } from '../../commands/defs/layerHide'
import { layerById, nodesOnLayer } from '../../model/layers'
import { SHEET_SHAPES, sheetBoxKept } from '../../model/layerSheet'
import type { ID, Layer } from '../../model/types'
import { bringLayerBack, hideLayersAsPerson } from '../../remote/viewReach'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { lockedSheetSays, lockedSheetsSay, sizeKeptSays } from '../../scene/layerSize/sizeRefusals'
import { pinCut, toggleCut } from '../../scene/stage/sheets/layerCut'
import type { MenuItem } from '../kit'
import { BRING_BACK, HIDE_HERE } from '../layersHidden/words'
import { chordOf, runOr } from '../rail/run'
import { keyNamedInMenu } from './keyTakes'
import { DIM_OTHER_LAYERS, FOCUS_ON_LAYER, FOCUS_ON_TICKED } from './focusWords'
import {
  CUT_OFF_TITLE,
  CUT_TITLE,
  deleteTickedRefusal,
  mergeDownRefusal,
  mergeRefusal,
  movableToLayer,
  soloedLayerId,
  tickedLayers,
  tickedSummary,
} from './layerMath'
import {
  activateLayer,
  deleteLayer,
  duplicateLayer,
  focusOnLayer,
  moveSelectionTo,
  renameLayer,
  selectLayerContents,
  setLayerFocus,
  toggleLayerFocus,
  toggleSolo,
} from './layerOps'
import {
  deleteTicked,
  mergeDownFrom,
  mergeTicked,
  setTickedVisible,
  showingOnlyTicked,
  showOnlyTicked,
  toggleTickedLocked,
} from './tickedOps'
import { allSolid, hasLook, lookSheets, makeSheetsLabel, rowTargets, SHEET_LOOKS, turnTargets } from './sheetSolid'
import type { SheetLook } from './sheetSolid'
import { SPLIT_LAYER, splitFrom, splitRowSays } from './layerSplitDeed'
import { SHEET_SHAPE, shapeOfAll, shapeSheets, sheetShapeName } from './sheetShapes'
import { useTicks } from './ticks'

/**
 * The chord beside a row's "Make the sheet solid" or "…see-through". The command turns the sheets of the ticked
 * layers, else the active layer's (solid, and see-through again once every one is solid): it is that item only
 * where a press of the key would act on the very layers the item acts on, and do to them what the item says.
 * "Show only the outline…" has a command of its own and no key.
 */
function sheetChord(targets: readonly ID[], look: SheetLook): string | undefined {
  if (look === 'outline') return undefined
  const keyed = turnTargets()
  const sameLayers = keyed.length === targets.length && keyed.every((id) => targets.includes(id))
  return sameLayers && allSolid(targets) !== (look === 'solid') ? chordOf('layer.sheetSolid') : undefined
}

/** One of a row's sheet items: it puts the sheets of `targets` into a look (`SHEET_LOOKS`), and says how many. */
function sheetItem(targets: readonly ID[], look: SheetLook): MenuItem {
  return {
    id: `sheet-${look}`,
    label: makeSheetsLabel(targets.length, look),
    shortcut: sheetChord(targets, look),
    onSelect: () => lookSheets(targets, look),
  }
}

/**
 * A row's sheet items for the layers its controls act on (`rowTargets`): every look that has something to do,
 * which is each look one of those sheets does not have to the full ("solid" where a sheet is not solid yet,
 * "see-through" where one is not see-through, the outline where one still has a surface).
 */
function sheetItems(layers: readonly Layer[], targets: readonly ID[]): MenuItem[] {
  const sheets = layers.filter((layer) => targets.includes(layer.id))
  return SHEET_LOOKS.filter((look) => sheets.some((layer) => !hasLook(layer, look))).map((look) => sheetItem(targets, look))
}

/**
 * The row that offers the outlines of a sheet for `targets`, in a submenu: the one that each of those sheets has
 * is ticked, none where they differ.
 */
function sheetShapeItem(targets: readonly ID[]): MenuItem {
  const now = shapeOfAll(targets)
  return {
    // Not an id of the looks of a sheet (`sheet-…`): this row turns no look.
    id: 'shape-of-sheet',
    label: targets.length > 1 ? `${SHEET_SHAPE} for the ${targets.length} ticked sheets` : SHEET_SHAPE,
    submenu: SHEET_SHAPES.map((shape) => ({
      id: `shape-of-sheet-${shape}`,
      label: sheetShapeName(shape),
      checked: shape === now,
      onSelect: () => shapeSheets(targets, shape),
    })),
  }
}

/** What the item that lets a sheet be worked out from its shapes again is called. */
export const AUTOMATIC_SIZE = 'Automatic size'

/** Why "Automatic size" has nothing to do for those layers, which each keep a size: they are all locked. Null where one is not. */
function automaticSizeRefusal(kept: readonly Layer[]): string | null {
  if (kept.some((layer) => !layer.locked)) return null
  return kept.length === 1 ? lockedSheetSays(kept[0]) : lockedSheetsSay(kept.length)
}

/**
 * The item that takes the kept size from the sheets of `targets`, so that each is worked out from its shapes
 * again: only where one of those layers keeps a size. A locked layer keeps its size: where every one that keeps
 * a size is locked the item is greyed out with the reason under it, else a toast says how many stayed.
 */
function automaticSizeItems(layers: readonly Layer[], targets: readonly ID[]): MenuItem[] {
  const kept = layers.filter((layer) => targets.includes(layer.id) && sheetBoxKept(layer) !== null)
  if (kept.length === 0) return []
  const free = kept.filter((layer) => !layer.locked).map((layer) => layer.id)
  const why = automaticSizeRefusal(kept)
  return [
    {
      id: 'automatic-size',
      label: targets.length > 1 ? `${AUTOMATIC_SIZE} for the ${targets.length} ticked sheets` : AUTOMATIC_SIZE,
      description: why ?? undefined,
      disabled: why !== null,
      onSelect: () => {
        useDoc.getState().keepLayerSheetBox(free, null)
        if (free.length < kept.length) toast(sizeKeptSays(kept.length - free.length))
      },
    },
  ]
}

/**
 * The menu of one layer row: the same list for a right-click and for the row's options button.
 * Built when the menu opens, from the stores as they are at that moment, so nothing in it is stale.
 */
export function layerMenuItems(id: ID): MenuItem[] {
  const { doc } = useDoc.getState()
  const ui = useUI.getState()
  const layer = layerById(doc, id)
  if (!layer) return []

  const shapes = nodesOnLayer(doc, id).length
  const selection = ui.selection.nodeIds
  const movable = movableToLayer(doc.nodes, doc.layers, selection, id)
  const alone = soloedLayerId(doc.layers, ui.soloRestore) === id
  const focus = ui.focusLayerIds
  const inFocus = focus.includes(id)
  /** True when this is the one layer in focus: asking for focus again is the way out. */
  const onlyFocus = inFocus && focus.length === 1
  const tickedIds = useTicks.getState().ids
  const ticked = tickedLayers(doc.layers, tickedIds)
  /** The layers this row's two sheet items act on: its own, or every ticked one where it is ticked among others. */
  const sheetIds = rowTargets(id, doc.layers, tickedIds)
  /** This row is ticked and so are others: the menu then offers what the bar under the list does. */
  const amongTicked = sheetIds.length > 1
  const mergeDownWhy = mergeDownRefusal(doc.layers, id, ticked.length)
  /** The cut is pinned at this row: its item takes the cut away. */
  const cutHere = ui.layerCutId === id
  /** This layer is hidden in this window: its item brings it back. */
  const hiddenHere = ui.asideLayerIds.includes(id)
  /** Why the layer cannot be hidden here now: the list on the stage, which shows the way back, cannot stand. Bringing a layer back waits for nothing. */
  const noWayBack = hiddenHere ? undefined : listCannotStand()

  const items: MenuItem[] = [
    { id: 'rename', label: 'Rename', shortcut: chordOf('layer.rename'), onSelect: () => renameLayer(id) },
    { id: 'duplicate', label: 'Duplicate', shortcut: chordOf('layer.duplicate'), onSelect: () => duplicateLayer(id) },
    {
      id: 'merge-down',
      label: 'Merge down',
      // Greyed out with the reason under it: the bottom layer, a locked one, or layers are ticked.
      description: mergeDownWhy ?? undefined,
      shortcut: chordOf('layer.mergeDown'),
      disabled: mergeDownWhy !== null,
      onSelect: () => mergeDownFrom(id),
    },
  ]
  // With two layers or more ticked: merge them, into this row when it is one of them.
  if (ticked.length > 1) {
    const mergeWhy = mergeRefusal(doc.layers, tickedIds)
    items.push({
      id: 'merge',
      label: amongTicked ? 'Merge the ticked layers into this one' : 'Merge the ticked layers',
      description: mergeWhy ?? undefined,
      // The hotkey merges into the topmost ticked layer: it is this item only on a row that is not ticked.
      shortcut: amongTicked ? undefined : chordOf('layer.merge'),
      disabled: mergeWhy !== null,
      onSelect: () => (amongTicked ? mergeTicked(id) : runOr('layer.merge', () => mergeTicked())),
    })
  }
  const split = splitRowSays(id)
  items.push({
    id: 'split',
    label: SPLIT_LAYER,
    // What would go to the new layer; greyed out with the reason in its place where the layer cannot be split.
    description: split.line,
    shortcut: chordOf('layer.split'),
    disabled: split.refused,
    onSelect: () => splitFrom(id),
  })
  items.push({ type: 'separator' })
  // Only offered while shapes are selected; greyed out when none of them can come (already here, or locked).
  if (selection.length > 0) {
    items.push({
      id: 'move-here',
      label: 'Move selection here',
      disabled: movable.length === 0 || layer.locked,
      onSelect: () => moveSelectionTo(id),
    })
  }
  items.push(
    {
      id: 'select-all',
      label: 'Select everything on this layer',
      shortcut: chordOf('select.layer'),
      // Nothing to select, or nothing that may be: a hidden or locked layer keeps its shapes out of reach.
      disabled: shapes === 0 || layer.locked || !layer.visible,
      onSelect: () => selectLayerContents(id),
    },
    {
      id: 'solo',
      label: alone ? 'Show the other layers again' : FOCUS_ON_LAYER,
      shortcut: chordOf('layer.solo'),
      onSelect: () => toggleSolo(id),
    },
    {
      // The cut, pinned: this layer and the ones beneath it, and nothing above. Again takes it away.
      id: 'cut',
      label: cutHere ? CUT_OFF_TITLE : CUT_TITLE,
      // The hotkey works on the active layer, which this row is by the time its menu is open; a row above the
      // cut is not (it is not on the stage), and its item pins the cut at it without the key.
      shortcut: ui.activeLayerId === id ? chordOf('layer.cut') : undefined,
      onSelect: () => {
        if (ui.activeLayerId === id) runOr('layer.cut', () => toggleCut(id))
        else if (cutHere) toggleCut(id)
        else {
          // The cut first and then the row, as a hold does: made active first, a row above the pinned cut would
          // carry the pin up with it and the command would then take it off. A person who pins the cut has its layer
          // active, so `layer.cut` again (Alt+B, the Layers menu) takes it away; a cut that an agent lays leaves the
          // active layer as it is, and the command then moves the cut to that layer.
          pinCut(id)
          activateLayer(id)
        }
      },
    },
    {
      // Out of this window alone, with nothing saved; while the layer is hidden here the same row brings it back.
      id: 'hide-here',
      label: hiddenHere ? BRING_BACK : HIDE_HERE,
      // Greyed out with what to do first under it, as the command is, where nothing would show the way back.
      description: hiddenHere ? undefined : (noWayBack ?? HIDE_LAYER_HERE_HINT),
      // The hotkey hides the layer in hand, as the key of the cut does.
      shortcut: !hiddenHere && ui.activeLayerId === id ? chordOf(HIDE_LAYER_HERE) : undefined,
      disabled: noWayBack !== undefined,
      onSelect: () => (hiddenHere ? bringLayerBack(id) : hideLayersAsPerson([id])),
    },
    // Its sheet in the 3D view, or the ticked layers' sheets where it is ticked among others (the items then say how many).
    ...sheetItems(doc.layers, sheetIds),
    sheetShapeItem(sheetIds),
    ...automaticSizeItems(doc.layers, sheetIds),
    { type: 'separator' },
    {
      id: 'focus',
      label: onlyFocus ? 'Turn dimming off' : focus.length > 0 ? 'Dim all but this layer' : DIM_OTHER_LAYERS,
      // The hotkey switches focus on for the active layer or off: it is this item only in those two cases.
      shortcut: onlyFocus || focus.length === 0 ? chordOf('layer.focus') : undefined,
      onSelect: () => (onlyFocus ? setLayerFocus(false) : focusOnLayer(id)),
    },
  )
  // With several layers in focus, or this one out of it: the menu's way of doing a Cmd-click on the row.
  if (focus.length > 0 && !onlyFocus) {
    items.push({
      id: 'focus-toggle',
      label: inFocus ? 'Dim this layer too' : 'Add to the layers that stay bright',
      shortcut: chordOf('layer.focusToggle'),
      onSelect: () => toggleLayerFocus(id),
    })
  }
  if (amongTicked) {
    const onlyThese = showingOnlyTicked()
    const allLocked = ticked.every((l) => l.locked)
    const deleteWhy = deleteTickedRefusal(doc.layers, tickedIds)
    items.push(
      { type: 'separator' },
      { type: 'label', label: tickedSummary(ticked.length) },
      {
        id: 'ticked-only',
        label: onlyThese ? 'Show the other layers again' : FOCUS_ON_TICKED,
        shortcut: chordOf('layer.showOnlyTicked'),
        onSelect: () => runOr('layer.showOnlyTicked', showOnlyTicked),
      },
      {
        id: 'ticked-hide',
        label: 'Hide the ticked layers',
        shortcut: chordOf('layer.hideTicked'),
        disabled: ticked.every((l) => !l.visible),
        onSelect: () => runOr('layer.hideTicked', () => setTickedVisible(false)),
      },
      {
        id: 'ticked-show',
        label: 'Show the ticked layers',
        shortcut: chordOf('layer.showTicked'),
        disabled: ticked.every((l) => l.visible),
        onSelect: () => runOr('layer.showTicked', () => setTickedVisible(true)),
      },
      {
        id: 'ticked-lock',
        label: allLocked ? 'Unlock the ticked layers' : 'Lock the ticked layers',
        shortcut: chordOf('layer.lockTicked'),
        onSelect: () => runOr('layer.lockTicked', toggleTickedLocked),
      },
      {
        id: 'ticked-delete',
        label: 'Delete the ticked layers',
        description: deleteWhy ?? undefined,
        shortcut: chordOf('layer.deleteTicked'),
        danger: true,
        disabled: deleteWhy !== null,
        onSelect: () => runOr('layer.deleteTicked', deleteTicked),
      },
    )
  }
  items.push(
    { type: 'separator' },
    {
      id: 'delete',
      label: 'Delete layer',
      shortcut: chordOf('layer.delete') ?? keyNamedInMenu(id),
      danger: true,
      // A diagram always has at least one layer.
      disabled: doc.layers.length <= 1,
      onSelect: () => deleteLayer(id),
    },
  )
  return items
}
