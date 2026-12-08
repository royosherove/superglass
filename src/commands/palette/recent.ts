import { useKeeping } from '../../persistence/status'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'

/**
 * The commands run most recently from the palette, newest first. Kept in the browser, so "that thing I keep
 * doing" still leads the list after a reload; where storage is not available the list lasts for the visit.
 */

const LIMIT = 8
const KEY = browserKey('palette.recent')

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(readItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string').slice(0, LIMIT) : []
  } catch {
    return []
  }
}

let recent: string[] | null = null

function write(ids: string[]): void {
  recent = ids
  // Where storage is full or switched off, the list in memory still serves this visit.
  writeItem(KEY, JSON.stringify(ids))
}

export function noteRecentCommand(id: string): void {
  write([id, ...recentCommandIds().filter((other) => other !== id)].slice(0, LIMIT))
}

export function recentCommandIds(): readonly string[] {
  recent ??= read()
  return recent
}

/** Forgets the list (used by tests). */
export function clearRecentCommands(): void {
  write([])
}

// A practice session begins as in a browser that remembers nothing (src/persistence/practice.ts). A list that was
// read before one began is read again by whoever asks next, from what the session answers; nothing is written.
useKeeping.subscribe((keeping, before) => {
  if (keeping.browserCopy === 'practice' && before.browserCopy !== 'practice') recent = null
})
