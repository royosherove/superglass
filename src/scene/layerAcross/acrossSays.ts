import { create } from 'zustand'
import { acrossJoinedSays, acrossKeptSays, acrossLockedSays } from '../../commands/layerSend'
import { IS_MAC } from '../../commands/registry'
import { floorSheets, layerTaking } from '../../model/layerAcross'
import type { FloorSheet } from '../../model/layerAcross'
import { layerById } from '../../model/layers'
import { onSheet } from '../../model/sheetPlace'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { keyNames } from '../../ui/chrome/keyNames'
import type { Across } from './across'

/**
 * What a move over a floor is doing to the layer of its shapes, in the one sentence that the status bar says while
 * the move is held: a plain store that ./across.ts writes at a step of the move and that the bar alone reads.
 * Nothing is drawn on the stage for it: the sheet that the thing stands on bears its own name.
 */

interface AcrossSaysState {
  says: string | null
}

export const useAcrossSays = create<AcrossSaysState>(() => ({ says: null }))

/** What the status bar says of the layers of the move in hand; null where it says nothing of them. */
export function acrossBarSentence({ says }: AcrossSaysState): string | null {
  return says
}

/** The move says this now, or with null nothing: written where it changes and at no step between. */
export function sayAcross(says: string | null): void {
  if (useAcrossSays.getState().says !== says) useAcrossSays.setState({ says })
}

// A move that is called off, or let go where it began, ends without a landing: whoever holds the move takes the
// bar's word for it down at every end, and with that word nothing is said of its layers.
useUI.subscribe((now, before) => {
  if (now.gesture !== before.gesture && now.gesture !== 'move') sayAcross(null)
})

/**
 * The sheets of the layers beside `on` that are locked, as they would count were they not (`floorSheets` leaves a
 * locked layer out, for it takes nothing): a thing held over one is told why it stays.
 */
export function lockedBeside(doc: ArchDocument, on: ID, inHand: ReadonlySet<ID>, own: boolean): FloorSheet[] {
  const locked = new Set(doc.layers.filter((layer) => layer.locked && layer.id !== on).map((layer) => layer.id))
  if (locked.size === 0) return []
  const open = doc.layers.map((layer) => (locked.has(layer.id) ? { ...layer, locked: false } : layer))
  return floorSheets({ ...doc, layers: open }, on, inHand, own).filter((sheet) => locked.has(sheet.id))
}

const holds = (sheet: FloorSheet, place: Vec2): boolean => onSheet(sheet, place.x, place.z)

/**
 * The sentence for the move as the drawing stands after a step of it; `keep`: the step kept the block on the layer
 * it began on. Over the sheet of a locked layer beside: that it is locked. Else on another layer than it began on:
 * that layer and the key that keeps it. Else where the key is held and the layer beside would take it: that it
 * stays. Null everywhere else, and back at the press, where the block is kept with no key held.
 */
export function acrossSentence(doc: ArchDocument, { lead, from, sheets, locked, pressed }: Across, keep: boolean): string | null {
  const shape = doc.nodes[lead]
  const on = shape && layerById(doc, shape.layerId)
  const began = layerById(doc, from)
  if (!shape || !on || !began) return null
  const place = shape.position
  const shut = locked.find((sheet) => holds(sheet, place))
  const lockedLayer = shut && layerById(doc, shut.id)
  if (lockedLayer && !sheets.some((sheet) => sheet.id === on.id && holds(sheet, place))) return acrossLockedSays(lockedLayer, on)
  const key = keyNames(IS_MAC).mod
  if (on.id !== from) return acrossJoinedSays(on, began, key)
  const atPress = place.x === pressed.x && place.z === pressed.z
  return keep && !atPress && layerTaking(sheets, from, place) !== from ? acrossKeptSays(began, key) : null
}
