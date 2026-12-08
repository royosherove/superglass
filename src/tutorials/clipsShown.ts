import { useSyncExternalStore } from 'react'
import { browserKey, readItem, removeItem, writeItem } from '../store/browserMemory'

/**
 * The person's own switch for the clips of the tutorials, kept in this browser. With nothing kept the clips are
 * shown, so the browser remembers nothing new until the switch is pressed; a practice session keeps this key for
 * real (the tutorials' own family of keys), so what is switched in a tutorial holds after it.
 */
const KEPT = browserKey('tutorial.clips')

/** The switch's name, wherever it is printed: on the switch under the list of tutorials, and in the message that says where it is. */
export const CLIPS_SWITCH = 'Show a clip of each task'

const listeners = new Set<() => void>()

export function clipsShown(): boolean {
  return readItem(KEPT) !== 'off'
}

/** Shows the clips or hides them, here and in every card that is drawn. */
export function showClips(on: boolean): void {
  if (on) removeItem(KEPT)
  else writeItem(KEPT, 'off')
  for (const listener of listeners) listener()
}

function onSwitched(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether the clips are shown, drawn again when the switch is pressed. */
export function useClipsShown(): boolean {
  return useSyncExternalStore(onSwitched, clipsShown, () => true)
}
