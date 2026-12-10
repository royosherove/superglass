import { useSyncExternalStore } from 'react'
import { useKeeping } from '../persistence/status'
import { browserKey, savedChoice, saveText } from './browserMemory'

/**
 * How the Library groups its shapes: by the pack each ships in, or by its category. It is a person's own choice
 * and not the drawing's: this browser keeps it under one key, and a browser that keeps nothing there, or a word
 * that is neither, groups by pack.
 */

const KEY = browserKey('shapeGrouping')
const GROUPINGS = ['pack', 'category'] as const
export type ShapeGrouping = (typeof GROUPINGS)[number]

const kept = (): ShapeGrouping => savedChoice(KEY, GROUPINGS, 'pack')

let inUse = kept()
/** Who draws by the choice: told whenever it changes. */
const readers = new Set<() => void>()

function onChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

function putInUse(grouping: ShapeGrouping): void {
  if (grouping === inUse) return
  inUse = grouping
  for (const reader of [...readers]) reader()
}

export function shapeGrouping(): ShapeGrouping {
  return inUse
}

/** `shapeGrouping` for a component: drawn again when the choice changes. */
export function useShapeGrouping(): ShapeGrouping {
  return useSyncExternalStore(onChange, shapeGrouping)
}

/** A person's choice: kept in this browser, then in use. */
export function chooseShapeGrouping(grouping: ShapeGrouping): void {
  saveText(KEY, grouping)
  putInUse(grouping)
}

// A practice session begins as in a browser that remembers nothing (src/persistence/practice.ts). The choice was
// read before one could begin, so it is read again as one begins, from what the session answers; nothing is written.
useKeeping.subscribe((keeping, before) => {
  if (keeping.browserCopy !== 'practice' || before.browserCopy === 'practice') return
  putInUse(kept())
})
