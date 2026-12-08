import { useSyncExternalStore } from 'react'
import { areDefaults, DEFAULT_MARKER, read, withChoice } from '../../hereMarker/choice'
import type { Marker } from '../../hereMarker/choice'
import { browserKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * A person's own choice of the marker on what is selected (src/hereMarker/choice.ts), as this browser keeps
 * it: one object under one key. It is theirs and not the drawing's: nothing of it is saved in a drawing.
 */

const KEY = browserKey('marker')

let inUse: Marker | null = null
/** Who draws by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader for the stage and Settings. The stage asks in every drawing, so the browser's memory is read once, and the answer is the same object until a choice changes it. */
export function markerInUse(): Marker {
  inUse ??= read(savedFields(KEY))
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onMarkerChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useMarker(): Marker {
  return useSyncExternalStore(onMarkerChange, markerInUse)
}

/** The choice from now on: kept while it differs from the defaults, nothing kept once it does not, and whoever draws by it is told. */
function put(marker: Marker): void {
  inUse = marker
  if (areDefaults(marker)) removeItem(KEY)
  else saveJson(KEY, marker)
  for (const reader of [...readers]) reader()
}

/** Makes one choice of the part, at once. */
export function chooseMarker<Field extends keyof Marker>(field: Field, value: Marker[Field]): void {
  const chosen = withChoice(markerInUse(), field, value)
  if (chosen !== markerInUse()) put(chosen)
}

/** Back to the defaults: nothing is kept in this browser any more. */
export function resetMarker(): void {
  put(DEFAULT_MARKER)
}
