import { useSyncExternalStore } from 'react'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'
import { DEFAULT_WALLS, isDefaultWalls, readWalls, wallsOf } from './zoneWallChoice'
import type { WallChoice } from './zoneWallChoice'

/**
 * A person's own choice of how a zone's walls are drawn (./zoneWallChoice.ts), as this browser keeps it: one
 * object under one key. It is theirs and not the drawing's: nothing of it is saved in a drawing, so a drawing
 * opened by someone else, a file that is exported and a picture the server makes have the usual walls.
 */

const KEY = browserKey('zoneWalls')

let inUse: WallChoice | null = null
/** Who draws by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader for the stage and Settings. The stage asks at every drawing, so the browser's memory is read once. */
export function zoneWalls(): WallChoice {
  inUse ??= readWalls(savedFields(KEY))
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onZoneWallsChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useZoneWalls(): WallChoice {
  return useSyncExternalStore(onZoneWallsChange, zoneWalls)
}

/** How large this person's walls are, as the geometry is told it: what the stage hands to whatever builds, picks or outlines a zone. */
export function zoneWallsInUse(): number {
  return wallsOf(zoneWalls())
}

/** The same, for a component of the stage: drawn again when the choice changes. */
export function useZoneWallsInUse(): number {
  return useSyncExternalStore(onZoneWallsChange, zoneWallsInUse)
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
    inUse = null
    tell()
  })
}

/** The choice from now on: kept while it differs from the defaults, nothing kept once it does not, and whoever draws by it is told. */
function put(choice: WallChoice): void {
  inUse = choice
  if (isDefaultWalls(choice)) removeItem(KEY)
  else saveJson(KEY, choice)
  tell()
}

/** Makes one choice of the part, at once. */
export function chooseZoneWalls<Field extends keyof WallChoice>(field: Field, value: WallChoice[Field]): void {
  if (zoneWalls()[field] !== value) put({ ...zoneWalls(), [field]: value })
}

/** Back to the defaults: nothing is kept in this browser any more. */
export function resetZoneWalls(): void {
  put(DEFAULT_WALLS)
}
