import { zoomedOnSheet, zoomOnSheet } from '../../pointer/scrollWords'
import { boxOnSheet, orbitOnSheet, panOnSheet } from '../../pointer/words'
import { isBuiltInView } from '../../store/uiStore'
import type { AnyView, AppMode } from '../../store/uiStore'
import { saidInUse } from '../../ui/chrome/leanPlace'
import { addedViewOfCommand } from '../../ui/factory/viewList'
import { FACTORY_VIEW_INFO, MORE_VIEWS, viewName } from '../../ui/factory/views'
import { gesturesInUse } from '../../ui/settings/choices'
import { scrollInUse } from '../../ui/settings/scrollChoices'
import { matchQuery } from '../fuzzy'
import { commandHint, commandMeta } from '../meta'
import { canonicalChord, chordTokens, COMMAND_GROUPS, keyWord, shownOrder } from '../registry'
import type { Command, CommandGroup } from '../registry'
import { liveChords } from '../singleKeys'
import { twinChords, withTwins } from '../twins'

/**
 * The shortcut cheat sheet, as data. Built from the command registry every time it is shown, so it cannot
 * go stale: a command that gains, loses or changes a shortcut is simply listed differently next time.
 */

export interface SheetRow {
  key: string
  /** What the shortcut does: a command's title, or a family's. */
  title: string
  /**
   * The chords to show as key caps, in `Kbd` syntax. A family (commands that differ only in direction or
   * number) folds into one chord whose last key lists them all: 'Shift+Mod+← → ↑ ↓', 'Alt+1 – 9'.
   */
  chords: string[]
  /**
   * Extra words the filter finds the row by: what the palette knows the command by (its keywords and hint),
   * and for a family the titles and keys of the commands folded into it.
   */
  search: string
  /**
   * The caps of every chord behind the row, as printed and lower-cased, one list per chord ('⇧', ']'): what the
   * filter compares a typed key with. A family keeps the chords of all its members here.
   */
  caps: string[][]
  /**
   * The caption the row stands under inside its section: "In every view" for the eight chords of the grammar.
   * Rows that follow each other under one caption are one block (`sheetBlocks`): the sheet prints the caption
   * once above them and keeps them in one column.
   */
  under?: string
  /**
   * For a key that another row of the sheet has too: when this row's command is the one that answers it, in a
   * few words the sheet prints after the cap ("with nothing selected"). Keyed by the chord as it stands in
   * `chords` (`ANSWERS_WHEN`).
   */
  when?: Readonly<Record<string, string>>
}

export interface SheetSection {
  title: string
  rows: SheetRow[]
  /**
   * True for the sections that stand in a band of their own at the top of the sheet: in the AI factory interface
   * Factory, which ends with the eight chords of the grammar, and the open view's section after it. The band has
   * columns of its own and the other groups follow under it, so that all of it is in view when the sheet opens
   * in a small window (check 30 of docs/design/ai-factory-spec.md is done at 1280 x 720). A filtered sheet has
   * no band (`filterSections`).
   */
  band?: true
}

/** A run of rows as the sheet draws them: under one caption, or under none. */
export interface SheetBlock {
  under?: string
  rows: SheetRow[]
}

/* ------------------------------------------------------------ the grammar of the keys */

/**
 * ONE GRAMMAR FOR THE KEYS (docs/design/ai-factory-spec.md, 2.6): eight chords mean the same in every view of
 * the AI factory interface. The sheet shows them once, as the last rows of the Factory section, in the order of
 * that table.
 */
export const GRAMMAR_CHORDS: readonly string[] = ['Shift+5', 'Shift+6', 'Shift+7', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q']

/**
 * Two of the eight are one shared command in every view. Its row, with its own title, stands among the eight
 * and not where the registry lists the command.
 */
const GRAMMAR_COMMANDS: Readonly<Record<string, string>> = { 'Shift+5': 'factory.present', 'Shift+7': 'scenario.fromHere' }

/**
 * The other six are the views' (`VIEW_CHORDS` in ../defs/factory.ts): each view puts a command of its own on
 * the chord, or none. These rows are no command's: they say what the chord means in every view, in the words of
 * the table's second column, and the open view's section that follows Factory says what it is there.
 */
export const VIEW_CHORD_MEANINGS: Readonly<Record<string, string>> = {
  'Shift+6': 'Add one of what this view makes',
  'Shift+8': 'Previous in this view’s list',
  'Shift+9': 'Next in this view’s list',
  'Shift+Y': 'Go to the next thing that needs a look',
  'Shift+Z': 'Do what is offered here',
  'Shift+Q': 'Edit what is here',
}

/** The caption the eight rows stand under: the heading of that column of the table. */
export const IN_EVERY_VIEW = 'In every view'

/** Words the filter finds the eight rows by, beside their own: what they are, taken together. */
const GRAMMAR_WORDS = 'every view all four five views the same grammar'

/* ------------------------------------------------------------ a key two commands share */

/**
 * WHEN A SHARED KEY ANSWERS. Seven keys stand on two rows each, because two commands share the key and the one
 * that can run answers it: Page Down and Page Up step through a scenario or move a selected shape, Shift+Enter
 * (and F2) renames a shape, a connector's label or the layer, the arrows nudge the selection or pan the view. No chord has two meanings that
 * could both answer at one moment (check 30 of docs/design/ai-factory-spec.md), and
 * each such row says when the key is its own: a few words after the cap, in the words of the command's own
 * condition. A row whose title says it already ("Pan the view (with no shape selected)") has no entry.
 *
 * Keyed by the row and by the chord as the row prints it. The words are printed in the AI factory interface
 * (Basic's sheet stays as it was), and only where the key does stand on another row of the sheet.
 */
export const ANSWERS_WHEN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  // The Page twins of the step keys run only while the person has selected nothing (../defs/factory.ts).
  'run.stepForward': { PageDown: 'with nothing selected' },
  'run.stepBack': { PageUp: 'with nothing selected' },
  // The same keys lift a selected shape off its layer and lower it again (../defs/arrange.ts).
  'arrange.liftDown': { PageDown: 'with a selected shape' },
  'arrange.liftUp': { PageUp: 'with a selected shape' },
  // Shift+Enter renames the one shape or connector that is selected, and with nothing selected the active layer;
  // F2 does the same for the keyboards that have it (../defs/edit.ts, ../defs/layers.ts).
  'edit.text': { 'Shift+Enter': 'with one selected shape or connector', F2: 'with one selected shape or connector' },
  'layer.rename': { 'Shift+Enter': 'with nothing selected', F2: 'with nothing selected' },
  // The arrows nudge the selected shapes; "Pan the view (with no shape selected)" says its own half.
  'family:edit.nudge': { '← → ↑ ↓': 'with a selected shape' },
}

/**
 * THE SAVED VIEWS ON A KEYBOARD THAT KEEPS ITS DIGITS BEHIND SHIFT (docs/design/ai-factory-toc.md, T7.3). A
 * French or a Czech keyboard types a digit with Shift held, so "Alt+5" pressed as this sheet writes it arrives
 * as Alt+Shift with the fifth key of the digit row: the chord of the fifth view of AI factory, once that view is
 * on the strip. Saved view 5 is still reached there, by Alt and the key alone (the registry reads the key's
 * place second); the other eight are reached as written, since no command stands on Alt+Shift with their digits.
 * So on such a keyboard (`SheetPlace.digitsBehindShift`), and only while a command stands on Alt+Shift with a
 * digit, the line for the saved views says so after its cap. Every other keyboard reads the line as it always
 * was.
 */
export const SAVED_VIEWS_ROW = 'family:view.saved'

/** The words after the cap of that line: which saved view is reached another way there, and how. */
export const ALT_AND_THE_KEY = `view 5 on this keyboard: ${keyWord('Alt')} and the key, without Shift`

/**
 * How the sheet names the open view over its commands: the word on the view's tab, from the one table of names
 * (`FACTORY_VIEW_INFO`), never the view's id with a capital.
 */
function viewTitle(view: AnyView): string {
  return isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : viewName(view)
}

/** At most this many alternative chords are shown for one command. */
const MAX_CHORDS = 3

function splitChord(chord: string): { modifiers: string; key: string } {
  const at = chord.lastIndexOf('+')
  // A chord that ends in '+' has no key after it; the registry does not allow that, so `at` splits cleanly.
  return at < 0 ? { modifiers: '', key: chord } : { modifiers: chord.slice(0, at), key: chord.slice(at + 1) }
}

/** How a key is printed on its cap on this platform: '←' for ArrowLeft, 'Esc' for Escape. */
function keyCap(key: string): string {
  const tokens = chordTokens(key)
  return tokens[tokens.length - 1] ?? key
}

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']

/** 'a – z' for a run of consecutive digits or letters, otherwise the caps side by side (arrows always ← → ↑ ↓). */
function joinKeys(members: readonly string[]): string {
  const arrows = members.every((k) => ARROWS.includes(k))
  const keys = arrows ? ARROWS.filter((k) => members.includes(k)) : members
  const consecutive =
    keys.length > 2 &&
    keys.every((k) => k.length === 1) &&
    keys.every((k, i) => i === 0 || k.charCodeAt(0) === keys[i - 1].charCodeAt(0) + 1)
  if (consecutive) return `${keys[0]} – ${keys[keys.length - 1]}`
  return keys.map(keyCap).join(' ')
}

/**
 * The chord(s) that stand for a whole family. When every member uses the same modifiers they fold into one
 * chord; otherwise each member's chord is shown.
 */
export function familyChords(chords: readonly string[]): string[] {
  const parts = chords.map(splitChord)
  const modifiers = parts[0]?.modifiers ?? ''
  if (parts.length < 2 || parts.some((p) => p.modifiers !== modifiers)) return chords.slice(0, MAX_CHORDS)
  const keys = joinKeys(parts.map((p) => p.key))
  return [modifiers ? `${modifiers}+${keys}` : keys]
}

/** Words by which the filter finds chords: the caps as printed plus the names people say. */
function chordWords(chord: string): string {
  const spoken = chord
    .replace(/\bMod\b/g, 'Mod Cmd Command Ctrl Control')
    .replace(/\bAlt\b/g, 'Alt Option')
    .replace(/Arrow/g, 'Arrow ')
  return `${chordTokens(chord).join(' ')} ${spoken.replaceAll('+', ' ')}`
}

/** The caps of a chord as the filter compares them: as printed on this platform, lower-cased. */
function capsOf(chord: string): string[] {
  return chordTokens(chord).map((cap) => cap.toLowerCase())
}

/**
 * The shortcut rows of one group, families folded, in registry order. Only chords that work are listed: while
 * single-key shortcuts are off (`singleKeys` false) a command is shown with the chords it has left, and not at
 * all when it has none.
 */
function groupRows(commands: readonly Command[], singleKeys: boolean, twins: ReadonlyMap<string, string[]>): SheetRow[] {
  const rows: SheetRow[] = []
  const families = new Map<string, { row: SheetRow; chords: string[] }>()
  for (const command of commands) {
    // The chords a Mac reaches without fn lead (`shownOrder`): "Set a breakpoint" lists Alt+P, then F9.
    const keys = shownOrder(liveChords(withTwins(command, twins), singleKeys))
    const primary = keys[0]
    if (!primary) continue
    const meta = commandMeta(command.id)
    const family = meta?.family
    if (!family) {
      const chords = keys.slice(0, MAX_CHORDS)
      rows.push({
        key: command.id,
        // A switch is named for both of its ways on the sheet: "Show layer" also hides it.
        title: meta?.sheetTitle ?? command.title,
        chords,
        search: `${command.title} ${command.keywords ?? ''} ${commandHint(command.id) ?? ''}`,
        caps: keys.map(capsOf),
      })
      continue
    }
    const known = families.get(family.id)
    if (known) {
      known.chords.push(primary)
      known.row.chords = familyChords(known.chords)
      // Folding hides the members' own keys ("ArrowLeft" becomes "←"), so keep their names for the filter.
      known.row.search += ` ${command.title} ${chordWords(primary)}`
      known.row.caps.push(capsOf(primary))
      continue
    }
    const row: SheetRow = {
      key: `family:${family.id}`,
      title: family.title,
      chords: [primary],
      search: `${command.title} ${chordWords(primary)} ${command.keywords ?? ''}`,
      caps: [capsOf(primary)],
    }
    families.set(family.id, { row, chords: [primary] })
    rows.push(row)
  }
  return rows
}

/** Where the sheet is being read: the interface in use and the AI factory view that is open. */
export interface SheetPlace {
  appMode: AppMode
  factoryView: AnyView
  /**
   * True once a key press has shown that this keyboard types its digits with Shift held (../digitRow.ts): the
   * line for the saved views then says how they are reached there (`SAVED_VIEWS_ROW`). Absent: not known, which
   * reads as a keyboard that has its digits without Shift.
   */
  digitsBehindShift?: boolean
}

/**
 * True for a command whose keys do what the sheet would say, in that place. A command that belongs to the other
 * interface is left out (P plays the data flow in Basic and the scenario in AI factory: the sheet names the one
 * that P runs), and so is a command of an AI factory view that is not the open one.
 */
function worksIn(command: Command, place: SheetPlace): boolean {
  const meta = commandMeta(command.id)
  if (meta?.only && meta.only !== place.appMode) return false
  return !meta?.view || meta.view === place.factoryView
}

/** The groups in the order of the sheet: as the menus have them, the Factory group first in the AI factory interface. */
function sheetGroups(place: SheetPlace | undefined): CommandGroup[] {
  if (place?.appMode !== 'factory') return COMMAND_GROUPS
  return ['Factory', ...COMMAND_GROUPS.filter((group) => group !== 'Factory')]
}

/**
 * The eight rows of the grammar (2.6), in the table's order, under their caption. A chord that does nothing
 * right now has no row, as everywhere on the sheet: all eight are single characters with Shift, so the rows
 * are there while single-key shortcuts are on.
 * @param shared the commands of the Factory group that are no view's own, as they are listed here
 */
function grammarRows(shared: readonly Command[], singleKeys: boolean, twins: ReadonlyMap<string, string[]>): SheetRow[] {
  const rows: SheetRow[] = []
  for (const chord of GRAMMAR_CHORDS) {
    const id = GRAMMAR_COMMANDS[chord]
    if (id !== undefined) {
      rows.push(...groupRows(shared.filter((command) => command.id === id), singleKeys, twins))
      continue
    }
    const meaning = VIEW_CHORD_MEANINGS[chord]
    if (meaning === undefined || liveChords([chord], singleKeys).length === 0) continue
    rows.push({ key: `grammar:${chord}`, title: meaning, chords: [chord], search: '', caps: [capsOf(chord)] })
  }
  return rows.map((row) => ({ ...row, search: `${row.search} ${GRAMMAR_WORDS}`, under: IN_EVERY_VIEW }))
}

/**
 * The Factory group as the AI factory interface reads it: the shared commands, then the grammar of the keys
 * once, and directly after it a section of the open view's own commands under the view's name, in the view's
 * order. A view with no command on a chord has no section. (The other views' commands are not listed:
 * `worksIn` has left them out.) While the grammar is on the sheet the sections made here are its band
 * (`SheetSection.band`): what a person opens the sheet for in a view, in view at once.
 */
function factorySections(members: readonly Command[], singleKeys: boolean, twins: ReadonlyMap<string, string[]>, view: AnyView): SheetSection[] {
  const own = members.filter((command) => commandMeta(command.id)?.view !== undefined)
  const shared = members.filter((command) => commandMeta(command.id)?.view === undefined)
  const moved = new Set(Object.values(GRAMMAR_COMMANDS))
  const grammar = grammarRows(shared, singleKeys, twins)
  const sections: SheetSection[] = [
    { title: 'Factory', rows: [...groupRows(shared.filter((command) => !moved.has(command.id)), singleKeys, twins), ...grammar] },
    { title: viewTitle(view), rows: groupRows(own, singleKeys, twins) },
  ]
  const listed = sections.filter((section) => section.rows.length > 0)
  return grammar.length > 0 ? listed.map((section): SheetSection => ({ ...section, band: true })) : listed
}

/**
 * The views a person added, each by the command that opens it, in a section of their own under the Factory
 * menu's words for them. None has a key (its tab, the Factory menu and the palette open it), so a row has no
 * cap: the sheet names every view all the same. After the band, so that the band is what it is whatever is added.
 */
function addedViewSections(members: readonly Command[]): SheetSection[] {
  const rows = members
    .filter((command) => addedViewOfCommand(command.id) !== undefined)
    .map((command): SheetRow => ({ key: command.id, title: command.title, chords: [], search: `${command.keywords ?? ''} ${commandHint(command.id) ?? ''}`, caps: [] }))
  return rows.length > 0 ? [{ title: MORE_VIEWS, rows }] : []
}

/**
 * The sections with `when` filled in: a row that `ANSWERS_WHEN` has words for carries them for each chord it
 * prints that stands behind another row of the sheet as well. The filter finds such a row by those words.
 */
function withAnswers(sections: SheetSection[]): SheetSection[] {
  const rows = sections.flatMap((section) => section.rows)
  const behind = (row: SheetRow): string[] => row.caps.map((caps) => caps.join(' '))
  const said = new Map<SheetRow, Record<string, string>>()
  for (const row of rows) {
    const entry = ANSWERS_WHEN[row.key]
    if (!entry) continue
    for (const chord of row.chords) {
      const words = entry[chord]
      if (words === undefined) continue
      // A family prints one chord for the keys of all its members.
      const keys = row.key.startsWith('family:') ? behind(row) : [capsOf(chord).join(' ')]
      const shared = rows.some((other) => other !== row && behind(other).some((caps) => keys.includes(caps)))
      if (shared) said.set(row, { ...said.get(row), [chord]: words })
    }
  }
  if (said.size === 0) return sections
  return sections.map((section) => ({
    ...section,
    rows: section.rows.map((row) => {
      const when = said.get(row)
      return when ? { ...row, when, search: `${row.search} ${Object.values(when).join(' ')}` } : row
    }),
  }))
}

/** True for a chord of Alt and Shift with a key of the digit row: what "Alt+5" is on a keyboard that types 5 with Shift. */
function isAltShiftDigit(chord: string): boolean {
  return /^Alt\+Shift\+\d$/.test(canonicalChord(chord))
}

/**
 * The sections with the line for the saved views saying "Alt and the key" (`SAVED_VIEWS_ROW`): only while a
 * command that is listed anywhere stands on Alt+Shift with a digit, and its chord works. Otherwise the sections
 * as they are.
 */
function withSavedViewsOnShift(sections: SheetSection[], commands: readonly Command[], singleKeys: boolean): SheetSection[] {
  const taken = commands.some((command) => !command.hidden && liveChords(command.keys, singleKeys).some(isAltShiftDigit))
  if (!taken) return sections
  return sections.map((section) => ({
    ...section,
    rows: section.rows.map((row) => {
      if (row.key !== SAVED_VIEWS_ROW || row.chords.length === 0) return row
      return { ...row, when: { ...row.when, [row.chords[0]]: ALT_AND_THE_KEY }, search: `${row.search} ${ALT_AND_THE_KEY} digits behind shift french czech azerty` }
    }),
  }))
}

/**
 * Every command that has a shortcut, grouped the way the menus are, hidden commands left out (the key of a
 * hidden twin is listed with the command it is a twin of). The views a person added follow the Factory group,
 * each with no key (`addedViewSections`).
 * @param singleKeys false while single-key shortcuts are switched off: the sheet then leaves those chords out,
 *   since pressing them does nothing
 * @param place where the sheet is read. The sheet then lists what the keys do there. In AI factory it leads
 *   with the Factory group, which ends with the eight chords that mean the same in every view (2.6), then has
 *   the open view's own commands under the view's name (the two are the sheet's band), leaves Basic's data flow
 *   out, and says of a key that stands on two rows when each row answers it (`ANSWERS_WHEN`). In Basic it
 *   leaves out what runs only in AI factory, the grammar with it, and has no band. Absent: every command, in
 *   the order of the menus. On a keyboard that keeps its digits behind Shift (`digitsBehindShift`) the line for
 *   the saved views says how they are reached there, in either interface (`SAVED_VIEWS_ROW`).
 */
export function shortcutSections(commands: readonly Command[], singleKeys = true, place?: SheetPlace): SheetSection[] {
  const twins = twinChords(commands)
  const listed = commands.filter((c) => !c.hidden && (!place || worksIn(c, place)))
  const sections: SheetSection[] = []
  for (const group of sheetGroups(place)) {
    const members = listed.filter((c) => c.group === group)
    if (group === 'Factory' && place?.appMode === 'factory') sections.push(...factorySections(members, singleKeys, twins, place.factoryView))
    else {
      const rows = groupRows(members, singleKeys, twins)
      if (rows.length > 0) sections.push({ title: group, rows })
    }
    if (group === 'Factory') sections.push(...addedViewSections(members))
  }
  const answered = place?.appMode === 'factory' ? withAnswers(sections) : sections
  return place?.digitsBehindShift ? withSavedViewsOnShift(answered, commands, singleKeys) : answered
}

/** A section's rows as the sheet draws them: each run of rows that stand under one caption is a block. */
export function sheetBlocks(rows: readonly SheetRow[]): SheetBlock[] {
  const blocks: SheetBlock[] = []
  for (const row of rows) {
    const last = blocks.at(-1)
    if (last && last.under === row.under) last.rows.push(row)
    else blocks.push(row.under === undefined ? { rows: [row] } : { under: row.under, rows: [row] })
  }
  return blocks
}

export interface PointerRow {
  /** What the hand does. */
  input: string
  /** What happens. */
  result: string
  /** Extra words the filter finds the row by: other names for the keys and the things involved. */
  search?: string
}

/** The key to hold for "Mod" as people say it on this platform: Cmd on a Mac, Ctrl elsewhere. */
const MOD_KEY = keyWord('Mod')
const MOD_WORDS = 'Cmd Command Ctrl Control Mod'
/** The key that a chord spells Alt, as this keyboard names it, and both its names for the filter. */
const ALT_KEY = keyWord('Alt')
const ALT_WORDS = 'Alt Option'

/** The pointer map (ARCHITECTURE.md section 4.4): what the mouse, trackpad or a finger does on the stage. */
export const POINTER_MAP: PointerRow[] = [
  { input: 'Click a shape or connector', result: 'Selects it. Shift-click adds it to the selection or takes it out.' },
  {
    input: 'Drag a shape',
    result: `Moves it with the rest of the selection, snapping to the grid and to other shapes. ${ALT_KEY}-drag duplicates, Shift keeps to one axis. A zone carries the shapes inside it.`,
    search: ALT_WORDS,
  },
  {
    // The carry (scene/layerCarry): the two commands that do the same from the keyboard have rows of their own.
    input: 'Shift + drag a shape up or down, in the 3D view',
    result: 'Moves it to the layer above or below. Past the top or the bottom layer a new layer is made when you let go.',
    search: 'another between storey level carry send raise',
  },
  // Read when the row is drawn, not when this module loads: the sheet follows a choice made in Settings with no reload. So too the pan's row and the orbit's below.
  { get input() { return boxOnSheet(gesturesInUse(), MOD_KEY) }, result: 'Selects everything the box touches. Shift adds to the selection.' },
  // Read when the row is drawn: in the simple UI, where Enter opens a name in place, the double press opens that of a connector alone (the simple UI's words say it).
  { input: 'Double-click a shape or connector', get result() { return saidInUse('Opens its options.') } },
  { input: 'Double-click empty space', result: 'Drops a rounded box there, ready to type in.' },
  {
    input: `${MOD_KEY} + double-click a shape`,
    result: 'Opens the diagram inside it, starting an empty one the first time. Esc goes back to the diagram above.',
    search: `${MOD_WORDS} explode collapse enter leave sub-diagram`,
  },
  {
    input: 'Hover a shape, then drag one of its dots',
    result: 'Connects it to the shape you drop on. Dropped on empty space, opens the list of shapes to choose one.',
  },
  {
    input: `${MOD_KEY} + drag one of a shape’s dots`,
    result: 'Makes a loop from the first shape out to the shape you drop on and back. Dropped on empty space, adds a shape like the first there with the loop to it.',
    search: `${MOD_WORDS} loop out back round`,
  },
  { input: 'Connector tool', result: 'Drag from one shape to another, or click one and then the other.' },
  // A connector in hand, with no tool to pick first (the gestures are the scene's, src/scene/handles).
  { input: 'Drag a connector’s line', result: 'Bends it there. A right-angled connector’s leg slides.', search: "connector's bend point waypoint corner elbow route" },
  { input: 'Drag the end of a connector', result: 'Moves it to another shape, or along the side it is on.', search: 'reconnect reattach attach arrow' },
  { input: 'Double-click a bend point', result: 'Removes it. So does Delete while it is in hand.', search: 'waypoint corner dot remove Backspace' },
  // Inside a shape, the outer shape's connectors stand at the rim (src/scene/inside).
  { input: 'Inside a shape, drag a plate at the rim', result: 'Says which shape its connector goes in at, or comes out of. A click on the plate opens the list.', search: 'way in out entry exit rim arrow' },
  { input: 'Click or press Enter with a shape armed', result: 'Drops it on the active layer. Shift keeps it armed for another.' },
  {
    input: 'Drag a handle of the selected shape',
    result:
      'Corners and sides resize it, the round knob at its corner rotates it, and in 3D the handle with the two arrowheads makes it taller or shorter and the upright arrow lifts it off its layer.',
    search: 'height tall high short low grow shrink lift raise',
  },
  // What a scroll does is the person's choice (src/pointer/scroll.ts): the row says how the view zooms under it.
  { get input() { return zoomOnSheet(scrollInUse(), MOD_KEY) }, get result() { return zoomedOnSheet(scrollInUse()) }, search: 'scroll wheel two fingers magic mouse' },
  // The mouse's side buttons are the pair's (src/ui/visited/mouseButtons.ts): left to the browser they leave the app.
  { input: 'The mouse’s back button', result: 'Goes back to the place you visited before this one, and stays in the app.', search: 'side thumb button previous history visited return' },
  { input: 'The mouse’s forward button', result: 'Goes forward again to the place you went back from.', search: 'side thumb button next history visited' },
  {
    input: 'Zoom in from above, in the 3D view',
    result:
      'Dives down through the layers: each fades to a ghost as you pass it. With “Reveal lower layers as you zoom in” switched on in the layers panel, a layer only appears once you reach it.',
    search: 'dive fade ghost reveal appear fog of war hidden wheel scroll pinch',
  },
  { get input() { return panOnSheet(gesturesInUse(), MOD_KEY) }, result: 'Pans the view.' },
  { input: 'Shift + scroll', result: 'Pans the view; a mouse wheel pans sideways.' },
  // The owner's word for it is "rotate" (Settings says "Rotate the 3D view"); the sheet keeps the app's "orbit" and is found by both.
  { get input() { return orbitOnSheet(gesturesInUse(), MOD_KEY, ALT_KEY) }, result: 'Orbits the 3D view. Pans the 2D view.', search: `${ALT_WORDS} rotate turn spin tilt around` },
  { input: 'Right-click', result: 'Opens a menu for what is under the pointer.' },
  // In front of a room the pointer points (src/commands/presentPointer.ts) and the right button is the clicker's.
  {
    input: 'Right-click, while presenting',
    result: 'Goes to the next slide. The menu comes back when presenting ends.',
    search: 'right click present presentation slideshow next step view clicker advance',
  },
  {
    input: 'Click or drag, while presenting',
    result: 'Changes nothing in the drawing.',
    search: 'left click present presentation slideshow slide select move safe audience',
  },
  // A clicker's key, and every slide program's: src/commands/present.ts binds it.
  {
    input: 'Space, while presenting',
    result: 'Goes to the next slide, as the right arrow and Enter do. On a button that has the keyboard, it presses the button.',
    search: 'spacebar space bar key present presentation slideshow next step view clicker advance',
  },
  { input: 'Drop or paste an image', result: 'Adds it as an image shape.' },
  {
    input: 'Drop or paste an SVG picture',
    result: `Makes a shape of the picture, which stands up as a layered relief in 3D. Hold ${ALT_KEY} as you drop it to keep it a flat picture.`,
    search: `${ALT_WORDS} artwork vector icon logo file token`,
  },
  {
    input: `${MOD_KEY} + click a layer in the layers panel`,
    result: 'Ticks it, or unticks it. Shift-click ticks every layer from the one ticked last to this one. The ticked layers can be focused on, hidden, locked or merged.',
    search: `${MOD_WORDS} tick check checkbox box mark select several multiple many range merge show only hide lock`,
  },
  {
    input: 'Click the name tab of a layer on the stage',
    result: 'Makes it the active layer. A tab on a layer underneath works too, as long as no shape is in front of it.',
    search: 'select switch activate label 3D below through',
  },
  {
    // The cut (scene/stage/sheets/layerCut.ts): held with the mouse, kept by letting go on the pin.
    input: 'Press and hold a layer’s name tab, or its row in the layers panel',
    result: 'Shows only that layer and the layers beneath it for as long as it is held. Let go on the pin to keep it; Esc shows every layer again.',
    search: 'cut peek beneath below under pin hold long press',
  },
]

function matches(query: string, title: string, extra: string): boolean {
  const match = matchQuery(query, [
    { text: title, weight: 1 },
    { text: extra, weight: 0.6, wordStartsOnly: true },
  ])
  return !!match && !match.loose
}

/**
 * How few keys a row needs for the key that was typed, or 0 when none of its chords has that key: "l" is 1 for
 * L, 2 for Shift+L. A cap is compared as printed, whole and without regard to case, so "]", "⌘" and "f2" find
 * their keys, which no search by letters does (punctuation does not start a word).
 */
function keysNeeded(row: SheetRow, cap: string): number {
  let fewest = 0
  for (const caps of row.caps) {
    if (caps.includes(cap) && (fewest === 0 || caps.length < fewest)) fewest = caps.length
  }
  return fewest
}

/**
 * The rows that match what was typed in the filter field; sections with no match are dropped.
 *
 * When what was typed is a key (one cap, as printed: "]", "L", "⇧"), the shortcuts on that key lead the sheet in
 * a section of their own, the plainest chord first, ahead of the rows that merely have a word starting with it.
 *
 * What is found is one run of sections with no band: only the whole sheet, with nothing typed, keeps its band.
 */
export function filterSections(sections: readonly SheetSection[], query: string): SheetSection[] {
  const typed = query.trim()
  if (typed === '') return [...sections]
  const cap = typed.toLowerCase()
  const onKey = sections
    .flatMap((section) => section.rows)
    .map((row, index) => ({ row, index, keys: keysNeeded(row, cap) }))
    .filter((found) => found.keys > 0)
    .sort((a, b) => a.keys - b.keys || a.index - b.index)
    .map((found) => found.row)
  const listed = new Set(onKey)
  const named = sections
    .map((section) => ({
      title: section.title,
      rows: section.rows.filter(
        (row) => !listed.has(row) && matches(query, row.title, `${row.search} ${section.title} ${row.chords.map(chordWords).join(' ')}`),
      ),
    }))
    .filter((section) => section.rows.length > 0)
  if (onKey.length === 0) return named
  return [{ title: `The ${typed[0].toUpperCase()}${typed.slice(1)} key`, rows: onKey }, ...named]
}

export function filterPointerMap(rows: readonly PointerRow[], query: string): PointerRow[] {
  if (query.trim() === '') return [...rows]
  return rows.filter((row) => matches(query, row.input, `${row.result} ${row.search ?? ''} mouse pointer trackpad`))
}
