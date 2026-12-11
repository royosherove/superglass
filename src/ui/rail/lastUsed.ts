import { useSyncExternalStore } from 'react'
import { BASIC_KINDS } from '../../model/defaults'
import { useKeeping } from '../../persistence/status'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'
import { useUI } from '../../store/uiStore'
import { AWS_SECTION, isAwsOnly } from './aws'
import { BASIC_SHAPES, familyOfConcept } from './families'
import type { Family } from './families'
import { packOfConcept } from './packGroups'

/**
 * What was last used from each button of the rail: the concept of every factory family, and the basic shape.
 * A button shows that one and a click on it arms it again, because a diagram is mostly built from the same
 * few things. Kept in the browser's storage, so the rail comes back the way it was left. Beside it, in a memory
 * of its own, the shape last used from each pack: what a button shows where the rail lists by pack.
 */

type Memory = Readonly<Record<string, string>>

function load(key: string): Memory {
  try {
    const saved: unknown = JSON.parse(readItem(key) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter((pair): pair is [string, string] => typeof pair[1] === 'string'))
    }
  } catch {
    /* not ours: start afresh */
  }
  return {}
}

/** One memory under its own key of the browser's storage. Where storage is unavailable it still lasts until the page is closed. */
function memoryUnder(key: string) {
  let memory = load(key)
  const listeners = new Set<() => void>()
  const tell = () => {
    for (const listener of listeners) listener()
  }
  const keep = (next: Memory) => {
    memory = next
    writeItem(key, JSON.stringify(memory))
    tell()
  }
  return {
    /** Slot to the id last used from it. The same object until something changes. */
    read: (): Memory => memory,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    remember(slot: string, id: string): void {
      if (memory[slot] !== id) keep({ ...memory, [slot]: id })
    },
    forget(): void {
      if (Object.keys(memory).length > 0) keep({})
    },
    /** Reads the storage again; nothing is written. */
    readAnew(): void {
      memory = load(key)
      tell()
    },
  }
}

const byFamily = memoryUnder(browserKey('railLastUsed'))
const byPack = memoryUnder(browserKey('railLastUsedByPack'))

/** Slot (a family's name, or `BASIC_SHAPES`) to the id last used from it. The same object until something changes. */
export function lastUsed(): Memory {
  return byFamily.read()
}

/** A pack's name to the id of the shape last used from it. The same object until something changes. */
export function lastUsedByPack(): Memory {
  return byPack.read()
}

/** Notes that `id` was used from `slot`. */
export function rememberUse(slot: string, id: string): void {
  byFamily.remember(slot, id)
}

/** Forgets everything: every button shows its first entry again. */
export function forgetLastUsed(): void {
  byFamily.forget()
  byPack.forget()
}

/** The memory, kept current: re-renders the caller when something else was used. */
export function useLastUsed(): Memory {
  return useSyncExternalStore(byFamily.subscribe, byFamily.read, byFamily.read)
}

/** The memory by pack, kept current. */
export function useLastUsedByPack(): Memory {
  return useSyncExternalStore(byPack.subscribe, byPack.read, byPack.read)
}

/**
 * The shape of `group` that was last used: what the first of `memories` that names one of its shapes says. A
 * memory may name a shape that the group does not hold (the family Harnesses remembers a shape of the pack
 * Kiro): it is passed over.
 */
export function lastUsedOf(group: Family, ...memories: Memory[]): string | undefined {
  return memories.map((memory) => memory[group.group]).find((id) => group.concepts.some((concept) => concept.id === id))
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
    // Under its pack too: a shape of any pack that ships, Flow and Architecture among them.
    const pack = packOfConcept(concept)
    if (pack) byPack.remember(pack, concept)
  } else if (kind && !imageSrc && BASIC_KINDS.includes(kind)) {
    rememberUse(BASIC_SHAPES, kind)
  }
})

// A practice session begins as in a browser that remembers nothing (src/persistence/practice.ts). These memories
// were read before one could begin, so they are read again as one begins, from what the session answers; nothing is written.
useKeeping.subscribe((keeping, before) => {
  if (keeping.browserCopy !== 'practice' || before.browserCopy === 'practice') return
  byFamily.readAnew()
  byPack.readAnew()
})
