import { seemsSecret } from '../../fromFile/secrets'
import type { Seems } from '../../fromFile/secrets'
import { holdsLongRun, oddAtBreak, runAtEdge, wordAtEdge, wordMeetsName } from './longRuns'
import { holdsKnownForm } from './spokenForms'
import { madePlain, withoutUnseen } from './unseenSigns'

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
 * the line out. What goes on is what both askings let through, and it is the lines as they came. Both checks
 * are a help, and no promise that nothing secret is in what goes on.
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
 * where its word at the break is a run that is no name: the rest of the value. Pairs alone: a value over three
 * lines and more is not met so.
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

/** A line of the text: as it came, without the signs that draw nothing, its plain copy, and where it stood. */
interface Line {
  line: string
  bare: string
  seen: string
  at: number
}

/** The sentence as a line of the answer: it stood nowhere in the text. */
const SENTENCE: Line = { line: LEFT_OUT, bare: LEFT_OUT, seen: LEFT_OUT, at: -1 }

/** The readings of a line, the plain copy first. */
const READS: readonly ((one: Line) => string)[] = [({ seen }) => seen, ({ line }) => line, ({ bare }) => bare]

/** What a check is asked of a line: each reading of it that is a text of its own. */
const readings = (one: Line): string[] => [...new Set(READS.map((read) => read(one)))]

/**
 * The lines that go on and where the first line that was left out stood (-1: none was); null where the sentence
 * is all that may be said. The check of a file is asked of the whole text first, and then it and the check of a
 * spoken line of each line alone, once: a text of lines that are each a find is freed in one round. From the
 * first line left out on, the check of a file is asked of the answer as it will be said, the sentence in its
 * place: leaving a line out makes new neighbours, and the sentence is one of them.
 * Where the check names the sentence's own line, the sentence is the neighbour of a name above it and no find:
 * the lines are asked without it from there on. The answer is asked in `ROUNDS_MOST` rounds at the most.
 */
function kept(text: string, asked: { times: number }, walked: { signs: number }): { lines: Line[]; first: number } | null {
  const all: Line[] = text.split('\n').map((line, at) => ({ line, bare: withoutUnseen(line), seen: madePlain(line), at }))
  const gone = new Set<number>()
  let first = -1
  const leave = (at: number): void => {
    gone.add(at)
    if (first < 0 || at < first) first = at
  }
  const staying = (): Line[] => all.filter(({ at }) => !gone.has(at))
  /** The check of a file, asked of a text: every sign of it is counted. */
  const fileSays = (said: string): Seems | null => {
    walked.signs += said.length
    return seemsSecret('', said)
  }
  /** A question of two lines that stand one above the other, asked of each reading of the two that is a pair of its own. */
  const ofEither = (above: Line, below: Line, stops: (above: string, below: string) => boolean): boolean => {
    const pairs = new Map(READS.map((read) => [`${read(above)}\n${read(below)}`, read]))
    return [...pairs.values()].some((read) => stops(read(above), read(below)))
  }
  /** The checks that know a value by its head or by its name. */
  const byHead: readonly ((read: string) => boolean)[] = [(read) => holdsKnownForm(read, walked), (read) => fileSays(read) !== null]
  /** Whether a value begins in the line above and ends in the line below, where `leftBelow` says which of the two is left out: that line's word at the break and the other line are a find joined, and neither is one alone. */
  const meetsAsFind = (above: string, below: string, leftBelow: boolean): boolean => {
    const [head, tail] = leftBelow ? [above.trimEnd(), wordAtEdge(below, false)] : [wordAtEdge(above, true), below.trimStart()]
    return head !== '' && tail !== '' && byHead.some((stops) => stops(head + tail) && !stops(head) && !stops(tail))
  }
  /** Leaves a line out, and with it a line beside it that begins or ends with the rest of a value that lay over the break. */
  const leaveWithRest = (at: number): void => {
    leave(at)
    /** Whether the line at `other`, below or above, stands and holds the rest: its word at the break is a run that is no name, or it is a find with the word that it meets. */
    const holdsRest = (other: number, below: boolean): boolean => {
      if (other < 0 || other >= all.length || gone.has(other)) return false
      if (readings(all[at]).some((read) => runAtEdge(read, below)) && readings(all[other]).some((read) => oddAtBreak(read, !below, walked))) return true
      const [above, under] = below ? [all[at], all[other]] : [all[other], all[at]]
      return ofEither(above, under, (one, two) => meetsAsFind(one, two, !below))
    }
    if (holdsRest(at - 1, false)) leave(at - 1)
    if (holdsRest(at + 1, true)) leave(at + 1)
  }
  /** Whether a line alone is a find of the check of a spoken line, or one of the check of a file that names a line. */
  const stopsAlone = (read: string): boolean => holdsKnownForm(read, walked) || holdsLongRun(read, walked) || fileSays(read)?.mayBeSent === true
  /** Leaves out each line that is a find alone, and says whether it stopped a line. */
  const spokenLeaves = (): boolean => {
    const stopped = staying().filter((one) => readings(one).some(stopsAlone))
    for (const { at } of stopped) leaveWithRest(at)
    return stopped.length > 0
  }
  /** Whether two lines, joined at their break without the blanks there, are a find as one line. */
  const joinedStops = (above: string, below: string): boolean => {
    const [head, tail] = [above.trimEnd(), below.trimStart()]
    if (head === '' || tail === '') return false
    const joined = head + tail
    return holdsKnownForm(joined, walked) || (!wordMeetsName(head, tail, walked) && holdsLongRun(joined, walked)) || fileSays(joined) !== null
  }
  const paired = new Set<string>()
  /** Leaves out both lines of each pair of the answer that is a find over its break, each pair asked once and none across the sentence, in its place or as a line of the text; says whether it left a line out. */
  const pairsLeave = (lines: Line[]): boolean => {
    const after = lines.findIndex(({ at }) => at > first)
    const row = first < 0 ? lines : [...lines.slice(0, after < 0 ? lines.length : after), SENTENCE, ...lines.slice(after < 0 ? lines.length : after)]
    let left = false
    for (let at = 0; at + 1 < row.length; at++) {
      const pair = [row[at], row[at + 1]]
      const key = pair.map((one) => one.at).join(' ')
      if (paired.has(key) || pair.some((one) => one.line === LEFT_OUT || gone.has(one.at))) continue
      paired.add(key)
      if (!ofEither(pair[0], pair[1], joinedStops)) continue
      for (const one of pair) leave(one.at)
      left = true
    }
    return left
  }
  let inPlace = true
  for (let round = 0; round < Math.min(all.length, ROUNDS_MOST); round++) {
    const lines = staying()
    if (lines.length === 0) break
    const whole = round === 0
    const after = lines.findIndex(({ at }) => at > first)
    const sentence = inPlace && first >= 0 ? (after < 0 ? lines.length : after) : -1
    /** The answer in each reading of its lines that is a text of its own. */
    const answers = new Set(
      READS.map((read) => {
        const said = lines.map(read)
        if (sentence >= 0) said.splice(sentence, 0, LEFT_OUT)
        return said.join('\n')
      }),
    )
    /** What the check of a file says of the answer: its first find in a reading. */
    let seems: Seems | null = null
    for (const said of answers) {
      asked.times++
      seems = fileSays(said)
      if (seems !== null) break
    }
    if (seems === null) {
      if ((whole && spokenLeaves()) || pairsLeave(lines)) continue
      return { lines, first }
    }
    if (!seems.mayBeSent || seems.line === null || seems.line < 1 || seems.line > lines.length + (sentence >= 0 ? 1 : 0)) return null
    const named = seems.line - 1
    if (named === sentence) inPlace = false
    else leaveWithRest(lines[sentence >= 0 && named > sentence ? named - 1 : named].at)
    if (whole) spokenLeaves()
  }
  // A text whose rounds ran out before the check of a file found nothing more is not said.
  return staying().length === 0 ? { lines: [], first } : null
}

/**
 * The text without each line that a check stops, with `LEFT_OUT` once where the first of them stood: a text
 * with no find comes back as it is. Where the check of a file says that all of a text is secret, or names no
 * line, the sentence is all that comes back. The answer is never longer than `most` signs, the sentence counted:
 * the end of the text gives way, at a whole word. `asked` counts the askings of the check of a file of the whole
 * text or answer, and under `signs` every sign that a check was handed.
 */
export function withoutSecrets(text: string, most: number, asked: { times: number; signs?: number } = { times: 0 }): string {
  const walked = { signs: 0 }
  const byFile = leftByFile(text, asked, walked)
  const goes = byFile === null ? null : kept(text, asked, walked)
  asked.signs = (asked.signs ?? 0) + walked.signs
  if (byFile === null || goes === null) return LEFT_OUT
  // What goes on is what both let through; the sentence stands where the first line that either left out stood.
  const lines = goes.lines.filter(({ at }) => !byFile.has(at))
  let first = goes.first
  for (const at of byFile) if (first < 0 || at < first) first = at
  if (first < 0) return text
  const part = (some: Line[]): string => some.map(({ line }) => line).join('\n')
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
