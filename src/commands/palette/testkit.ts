import type { Command } from '../registry'
import { paletteRows } from './model'
import type { PaletteItem } from './model'

/** The list of commands as a test asks it: the helpers the tests of this folder share. */

/**
 * The command rows the list gives for what was typed, best first: its headings are left out.
 * @param usedLast ids of the commands that were run from the list before, newest first
 * @param toAddAShape true for the list as “/” opens it, the key that adds a shape by its name (./openedFor.ts)
 */
export function listed(commands: readonly Command[], typed: string, usedLast: readonly string[] = [], toAddAShape = false): PaletteItem[] {
  return paletteRows(commands, typed, usedLast, toAddAShape).filter((row): row is PaletteItem => row.type === 'command')
}
