import { seemsSecret } from '../../fromFile/secrets'
import type { Seems } from '../../fromFile/secrets'
import { holdsLongRun, oddAtBreak, runAtEdge, wordAtEdge, wordMeetsName } from './longRuns'
import { holdsKnownForm } from './spokenForms'
import { madePlain, withoutUnseen } from './unseenSigns'

/**
 * The walk of a text that asks its lines as they were written, one of the walks of ./withoutSecrets.ts: each line
 * in its three readings (./unseenSigns.ts), alone and joined with the line next to it. It takes no mark of
 * Markdown off a line and steps over no line: two lines are a pair only where nothing stands between them. It
 * decides by itself, and a line that it leaves out is left out whatever another walk says of it.
 */

/** A line of the text: as it came, without the signs that draw nothing, its plain copy, and where it stood. */
interface Line {
  line: string
  bare: string
  seen: string
  at: number
}

/** The readings of a line, the plain copy first. */
const READS: readonly ((one: Line) => string)[] = [({ seen }) => seen, ({ line }) => line, ({ bare }) => bare]

/** What a check is asked of a line: each reading of it that is a text of its own. */
const readings = (one: Line): string[] => [...new Set(READS.map((read) => read(one)))]

/**
 * The places of the lines that this walk leaves out of a text; null where the sentence is all that may be said.
 * It is asked of the lines as they were written: a line is read with its marks of Markdown, and an empty line
 * parts a pair. `leftOut` is the sentence that is spoken in the place of the first line left out.
 * The check of a file is asked of the whole text first, and then it and the check of a
 * spoken line of each line alone, once: a text of lines that are each a find is freed in one round. From the
 * first line left out on, the check of a file is asked of the answer as it will be said, the sentence in its
 * place: leaving a line out makes new neighbours, and the sentence is one of them.
 * Where the check names the sentence's own line, the sentence is the neighbour of a name above it and no find:
 * the lines are asked without it from there on. The answer is asked in `roundsMost` rounds at the most.
 */
export function leftAsWritten(text: string, leftOut: string, roundsMost: number, asked: { times: number }, walked: { signs: number }): ReadonlySet<number> | null {
  /** The sentence as a line of the answer: it stood nowhere in the text. */
  const SENTENCE: Line = { line: leftOut, bare: leftOut, seen: leftOut, at: -1 }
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
      if (paired.has(key) || pair.some((one) => one.line === leftOut || gone.has(one.at))) continue
      paired.add(key)
      if (!ofEither(pair[0], pair[1], joinedStops)) continue
      for (const one of pair) leave(one.at)
      left = true
    }
    return left
  }
  let inPlace = true
  for (let round = 0; round < Math.min(all.length, roundsMost); round++) {
    const lines = staying()
    if (lines.length === 0) break
    const whole = round === 0
    const after = lines.findIndex(({ at }) => at > first)
    const sentence = inPlace && first >= 0 ? (after < 0 ? lines.length : after) : -1
    /** The answer in each reading of its lines that is a text of its own. */
    const answers = new Set(
      READS.map((read) => {
        const said = lines.map(read)
        if (sentence >= 0) said.splice(sentence, 0, leftOut)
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
      return gone
    }
    if (!seems.mayBeSent || seems.line === null || seems.line < 1 || seems.line > lines.length + (sentence >= 0 ? 1 : 0)) return null
    const named = seems.line - 1
    if (named === sentence) inPlace = false
    else leaveWithRest(lines[sentence >= 0 && named > sentence ? named - 1 : named].at)
    if (whole) spokenLeaves()
  }
  // A text whose rounds ran out before the check of a file found nothing more is not said.
  return staying().length === 0 ? gone : null
}
