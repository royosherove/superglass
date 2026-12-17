import { commandUnavailable, keysRest } from '../../commands/meta'
import { chordStartsName, getCommand, isEnabled, isHeldBack, isSingleKey, runCommand, shownChord, singleKeysEnabled } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { bridge } from '../bridge'
import { pointerIsOverStage } from '../pointerOver'
import { keepingKeyboard } from './keepKeyboard'
import type { Point } from './menuTarget'

/**
 * How an entry of the stage's context menu is made (contextMenu.ts says what the menu offers): an entry that
 * runs a command of the registry, a submenu, and the chord an entry shows. The menu and the modules that hand
 * it rows of their own (canvasRows.tsx) both read these, so that an entry is made one way wherever it stands.
 */

/** The line between two groups of entries. */
export const SEPARATOR: MenuItem = { type: 'separator' }

/**
 * By now the pointer is on the menu, not the stage. Commands that put things "under the pointer" (paste, above
 * all) should use the spot that was right-clicked.
 */
export function pointAt(at: Point): void {
  bridge.pointer.clientX = at.x
  bridge.pointer.clientY = at.y
  pointerIsOverStage(true)
}

/** True in the AI factory interface. */
export function inFactory(): boolean {
  return useUI.getState().appMode === 'factory'
}

/**
 * The chord an entry shows beside its words: the first of the command with this id, or none.
 *
 * In the AI factory interface it is the first that WORKS with the keys as they are set. While single-character
 * shortcuts are switched off (Help, "Use single-key shortcuts": that silences Shift with one character too) it
 * is the first chord that is not one, and nothing for a command that has only such chords (Shift+Q, Shift+7,
 * R), so that no entry names a key that does nothing then: `isSingleKey` is exported by the registry for
 * whatever lists chords itself, and the strip and the playback bar read it the same way (`workingChord` in
 * src/ui/factory/useShellCommand.ts).
 *
 * In Basic it is the command's first chord whatever that setting is, as that menu has always had it: Basic
 * stays as it is. Making it the same there is this one condition.
 */
export function chordOf(id: string): string | undefined {
  const keys = getCommand(id)?.keys
  // None for keys that rest: they run their command where another leads on them, and no row names them (src/commands/meta.ts).
  if (!keys || keysRest(id)) return undefined
  // Of those, the one a Mac reaches without fn where the command has one (`shownChord`): "Set a breakpoint" reads Alt+P, not F9.
  // And no letter where typing it starts the name of a shape (`chordStartsName`), in either interface of the drawing.
  const run = keys.filter((key) => !chordStartsName(key))
  return shownChord(!inFactory() || singleKeysEnabled() ? run : run.filter((key) => !isSingleKey(key)))
}

/** An entry that runs a registry command. Missing or disabled commands are greyed out rather than hidden. */
export function command(id: string, label: string, at: Point, extra?: Partial<MenuActionItem>): MenuActionItem {
  const cmd = getCommand(id)
  return {
    id,
    label,
    shortcut: chordOf(id),
    disabled: !cmd || !isEnabled(cmd),
    onSelect: () => {
      pointAt(at)
      runCommand(id)
    },
    ...extra,
  }
}

/**
 * The same with no words of its own, for a command the app registers as it starts: the row says the command’s
 * title, which is written in its definition and nowhere else (a command that was renamed:
 * src/commands/oldTitles.ts). Were it missing, the row would name its id.
 */
export function titled(id: string, at: Point): MenuActionItem {
  return command(id, getCommand(id)?.title ?? id, at)
}

/** Whether a command that is a choice or a switch is on, as its own menu would tick it. */
function isOn(cmd: Command): boolean {
  try {
    return cmd.checked?.() === true
  } catch {
    return false
  }
}

/**
 * An entry of the AI factory that is a command of the registry and nothing else: undefined, so that the entry
 * is left out, for a command that is not registered (or is kept out of sight). The words are the command's
 * title unless `label` gives the word of one choice among several ("Call" under "This is"); the chord is its
 * first that works (`chordOf`); the tick is its own `checked` (a `choice` is ticked or not, also when the
 * command does not say); and while it cannot run it is greyed, with its own reason under its words. While the
 * editor takes no editing at all that is the reason, as for every other entry of the menu, and nothing is
 * said. A command that puts the keyboard somewhere ("Edit what it does in a run") has it kept there when the
 * entry was chosen with the mouse (keepKeyboard.ts).
 */
export function ofRegistry(id: string, at: Point, { label, choice = false }: { label?: string; choice?: boolean } = {}): MenuActionItem | undefined {
  const cmd = getCommand(id)
  if (!cmd || cmd.hidden) return undefined
  const enabled = isEnabled(cmd)
  const reason = enabled || isHeldBack(cmd) ? undefined : commandUnavailable(id)
  return {
    id,
    label: label ?? cmd.title,
    shortcut: chordOf(id),
    disabled: !enabled,
    ...(choice || cmd.checked ? { checked: isOn(cmd) } : {}),
    ...(reason ? { description: reason } : {}),
    onSelect: () => {
      pointAt(at)
      keepingKeyboard(() => void runCommand(id))
    },
  }
}

/** The entries of the registry among these, in their order: the ones that are not there are left out. */
export function present(items: ReadonlyArray<MenuActionItem | undefined>): MenuActionItem[] {
  return items.filter((item): item is MenuActionItem => item !== undefined)
}

/** The rows of several lists as the groups of one menu: a line between every two lists that have a row. */
export function grouped(groups: ReadonlyArray<readonly MenuItem[]>): MenuItem[] {
  return groups.filter((rows) => rows.length > 0).flatMap((rows, index) => (index === 0 ? rows : [SEPARATOR, ...rows]))
}

const canBeChosen = (item: MenuItem) => (item.type === undefined || item.type === 'item') && !item.disabled

/** A submenu entry, greyed out when nothing inside it can be chosen. */
export function submenu(id: string, label: string, items: MenuItem[]): MenuActionItem {
  return { id, label, submenu: items, disabled: !items.some(canBeChosen) }
}

/**
 * A submenu of the AI factory's choices. One that cannot be opened, because nothing in it can be chosen, says
 * why itself when its entries all give the same reason: a greyed submenu never shows them.
 */
export function choices(id: string, label: string, items: MenuActionItem[]): MenuActionItem {
  const item = submenu(id, label, items)
  const reasons = new Set(items.map((one) => one.description))
  const [reason] = reasons
  return item.disabled && reasons.size === 1 && reason ? { ...item, description: reason } : item
}
