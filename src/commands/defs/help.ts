import { useUI } from '../../store/uiStore'
import type { DialogId } from '../../store/uiStore'
import { keyHint, toast } from '../context'
import type { CommandDef } from '../meta'
import { listOpened } from '../palette/openedFor'
import { chordThatRuns, letterDoes, setSingleKeysEnabled, singleKeysEnabled } from '../registry'
import type { LetterDoes } from '../../ui/chrome/leanPlace'
import { BY_NAME_DIALOG } from '../../ui/connectTo/words'
import { extendGuideCommands } from '../../ui/extendGuide/guideCommand'
import { tutorialCommands } from '../../ui/tutorials/commands'

/** The command that opens the list of every command ("Find a command"): what names it in a sentence reads its title and its key from it. */
export const FIND_A_COMMAND = 'help.palette'

/** Opens a dialog, or closes it when it is the one that is open. */
function toggleDialog(dialog: DialogId): void {
  const ui = useUI.getState()
  ui.openDialog(ui.dialog === dialog ? null : dialog)
}

/** The key the app teaches for adding a shape by its name: of the two keys of the list, the one that means a shape. */
const ADDS_A_SHAPE = '/'

/** Opens the list of commands, or closes it, and says what it was opened for: by "/" to add a shape by its name, by any other door for anything. */
function toggleList(): void {
  listOpened({ toAddAShape: chordThatRuns() === ADDS_A_SHAPE })
  toggleDialog('palette')
}

/**
 * True when nothing else is in the way: no dialog is open, or only the one being toggled. The palette does
 * not count as in the way: a command chosen there runs once the palette has closed itself. Nor does the cheat
 * sheet for the palette: the sheet itself points at the palette's keys ("every command is in the list of commands"),
 * so those keys go from the one to the other.
 */
function free(dialog: DialogId): boolean {
  const open = useUI.getState().dialog
  return open === null || open === dialog || open === 'palette' || (dialog === 'palette' && open === 'shortcuts')
}

/**
 * Switches the shortcuts that are a single character (V, R, 3, /, ?) off or back on (finding a11y-17, WCAG
 * 2.1.4): someone who dictates, or whose hand rests on the keyboard, otherwise runs commands by accident. The
 * registry remembers the choice in this browser. It says what still works and, above all, how to get back: with
 * the keys off "/" no longer opens the palette, so the way back is named with the chord that does.
 */
function toggleSingleKeys(): void {
  const on = !singleKeysEnabled()
  setSingleKeysEnabled(on)
  toast(
    on
      ? `Single-key shortcuts are on again. Keyboard shortcuts${keyHint('help.shortcuts')} lists them.`
      : `Single-key shortcuts are off: a letter, digit or symbol on its own no longer runs a command. To turn them back on, find “Use single-key shortcuts” in the list of commands${keyHint(FIND_A_COMMAND)}.`,
  )
}

/** What a typed letter opens where it is no shortcut, as a sentence names it: the list that adds a shape, or the dialog that goes to one. */
const A_LETTER_OPENS: Partial<Record<LetterDoes, string>> = { name: 'the list of shapes', find: `“${BY_NAME_DIALOG}”` }

/** The sentence of what a letter opens now, for the second line of the switch of single keys and for the sheet of keys; none where a letter runs its shortcut or does nothing. */
export function letterOpensSays(): string | undefined {
  const opens = A_LETTER_OPENS[letterDoes()]
  return opens && `A letter opens ${opens}.`
}

export function helpCommands(): CommandDef[] {
  return [
    {
      id: FIND_A_COMMAND,
      title: 'Find a command',
      group: 'Help',
      keys: ['Mod+K', ADDS_A_SHAPE],
      keywords: 'palette search run action quick launcher anything',
      // Allowed in dialogs so the same keys close it again.
      allowInDialogs: true,
      run: toggleList,
      enabled: () => free('palette'),
      meta: { hint: 'Every action in the app, by name' },
    },
    {
      // The same command for ⌘K pressed while typing in a field. It is separate because `allowInInputs`
      // applies to all of a command's keys, and "/" must stay a character you can type.
      id: 'help.palette.fromField',
      title: 'Find a command',
      group: 'Help',
      keys: ['Mod+K'],
      hidden: true,
      allowInInputs: true,
      allowInDialogs: true,
      run: toggleList,
      enabled: () => free('palette'),
    },
    {
      id: 'help.shortcuts',
      title: 'Keyboard shortcuts',
      group: 'Help',
      keys: ['Shift+/'],
      keywords: 'cheat sheet keys hotkeys bindings help mouse reference',
      allowInDialogs: true,
      run: () => toggleDialog('shortcuts'),
      enabled: () => free('shortcuts'),
      meta: { hint: 'Every shortcut on one sheet, and what the mouse does' },
    },
    {
      // No chord of its own: it is set once, and the palette's Mod+K reaches it whichever way it is set.
      id: 'help.singleKeys',
      title: 'Use single-key shortcuts',
      group: 'Help',
      keywords:
        'letter letters digit character one key hotkeys keyboard turn off disable enable switch accessibility dictation voice speech control accident stray typing wcag',
      run: toggleSingleKeys,
      checked: singleKeysEnabled,
      meta: {
        hint: () =>
          singleKeysEnabled()
            ? `On. ${[letterOpensSays(), 'Turn off if you dictate or keys get pressed by accident'].filter(Boolean).join(' ')}`
            : 'Off: only chords and named keys run commands',
      },
    },
    ...tutorialCommands(),
    ...extendGuideCommands(),
  ]
}
