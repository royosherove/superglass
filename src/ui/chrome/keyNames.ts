import { keyWord } from '../../commands/registry'
import type { KeyNames } from './hints'

/** The three held keys that a hint names, by their words on a Mac's keyboard or on any other. */
export function keyNames(isMac: boolean): KeyNames {
  const platform = isMac ? 'mac' : 'other'
  return { mod: keyWord('Mod', platform), alt: keyWord('Alt', platform), shift: keyWord('Shift', platform) }
}
