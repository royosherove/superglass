import { useEffect, useSyncExternalStore } from 'react'

/**
 * The strip's rules for the tabs of added views (./addedTabs.css) come with the first added view: a person who
 * adds nothing downloads none of them. Until they are there no added tab is drawn:
 * without them every one would stand with its word, forty in a row, wider than the window.
 */

let there = false
let asked: Promise<boolean> | null = null
const listeners = new Set<() => void>()

function arrived(): boolean {
  there = true
  for (const listener of [...listeners]) listener()
  return true
}

/**
 * Asks for the rules, once in a page, and answers whether they came. They are asked for once only: where the
 * request failed the added tabs stay off the strip (their views open from "More views" and from the palette),
 * and the strip is what it is with the five.
 */
export function addedTabsSheet(): Promise<boolean> {
  asked ??= import('./addedTabs.css').then(arrived, () => false)
  return asked
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const isThere = (): boolean => there

/** Whether the rules are there, for the strip: it asks for them the moment `wanted` is true, and draws again when they come. */
export function useAddedTabsSheet(wanted: boolean): boolean {
  useEffect(() => {
    if (wanted) void addedTabsSheet()
  }, [wanted])
  return useSyncExternalStore(subscribe, isThere, isThere)
}
