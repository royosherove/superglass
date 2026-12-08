import { formatChord, getCommand, liveChord } from '../commands/registry'
import { chordNow as paletteChordNow } from '../ui/chrome/usePaletteChord'
import { withViewNames } from './doors'

/**
 * The words of a task, as the card draws them. A sentence of a lesson never writes a key or a view's name out:
 * `{insert.roundedBox}` is that command's key at this moment (it differs by interface, by machine and with
 * single keys off), `{title:insert.roundedBox}` the command's title, `{view:story}` the view's name and
 * `{key:Enter}` a key that is no command. Where a command has no key that works now, the card prints the
 * palette's key and the command's title. The palette's key is the one the screen names (the status bar's corner,
 * Build's card), never another that works too: a person is taught one key.
 */

export type Word =
  | { kind: 'text'; text: string }
  /** A key, as a registry chord: drawn as key caps. */
  | { kind: 'key'; chord: string }
  /** A command with no key that works now: the palette's key (where it has one) and the command's title. */
  | { kind: 'named'; chord: string | undefined; title: string }

/** The command that finds every other. */
const PALETTE = 'help.palette'

/**
 * A command's key as a tutorial names it now, on the card and in what an agent is told of a task's keys: its
 * first chord that works, and for the palette the chord the screen names.
 */
export function keyOf(command: string): string | undefined {
  return command === PALETTE ? paletteChordNow() : liveChord(command)
}

/** Every `{…}` of a sentence, in order: what stands between the braces. */
export function tokensOf(text: string): string[] {
  return [...text.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1])
}

/** The command a token names, or null for a token that names none (`{view:…}`, `{key:…}`). */
export function commandOfToken(token: string): string | null {
  if (token.startsWith('view:') || token.startsWith('key:')) return null
  return token.startsWith('title:') ? token.slice('title:'.length) : token
}

/** A sentence as the card draws it now. */
export function wordsOf(text: string): Word[] {
  const out: Word[] = []
  const say = (piece: string): void => {
    if (piece === '') return
    const last = out[out.length - 1]
    if (last?.kind === 'text') last.text += piece
    else out.push({ kind: 'text', text: piece })
  }
  let at = 0
  for (const match of text.matchAll(/\{([^{}]+)\}/g)) {
    say(text.slice(at, match.index))
    at = match.index + match[0].length
    const token = match[1]
    if (token.startsWith('view:')) say(withViewNames(match[0]))
    else if (token.startsWith('key:')) out.push({ kind: 'key', chord: token.slice('key:'.length) })
    else if (token.startsWith('title:')) say(getCommand(token.slice('title:'.length))?.title ?? match[0])
    else {
      const chord = keyOf(token)
      if (chord) out.push({ kind: 'key', chord })
      else out.push({ kind: 'named', chord: keyOf(PALETTE), title: getCommand(token)?.title ?? token })
    }
  }
  say(text.slice(at))
  return out
}

/** A key cap that is a sign, in a word: a sentence that is said aloud names the key. */
const SAID: Readonly<Record<string, string>> = { '⏎': 'Enter', '→': 'Right arrow', '←': 'Left arrow', '↑': 'Up arrow', '↓': 'Down arrow', '⌫': 'Backspace' }

/** A chord as it is said: as the app prints it, with a word for each key cap that is a sign. */
export function chordAsText(chord: string): string {
  return formatChord(chord).replace(/[⏎→←↑↓⌫]/g, (sign) => SAID[sign])
}

/** The same sentence as plain text: what is said to a screen reader, and what the walk reads. */
export function wordsAsText(text: string): string {
  return wordsOf(text)
    .map((word) => {
      if (word.kind === 'text') return word.text
      if (word.kind === 'key') return chordAsText(word.chord)
      return word.chord ? `${chordAsText(word.chord)} and “${word.title}”` : `“${word.title}”`
    })
    .join('')
}
