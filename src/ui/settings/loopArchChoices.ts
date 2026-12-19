import { useSyncExternalStore } from 'react'
import type { LoopTrip } from '../../geometry/homeLoopArch'
import { archedTrip, standAsArch, USUAL_ARCH } from '../../scene/homeLoops/arched'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * A person's own choice of which trip of a loop stands as its arch in the 3D view, as this browser keeps it: one
 * object under one key. It is theirs and not the drawing's: nothing of it is saved in a drawing, so a picture
 * that the server makes has the arch as the way out.
 */

const KEY = browserKey('loopArch')

/** The two trips as Settings offers them, side by side, and each as a closed line says it, where the part's heading does not stand before it. */
export const LOOP_ARCH_TRIPS: Array<{ value: LoopTrip; label: string; onLine: string }> = [
  { value: 'wayOut', label: 'The way out', onLine: 'Arch on the way out' },
  { value: 'wayBack', label: 'The way back', onLine: 'Arch on the way back' },
]

/** Who draws by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** What this browser keeps: one of the two trips, or what the app opens with. */
function kept(): LoopTrip {
  const trip = savedFields(KEY)?.trip
  return LOOP_ARCH_TRIPS.find((choice) => choice.value === trip)?.value ?? USUAL_ARCH
}

// The browser's memory is read once, as the page loads: the stage has this person's answer before its first frame.
standAsArch(kept())

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onLoopArchChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The trip that stands as the arch, for a component that draws by it: drawn again when the choice changes. */
export function useLoopArch(): LoopTrip {
  return useSyncExternalStore(onLoopArchChange, archedTrip)
}

/** Whoever draws by the choice hears that it changed. */
function tell(): void {
  for (const reader of [...readers]) reader()
}

// A second window of this browser follows a choice made in the first: the browser tells every other window which
// key changed (none when all it kept was cleared), never the window that wrote. What is kept is read anew.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (declaredKey(key) !== KEY && key !== null) return
    standAsArch(kept())
    tell()
  })
}

/** The choice from now on, at once: kept while it is the way back, nothing kept once it is the way out, and whoever draws by it is told. */
export function chooseLoopArch(trip: LoopTrip): void {
  if (trip === archedTrip()) return
  standAsArch(trip)
  if (trip === USUAL_ARCH) removeItem(KEY)
  else saveJson(KEY, { trip })
  tell()
}

/** Whether the choice is the one the app opens with. */
export function loopArchAtDefault(): boolean {
  return archedTrip() === USUAL_ARCH
}

/** Back to the way out: nothing is kept in this browser any more. */
export function resetLoopArch(): void {
  chooseLoopArch(USUAL_ARCH)
}
