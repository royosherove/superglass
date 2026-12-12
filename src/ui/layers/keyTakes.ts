import { useSyncExternalStore } from 'react'
import { runCommand } from '../../commands/registry'
import { layerById } from '../../model/layers'
import type { ID, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chordOf } from '../rail/run'
import { lockedLayerMessage } from './layerMath'
import { deleteLayer } from './layerOps'

/**
 * The layer Backspace and Delete take: the one a person has just taken in hand by a click on its tab on the
 * stage or on its row in the pane (a click on a layer's tab and then Backspace deletes that layer, as a
 * person expects).
 *
 * It is in hand only until something else happens: a press of the pointer anywhere, any other key, another
 * layer made active, another view, a change of the selection or of the drawing. So the key never takes a layer
 * a person did not just choose, and a second press of the key never takes the neighbour that became active.
 * The wheel leaves it in hand: a person looks before they delete.
 */
interface InHand {
  id: ID
  letGo: () => void
}

let inHand: InHand | null = null

const watchers = new Set<() => void>()

function watch(onChange: () => void): () => void {
  watchers.add(onChange)
  return () => void watchers.delete(onChange)
}

function hold(next: InHand | null): void {
  inHand = next
  for (const tell of watchers) tell()
}

/** The keys that leave the layer in hand: the two that take it, and a modifier on its own, which is no key yet. */
const KEEPS_IN_HAND: ReadonlySet<string> = new Set(['Backspace', 'Delete', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta'])

/** Whether a press of this key (a `KeyboardEvent.key`) ends "in hand": Escape, an arrow, a view's chord, a letter. */
export function keyLetsGo(key: string): boolean {
  return !KEEPS_IN_HAND.has(key)
}

function sameSelection(a: Selection, b: Selection): boolean {
  const same = (x: readonly ID[], y: readonly ID[]) => x.length === y.length && x.every((id, i) => id === y[i])
  return same(a.nodeIds, b.nodeIds) && same(a.edgeIds, b.edgeIds)
}

/** Forgets the layer in hand: the key is the selection's alone again. */
export function letLayerGo(): void {
  if (!inHand) return
  inHand.letGo()
  hold(null)
}

/**
 * The layer that the pointer's last press took out of hand. The same press may ask for that layer's own menu
 * (the other button on its tab or its row, the row's options), whose row "Delete layer" still names the key;
 * the next press or key forgets it.
 */
let pressedFrom: ID | null = null

function forgetPress(): void {
  pressedFrom = null
}

function letGoAtPress(): void {
  const id = layerTheKeyTakes()
  letLayerGo()
  pressedFrom = id
  window.addEventListener('pointerdown', forgetPress, { capture: true, once: true })
  window.addEventListener('keydown', forgetPress, { capture: true, once: true })
}

/** A click on the layer's tab or row: until anything else happens, Backspace and Delete take this layer. */
export function takeLayerInHand(id: ID): void {
  letLayerGo()
  const { selection, factoryView, appMode } = useUI.getState()
  const { doc } = useDoc.getState()
  const onKey = (e: KeyboardEvent) => {
    if (keyLetsGo(e.key)) letLayerGo()
  }
  const stops = [
    useUI.subscribe((ui) => {
      const elsewhere = ui.activeLayerId !== id || ui.factoryView !== factoryView || ui.appMode !== appMode
      if (elsewhere || !sameSelection(ui.selection, selection)) letLayerGo()
    }),
    useDoc.subscribe((state) => {
      if (state.doc !== doc) letLayerGo()
    }),
  ]
  // The tests of the pane run without a page: there the stores alone say when the layer is let go.
  const page = typeof window === 'undefined' ? null : window
  page?.addEventListener('pointerdown', letGoAtPress, true)
  page?.addEventListener('keydown', onKey, true)
  hold({
    id,
    letGo: () => {
      for (const stop of stops) stop()
      page?.removeEventListener('pointerdown', letGoAtPress, true)
      page?.removeEventListener('keydown', onKey, true)
    },
  })
}

function somethingSelected(): boolean {
  const { selection, pickedHomeLoopId } = useUI.getState()
  return selection.nodeIds.length + selection.edgeIds.length > 0 || pickedHomeLoopId !== null
}

/** The layer Backspace and Delete take now, or null: with shapes or connectors selected, or a loop picked, the key is theirs. */
export function layerTheKeyTakes(): ID | null {
  return inHand && !somethingSelected() ? inHand.id : null
}

/**
 * Backspace or Delete on a layer, from the stage (the layer in hand) or with the keyboard in the list (its
 * active row). Selected shapes and connectors, or the picked loop, go first and the layer stays; a locked layer stays and says why;
 * otherwise the layer goes exactly as "Delete layer" takes it, with its one undo step and its message.
 */
export function deleteLayerByKey(id: ID): void {
  if (somethingSelected()) {
    runCommand('edit.delete')
    return
  }
  const layer = layerById(useDoc.getState().doc, id)
  if (!layer) return
  if (layer.locked) {
    useUI.getState().toast(lockedLayerMessage(layer))
    return
  }
  deleteLayer(id)
}

/** The hidden command of the two keys (commands/defs/layers.ts): the page names its first key. */
const KEY_COMMAND = 'layer.delete.inHand'

/** The key to name for this layer; none where the key would leave it: a locked layer, the only layer. */
function keyThatWouldDelete(id: ID): string | undefined {
  const { doc } = useDoc.getState()
  const layer = layerById(doc, id)
  return layer && !layer.locked && doc.layers.length > 1 ? chordOf(KEY_COMMAND) : undefined
}

/** The chord beside "Delete layer" in the layer's own menu: set while the layer is in hand as its menu is asked for. */
export function keyNamedInMenu(id: ID): string | undefined {
  return layerTheKeyTakes() === id || pressedFrom === id ? keyThatWouldDelete(id) : undefined
}

/** The key's name for the help of a layer's row ("Backspace", in a sentence): set for as long as the layer is in hand. */
export function deletingKeyName(id: ID): string | undefined {
  return layerTheKeyTakes() === id ? keyThatWouldDelete(id) : undefined
}

/** The same for a row of the pane to follow. */
export function useDeletingKeyName(id: ID): string | undefined {
  return useSyncExternalStore(watch, () => deletingKeyName(id))
}
