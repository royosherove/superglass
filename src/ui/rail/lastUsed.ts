import { useSyncExternalStore } from 'react'
import { BASIC_KINDS } from '../../model/defaults'
import { useKeeping } from '../../persistence/status'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'
import { useUI } from '../../store/uiStore'
import { AWS_SECTION, isAwsOnly } from './aws'
import { BASIC_SHAPES, familyOfConcept } from './families'

/**
 * What was last used from each button of the rail: the concept of every factory family, and the basic shape.
 * A button shows that one and a click on it arms it again, because a diagram is mostly built from the same
 * few things. Kept in the browser's storage, so the rail comes back the way it was left.
 */

const STORAGE_KEY = browserKey('railLastUsed')

type Memory = Readonly<Record<string, string>>

function load(): Memory {
  try {
    const saved: unknown = JSON.parse(readItem(STORAGE_KEY) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter((pair): pair is [string, string] => typeof pair[1] === 'string'))
    }
  } catch {
    /* not ours: start afresh */
  }
  return {}
}

/** Where storage is unavailable the memory still lasts until the page is closed. */
function save(memory: Memory): void {
  writeItem(STORAGE_KEY, JSON.stringify(memory))
}

let memory = load()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Slot (a family's name, or `BASIC_SHAPES`) to the id last used from it. The same object until something changes. */
export function lastUsed(): Memory {
  return memory
}

/** Notes that `id` was used from `slot`. */
export function rememberUse(slot: string, id: string): void {
  if (memory[slot] === id) return
  memory = { ...memory, [slot]: id }
  save(memory)
  for (const listener of listeners) listener()
}

/** Forgets everything: every button shows its first entry again. */
export function forgetLastUsed(): void {
  if (Object.keys(memory).length === 0) return
  memory = {}
  save(memory)
  for (const listener of listeners) listener()
}

/** The memory, kept current: re-renders the caller when something else was used. */
export function useLastUsed(): Memory {
  return useSyncExternalStore(subscribe, lastUsed, lastUsed)
}

// Whatever arms the place tool is a use: the rail itself, a flyout, the library, the palette, a hotkey.
useUI.subscribe((state, previous) => {
  if (state.placing === previous.placing || state.tool !== 'place' || !state.placing) return
  const { concept, kind, imageSrc } = state.placing
  if (concept) {
    const family = familyOfConcept(concept)
    if (family) rememberUse(family, concept)
    // A service of AWS is remembered under the door "AWS" and never under a family, however it was armed.
    else if (isAwsOnly(concept)) rememberUse(AWS_SECTION, concept)
  } else if (kind && !imageSrc && BASIC_KINDS.includes(kind)) {
    rememberUse(BASIC_SHAPES, kind)
  }
})

// A practice session begins as in a browser that remembers nothing (src/persistence/practice.ts). This memory was
// read before one could begin, so it is read again as one begins, from what the session answers; nothing is written.
useKeeping.subscribe((keeping, before) => {
  if (keeping.browserCopy !== 'practice' || before.browserCopy === 'practice') return
  memory = load()
  for (const listener of listeners) listener()
})
