import { useSyncExternalStore } from 'react'
import { loadOfficialArt } from '../../art'
import { useUI } from '../../store/uiStore'
import { isAwsOnly } from './aws'

/**
 * Whether the door "AWS" of the rail stands open. Kept outside the door, so that the command `insert.aws`
 * (the palette, a hotkey) and the Library's last index row open it as a click on its button does.
 */

let open = false
const listeners = new Set<() => void>()

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function awsDoorOpen(): boolean {
  return open
}

export function setAwsDoorOpen(next: boolean): void {
  if (open === next) return
  open = next
  for (const listener of listeners) listener()
}

/**
 * Opens the door once whatever asked for it is out of the way: the palette that ran the command closes and
 * hands the keyboard back first, and the door then takes it for its search field.
 */
export function openAwsDoor(): void {
  globalThis.setTimeout(() => setAwsDoorOpen(true), 0)
}

/** True while the door is open; re-renders the caller when that changes. */
export function useAwsDoorOpen(): boolean {
  return useSyncExternalStore(subscribe, awsDoorOpen, awsDoorOpen)
}

// Whatever arms the place tool with a service of AWS (the door, the palette, the library's search) asks for the
// pictures that are not in the first download, so that the shape has its sign when it lands. A fetch that fails
// is told by whoever draws the pictures.
useUI.subscribe((state, previous) => {
  if (state.placing === previous.placing || state.tool !== 'place') return
  if (isAwsOnly(state.placing?.concept)) loadOfficialArt().catch(() => undefined)
})

// Presenting hides the rail (the specification's 2.8), and the rail's door with it: one that stood open closes,
// and `insert.aws` cannot run until presenting is over.
useUI.subscribe((state, previous) => {
  if (state.presenting && !previous.presenting) setAwsDoorOpen(false)
})
