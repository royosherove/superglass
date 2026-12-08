import { useSyncExternalStore } from 'react'
import type { ViewContent } from '../../../extend/view/types'

/**
 * The described views that are taken in now: for each, by its id, the name and the content the host draws.
 * Module state with listeners, as the registry of views' parts is (../slots.ts): the host's components read it,
 * and a change of a view (the agent adds a column) lays a new entry in the place of the old one.
 */

export interface AddedEntry {
  id: string
  name: string
  about: string
  content: ViewContent
  /** True while the view is only looked at ("Look first"): it is not added yet, and its card says so. */
  look: boolean
}

const entries = new Map<string, AddedEntry>()
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of [...listeners]) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function entryOf(id: string): AddedEntry | null {
  return entries.get(id) ?? null
}

/** Lays an entry, in the place of the one its id has when there is one. */
export function setEntry(entry: AddedEntry): void {
  entries.set(entry.id, Object.freeze({ ...entry }))
  changed()
}

export function dropEntry(id: string): void {
  if (entries.delete(id)) changed()
}

/** The ids of the views that are taken in, in the order they came. */
export function entryIds(): string[] {
  return [...entries.keys()]
}

/** Tells when an entry comes, changes or goes. Answers what stops it. */
export function onEntriesChanged(listener: () => void): () => void {
  return subscribe(listener)
}

/** The same for a component: it draws again when the entry changes. */
export function useEntry(id: string): AddedEntry | null {
  return useSyncExternalStore(
    subscribe,
    () => entryOf(id),
    () => entryOf(id),
  )
}
