import { deletedSays, loopDeletedSays } from '../../factory/words/deleted'
import { isNodeEditable } from '../../model/layers'
import { leftEmptyTold } from '../../model/layersLeft'
import { inSeveralPhases, phasesOf, sortedForDelete } from '../../model/phases'
import type { SortedForDelete } from '../../model/phases'
import type { ArchDocument, ID, Phase } from '../../model/types'
import { canReopenPrevious } from '../../persistence'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { nameLeads } from '../../ui/chrome/leanPlace'
import { lineSpeaks } from '../../ui/chrome/leanStands'
import { bendsGivenBack } from '../../ui/connectors/handling/moved'
import { leftEmptyBy } from '../../ui/layers/leftEmpty'
import { shownAlone } from '../../ui/layers/tickedOps'
import { FROM_EVERY_PHASE, staysBeforeSays, undoPutsBack } from '../../ui/phases/words'
import { applyBurst } from '../burst'
import { copyFromMenu, cutFromMenu, duplicateSelection, pasteFromMenu } from '../clipboard'
import { currentDoc, editableSelection, keyHint, phaseForNew, selectedNodes, toast, transact } from '../context'
import { commandUnavailable } from '../meta'
import type { CommandDef } from '../meta'
import { applyMoves, planMoves, shiftedPositions } from '../move'
import { dropArmedShape, isArmed } from '../place'
import { shortcutLabel } from '../registry'
import { RENAME } from '../renameId'
import { directionVector } from '../screenAxes'
import type { ScreenDirection } from '../screenAxes'
import { settleSolo } from '../solo'

const DIRECTIONS: Array<{ id: ScreenDirection; key: string }> = [
  { id: 'left', key: 'ArrowLeft' },
  { id: 'right', key: 'ArrowRight' },
  { id: 'up', key: 'ArrowUp' },
  { id: 'down', key: 'ArrowDown' },
]

/** A big nudge is this many small ones. */
const BIG_NUDGE = 5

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
 * side the 3D view looks from. Presses in quick succession are one undo step.
 */
function nudge(direction: ScreenDirection, factor: number): void {
  const doc = currentDoc()
  const movable = editableSelection()
  if (movable.length === 0) {
    toast(`Locked shapes stay where they are. Unlock them${keyHint('edit.lock')} to move them.`)
    return
  }
  const step = (doc.settings.snapToGrid ? Math.max(1, doc.settings.gridSize) : 1) * factor
  const axis = directionVector(direction)
  const moves = planMoves(doc, shiftedPositions(movable, { x: axis.x * step, z: axis.z * step }))
  const key = `nudge:${movable.map((n) => n.id).join(',')}`
  // A bend point beside a shape that moves alone goes where the line would loop back on itself, in this step.
  const given = bendsGivenBack(doc, moves)
  applyBurst(key, (draft) => {
    applyMoves(draft, moves)
    given.write(draft)
  })
  if (given.says) toast(given.says)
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
 * What a deletion does to the chosen shapes and connectors. With a later phase in hand each phase is the whole
 * drawing at its time: what was there in a phase before stays there, gone from the phase in hand on (`stay`),
 * and only what came in with that phase is deleted (`go`), the two as one undo step. With no phase in hand, or
 * the first, all of it is deleted.
 */
function deedOf(doc: ArchDocument, chosen: SortedForDelete['go'], phase: Phase | undefined): SortedForDelete & { remove: () => void } {
  const store = useDoc.getState()
  if (!phase) return { stay: { nodes: [], edges: [] }, go: chosen, remove: () => store.removeItems(chosen.nodes, chosen.edges) }
  const { stay, go } = sortedForDelete(doc, chosen, phase.id)
  const remove = (): void =>
    transact(() => {
      store.setPhaseOf(stay, { until: phase.id })
      store.removeItems(go.nodes, go.edges)
    })
  return { stay, go, remove }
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
  // The phase in hand where it is a later one, as the makers ask it: what is drawn then comes in with it, and what is deleted then stays in the phases before.
  const inHand = phaseForNew()
  const phase = phasesOf(doc).find((one) => one.id === inHand)
  const { stay, go, remove } = deedOf(doc, { nodes: removable, edges: selection.edgeIds }, phase)
  const stayed = { name: doc.nodes[stay.nodes[0]]?.label, shapes: stay.nodes.length, connectors: stay.edges.length }
  const stays = phase && stayed.shapes + stayed.connectors > 0 ? staysBeforeSays(stayed, phase.name) : ''
  const undoKey = shortcutLabel('edit.undo')
  // What went: the selected connectors and those that go with their shapes. Where every phase is drawn, a thing that was in several goes from all of them.
  const connectors = Object.values(doc.edges).filter((edge) => go.edges.includes(edge.id) || go.nodes.includes(edge.source.nodeId) || go.nodes.includes(edge.target.nodeId)).length
  const deleted = { name: doc.nodes[go.nodes[0]]?.label, shapes: go.nodes.length, connectors, from: !phase && inSeveralPhases(doc, go) ? FROM_EVERY_PHASE : undefined }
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

/** "Rename": the name of the one selected shape, or the label of the one selected connector, opens in place. */
function editText(): void {
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  if (nodeIds.length === 1 && edgeIds.length === 0) ui.setEditing({ type: 'node', id: nodeIds[0] })
  else if (edgeIds.length === 1 && nodeIds.length === 0) ui.setEditing({ type: 'edge', id: edgeIds[0] })
  else return
  passOverRepeatsOfEnter()
}

/** How many things are selected with no shape in the hand; none while one is (the keys of the rename drop that one). */
function selectedOutOfHand(): number {
  if (isArmed()) return 0
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nodeIds.length + edgeIds.length
}

function canEditText(): boolean {
  return selectedOutOfHand() === 1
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
      run: () => stepHistory('undo'),
      enabled: () => useDoc.getState().past.length > 0,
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
