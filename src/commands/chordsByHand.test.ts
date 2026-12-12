import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { quoted, withoutComments } from '../testing/quotedTexts'

/**
 * A held key is worded in one place, src/commands/registry.ts: `keyWord` gives its word for a sentence,
 * `formatChord` and `chordTokens` print a chord. So no other source types "Option" or "Cmd", and none types
 * "Alt" or "Ctrl" in a sentence: on a Mac that sentence would name a key the keyboard does not have. The same
 * holds for "Return", a Mac's word for the Enter key: off a Mac that sentence would name a key by another name.
 *
 * What is read: the texts between quotation marks of every .ts and .tsx file under src that is no test, with
 * the comments left out. A text may hold "Alt" or "Ctrl" where it is, whole, keys and chords as the registry
 * spells them ("Alt", "Alt+Shift+H", "Alt+F4 Alt+Space"), or the held keys of a chord in front of a key that a
 * template or a backslash lays ("Alt+Shift+" before `${way.key}`).
 *
 * Not seen: the text of an element in a .tsx file (it is read as code, and an apostrophe in it opens a text to
 * the end of its line), and a held key that a template takes from code.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const THE_PLACE = 'src/commands/registry.ts'
const TEST = /\.test\.tsx?$/

const HELD = '(?:Mod|Ctrl|Alt|Shift)'
const KEY = String.raw`(?:\S|F\d{1,2}|Arrow(?:Up|Down|Left|Right)|Enter|Escape|Backspace|Delete|PageUp|PageDown|Home|End|Tab|Space)`
const CHORD = `(?:${HELD}\\+)*(?:${KEY}|${HELD})`
/** Keys and chords in the registry's spelling, one space between two. */
const CHORDS = new RegExp(`^${CHORD}(?: ${CHORD})*$`)
/** The held keys of a chord whose last key is not in the text. */
const HEAD = new RegExp(`^(?:${HELD}\\+)+$`)

/** The texts that stay, each to the letter, with why it names the key itself. */
const KEPT: [file: string, text: string, why: string][] = [
  ['src/commands/cheatsheet/model.ts', 'Mod Cmd Command Ctrl Control', 'the names by which the filter of the shortcuts sheet finds a chord'],
  ['src/commands/cheatsheet/model.ts', 'Alt Option', 'the names by which the filter of the shortcuts sheet finds a chord or a row'],
  ['src/commands/cheatsheet/model.ts', 'Cmd Command Ctrl Control Mod', 'the names by which the filter of the shortcuts sheet finds a row'],
  ['src/pointer/words.ts', 'On a track pad, the right button is a press with two fingers, or Ctrl + press on a Mac.', 'the Ctrl key of a Mac, said of a Mac'],
  ['src/tutorials/clips.ts', 'Ctrl / ', 'one film is shown on every keyboard, so it says both names of the key'],
  ['src/ui/decisions/words.ts', 'Option ', 'a choice that was considered, not a key'],
  ['src/ui/phases/words.ts', 'Return the phases’ window to its place', 'a verb, not a key'],
  [
    'src/stageRoom/tries/faults.ts',
    'inside "CI pipeline": "Failed build" selected by a plain press (the look came there by the link "to Coding agent, failed" and Ctrl+[; its second reader: no going is needed)',
    'the record of how a fault was reached, which no person reads in the app',
  ],
]

interface Typed {
  file: string
  line: number
  text: string
}

/** The quoted texts of a source that name a held key by hand. */
function typedByHand(file: string, source: string): Typed[] {
  const code = withoutComments(file, source)
  const inText = quoted(code)
  const found: Typed[] = []
  for (let at = 0; at < code.length; at++) {
    if (!inText[at]) continue
    let end = at
    while (inText[end]) end++
    const text = code.slice(at, end)
    const keyFollows = code[end] === '$' || code[end] === '\\'
    const spelled = CHORDS.test(text) || (keyFollows && HEAD.test(text))
    const byHand = /\b(?:Option|Cmd|Return)\b/.test(text) ? file !== THE_PLACE : /\b(?:Alt|Ctrl)\b/.test(text) && !spelled
    if (byHand) found.push({ file, line: code.slice(0, at).split('\n').length, text })
    at = end
  }
  return found
}

/** Every such text of the sources, by git's own list, with the files that git does not hold yet and does not leave out. */
function walked(): Typed[] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = listed.split('\0').filter((file) => /\.tsx?$/.test(file) && !TEST.test(file) && existsSync(join(ROOT, file)))
  return files.sort().flatMap((file) => typedByHand(file, readFileSync(join(ROOT, file), 'utf8')))
}

const isKept = (one: Typed): boolean => KEPT.some(([file, text]) => file === one.file && text === one.text)

describe('a held key typed by hand', () => {
  const TYPED = walked()

  it('reads a text between quotation marks, not a comment or code, and tells a chord from a sentence', () => {
    const typed = (source: string) => typedByHand('a.ts', source).map((one) => one.text)
    expect(typed("const Alt = 1 // Alt-drag\nkeys: ['Alt+Shift+H', 'Alt', 'Ctrl+ArrowUp', 'Alt+F4 Alt+Space', `Alt+Shift+${digit}`, 'Alt+\\\\']")).toEqual([])
    expect(typed("say('Alt-drag duplicates', 'Alt+Up', `Hold ${key} or Ctrl`, 'Cmd', 'Option 2', 'Return copies the row.')")).toEqual(['Alt-drag duplicates', 'Alt+Up', ' or Ctrl', 'Cmd', 'Option 2', 'Return copies the row.'])
    expect(typedByHand(THE_PLACE, "const words = { Mod: 'Cmd', Alt: 'Option', Enter: 'Return' }")).toEqual([])
    expect(typedByHand(THE_PLACE, "say('Hold Alt')")).toEqual([{ file: THE_PLACE, line: 1, text: 'Hold Alt' }])
  })

  it('no sentence of the source types the name of a held key, or “Return” for the Enter key, by hand', () => {
    expect(TYPED.filter((one) => !isKept(one)).map((one) => `${one.file}:${one.line}: ${one.text}`)).toEqual([])
  })

  it('every text of the list still stands: one that has gone leaves the list', () => {
    const gone = KEPT.filter(([file, text]) => !TYPED.some((one) => one.file === file && one.text === text))
    expect(gone.map(([file, text]) => `${file}: ${text}`)).toEqual([])
  })
})
