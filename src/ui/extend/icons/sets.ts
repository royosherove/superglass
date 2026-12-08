import { useSyncExternalStore } from 'react'
import { shapeThemesVersion, subscribeShapeThemes } from '../../../art/registry'
import type { ShapeTheme } from '../../../art/registry'
import { onKnownChanged } from '../../../extend/known'
import { chooserSets } from './away'

/**
 * The sets a chooser of shape themes lists for a drawing (the rail's select, the diagram's properties), kept
 * current. What is SAID of a set that is away is ./away.ts.
 *
 * `useChooserSets` draws the chooser again on the registry's news and on the shelf's (a set that comes has its
 * row at once, one that goes loses it), with no line of the chooser's own; `useSetsNews` is the same news for a
 * component that lists no sets.
 */

/** Counts up when the shelf's list changes: with the registry's count, another number whenever a chooser's list may differ. */
let shelfVersion = 0

function subscribe(listener: () => void): () => void {
  const stopSets = subscribeShapeThemes(listener)
  const stopShelf = onKnownChanged(() => {
    shelfVersion++
    listener()
  })
  return () => {
    stopSets()
    stopShelf()
  }
}

const version = (): number => shapeThemesVersion() + shelfVersion

/**
 * Draws the component again when a set comes or goes and when the shelf changes: for whatever says something of a
 * set that may be away (./away.ts) and has no list of sets of its own, such as the line of a shape's panel that
 * says where its picture comes from.
 */
export function useSetsNews(): void {
  useSyncExternalStore(subscribe, version, version)
}

/** `chooserSets`, kept current: the component is drawn again when a set comes or goes and when the shelf changes. */
export function useChooserSets(themeId: string): readonly ShapeTheme[] {
  useSetsNews()
  return chooserSets(themeId)
}
