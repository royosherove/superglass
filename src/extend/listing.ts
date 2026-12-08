import type { ExtensionBy } from './format'
import { known } from './known'
import { isTaken, troubleOf } from './taking'

/** One row of what the app knows of extensions, as a script, the dialog and the card read it. */
export interface Listed {
  id: string
  kind: string | null
  name: string
  about: string
  by: ExtensionBy | null
  made: string
  changed: string
  accepted: boolean
  on: boolean
  /** Taken in: part of the running app now. */
  shown: boolean
  canPutBack: boolean
  /** Something that a put back replaced is kept ahead: "Newer" brings it back. */
  canPutNewer: boolean
  /** A file that did not pass the door, or a member whose part of the app failed ("could not be shown: ..."). */
  fault?: string
}

/** Everything the app knows of, offered, added, off or faulty, in the shelf's order. */
export function list(): Listed[] {
  return known().map((entry) => {
    const e = entry.extension
    const fault = entry.fault ?? troubleOf(entry.id)
    return {
      id: entry.id,
      kind: e?.kind ?? null,
      name: e?.name ?? entry.id,
      about: e?.about ?? '',
      by: e?.by ?? null,
      made: e?.made ?? '',
      changed: e?.changed ?? '',
      accepted: e?.accepted ?? false,
      on: e?.on ?? false,
      shown: isTaken(entry.id),
      canPutBack: entry.canPutBack === true,
      canPutNewer: entry.canPutNewer === true,
      ...(fault ? { fault } : {}),
    }
  })
}
