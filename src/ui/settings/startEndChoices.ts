import { useSyncExternalStore } from 'react'
import { DEFAULT_CHOICE, isDefaultChoice, readChoice } from '../../startEnd/flag/choice'
import type { FlagChoice } from '../../startEnd/flag/choice'
import { browserKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * A person's own choice of how the start and end flags look and move (src/startEnd/flag/choice.ts), as this
 * browser keeps it: one object under one key, read field by field. It is theirs and not the drawing's: which
 * shapes are a start or an end is the drawing's, so a drawing opened by someone else shows its starts and ends
 * with their own flags.
 */

const KEY = browserKey('startEnd')

let inUse: FlagChoice | null = null
/** Who draws by the choice: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/** The choice in use: the ONE reader for the stage and Settings. The stage asks at every drawing, so the browser's memory is read once. */
export function flagChoice(): FlagChoice {
  inUse ??= readChoice(savedFields(KEY))
  return inUse
}

/** Tells a reader of the choice whenever it changes; the answer ends the telling. */
export function onFlagChoiceChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The choice in use, for a component that draws by it: drawn again when the choice changes. */
export function useFlagChoice(): FlagChoice {
  return useSyncExternalStore(onFlagChoiceChange, flagChoice)
}

/** The choice from now on: kept while it differs from the defaults, nothing kept once it does not, and whoever draws by it is told. */
function put(choice: FlagChoice): void {
  inUse = choice
  if (isDefaultChoice(choice)) removeItem(KEY)
  else saveJson(KEY, choice)
  for (const reader of [...readers]) reader()
}

/** Makes one choice of the part, at once. */
export function chooseFlag<Field extends keyof FlagChoice>(field: Field, value: FlagChoice[Field]): void {
  if (flagChoice()[field] !== value) put({ ...flagChoice(), [field]: value })
}

/** Back to the defaults: nothing is kept in this browser any more. */
export function resetFlagChoice(): void {
  put(DEFAULT_CHOICE)
}
