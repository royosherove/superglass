import { useSyncExternalStore } from 'react'
import { useKeeping } from '../../persistence/status'
import { browserKey, declaredKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'
import { packGroups } from './packGroups'

/**
 * Which packs of shapes a person wants on the left bar: one object under one key of this browser, true or false
 * for a pack's folder. A pack that the object does not name is on the bar unless it is Flow or Architecture,
 * holds only zones or says in its small file that it stays off (`barPacks` in packGroups.ts), so any other pack
 * that ships later is on the bar the day it lands.
 */

const KEY = browserKey('railPacks')
/** More folders than the packs of shapes can be: an object that large is not a person's ticks. */
const MOST_FOLDERS = 500

export type BarChoices = Readonly<Record<string, boolean>>

/**
 * What this browser keeps for the packs that ship: each of their folders that it says true or false of. A list,
 * an object of more than `MOST_FOLDERS` folders and whatever else stands there are passed over.
 */
function kept(): BarChoices {
  const saved = savedFields(KEY)
  if (saved === null || Array.isArray(saved) || Object.keys(saved).length > MOST_FOLDERS) return {}
  const ships = new Set(packGroups().map((pack) => pack.pack))
  return Object.fromEntries(Object.entries(saved).filter((tick): tick is [string, boolean] => typeof tick[1] === 'boolean' && ships.has(tick[0])))
}

let inUse = kept()
/** Who draws by the ticks: told whenever they change. */
const readers = new Set<() => void>()

function onChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

function putInUse(choices: BarChoices): void {
  inUse = choices
  for (const reader of [...readers]) reader()
}

/** The ticks in use, for a component: drawn again when one changes. The same object until then. */
export function useBarChoices(): BarChoices {
  return useSyncExternalStore(onChange, () => inUse)
}

/** A person's tick, on or off, for each of the packs in `folders`: kept in this browser, then in use. */
export function setOnBar(folders: readonly string[], on: boolean): void {
  const next = { ...inUse, ...Object.fromEntries(folders.map((folder) => [folder, on])) }
  saveJson(KEY, next)
  putInUse(next)
}

/** The left bar as it began: the key is taken away and no tick is in use, as in a browser that never chose. */
export function forgetBarChoices(): void {
  removeItem(KEY)
  putInUse({})
}

// A practice session begins as in a browser that remembers nothing (src/persistence/practice.ts). The ticks were
// read before one could begin, so they are read again as one begins, from what the session answers; nothing is written.
useKeeping.subscribe((keeping, before) => {
  if (keeping.browserCopy !== 'practice' || before.browserCopy === 'practice') return
  putInUse(kept())
})

// A second tab of this browser follows a tick made in the first: the browser tells every other tab which key
// changed (none when all it kept was cleared), never the tab that wrote. The ticks are read anew.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (declaredKey(key) !== KEY && key !== null) return
    putInUse(kept())
  })
}
