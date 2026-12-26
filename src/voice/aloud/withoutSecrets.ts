import { seemsSecret } from '../../fromFile/secrets'
import { leftAsWritten, leftByWalk } from './linesAsWritten'
import type { Plain, Way } from './linesAsWritten'
import { madePlain, withoutUnseen } from './unseenSigns'
import { withoutMarks, withoutUnderscores } from './withoutMarks'

/**
 * A text that is to be read aloud by a speech service, without the lines that look like a secret. Two checks
 * say so: the one that a file of a chat is asked with (../../fromFile/secrets.ts), as it stands, and one of a
 * spoken line alone, which may be judged harder than a file: a key or a token with a fixed head
 * (./spokenForms.ts) and a long run of letters and digits that is no word (./longRuns.ts).
 *
 * The check of a file is asked first, alone, of the text as it came, and every line that it leaves out so is
 * left out. Then both checks are asked of the text as it came once more, in three readings of each line
 * (./unseenSigns.ts): as it came, without the signs that draw nothing, and in its plain letters without them, so
 * that neither such a sign nor another form of a letter hides anything from them: a find in any reading leaves
 * the line out. A line alone and a pair of lines are read twice more, in the plain copy without its marks of
 * Markdown and in that copy without its underscores (./withoutMarks.ts): a value that is written with marks
 * inside it, or behind a mark at a line break, is whole in one of them. The text is walked so twice, and each
 * walk decides alone: once in its lines as written, where no mark is taken off and an empty line parts a pair
 * (./linesAsWritten.ts), and once with the copies without marks beside them. What goes on is what the check of a
 * file and both walks let through, and it is the lines as they came: a line is left out where one of the three
 * leaves it out. The checks are a help, and no promise that nothing secret is in what goes on.
 *
 * Whether something was left out is told by the answer: a text with no find comes back as it is, and every
 * other text comes back another. A text that was freed comes back as it is when it is freed again.
 * A text that the checks would have to be asked of in more rounds than `ROUNDS_MOST` is not said: the sentence
 * alone comes back.
 *
 * A value may lie over a line break. Two lines of the text that stand side by side in the answer are asked once
 * more as one line, joined at the break without the blanks there: where that line is a find, both are left out.
 * The sentence that stands for a line left out is no half of a pair, and an ordinary word that meets a hash, an
 * id or a name at the break is no long run with it. And where a line is left out, a line beside it goes too
 * where its word at the break is a run that is no name: the rest of the value. In the walk that reads a line
 * without its marks, a line that is empty without them parts no pair: the lines around it stand side by side.
 * Pairs alone: a value over three lines and more is not met so.
 */

/** What is spoken, once a text, in the place of the first line that was left out. */
export const LEFT_OUT = 'Something was left out because it looks like a secret.'

/** What a person reads, once an answer, where something of it was left out of what is read aloud. */
export const SECRET_NOT_READ = 'Not read aloud: part of the answer looks like a secret.'

/** The length of a text as a line that is read aloud is counted: a sign of two units once. */
const signs = (text: string): number => [...text].length

/** The first `most` signs of a text, ended at a whole word: nothing of it where its first word is longer. */
function wholeWords(text: string, most: number): string {
  const all = [...text]
  if (all.length <= most) return text
  if (most <= 0) return ''
  let end = most
  // A cut inside a word goes back to the gap before it.
  if (!/\s/.test(all[most])) while (end > 0 && !/\s/.test(all[end - 1])) end--
  return all.slice(0, end).join('').trimEnd()
}

/** The most rounds in which the answer as it will be said is asked of the checks: a text that needs more is not said. */
export const ROUNDS_MOST = 16

/**
 * The places of the lines that the check of a file leaves out of a text when it alone is asked: of the whole
 * text as it came, one line taken out an asking, until it finds nothing more. Null where it says that all of the
 * text is secret, or names no line.
 */
export function leftByFile(text: string, asked: { times: number } = { times: 0 }, walked: { signs: number } = { signs: 0 }): ReadonlySet<number> | null {
  const lines = text.split('\n').map((line, at) => ({ line, at }))
  const left = new Set<number>()
  for (let more = lines.length; more > 0 && lines.length > 0; more--) {
    const said = lines.map(({ line }) => line).join('\n')
    asked.times++
    walked.signs += said.length
    const seems = seemsSecret('', said)
    if (seems === null) break
    if (!seems.mayBeSent || seems.line === null || seems.line < 1 || seems.line > lines.length) return null
    const [stopped] = lines.splice(seems.line - 1, 1)
    left.add(stopped.at)
  }
  return left
}

/** The plain copy of a line without its marks of Markdown, and that copy without its underscores too. */
interface Unmarked {
  unmarked: string
  flat: string
}

/**
 * A line of the text: as it came, without the signs that draw nothing, its plain copy, that copy without its
 * marks, the same as the lower line of a pair (`under`), and where it stood.
 */
interface Line extends Plain, Unmarked {
  under: Unmarked
}

const unmarkedOf = (seen: string, under: boolean): Unmarked => {
  const unmarked = withoutMarks(seen, under)
  return { unmarked, flat: withoutUnderscores(unmarked) }
}

/** A line of the text at its place, in each of its copies. */
function lineAt(line: string, at: number): Line {
  const seen = madePlain(line)
  return { line, bare: withoutUnseen(line), seen, ...unmarkedOf(seen, false), under: unmarkedOf(seen, true), at }
}

/** Whether a line is empty once its marks are gone: it parts no pair of lines. */
const isEmpty = (one: Line): boolean => one.flat.trim() === ''

/** The way of the walk that reads a line without its marks too: the two copies without marks beside the three readings, and a line that is empty without its marks parts no pair. */
const WITHOUT_MARKS: Way<Line> = {
  lineAt,
  more: (one, under) => {
    const { unmarked, flat } = under ? one.under : one
    return [unmarked, flat]
  },
  partsNoPair: isEmpty,
}

/** A walk of a text: the places of the lines that it leaves out, or null where it says that the sentence is all that may be said. */
type Walk = (text: string, asked: { times: number }, walked: { signs: number }) => ReadonlySet<number> | null

/** The walks of a text, each asked of the text as it came: the check of a file alone, the walk of the lines as written, and the walk that reads a line without its marks too. */
const WALKS: readonly Walk[] = [
  leftByFile,
  (text, asked, walked) => leftAsWritten(text, LEFT_OUT, ROUNDS_MOST, asked, walked),
  (text, asked, walked) => leftByWalk(text, WITHOUT_MARKS, LEFT_OUT, ROUNDS_MOST, asked, walked),
]

/**
 * The places of the lines that are left out of a text: each line that one of the walks leaves out, whatever the
 * others say of it. Null where one of them says that the sentence is all that may be said.
 */
function leftByAny(text: string, asked: { times: number }, walked: { signs: number }): ReadonlySet<number> | null {
  const left = new Set<number>()
  for (const walk of WALKS) {
    const places = walk(text, asked, walked)
    if (places === null) return null
    for (const at of places) left.add(at)
  }
  return left
}

/**
 * The text without each line that a walk leaves out, with `LEFT_OUT` once where the first of them stood: a text
 * with no find comes back as it is. Where the check of a file says that all of a text is secret, or names no
 * line, the sentence is all that comes back. The answer is never longer than `most` signs, the sentence counted:
 * the end of the text gives way, at a whole word. `asked` counts the askings of the check of a file of the whole
 * text or answer, and under `signs` every sign that a check was handed.
 */
export function withoutSecrets(text: string, most: number, asked: { times: number; signs?: number } = { times: 0 }): string {
  const walked = { signs: 0 }
  const left = leftByAny(text, asked, walked)
  asked.signs = (asked.signs ?? 0) + walked.signs
  if (left === null) return LEFT_OUT
  // What goes on is what every walk lets through; the sentence stands where the first line that one left out stood.
  let first = -1
  for (const at of left) if (first < 0 || at < first) first = at
  if (first < 0) return text
  const lines = text.split('\n').map((line, at) => ({ line, at })).filter(({ at }) => !left.has(at))
  const part = (some: { line: string }[]): string => some.map(({ line }) => line).join('\n')
  const before = part(lines.filter(({ at }) => at < first))
  const after = part(lines.filter(({ at }) => at > first))
  const said = (head: string, tail: string): string => [head, LEFT_OUT, tail].filter((one, at) => at === 1 || one !== '').join('\n')
  const whole = said(before, after)
  const over = signs(whole) - most
  if (over <= 0) return whole
  // The end of the text gives way first; the lines before the sentence only where nothing after it is left.
  const tail = wholeWords(after, signs(after) - over)
  if (tail !== '') return said(before, tail)
  return said(wholeWords(before, most - signs(LEFT_OUT) - 1), '')
}
