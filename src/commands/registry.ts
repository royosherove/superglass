import { browserKey, readItem, writeItem } from '../store/browserMemory'
import { onTypedLettersChange } from '../store/typedLetters'
import { useUI } from '../store/uiStore'
import { letterDoesHere } from '../ui/chrome/leanPlace'
import type { LetterDoes } from '../ui/chrome/leanPlace'
import { isImeKey, typesText } from '../ui/kit/chord'
import { keysRest } from './meta'
import { heardWhilePresenting } from './presentKeys'
import { installTextSelection, textIsSelected } from './textSelection'

/**
 * The command registry: every action in the app is a named command.
 *
 * One registry drives everything keyboard-related, so nothing can exist without a keyboard path:
 * - global hotkeys (`installHotkeys`)
 * - the command palette (lists `allCommands()`)
 * - the shortcut cheat sheet (grouped by `group`)
 * - shortcut hints in menus and tooltips (`shortcutLabel(id)`)
 *
 * CHORD SYNTAX
 *   Modifiers joined with '+', then one key: 'Mod+Z', 'Shift+Mod+Z', 'Alt+ArrowUp', 'Shift+/', '[', 'Space', 'V'.
 *   - Mod   = ⌘ on macOS, Ctrl elsewhere
 *   - Ctrl  = the literal Control key (rarely needed)
 *   - Keys  = letters A–Z, digits 0–9, punctuation as typed without Shift ( [ ] / , . - = ` ; ' \ ),
 *             or names: Space Enter Escape Backspace Delete Tab ArrowUp ArrowDown ArrowLeft ArrowRight
 *             PageUp PageDown Home End F1…F12
 *   '?' is written 'Shift+/', '+' is written 'Shift+=', '{' is 'Shift+['.
 *
 * KEYBOARD LAYOUTS
 *   Chords are written for a US keyboard, but a key press is read by the character it types wherever the
 *   keyboard has that character: '/' is Shift+7 on a German keyboard, '3' is Shift+" on a French one, and both
 *   run what '/' and '3' run. When the character names no chord the key's position does, so the top row of a
 *   French keyboard still switches views without Shift and Option+L on a Mac is still Alt+L. With a layout that
 *   does not type Latin letters (Hebrew, Cyrillic…) every key goes by its position. See `chordsFromEvent`.
 */

export type CommandGroup =
  | 'File'
  | 'Edit'
  | 'Select'
  | 'Tools'
  | 'Insert'
  | 'Arrange'
  | 'Style'
  | 'Layers'
  | 'View'
  | 'Flow'
  | 'Factory'
  | 'Agent'
  | 'Help'

export const COMMAND_GROUPS: CommandGroup[] = [
  'Tools',
  'Insert',
  'Edit',
  'Select',
  'Arrange',
  'Style',
  'Layers',
  'View',
  'Flow',
  'Factory',
  'Agent',
  'File',
  'Help',
]

export interface Command {
  /** Stable id, namespaced by area: 'edit.undo', 'view.top', 'layer.addAbove'. */
  id: string
  /** Sentence-case name shown in the palette, menus and the cheat sheet: 'Undo', 'Add layer above'. */
  title: string
  group: CommandGroup
  /** Default key chords. The first one is the one shown in menus and tooltips. */
  keys?: string[]
  /**
   * The chords on Windows and Linux, for a command whose chords there are not `keys` pressed with Ctrl for Cmd.
   * The whole list; the first one is shown. On a Mac it is not read.
   */
  keysElsewhere?: string[]
  /** Extra words the palette search should match. */
  keywords?: string
  run: () => void | Promise<void>
  /** When it returns false the command is greyed out and its hotkey does nothing. */
  enabled?: () => boolean
  /** For toggles: whether it is currently on (menus show a check mark). */
  checked?: () => boolean
  /** Keep out of the palette and cheat sheet (rare). */
  hidden?: boolean
  /**
   * Runs while one diagram is swapped for another on the stage: it moves the playhead and edits nothing (the
   * playback commands, which a story that goes into a shape's diagram must not lose). Never during a hold.
   */
  duringSwap?: boolean
  /** Fire again while the key is held (nudging, zooming). */
  repeat?: boolean
  /** Fire even while focus is in a text field. */
  allowInInputs?: boolean
  /** Fire even while a dialog is open. */
  allowInDialogs?: boolean
  /**
   * The chords are shown in menus but NOT handled by the hotkey dispatcher, because the browser's own event
   * runs the command instead (copy / cut / paste go through the native clipboard events).
   */
  passthrough?: boolean
}

/** The two keyboards a command declares its chords for: a Mac's, and every other computer's (Windows, Linux). */
export type Platform = 'mac' | 'other'

const commands = new Map<string, Command>()
/** The chords each registered command declared, by platform (`keysOn`). */
const declaredKeys = new Map<string, Record<Platform, string[]>>()
/** canonical chord → command ids (first registered wins when several are enabled) */
const chordIndex = new Map<string, string[]>()
const listeners = new Set<() => void>()
/** Who holds the input at the moment, by reason (`holdInput`). */
const inputHolds = new Set<string>()
/** How many walks from one diagram to another are under way (`holdForWalk`). */
let walks = 0

export const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')

/** The keyboard in front of the person. */
export const PLATFORM: Platform = IS_MAC ? 'mac' : 'other'

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'] as const

/** Normalises a chord string: canonical modifier order, upper-case single letters. */
export function canonicalChord(chord: string): string {
  // A trailing '+' key ('Mod++') is not supported; write 'Shift+=' instead.
  const parts = chord.split('+').map((p) => p.trim()).filter(Boolean)
  const key = parts.pop() ?? ''
  const mods = new Set(parts.map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase()))
  const ordered = MODIFIER_ORDER.filter((m) => mods.has(m))
  const keyName = key.length === 1 ? key.toUpperCase() : key
  return [...ordered, keyName].join('+')
}

const CODE_TO_KEY: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Slash: '/',
  Comma: ',',
  Period: '.',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Semicolon: ';',
  Quote: "'",
  Backslash: '\\',
  Space: 'Space',
  NumpadAdd: '=',
  NumpadSubtract: '-',
  NumpadEnter: 'Enter',
}

/** Punctuation as chords write it: what the key types without Shift on a US keyboard. */
const PUNCTUATION = new Set(Object.values(CODE_TO_KEY).filter((key) => key.length === 1))

/** What Shift turns those keys into on a US keyboard: a chord writes '?' as 'Shift+/'. */
const SHIFTED: Record<string, string> = {
  '?': '/',
  '+': '=',
  _: '-',
  '{': '[',
  '}': ']',
  '<': ',',
  '>': '.',
  '~': '`',
  ':': ';',
  '"': "'",
  '|': '\\',
}

const BARE_MODIFIERS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Dead', 'Unidentified']

/** The key at this position on a US keyboard, whatever the layout in use types there ('' for a bare modifier). */
function keyAtPosition(e: KeyboardEvent): string {
  const code = e.code
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (/^Numpad\d$/.test(code)) return code.slice(6)
  if (CODE_TO_KEY[code]) return CODE_TO_KEY[code]
  if (BARE_MODIFIERS.includes(e.key)) return ''
  return e.key === ' ' ? 'Space' : e.key
}

interface Modifiers {
  ctrl: boolean
  alt: boolean
  shift: boolean
  mod: boolean
}

function joinChord(mods: Modifiers, key: string): string {
  const parts: string[] = []
  if (mods.ctrl) parts.push('Ctrl')
  if (mods.alt) parts.push('Alt')
  if (mods.shift) parts.push('Shift')
  if (mods.mod) parts.push('Mod')
  parts.push(key.length === 1 ? key.toUpperCase() : key)
  return parts.join('+')
}

const LAYOUT_STORAGE = browserKey('keyboardLayout')

function storedLatinLayout(): boolean {
  return readItem(LAYOUT_STORAGE) !== 'other'
}

/**
 * Whether the keyboard layout in use types Latin letters, learnt from the letter keys as they are pressed.
 * A Hebrew, Cyrillic, Greek or Arabic layout types its own letters, and a few characters of chords on keys of its
 * own choosing ('/' is on the Q key of a Hebrew keyboard): people who switch to one to type a name expect the
 * shortcuts to stay where they are, so with such a layout every key goes by its position.
 *
 * Nothing but a letter can tell (the slash key types '.' on a Hebrew keyboard and on a Turkish one, and the
 * browser does not say which is in use), so the answer is remembered in this browser: a page that is opened or
 * reloaded starts from the layout the last letter was typed with.
 */
let latinLayout = storedLatinLayout()

function setLatinLayout(latin: boolean): void {
  if (latin === latinLayout) return
  latinLayout = latin
  writeItem(LAYOUT_STORAGE, latin ? 'latin' : 'other')
}

/** Whether the browser says that this state of the keyboard is on: 'AltGraph' (AltGr, and Option on a Mac), 'CapsLock'. */
function stateIsOn(e: KeyboardEvent, name: string): boolean {
  return e.getModifierState?.(name) ?? false
}

function noteLayout(e: KeyboardEvent): void {
  // Only a letter key pressed on its own says what the layout types: Option and AltGr change it, and Cmd types
  // Latin on any layout.
  if (e.ctrlKey || e.metaKey || e.altKey || !/^Key[A-Z]$/.test(e.code) || !/^\p{L}$/u.test(e.key)) return
  if (stateIsOn(e, 'AltGraph')) return
  if (!/^\p{Script=Latin}$/u.test(e.key)) setLatinLayout(false)
  // A Hebrew keyboard types Latin capitals with Shift and with Caps Lock: only a small letter typed with neither
  // says that the layout is a Latin one again.
  else if (!e.shiftKey && !stateIsOn(e, 'CapsLock') && e.key !== e.key.toUpperCase()) setLatinLayout(true)
}

/**
 * Every chord a key press can stand for, best first; empty for a bare modifier press.
 *
 * - A key that types a letter A to Z is that letter on every layout (Z and Y swap on a German keyboard, M sits
 *   on the semicolon key of a French one).
 * - A key that types a digit or a punctuation character somewhere other than where a US keyboard has it is read by
 *   that character: the Shift, Option or AltGr that the layout needs to type it is not part of the chord, and a
 *   character that takes Shift on a US keyboard is written with it ('?' is 'Shift+/' however it was typed). On the
 *   digit row the key's position comes second, so the top row of a French keyboard is its digits with Shift and
 *   without.
 * - Anything else goes by position: a key on its US place (so every chord with Shift, Alt or Mod reads as it is
 *   held), one whose character is no chord key at all (Option+Q types 'œ' on a Mac, 'ü' and 'é' are letters of
 *   their own), and every key of a layout that does not type Latin letters.
 *
 * - Off a Mac, on the drawing, a key pressed with AltGr is first Ctrl+Alt with the key at its place, where a command
 *   stands on that chord (`ctrlAltAtPlace`); the readings above follow it.
 *
 * Known limit: Option or Alt held with a key that the layout has moved goes by the key's position, because the
 * event does not say what the key types without them (Option+Q on a French Mac keyboard is the key beside Tab).
 */
export function chordsFromEvent(e: KeyboardEvent): string[] {
  noteLayout(e)
  const asTyped = chordsAsTyped(e)
  const atPlace = ctrlAltAtPlace(e)
  return atPlace ? [atPlace, ...asTyped.filter((chord) => chord !== atPlace)] : asTyped
}

/** The chords of a key press by what it types and by what is held with it: the first three rules of `chordsFromEvent`. */
function chordsAsTyped(e: KeyboardEvent): string[] {
  const typed = e.key
  const held: Modifiers = {
    ctrl: IS_MAC && e.ctrlKey,
    alt: e.altKey,
    shift: e.shiftKey,
    mod: IS_MAC ? e.metaKey : e.ctrlKey,
  }
  if (/^[a-zA-Z]$/.test(typed)) return [joinChord(held, typed)]
  const position = keyAtPosition(e)
  if (!position) return []
  const byPosition = joinChord(held, position)
  if (!latinLayout) return [byPosition]
  const character = SHIFTED[typed] ?? (PUNCTUATION.has(typed) || /^\d$/.test(typed) ? typed : '')
  if (!character) return [byPosition]
  if (character === position) {
    // A digit that arrives with Shift held: the layout keeps its digits behind Shift (French), so the digit alone
    // is offered too, after the chord as held.
    const shiftedDigit = held.shift && /^\d$/.test(typed)
    return shiftedDigit ? [byPosition, joinChord({ ...held, shift: false }, position)] : [byPosition]
  }
  // AltGr reports as Ctrl+Alt on Windows; Option is how a Mac layout reaches its third level.
  const altGraph = stateIsOn(e, 'AltGraph')
  const byCharacter = joinChord(
    {
      ctrl: held.ctrl,
      alt: held.alt && !IS_MAC && !altGraph,
      shift: typed !== character,
      mod: held.mod && (IS_MAC || !altGraph),
    },
    character,
  )
  if (!/^Digit\d$/.test(e.code)) return [byCharacter]
  // The digit row is one row of commands on every keyboard: the camera on its own, the interface and the views of
  // the AI factory with Shift. Pressed with nothing but Shift, a key of it goes by its place first and by its
  // character when its place names no chord; with Mod, Option or AltGr the character is what was asked for.
  return held.alt || held.ctrl || held.mod || altGraph ? [byCharacter, byPosition] : [byPosition, byCharacter]
}

/**
 * True off a Mac for a key pressed with AltGr, the key right of the space bar that types a third character on many
 * keyboards (a German [, a Czech <, a Polish ć). A browser reports it as the state "AltGraph", alone or with Ctrl
 * and Alt, and Windows takes the Ctrl and Alt left of the space bar for it too where the press types a character.
 * In a text field such a press is typing and no command's chord. On a Mac that state is Option, which chords use.
 */
export function typedWithAltGr(e: KeyboardEvent): boolean {
  return !IS_MAC && stateIsOn(e, 'AltGraph')
}

/** The keys that a chord with Ctrl and Alt is read from by their place: the letters, the digits, period, comma and slash. */
const CTRL_ALT_PLACES = /^(Key[A-Z]|Digit\d|Period|Comma|Slash)$/

/**
 * Ctrl+Alt with the key at the place of this press, for a key pressed with AltGr on the drawing where a command stands
 * on that chord; else null. Windows takes the Ctrl and Alt left of the space bar for AltGr where the two type a
 * character (a Polish ń, a Czech }, a German [), and the browser then reports that character: read by it alone,
 * Ctrl+Alt+N could not be pressed on such a keyboard. A press with Ctrl and Alt that types nothing arrives with the
 * key's own letter and needs no place. In a text field the press is typing.
 */
function ctrlAltAtPlace(e: KeyboardEvent): string | null {
  if (!typedWithAltGr(e) || !CTRL_ALT_PLACES.test(e.code) || isTextInput(e.target)) return null
  const chord = joinChord({ ctrl: false, alt: true, shift: e.shiftKey, mod: true }, keyAtPosition(e))
  return chordIndex.has(chord) ? chord : null
}

/**
 * The canonical chord for a keyboard event, or '' for a bare modifier press: the first of `chordsFromEvent`
 * that a command is bound to, else the first.
 */
export function chordFromEvent(e: KeyboardEvent): string {
  const chords = chordsFromEvent(e)
  return chords.find((chord) => chordIndex.has(chord)) ?? chords[0] ?? ''
}

export const MAC_SYMBOLS: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' }
/** A key whose cap is a sign or a short word on every keyboard. */
const KEY_SYMBOLS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
  Delete: 'Del',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
}
/** The cap of a key on each platform: a Mac's keyboard marks Enter and Backspace with a sign, every other writes the word. */
const KEY_SIGNS: Record<Platform, Record<string, string>> = { mac: { ...KEY_SYMBOLS, Enter: '⏎', Backspace: '⌫' }, other: KEY_SYMBOLS }

/** A key that is held while another is pressed, as a chord spells it. */
export type HeldKey = (typeof MODIFIER_ORDER)[number]

/** The word for each held key, and for Enter, on a Mac's keyboard and on every other. */
const KEY_WORDS: Record<Platform, Record<HeldKey | 'Enter', string>> = {
  mac: { Mod: 'Cmd', Alt: 'Option', Shift: 'Shift', Ctrl: 'Ctrl', Enter: 'Return' },
  other: { Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Ctrl: 'Ctrl', Enter: 'Enter' },
}

/** The order in which a chord prints its held keys on each platform. */
const HELD_ORDER: Record<Platform, readonly HeldKey[]> = { mac: MODIFIER_ORDER, other: ['Mod', 'Ctrl', 'Alt', 'Shift'] }

/**
 * A key by its word, for a sentence: `keyWord('Alt')` is "Option" on a Mac and "Alt" elsewhere, and
 * `keyWord('Enter')` is "Return" on a Mac and "Enter" elsewhere. This computer's platform unless another is asked for.
 */
export function keyWord(key: HeldKey | 'Enter', platform: Platform = PLATFORM): string {
  return KEY_WORDS[platform][key]
}

/**
 * The chord split into display tokens, for rendering individual key caps: ['⇧', '⌘', 'Z'] on a Mac,
 * ['Ctrl', 'Shift', 'Z'] elsewhere; Enter and Backspace are signs on a Mac ('⏎', '⌫') and words elsewhere. This
 * computer's platform unless another is asked for.
 */
export function chordTokens(chord: string, platform: Platform = PLATFORM): string[] {
  const parts = canonicalChord(chord).split('+')
  const key = parts.pop() ?? ''
  const held = HELD_ORDER[platform].filter((m) => parts.includes(m)).map((m) => (platform === 'mac' ? MAC_SYMBOLS[m] : keyWord(m, platform)))
  return [...held, KEY_SIGNS[platform][key] ?? key]
}

/** Human-readable chord: '⇧⌘Z' on macOS, 'Ctrl+Shift+Z' elsewhere. This computer's platform unless another is asked for. */
export function formatChord(chord: string, platform: Platform = PLATFORM): string {
  return chordTokens(chord, platform).join(platform === 'mac' ? '' : '+')
}

function reindex(): void {
  chordIndex.clear()
  for (const cmd of commands.values()) {
    for (const chord of cmd.keys ?? []) {
      const c = canonicalChord(chord)
      const list = chordIndex.get(c)
      if (list) list.push(cmd.id)
      else chordIndex.set(c, [cmd.id])
    }
  }
}

/**
 * The command as this computer hears and shows it: `keys` holds the chords of this platform, so nothing that reads
 * a command's keys asks which computer it is on. Only a command with `keysElsewhere`, off a Mac, is a copy.
 */
function withKeysOfThisPlatform(cmd: Command): Command {
  return IS_MAC || !cmd.keysElsewhere ? cmd : { ...cmd, keys: cmd.keysElsewhere }
}

/** Adds (or replaces, by id) commands. */
export function registerCommands(list: Command[]): void {
  for (const cmd of list) {
    declaredKeys.set(cmd.id, { mac: cmd.keys ?? [], other: cmd.keysElsewhere ?? cmd.keys ?? [] })
    commands.set(cmd.id, withKeysOfThisPlatform(cmd))
  }
  reindex()
  for (const l of listeners) l()
}

/** Forgets commands for good (a view that registers its commands again drops the ones it no longer has). */
export function unregisterCommands(ids: readonly string[]): void {
  let gone = false
  for (const id of ids) {
    declaredKeys.delete(id)
    gone = commands.delete(id) || gone
  }
  if (!gone) return
  reindex()
  for (const l of listeners) l()
}

export function getCommand(id: string): Command | undefined {
  return commands.get(id)
}

/** The chords a registered command declared for a platform, whichever computer asks: for a test or a page that says both. */
export function keysOn(id: string, platform: Platform): string[] {
  return declaredKeys.get(id)?.[platform] ?? []
}

/** All commands in registration order. */
export function allCommands(): Command[] {
  return [...commands.values()]
}

/**
 * True while someone holds the input (`holdInput`) and this command is one that waits for it: it is unavailable
 * whatever its own `enabled` says, and the reason to give is that the stage cannot be seen.
 */
export function isHeldBack(cmd: Command): boolean {
  return inputHolds.size > 0 && !runsWhileInputHeld(cmd)
}

/**
 * Whether the command can run now: its own `enabled`, and nobody holding the input (`isHeldBack`). The palette,
 * the menus and the hotkeys all ask here.
 */
export function isEnabled(cmd: Command): boolean {
  if (isHeldBack(cmd)) return false
  try {
    return cmd.enabled ? cmd.enabled() : true
  } catch {
    return false
  }
}

/** The chord whose press is running a command now, an Escape kept until a swap ended among them; null while a command runs any other way (a menu, a button, the list). */
let chordInHand: string | null = null

/**
 * The chord that is running the command in hand, for a command whose keys mean two things ("/" adds a shape by its name, Mod+K finds anything). Asked as the
 * command's `run` begins: it is let go when the run returns.
 */
export function chordThatRuns(): string | null {
  return chordInHand
}

/** Runs the command a key press asked for, and says which chord it was for as long as the command runs. */
function runByChord(id: string, chord: string): void {
  chordInHand = chord
  try {
    runCommand(id)
  } finally {
    chordInHand = null
  }
}

/** Runs a command by id. Returns false when it does not exist or is disabled. */
export function runCommand(id: string): boolean {
  const cmd = commands.get(id)
  if (!cmd || !isEnabled(cmd)) return false
  try {
    const result = cmd.run()
    if (result instanceof Promise) {
      result.catch((err) => {
        console.error(`Command ${id} failed`, err)
        useUI.getState().toast(`${cmd.title} failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
      })
    }
  } catch (err) {
    console.error(`Command ${id} failed`, err)
    useUI.getState().toast(`${cmd.title} failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
  }
  toldItRan(id)
  return true
}

const ranListeners = new Set<(id: string) => void>()

/** A listener that fails does not undo the command that ran, nor keep the others from hearing of it. */
function toldItRan(id: string): void {
  for (const listener of [...ranListeners]) {
    try {
      listener(id)
    } catch (err) {
      console.error(`A listener of command ${id} failed`, err)
    }
  }
}

/**
 * Tells whoever asks that a command ran, after it ran: by its key, a menu, a button, the palette or a script.
 * It is told nothing of a command that could not run. (The tutorials see a task done whose key changes nothing
 * the app's state shows.) Returns a function that stops listening.
 */
export function onCommandRan(listener: (id: string) => void): () => void {
  ranListeners.add(listener)
  return () => ranListeners.delete(listener)
}

const SINGLE_KEYS_STORAGE = browserKey('singleKeys')

function storedSingleKeys(): boolean {
  return readItem(SINGLE_KEYS_STORAGE) !== 'off'
}

let singleKeys = storedSingleKeys()

/**
 * True for a chord that is one character on its own: 'V', '3', '/', and with Shift ('Shift+L' types an L). These
 * are the chords that do nothing while single-character shortcuts are off (`singleKeysEnabled`); exported for
 * whatever lists chords itself (the cheat sheet, the palette's key caps), so that it shows only those that work.
 */
export function isSingleKey(chord: string): boolean {
  const parts = canonicalChord(chord).split('+')
  return parts[parts.length - 1].length === 1 && !parts.some((p) => p === 'Mod' || p === 'Alt' || p === 'Ctrl')
}

/**
 * Whether shortcuts that are a single character are live (V, R, 3, /, Shift+L…). People who dictate or whose
 * hands brush the keys turn them off (WCAG 2.1.4); chords with Mod, Alt or Ctrl and the named keys (arrows, Enter,
 * Escape, Tab, Delete, F2…) work either way.
 */
export function singleKeysEnabled(): boolean {
  return singleKeys
}

/** Turns the single-character shortcuts on or off and remembers the choice in this browser, as the theme is. */
export function setSingleKeysEnabled(on: boolean): void {
  singleKeys = on
  writeItem(SINGLE_KEYS_STORAGE, on ? 'on' : 'off')
  for (const l of listeners) l()
}

/** What a letter typed in the open place does: the one reading of `letterDoesHere`, for the key that is pressed, for whatever shows a key and for a sentence that says what a letter does. */
export function letterDoes(singleKeysOn: boolean = singleKeys): LetterDoes {
  return letterDoesHere(singleKeysOn)
}

/** Whether a letter typed in the open place starts a name and is no shortcut: the name of a shape to add, or of a shape of the drawing to go to. */
function lettersStartNames(singleKeysOn: boolean = singleKeys): boolean {
  const does = letterDoes(singleKeysOn)
  return does === 'name' || does === 'find'
}

/**
 * True for a chord that is a letter which starts a name in the open place now (`lettersStartNames`): one letter of any
 * alphabet with no Shift, Ctrl, Cmd or Alt, the key that `letterTyped` gives to a name. For a row that keeps its
 * own rule of single keys (a menu's); whatever else shows a chord asks `chordRuns`.
 */
export function chordStartsName(chord: string, singleKeysOn: boolean = singleKeys): boolean {
  return /^\p{L}$/u.test(canonicalChord(chord)) && lettersStartNames(singleKeysOn)
}

/**
 * Whether a press of this chord runs its command now, for whatever shows a chord: with single-key shortcuts off
 * no chord of one character does (`isSingleKey`), and with them on none that starts a name (`chordStartsName`).
 * A dialog, a presented stage and held input are of the moment of a press and are not asked here.
 */
export function chordRuns(chord: string, singleKeysOn: boolean = singleKeys): boolean {
  return singleKeysOn ? !chordStartsName(chord, singleKeysOn) : !isSingleKey(chord)
}

// A choice of what a typed letter does turns what is shown of a letter: whoever shows keys is told, in a second window too.
onTypedLettersChange(() => {
  for (const l of listeners) l()
})

const FUNCTION_KEY = /^F\d{1,2}$/

/** True for a chord on a function key ('F9', 'Shift+F8'): a Mac's keyboard reaches those only with fn held. */
export function isFunctionKey(chord: string): boolean {
  return FUNCTION_KEY.test(canonicalChord(chord).split('+').pop() ?? '')
}

/**
 * The chord to show, out of chords that run one command: the first on no function key where there is one, else
 * the first. The function key runs the command as before; it is not the key a menu, a button or a hint teaches.
 * Exported for whatever chooses among a command's keys itself (a menu's rows, a button's cap).
 */
export function shownChord(keys: readonly string[] = []): string | undefined {
  return shownOrder(keys)[0]
}

/** Chords that run one command in the order to list them: those on no function key first, each kind as registered. */
export function shownOrder(keys: readonly string[] = []): string[] {
  return [...keys.filter((key) => !isFunctionKey(key)), ...keys.filter(isFunctionKey)]
}

/**
 * The chord a command shows, as it is registered ('Mod+Z'), or undefined when it has none: of its chords that
 * run it now (`chordRuns`) the one `shownChord` chooses.
 */
export function liveChord(id: string): string | undefined {
  // Keys that rest run their command and are shown nowhere: another command leads on them (./meta.ts).
  if (keysRest(id)) return undefined
  const own = commands.get(id)
  const live = (keys: readonly string[] = []): string | undefined => shownChord(keys.filter((key) => chordRuns(key)))
  let chord = live(own?.keys)
  // A hidden twin is the same command on another key (`run.stepForward.page` on Page Down): where the command's
  // own keys do not run it now (single keys are off, or its letter starts a name), the twin's chord is the one to show.
  if (!chord && own) {
    for (const twin of commands.values()) {
      if (twin.hidden && twin.title === own.title && twin.group === own.group && twin.id.startsWith(`${id}.`)) chord = live(twin.keys)
      if (chord) break
    }
  }
  return chord
}

/** Formatted primary shortcut of a command (`liveChord`), e.g. '⌘Z', or undefined when it has none. */
export function shortcutLabel(id: string): string | undefined {
  const chord = liveChord(id)
  return chord ? formatChord(chord) : undefined
}

/** Commands bound to a chord (canonical or not), in registration order. */
export function commandsForChord(chord: string): Command[] {
  return (chordIndex.get(canonicalChord(chord)) ?? []).map((id) => commands.get(id)!).filter(Boolean)
}

/** Chords bound to more than one command: useful for a test that guards against accidental clashes. */
export function chordConflicts(): Array<{ chord: string; ids: string[] }> {
  return [...chordIndex.entries()].filter(([, ids]) => ids.length > 1).map(([chord, ids]) => ({ chord, ids }))
}

/** Subscribe to registry changes (for the palette). */
export function onCommandsChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  if (target instanceof HTMLInputElement) {
    const type = target.type
    return !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset'].includes(type)
  }
  return false
}

/** Keys that focused controls (buttons, sliders, menus, tabs…) need for themselves. */
const WIDGET_KEYS = new Set([
  'Tab',
  'Enter',
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  // A focused slider or button must not delete the selected shapes when Delete is pressed on it.
  'Backspace',
  'Delete',
])

const WIDGET_SELECTOR =
  'button, a[href], select, summary, input, [tabindex]:not([tabindex="-1"]), [role="button"], [role="menuitem"], ' +
  '[role="menuitemcheckbox"], [role="option"], [role="tab"], [role="slider"], [role="radio"], [role="checkbox"], [role="switch"]'

/** True when the event target is a focused control that handles navigation keys itself. */
export function isWidget(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement) || target === document.body) return false
  return target.matches(WIDGET_SELECTOR)
}

/**
 * Spread onto a control, or onto a box of controls, that has no use for Space (the rows of a list that the arrows
 * walk): with the keyboard there, Space runs its command as from anywhere else on the page.
 */
export const spaceGoesOn = { 'data-space-goes-on': '' } as const

/** Whether a control says, by `spaceGoesOn` on itself or on a box around it, that Space is not its own key. */
export function handsSpaceOn(control: Element): boolean {
  return control.closest('[data-space-goes-on]') !== null
}

/**
 * Whether a key of `WIDGET_KEYS` stays with the control it was pressed on. Space is the one key of them that is
 * also a command's everywhere (it plays), so it stays only where the keyboard reached the control (the control
 * shows its focus ring) and the control does not hand it on. A control that merely kept the focus after a press
 * of the pointer is not pressed a second time by it.
 */
function keepsKey(target: EventTarget | null, keyName: string): boolean {
  if (!isWidget(target)) return false
  if (keyName !== 'Space') return true
  return target.matches(':focus-visible') && !handsSpaceOn(target)
}

/**
 * Stops the diagram from being edited until the returned function is called: for as long as what is on the stage
 * cannot be seen (the graphics are being restored, or are gone). Until then every command outside the File, Help
 * and Agent groups is unavailable, from the keyboard, the palette, a menu or a button alike (`isEnabled`).
 * `reason` names the hold; holding twice for one reason is one hold.
 */
export function holdInput(reason: string): () => void {
  if (!inputHolds.has(reason)) {
    inputHolds.add(reason)
    // Controls that show whether a command can run are drawn again.
    for (const l of listeners) l()
  }
  return () => {
    if (inputHolds.delete(reason)) for (const l of listeners) l()
  }
}

/**
 * Makes a walk of several swaps from one diagram to another ONE swap for the input (`inputHeld`), from now
 * until the returned function is called: the stage rests between two swaps on a diagram that it only passes,
 * and nothing typed or pasted there lands on that one. No command is disabled by it, as none is by one swap.
 */
export function holdForWalk(): () => void {
  walks++
  let underWay = true
  return () => {
    if (underWay) walks--
    underWay = false
  }
}

/**
 * True while the editor takes no editing input: one diagram is being swapped for another (a shape exploding or
 * collapsing, §4.10), a walk of several such swaps is under way (`holdForWalk`), or someone holds it
 * (`holdInput`). The pointer is stopped by the stage itself; the hotkeys below and the clipboard's paste handler
 * ask here, so that nothing typed in that moment lands on the diagram that is leaving. The swap lasts a third of
 * a second and stops key presses only: a command run by id during it still runs, so that code which runs several
 * in a row (an agent's actions, a test) does not lose one.
 */
export function inputHeld(): boolean {
  return inputHolds.size > 0 || walks > 0 || useUI.getState().diagramTransition !== null
}

/**
 * How long a pause ends a word that is being typed. People type a name with well under this between the keys,
 * and look at the stage for longer before they press the next shortcut.
 */
const TYPING_PAUSE_MS = 400

/** Named keys that are part of typing a name, besides the characters: as shortcuts they edit or delete. */
const TYPING_KEYS = new Set(['Enter', 'Backspace', 'Delete'])

/** Saving, exporting, help and the agent chat neither edit the diagram nor move the view: they run even then. */
function runsWhileInputHeld(cmd: Command): boolean {
  return cmd.group === 'File' || cmd.group === 'Help' || cmd.group === 'Agent'
}

/**
 * True for a command that no key runs now, because the stage is being presented: in front of a room a key runs
 * only what ./presentKeys.ts lists, so that a stray key changes nothing in the drawing. Asked where a key press
 * becomes a command and nowhere else: the palette, a button and a script run what they ran.
 */
function silentBeforeARoom(cmd: Command): boolean {
  return useUI.getState().presenting && !heardWhilePresenting(cmd.id)
}

/** Whether a key press can run the command now: it is not silent in front of a room, and it is enabled. */
function runsByKey(cmd: Command): boolean {
  return !silentBeforeARoom(cmd) && isEnabled(cmd)
}

/**
 * The letter that a press types on its own, or null: one letter of any alphabet as it was typed, with Shift not
 * held (Caps Lock is no Shift), with no ⌘, Ctrl or Option, not with AltGr off a Mac, and no key of a word that an
 * input method is putting together. A dead key is named and types nothing yet: it is no letter.
 */
function letterTyped(e: KeyboardEvent): string | null {
  if (e.shiftKey || !typesText(e) || typedWithAltGr(e) || isImeKey(e)) return null
  return /^\p{L}$/u.test(e.key) ? e.key : null
}

/**
 * Whether a letter typed on the drawing now starts a name and is no shortcut: where the simple UI gives the
 * letters to the names of shapes, to add or to find (`lettersStartNames`), unless a dialog is open, the stage is presented or input
 * is held: there the key is kept by the rules of every chord.
 */
function letterStartsName(): boolean {
  const ui = useUI.getState()
  return ui.dialog === null && !ui.presenting && !inputHeld() && lettersStartNames()
}

/** A panel, a menu, a select or a dialog of the kit that is open in the page: each wears its layer (src/ui/kit/layer.ts). */
const OPEN_KIT_LAYER = '[data-k-layer]'

/** What opens the list of shapes with a first text in its field, and answers whether it did; none until the simple UI lays it. */
let shapesDoor: ((text: string) => boolean) | null = null

/**
 * The simple UI lays the door of its list of shapes as it starts (src/ui/lean/leanCommands.ts), so that this
 * file imports nothing of the simple UI's lines; null takes it away.
 */
export function layShapesDoor(door: ((text: string) => boolean) | null): void {
  shapesDoor = door
}

/** What opens the dialog that goes to a shape of the drawing with a first text in its field, and answers whether anything opened; none until the simple UI lays it. */
let findDoor: ((text: string) => boolean) | null = null

/** The simple UI lays the door of a letter that finds a shape as it starts, as it lays `layShapesDoor`; null takes it away. */
export function layFindDoor(door: ((text: string) => boolean) | null): void {
  findDoor = door
}

/**
 * Opens what a typed letter opens in the open place, with the letter as the first text of its field, and answers
 * whether it did: the list of shapes where a letter adds a shape, the dialog that goes to one where it finds.
 * Nothing opens at a held key that repeats, while a press of the pointer is down on the stage, while a panel of
 * the kit is open, and where that door is not laid: the interface is hidden.
 */
function letterOpens(e: KeyboardEvent, letter: string, page: Document): boolean {
  if (e.repeat || useUI.getState().gesture !== null || page.querySelector(OPEN_KIT_LAYER) !== null) return false
  const door = letterDoes() === 'find' ? findDoor : shapesDoor
  return door?.(letter) ?? false
}

/**
 * Installs the global keydown handler that maps key chords to commands.
 * Returns an uninstall function.
 *
 * Rules:
 * - While typing in a text field only commands marked `allowInInputs` fire, and none for a key pressed with AltGr
 *   off a Mac (`typedWithAltGr`): it types a character.
 * - While a dialog is open only commands marked `allowInDialogs` fire.
 * - When a control (button, slider, menu item…) has keyboard focus, Tab / Enter / Space / arrows / Home / End /
 *   Page keys / Backspace / Delete without Mod or Alt belong to that control, so keyboard users can operate the
 *   chrome normally. Space, which plays everywhere else, belongs to it only where the keyboard reached the
 *   control and the control does not hand the key on (`keepsKey`): this is the one rule of who has Space.
 * - While single-character shortcuts are off (`setSingleKeysEnabled`) a character on its own is no shortcut.
 * - Where the simple UI gives the letters to the names of shapes (by a person's choice), a letter
 *   typed on the drawing with nothing held is no shortcut: it opens the list of shapes, or where letters find
 *   the dialog that goes to a shape, with itself in the field (`letterOpens`), and where that cannot open it does nothing. In a field, in a dialog, in front of
 *   a room and during a swap of diagrams the letter is kept by the rules below, as any key.
 * - While the stage is being presented a key runs only what ./presentKeys.ts lists (`silentBeforeARoom`). Every
 *   other chord of the app is swallowed and does nothing, the chord of a `passthrough` command too: a paste does
 *   not land on the drawing in front of a room. Tab, which then selects nothing, moves keyboard focus.
 * - A chord that is bound to a command in the current context is always swallowed, even when that command is
 *   disabled, so the browser's own shortcut (bookmark, save page, select all…) never fires by surprise.
 *   The exception is Tab (and Shift+Tab): with nothing for it to select it moves keyboard focus, as in any page.
 * - A chord on which only hidden commands stand, none of which can run now, is left to the browser: no menu,
 *   palette or cheat sheet ever showed it as the app's, so nothing of the browser's fires by surprise (in AI
 *   factory Home, which goes back to the start only while presenting).
 * - Text a person has selected on the page (an answer of the agent chat, a sentence of a card) is theirs to copy:
 *   while there is such a selection and the keyboard is not in a field, Mod+C is the browser's and no command
 *   takes it. Without this "Copy" of shapes swallowed the key and nothing was ever copied.
 * - That text is theirs for as long as they are with it, and no longer (./textSelection.ts): with such a selection
 *   on the page Escape ends it before it is any command's key, and that press does nothing else; and a key whose
 *   command changes the selection of shapes (Select all, the keys that move the selection) ends it too, so that
 *   Mod+C copies the shapes again. Not while a dialog is open or the AI factory is presenting.
 * - While input is held (`inputHeld`) the chord is swallowed and its command does not run, unless the command
 *   belongs to the File, Help or Agent group. While it is held by someone (`holdInput`) those commands are
 *   disabled, so Tab moves keyboard focus then.
 * - A word that is being typed while one diagram is swapped for another is dropped whole: once a key of it was
 *   swallowed for the swap, the keys that follow it without a pause are swallowed too, so that the end of a name
 *   does not run as shortcuts on the diagram that has just arrived (`TYPING_PAUSE_MS`).
 * - Escape is the one key a swap of diagrams does not lose: pressed during the swap it is kept (one at most) and
 *   runs when the swap is over, on the diagram that has arrived. Escape twice in a hurry therefore goes up two
 *   levels of nested diagrams, and Escape straight after opening a diagram comes back out of it.
 */
export function installHotkeys(target: Window = window): () => void {
  // When the last key of a word typed across a swap of diagrams was pressed; the word goes on until a pause.
  let droppedAt = Number.NEGATIVE_INFINITY
  const endTyping = () => {
    droppedAt = Number.NEGATIVE_INFINITY
  }

  // An Escape pressed during a swap of diagrams is waiting for the swap to end: this stops the wait.
  let stopWaitingForSwap: (() => void) | null = null
  const forgetEscape = () => {
    stopWaitingForSwap?.()
    stopWaitingForSwap = null
  }
  /** The Escape that was kept, pressed now: on the diagram that has arrived, by the rules of any key press. */
  const runKeptEscape = () => {
    // Another swap has begun, or the graphics are gone: the press is dropped after all.
    if (inputHeld()) return
    const inInput = isTextInput(target.document.activeElement)
    const dialogOpen = useUI.getState().dialog !== null
    for (const cmd of commandsForChord('Escape')) {
      if (cmd.passthrough) return
      if (inInput && !cmd.allowInInputs) continue
      if (dialogOpen && !cmd.allowInDialogs) continue
      if (!runsByKey(cmd)) continue
      runByChord(cmd.id, 'Escape')
      return
    }
  }
  const keepEscape = () => {
    if (stopWaitingForSwap) return
    stopWaitingForSwap = useUI.subscribe((ui) => {
      if (ui.diagramTransition !== null) return
      forgetEscape()
      // After the update that ended the swap, when the diagram that arrives is the one on the stage.
      target.setTimeout(runKeptEscape, 0)
    })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || isImeKey(e)) return
    const inInput = isTextInput(e.target)
    if (inInput && typedWithAltGr(e)) return
    // Typing: a character, Enter, or a correction, with nothing held that makes it a command. Tab, Escape and
    // the arrows are not, so walking the shapes of the diagram that has just opened is never held up.
    const typing = typesText(e, TYPING_KEYS)
    // A word starts with a key pressed during the swap and goes on while its keys follow one another; a field
    // that takes them, or any other key, ends it.
    const swapping = useUI.getState().diagramTransition !== null
    const midWord = typing && !inInput && (swapping || e.timeStamp - droppedAt < TYPING_PAUSE_MS)
    if (midWord) droppedAt = e.timeStamp
    else if (!BARE_MODIFIERS.includes(e.key)) endTyping()

    const letter = letterTyped(e)
    if (letter !== null && !inInput && !midWord && letterStartsName()) {
      // Cancelled where the list or the dialog opened: its field has the keyboard by now and would get the letter a second time.
      if (letterOpens(e, letter, target.document)) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }

    // A key can be read two ways (the digit row: by its place and by its character). The reading that has a
    // command that can run now wins; else the first that is bound at all. So a German Shift+7, which types "/",
    // opens the palette in every view but the one that has a command of its own on Shift+7.
    const readings = chordsFromEvent(e).filter((c) => chordIndex.has(c))
    const chord = readings.find((c) => commandsForChord(c).some(runsByKey)) ?? readings[0]
    if (!chord) return
    // Selected text is the person's to copy (the agent's answers, a card's sentence): the browser does it.
    if (chord === 'Mod+C' && !inInput && textIsSelected(target)) return
    const candidates = commandsForChord(chord)

    const parts = chord.split('+')
    const keyName = parts[parts.length - 1]
    const strongModifier = parts.includes('Mod') || parts.includes('Alt') || parts.includes('Ctrl')
    if (!strongModifier && WIDGET_KEYS.has(keyName) && keepsKey(e.target, keyName)) return
    if (!singleKeys && !strongModifier && keyName.length === 1) return

    const dialogOpen = useUI.getState().dialog !== null
    let ours = false
    // Whether a command took the key: it ran, or it would have but for auto-repeat or a hold.
    let taken = false
    for (const cmd of candidates) {
      // The browser runs it by its own event: not one that is silent in front of a room, whose chord is swallowed below.
      if (cmd.passthrough && !silentBeforeARoom(cmd)) return
      if (inInput && !cmd.allowInInputs) continue
      if (dialogOpen && !cmd.allowInDialogs) continue
      ours = true
      // A command that cannot run now is passed over first: only one that can run decides what a held key does.
      if (!runsByKey(cmd)) continue
      // One-shot commands ignore key auto-repeat (but the chord is still swallowed).
      if (e.repeat && !cmd.repeat) {
        taken = true
        break
      }
      taken = true
      if (runsWhileInputHeld(cmd) || (cmd.duringSwap && inputHolds.size === 0) || !(inputHeld() || midWord)) runByChord(cmd.id, chord)
      // Escape twice in a hurry means "out, and out again": the second press is not lost to the swap the
      // first one began.
      else if (chord === 'Escape' && swapping && inputHolds.size === 0) keepEscape()
      break
    }
    if (!ours) return
    if (!taken && keyName === 'Tab' && !strongModifier) return
    if (!taken && candidates.every((cmd) => cmd.hidden)) return
    e.preventDefault()
    e.stopPropagation()
  }
  // Seen first and always, also when a field keeps the key to itself: typing a name is what tells the layout.
  target.addEventListener('keydown', noteLayout, true)
  // Escape's first step, ahead of everything on the page: text selected on the page is let go (./textSelection.ts).
  const stopTextSelection = installTextSelection(target)
  target.addEventListener('keydown', onKeyDown)
  // A press of the pointer is a fresh start: what is typed after it is meant for what is on the stage now.
  target.addEventListener('pointerdown', endTyping, true)
  return () => {
    forgetEscape()
    stopTextSelection()
    target.removeEventListener('keydown', noteLayout, true)
    target.removeEventListener('keydown', onKeyDown)
    target.removeEventListener('pointerdown', endTyping, true)
  }
}
