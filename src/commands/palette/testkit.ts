import type { Command } from '../registry'
import { ROWS_AT_ONCE } from './layout'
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

/**
 * The typings that leave the row of a command under the fold of the list that “/” opens, each with the place of
 * the row (-1 where it is no row): none where the row stands among the rows the list shows at once for each.
 */
export function underTheFold(commands: readonly Command[], command: string, typings: readonly string[]): string[] {
  return [...new Set(typings)].flatMap((typed) => {
    const at = listed(commands, typed, [], true).findIndex((row) => row.command.id === command)
    return at >= 0 && at < ROWS_AT_ONCE ? [] : [`${command} by "${typed}": ${at}`]
  })
}
