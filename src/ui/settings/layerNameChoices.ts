import { useSyncExternalStore } from 'react'
import { keepLayerNames, nameTabsOnStage } from '../../scene/stage/sheets/nameTabs'
import { SHOWN } from '../../startEnd/flag/choice'
import type { Shown } from '../../startEnd/flag/choice'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'

/**
 * A person's own choice of whether the names of the layers stay on the stage while the sheets are hidden, as this
 * browser keeps it: one object under one key. It is theirs and not the drawing's: nothing of it is saved in a
 * drawing, so a picture that the server makes has the names unless its request says `layerNames: false`.
 */

const KEY = browserKey('layerNames')

/** As the app opens: the names stay. */
const USUAL: Shown = 'always'

/** The choice as a closed line of Settings says it: the part has a switch and no list, so its two values are named here. */
export const LAYER_NAMES_ON_LINE: Readonly<Record<Shown, string>> = { always: 'Layer names shown', never: 'Layer names hidden' }

/** Who draws by the choice: told whenever it changes, by Settings or by a picture whose request leaves the names out. */
const readers = new Set<() => void>()

/** What this browser keeps: the names go with the sheets only where it says so. */
function kept(): Shown {
  const shown = savedFields(KEY)?.shown
  return SHOWN.find((choice) => choice.value === shown)?.value ?? USUAL
}

/** A choice as it comes into use: handed to the stage's own question (src/scene/stage/sheets/nameTabs.ts), which no window need load. */
function toStage(shown: Shown): Shown {
  keepLayerNames(shown === 'always')
  return shown
}

// The browser's memory is read once, as the page loads: the stage's question has this person's answer before its first frame.
let inUse = toStage(kept())

/** The choice in use: the ONE reader for the stage and Settings. */
export function layerNamesShown(): Shown {
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onLayerNamesChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useLayerNamesShown(): Shown {
  return useSyncExternalStore(onLayerNamesChange, layerNamesShown)
}

/** Whether the name tabs of the open drawing's layers are on the stage, for a component of the stage: drawn again when the sheets or the choice turn. */
export function useNameTabsOnStage(): boolean {
  useLayerNamesShown()
  return useDoc((s) => nameTabsOnStage(s.doc))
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
    inUse = toStage(kept())
    tell()
  })
}

/** The choice from now on, at once: kept while the names go with the sheets, nothing kept once they stay, and whoever draws by it is told. */
export function chooseLayerNames(shown: Shown): void {
  if (shown === layerNamesShown()) return
  inUse = toStage(shown)
  if (shown === USUAL) removeItem(KEY)
  else saveJson(KEY, { shown })
  tell()
}

/** Whether the choice is the one the app opens with. */
export function layerNamesAtDefault(): boolean {
  return layerNamesShown() === USUAL
}

/** Back to the names that stay: nothing is kept in this browser any more. */
export function resetLayerNames(): void {
  chooseLayerNames(USUAL)
}
