import { deletedSays, loopDeletedSays } from '../../factory/words/deleted'
import { isNodeEditable } from '../../model/layers'
import { readsAsMarkdown } from '../../model/noteDoc'
import { readSankeys } from '../../model/sankey'
import { leftEmptyTold } from '../../model/layersLeft'
import { inSeveralPhases, phasesOf } from '../../model/phases'
import type { LayersDown } from '../../model/layersApart'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { canReopenPrevious } from '../../persistence'
import { giveBackBesideMoved, movedShapeSays } from '../../scene/handles/bendRemoval'
import { movedSettled, moveStartsIn, movesFromPhaseOn, placeRefused, staysBehind } from '../../scene/handles/laterShape'
import { downOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { arrowsMoveViewHere, nameLeads } from '../../ui/chrome/leanPlace'
import { lineSpeaks } from '../../ui/chrome/leanStands'
import { leftEmptyBy } from '../../ui/layers/leftEmpty'
import { shownAlone } from '../../ui/layers/tickedOps'
import { NOTE_DOC } from '../../ui/noteDoc/noteDocCommands'
import { planUnderWay, undoStopsPlan } from '../../ui/connectors/arrange/besidePage'
import { FROM_EVERY_PHASE, staysBeforeSays, undoPutsBack } from '../../ui/phases/words'
import { applyBurst } from '../burst'
import { canMakeSankey, canPasteAsText, copyFromMenu, cutFromMenu, duplicateSelection, MAKE_SANKEY, makeSankeyInstead, PASTE_AS_TEXT, pasteAsTextInstead, pasteFromMenu } from '../clipboard'
import { AMOUNT_TITLE, MAKE_SANKEY_TITLE, NO_PASTED_SANKEY, NO_TABLE_AS_TEXT } from './sankeyWords'
import { currentDoc, editableSelection, keyHint, phaseForNew, selectedNodes, toast } from '../context'
import { commandUnavailable } from '../meta'
import type { CommandDef } from '../meta'
import { applyMoves, planMoves, shiftedPositions } from '../move'
import { dropArmedShape, isArmed } from '../place'
import { shortcutLabel } from '../registry'
import { RENAME } from '../renameId'
import { directionVector } from '../screenAxes'
import type { ScreenDirection } from '../screenAxes'
import { settleSolo } from '../solo'
import { takeOut } from '../takeOut'
import { editLoopText } from './homeLoop'

/** The four ways an arrow key points on the screen, each with its key. */
export const DIRECTIONS: Array<{ id: ScreenDirection; key: string }> = [
  { id: 'left', key: 'ArrowLeft' },
  { id: 'right', key: 'ArrowRight' },
  { id: 'up', key: 'ArrowUp' },
  { id: 'down', key: 'ArrowDown' },
]

/** A big nudge is this many small ones. */
export const BIG_NUDGE = 5

/** One step of an arrow key on this drawing: a grid step while snapping is on, otherwise one unit. */
export const nudgeStep = (doc: ArchDocument): number => (doc.settings.snapToGrid ? Math.max(1, doc.settings.gridSize) : 1)

function hasSelectedShapes(): boolean {
  return useUI.getState().selection.nodeIds.length > 0
}

/** Whether Delete has something to remove: selected shapes or connectors, or the picked loop. */
function hasSomethingToDelete(): boolean {
  const { selection, pickedHomeLoopId } = useUI.getState()
  return selection.nodeIds.length > 0 || selection.edgeIds.length > 0 || pickedHomeLoopId !== null
}

/**
 * Moves the selection one step across its layer: a grid step while snapping is on, otherwise one unit.
 * Left / right / up / down are read off the screen, so the shape goes the way the arrow points whichever
 * side the 3D view looks from. Presses in quick succession are one undo step. With a later phase in hand the
 * move counts from that phase on (`movesFromPhaseOn`), and a zone carries what that phase draws in it. The move
 * is a hand's, as a drag is: a bar of a Sankey stays where the arrows put it.
 */
function nudge(direction: ScreenDirection, factor: number): void {
  const selected = editableSelection().map((shape) => shape.id)
  const fromPhaseOn = movesFromPhaseOn(selected)
  const doc = moveStartsIn(fromPhaseOn)
  const movable = selected.map((id) => doc.nodes[id])
  if (movable.length === 0) {
    toast(`Locked shapes stay where they are. Unlock them${keyHint('edit.lock')} to move them.`)
    return
  }
  if (!fromPhaseOn && placeRefused(selected, 'move')) return
  const step = nudgeStep(doc) * factor
  const axis = directionVector(direction)
  const moves = planMoves(doc, shiftedPositions(movable, { x: axis.x * step, z: axis.z * step }), undefined, staysBehind())
  const key = `nudge:${movable.map((n) => n.id).join(',')}`
  const down = downOnStage(useDoc.getState().doc)
  if (!applyBurst(key, (draft) => applyMoves(draft, moves), fromPhaseOn, true, true)) return
  // As at the release of a drag, in this step of Undo: a bend point beside a shape that moved alone goes where
  // the line would loop back on itself, and a move from the phase in hand on leaves the file as a file is read.
  const gone = giveBackBesideMoved(stoodOnPage(doc, moves.keys(), down), (recipe) => applyBurst(key, recipe, false, false, true))
  if (fromPhaseOn) applyBurst(key, movedSettled([...moves.keys()]))
  if (gone > 0) toast(movedShapeSays(gone))
}

/**
 * Where the shapes of a move stood in the drawing `doc` that it was planned on, whose layers went `down` that far, on
 * the page as it is now: a step up or down the page may lay the layers of the flat view anew, and what is asked of
 * the page after it is asked with every shape as far down as its layer goes now.
 */
function stoodOnPage(doc: ArchDocument, ids: Iterable<ID>, down: LayersDown | null): Map<ID, Vec2> {
  const now = downOnStage(useDoc.getState().doc)
  return new Map([...ids].map((id) => {
    const { layerId, position } = doc.nodes[id]
    const further = (now?.get(layerId) ?? 0) - (down?.get(layerId) ?? 0)
    return [id, further === 0 ? position : { x: position.x, z: position.z + further }]
  }))
}

function nudgeCommand(direction: ScreenDirection, key: string, big: boolean): CommandDef {
  return {
    id: `${big ? 'edit.nudgeBig' : 'edit.nudge'}.${direction}`,
    title: big ? `Nudge ${direction}, big step` : `Nudge ${direction}`,
    group: 'Edit',
    keys: [big ? `Shift+${key}` : key],
    keywords: 'move shift arrow step position',
    repeat: true,
    run: () => nudge(direction, big ? BIG_NUDGE : 1),
    enabled: hasSelectedShapes,
    meta: {
      family: big
        ? { id: 'edit.nudgeBig', title: 'Nudge the selection five steps' }
        : { id: 'edit.nudge', title: 'Nudge the selection one step' },
      // Where a run is watched in the simple UI the arrows are the view's (./readArrows.ts): the nudge still runs, and no key of it is printed.
      keyRests: arrowsMoveViewHere,
    },
  }
}

/**
 * The history's steps as a delete left them in the simple UI where layers went with their last thing: two
 * steps, the delete's and the layers' going, which the delete's one sentence calls one way back. While the
 * history stands so, one Undo takes both; Redo, and Undo in the classic UI, take a step at a time.
 */
let wentWithItsLayers: unknown = null

/**
 * Undo and redo. What a step changes is the diagram; which layers show while some are shown alone (one by solo,
 * or the several the layers pane was asked to show alone) is a way of looking, and stays as it was (see
 * ../solo.ts). (A step that puts another diagram on the stage is framed and announced by
 * scene/diagramTransition.ts.)
 */
function stepHistory(step: 'undo' | 'redo'): void {
  const alone = shownAlone()
  const both = step === 'undo' && lineSpeaks() && useDoc.getState().past === wentWithItsLayers
  wentWithItsLayers = null
  useDoc.getState()[step]()
  if (both) useDoc.getState().undo()
  settleSolo(alone)
}

/**
 * Removes the picked loop and keeps both its shapes, in one step; Undo brings the loop back, not picked. A loop
 * has no phase: removed while a later phase is in hand it goes from every phase, and that is said in both
 * interfaces. Otherwise the simple UI's line says that it went, and the classic UI says nothing, as of a shape.
 */
function deletePickedLoop(id: ID): void {
  const doc = currentDoc()
  const inHand = phaseForNew()
  const later = phasesOf(doc).some((one) => one.id === inHand)
  useDoc.getState().removeHomeLoop(id)
  useUI.getState().pickHomeLoop(null)
  if (later || lineSpeaks()) toast(loopDeletedSays(shortcutLabel('edit.undo'), later ? FROM_EVERY_PHASE : undefined), lineSpeaks() ? 'success' : undefined)
}

function deleteSelection(): void {
  const picked = useUI.getState().pickedHomeLoopId
  if (picked !== null) return deletePickedLoop(picked)
  const doc = currentDoc()
  const { selection } = useUI.getState()
  const nodes = selectedNodes()
  const removable = nodes.filter((node) => isNodeEditable(doc, node)).map((node) => node.id)
  if (removable.length === 0 && selection.edgeIds.length === 0) {
    toast(`Locked shapes cannot be deleted. Unlock them${keyHint('edit.lock')} first.`)
    return
  }
  const { phase, go, stayed, remove } = takeOut(doc, { nodes: removable, edges: selection.edgeIds })
  const stays = phase && stayed.shapes + stayed.connectors > 0 ? staysBeforeSays(stayed, phase.name) : ''
  const undoKey = shortcutLabel('edit.undo')
  // What went, by the name that the stage draws: the selected connectors and those that go with their shapes. Where every phase is drawn, a thing that was in several goes from all of them.
  const connectors = Object.values(doc.edges).filter((edge) => go.edges.includes(edge.id) || go.nodes.includes(edge.source.nodeId) || go.nodes.includes(edge.target.nodeId)).length
  const deleted = { name: withShapesOnStage(doc).nodes[go.nodes[0]]?.label, shapes: go.nodes.length, connectors, from: !phase && inSeveralPhases(doc, go) ? FROM_EVERY_PHASE : undefined }
  const somethingWent = deleted.shapes + deleted.connectors > 0
  // In the classic UI Delete says what it deleted only where phases make it more than it looks: beside what stays in the phases before, and from every phase. The app says of itself which layers lost their last thing.
  if (!lineSpeaks()) {
    remove()
    const went = somethingWent && (stays !== '' || deleted.from) ? deletedSays(deleted, undoKey) : stays === '' ? '' : undoPutsBack(stayed, undoKey)
    if (went) toast([stays, went].filter((part) => part !== '').join(' '))
    return
  }
  // In the simple UI, where its place line speaks, one sentence says what went and the layers that went with their last thing, and one Undo brings all of it back.
  const left = leftEmptyBy(remove)
  if (left) wentWithItsLayers = useDoc.getState().past
  const went = stays === '' || somethingWent ? deletedSays(deleted, undoKey, left ? leftEmptyTold(left) : '') : undoPutsBack(stayed, undoKey)
  toast([stays, went].filter((part) => part !== '').join(' '), 'success')
}

/** Whether the repeats of Enter are being passed over: one listener at a time, until the key is let go. */
let passingOverRepeats = false

/**
 * A name opens with its text selected, and inside an open name Shift+Enter is a new line: the repeats of a
 * Shift+Enter that is held a moment too long would type new lines over the name it has just opened. So from the
 * moment a name is opened by this file's commands, or by a list's pick that lands its shape itself
 * (../palette/pickLands.ts), until Enter is let go, the repeats of Enter are nobody's.
 */
export function passOverRepeatsOfEnter(): void {
  if (passingOverRepeats) return
  passingOverRepeats = true
  const hear = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter') return
    if (e.type === 'keyup') {
      passingOverRepeats = false
      window.removeEventListener('keydown', hear, true)
      window.removeEventListener('keyup', hear, true)
    } else if (e.repeat) {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  window.addEventListener('keydown', hear, true)
  window.addEventListener('keyup', hear, true)
}

/**
 * "Rename": the name of the one selected shape, the label of the one selected connector, or the text on the way out of the picked loop opens in place.
 * A sticky note that reads as Markdown opens in its dialog: it is laid as a page, which the field in place is not.
 */
function editText(): void {
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  if (nodeIds.length === 1 && edgeIds.length === 0) {
    const node = currentDoc().nodes[nodeIds[0]]
    if (node !== undefined && readsAsMarkdown(node)) ui.openDialog(NOTE_DOC)
    else ui.setEditing({ type: 'node', id: nodeIds[0] })
  }
  else if (edgeIds.length === 1 && nodeIds.length === 0) ui.setEditing({ type: 'edge', id: edgeIds[0] })
  // Nothing is selected while a loop is picked: its text on the way out opens.
  else if (nodeIds.length + edgeIds.length > 0 || !editLoopText('out')) return
  passOverRepeatsOfEnter()
}

/** The band of a Sankey that is the one thing selected, with no shape in the hand; else null. */
function bandSelected(): ID | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (isArmed() || nodeIds.length !== 0 || edgeIds.length !== 1) return null
  const content = currentDoc()
  const edge = content.edges[edgeIds[0]]
  return edge && readSankeys(content).isBand(edge) ? edge.id : null
}

/** "Change the amount of this band": the amount of the one selected band opens in place, on its plate, the number selected. */
function editAmount(): void {
  const id = bandSelected()
  if (id === null) return
  useUI.getState().setEditing({ type: 'amount', id })
  passOverRepeatsOfEnter()
}

/** How many things are selected with no shape in the hand; none while one is (the keys of the rename drop that one). */
function selectedOutOfHand(): number {
  if (isArmed()) return 0
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nodeIds.length + edgeIds.length
}

function canEditText(): boolean {
  return selectedOutOfHand() === 1 || (!isArmed() && useUI.getState().pickedHomeLoopId !== null)
}

function severalSelected(): boolean {
  return selectedOutOfHand() > 1
}

/** Says, as the app's message, the sentence "Rename" wears when it is greyed. */
function sayWhatRenameNeeds(): void {
  const needs = commandUnavailable(RENAME)
  if (needs) toast(needs)
}

/** Enter with a shape in the hand: it lands, selected, with its name open. */
function dropShapeInHand(): void {
  if (dropArmedShape()) passOverRepeatsOfEnter()
}

/** Locks everything selected, unless it all is locked already: then it unlocks. */
function toggleLock(): void {
  const nodes = selectedNodes()
  if (nodes.length === 0) return
  const locked = !nodes.every((node) => node.locked)
  useDoc.getState().updateNodes(
    nodes.map((node) => node.id),
    { locked },
  )
}

function unlockAll(): void {
  const locked = Object.values(currentDoc().nodes).filter((node) => node.locked)
  useDoc.getState().updateNodes(
    locked.map((node) => node.id),
    { locked: false },
  )
  toast(locked.length === 1 ? 'Unlocked 1 shape.' : `Unlocked ${locked.length} shapes.`)
}

export function editCommands(): CommandDef[] {
  return [
    {
      id: 'edit.undo',
      title: 'Undo',
      group: 'Edit',
      keys: ['Mod+Z'],
      keywords: 'back revert history step',
      run: () => {
        if (!undoStopsPlan()) stepHistory('undo')
      },
      enabled: () => planUnderWay() || useDoc.getState().past.length > 0,
    },
    {
      // Mod+Z right after New or Open: the history starts afresh there, so undo has nothing to take back, and
      // a key that does nothing leaves the person thinking the diagram is gone. This twin answers only then.
      id: 'edit.undo.previousDiagram',
      title: 'Undo',
      group: 'Edit',
      keys: ['Mod+Z'],
      hidden: true,
      run: () =>
        toast(`Nothing to undo in this diagram. Reopen previous diagram${keyHint('file.reopenPrevious')} brings back the one you had open.`),
      enabled: () => useDoc.getState().past.length === 0 && canReopenPrevious(),
    },
    {
      id: 'edit.redo',
      title: 'Redo',
      group: 'Edit',
      keys: ['Shift+Mod+Z', 'Mod+Y'],
      keysElsewhere: ['Mod+Y', 'Shift+Mod+Z'],
      keywords: 'forward again history step',
      run: () => stepHistory('redo'),
      enabled: () => useDoc.getState().future.length > 0,
    },
    {
      id: 'edit.cut',
      title: 'Cut',
      group: 'Edit',
      keys: ['Mod+X'],
      keywords: 'clipboard move remove',
      passthrough: true,
      run: cutFromMenu,
      enabled: () => editableSelection().length > 0,
    },
    {
      id: 'edit.copy',
      title: 'Copy',
      group: 'Edit',
      keys: ['Mod+C'],
      keywords: 'clipboard',
      passthrough: true,
      run: copyFromMenu,
      enabled: hasSelectedShapes,
    },
    {
      id: 'edit.paste',
      title: 'Paste',
      group: 'Edit',
      keys: ['Mod+V'],
      keywords: 'clipboard insert image text',
      passthrough: true,
      run: pasteFromMenu,
    },
    {
      id: PASTE_AS_TEXT,
      title: 'Paste as text instead',
      group: 'Edit',
      keywords: 'sankey table',
      run: () => void pasteAsTextInstead(),
      enabled: canPasteAsText,
      meta: { unavailable: NO_PASTED_SANKEY },
    },
    {
      id: MAKE_SANKEY,
      title: MAKE_SANKEY_TITLE,
      group: 'Edit',
      keywords: 'table',
      run: () => void makeSankeyInstead(),
      enabled: canMakeSankey,
      meta: { unavailable: NO_TABLE_AS_TEXT },
    },
    {
      id: 'edit.duplicate',
      title: 'Duplicate',
      group: 'Edit',
      keys: ['Mod+D'],
      keywords: 'copy clone twin again',
      run: () => {
        duplicateSelection()
      },
      enabled: hasSelectedShapes,
    },
    {
      id: 'edit.delete',
      title: 'Delete',
      group: 'Edit',
      keys: ['Backspace', 'Delete'],
      keywords: 'remove erase clear trash',
      run: deleteSelection,
      enabled: hasSomethingToDelete,
    },
    {
      id: RENAME,
      title: 'Rename',
      group: 'Edit',
      // The order teaches: every menu row, hint and lesson prints the first chord (a Mac's
      // keyboard has no F2 within easy reach); F2 goes on renaming for the keyboards that have it.
      keys: ['Shift+Enter', 'F2'],
      keywords: 'label text edit type write caption name',
      run: editText,
      enabled: canEditText,
    },
    {
      // Enter drops the shape in the hand before it opens anything (`edit.options` stands behind it), and the
      // rename's two chords drop it too: F2 always did, and Shift+Enter does what F2 does in every state.
      id: 'edit.drop',
      title: 'Drop the shape in hand',
      group: 'Edit',
      keys: ['Enter', 'Shift+Enter', 'F2'],
      hidden: true,
      run: dropShapeInHand,
      enabled: isArmed,
    },
    {
      // On a band of a Sankey Enter is its amount, in both interfaces: nobody sets a width, the number is what a
      // person changes. `edit.name` and `edit.options` stand behind it and keep Enter everywhere else; the label of
      // a band opens by the rename's chords.
      id: 'edit.amount',
      title: AMOUNT_TITLE,
      group: 'Edit',
      keys: ['Enter'],
      hidden: true,
      run: editAmount,
      enabled: () => bandSelected() !== null,
    },
    {
      // Where the name leads (the simple UI, in Build and on a plain diagram, one thing selected) Enter opens that
      // thing's name in place, as the rename's chords do: `edit.options` stands behind it and keeps Enter everywhere else.
      id: 'edit.name',
      title: 'Open the name in place',
      group: 'Edit',
      keys: ['Enter'],
      hidden: true,
      run: editText,
      enabled: () => canEditText() && nameLeads(),
    },
    {
      // With several things selected the rename's chords end here and say why: who selects two shapes and
      // presses the key that renames does not mean the layer (`layer.rename` stands behind, for nothing selected).
      id: `${RENAME}.several`,
      title: 'Rename needs one thing selected',
      group: 'Edit',
      keys: ['Shift+Enter', 'F2'],
      hidden: true,
      run: sayWhatRenameNeeds,
      enabled: severalSelected,
    },
    ...DIRECTIONS.map(({ id, key }) => nudgeCommand(id, key, false)),
    ...DIRECTIONS.map(({ id, key }) => nudgeCommand(id, key, true)),
    {
      id: 'edit.lock',
      title: 'Lock',
      group: 'Edit',
      keys: ['Shift+Mod+L'],
      keywords: 'unlock freeze pin protect position',
      run: toggleLock,
      enabled: hasSelectedShapes,
      checked: () => {
        const nodes = selectedNodes()
        return nodes.length > 0 && nodes.every((node) => node.locked)
      },
      meta: { hint: 'A locked shape cannot be moved, resized or deleted', sheetTitle: 'Lock or unlock the selection' },
    },
    {
      id: 'edit.unlockAll',
      title: 'Unlock all shapes',
      group: 'Edit',
      keywords: 'unfreeze unpin release',
      run: unlockAll,
      enabled: () => Object.values(currentDoc().nodes).some((node) => node.locked),
    },
  ]
}
