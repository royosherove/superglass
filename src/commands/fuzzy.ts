/**
 * Fuzzy matching for the command palette.
 *
 * A query matches a text when its letters appear in it in order ("ztf" matches "Zoom to fit"), but not all
 * matches are equal. What people type is nearly always the start of the name, a whole word of it, or the start
 * of one of its words, so those are scored in tiers that a looser match can never climb above:
 *
 *   1000  the whole text                      "undo"  → Undo
 *    900  whole word(s) at the start          "copy"  → Copy style
 *    850  a whole word further in             "red"   → Fill: Red
 *    800  the start of the text               "diam"  → Diamond
 *    700  the start of a later word           "diam"  → Change shape to diamond
 *    650  words typed as one                  "zoomto" → Zoom to fit
 *    600  the initials of its words           "ztf"   → Zoom to fit
 *    500  a run of letters inside a word      "amon"  → Diamond
 *  ≤ 400  letters scattered through the text  "dmnd"  → Diamond
 *
 * Within a tier, shorter texts and earlier matches come first. Pure functions, no state.
 */

import { isRun, isWordChar, startsWord, typedAsOne } from '../find/asOneWord'

export interface FuzzyMatch {
  score: number
  /** Indices into the text of the matched characters, ascending (for highlighting). */
  positions: number[]
  /**
   * True when the letters were only found scattered through the text (the bottom tier). Such a match may be
   * a coincidence; callers drop loose matches when better ones exist.
   */
  loose: boolean
  /** True when the match is a run of letters that starts in the middle of a word ("amon" in "Diamond"). */
  midWord: boolean
  /** True when the letters are words of the text typed as one ("zoomto" in "Zoom to fit"). */
  asOne?: true
}

/** What `matchQuery` found for one typed word. */
export interface WordFound {
  /** The field that counted for the word (its index among the fields); -1 for a filler that was found nowhere. */
  field: number
  /** True when the word stands in that field whole: as a word of its own, as whole words of it typed as one, or as the whole text. */
  whole: boolean
  /** True when it is, or begins, a word of that field. */
  begins: boolean
  /** True when it is words of that field typed as one. */
  asOne?: true
  /** True when it begins at a capital inside a joined word of that field ("mail" in "WorkMail"), and so is no word of its own there. */
  inJoined?: true
}

export interface QueryMatch extends FuzzyMatch {
  /** What was found for each typed word, in the order typed; left out when nothing was typed. */
  words?: WordFound[]
}

export const SCORE_EXACT = 1000
const SCORE_WORDS_AT_START = 900
const SCORE_WORD = 850
const SCORE_PREFIX = 800
const SCORE_WORD_START = 700
const SCORE_JOINED = 650
const SCORE_INITIALS = 600
const SCORE_INSIDE = 500
const SCORE_SCATTERED_MAX = 400
const SCORE_SCATTERED_MIN = 100

function endsWord(text: string, index: number): boolean {
  return index >= text.length || !isWordChar(text[index])
}

/** Small deductions that order matches inside a tier: long texts and late matches lose a little. */
function trim(score: number, text: string, start: number): number {
  return score - Math.min(40, text.length * 0.5) - Math.min(9, start * 0.25)
}

function range(start: number, length: number): number[] {
  return Array.from({ length }, (_, i) => start + i)
}

/** The best place where `word` occurs in `text` as one unbroken run, or null. Both lower-case; `original` keeps case. */
function runMatch(word: string, text: string, original: string): FuzzyMatch | null {
  let best: FuzzyMatch | null = null
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    const starts = startsWord(original, at)
    const ends = endsWord(original, at + word.length)
    let tier: number
    if (at === 0 && word.length === text.length) tier = SCORE_EXACT
    else if (at === 0 && ends) tier = SCORE_WORDS_AT_START
    else if (starts && ends) tier = SCORE_WORD
    else if (at === 0) tier = SCORE_PREFIX
    else if (starts) tier = SCORE_WORD_START
    else tier = SCORE_INSIDE
    const score = tier === SCORE_EXACT ? tier : trim(tier, text, at)
    if (!best || score > best.score) {
      best = { score, positions: range(at, word.length), loose: false, midWord: tier === SCORE_INSIDE }
    }
  }
  return best
}

/** How many letters it takes in the list of commands, which holds over two thousand titles: four of them ("andb") begin a pair of words in too many. */
const FEWEST_LETTERS_JOINED = 5

/** Words of `text` typed as one: "autoscal" in "AWS Auto Scaling". */
function joinedMatch(word: string, text: string, original: string): FuzzyMatch | null {
  const positions = typedAsOne(word, text, original, FEWEST_LETTERS_JOINED)
  return positions && { score: trim(SCORE_JOINED, text, positions[0]), positions, loose: false, midWord: false, asOne: true }
}

const POINT_MATCH = 1
const POINT_FOLLOWS = 2
const POINT_WORD_START = 2
const GAP_INNER = 0.05
const GAP_LEADING = 0.01

/**
 * The best way to find `word` in `text` as letters in order with gaps between them: prefers letters that
 * follow one another and letters that start words. Dynamic programming over (letter, position).
 */
function scatteredMatch(word: string, text: string, original: string): FuzzyMatch | null {
  const n = word.length
  const m = text.length
  if (n > m) return null
  // Most texts do not hold the word's letters in order at all: that is known before any table is made.
  for (let i = 0, j = 0; i < n; i++, j++) {
    j = text.indexOf(word[i], j)
    if (j < 0) return null
  }
  // best[i][j]: the best score with word[i] matched exactly at text[j]; from[i][j]: where word[i - 1] sat.
  const best: Float64Array[] = []
  const from: Int32Array[] = []
  for (let i = 0; i < n; i++) {
    best.push(new Float64Array(m).fill(Number.NEGATIVE_INFINITY))
    from.push(new Int32Array(m).fill(-1))
    // Each letter needs room for the letters before and after it.
    for (let j = i; j <= m - (n - i); j++) {
      if (text[j] !== word[i]) continue
      const points = POINT_MATCH + (startsWord(original, j) ? POINT_WORD_START : 0)
      if (i === 0) {
        best[i][j] = points - j * GAP_LEADING
        continue
      }
      for (let k = i - 1; k < j; k++) {
        const previous = best[i - 1][k]
        if (previous === Number.NEGATIVE_INFINITY) continue
        const candidate = previous + points + (k === j - 1 ? POINT_FOLLOWS : -(j - k - 1) * GAP_INNER)
        if (candidate > best[i][j]) {
          best[i][j] = candidate
          from[i][j] = k
        }
      }
    }
  }
  let end = -1
  for (let j = n - 1; j < m; j++) {
    if (best[n - 1][j] > (end < 0 ? Number.NEGATIVE_INFINITY : best[n - 1][end])) end = j
  }
  if (end < 0) return null
  const positions = new Array<number>(n)
  for (let i = n - 1, j = end; i >= 0; j = from[i][j], i--) positions[i] = j

  if (positions.every((p) => startsWord(original, p))) {
    return { score: trim(SCORE_INITIALS, text, positions[0]), positions, loose: false, midWord: false }
  }
  const ideal = n * (POINT_MATCH + POINT_WORD_START) + (n - 1) * POINT_FOLLOWS
  const quality = Math.max(0, Math.min(1, best[n - 1][end] / ideal))
  const score = SCORE_SCATTERED_MIN + (SCORE_SCATTERED_MAX - SCORE_SCATTERED_MIN) * quality
  return { score: trim(score, text, positions[0]), positions, loose: true, midWord: false }
}

/**
 * A text as it is compared: in lower case, and with the apostrophe a keyboard types. Names are written with the
 * typographic one ("Show this view’s panel") and people type the plain one; either finds the other. One
 * character stands for one, so the positions of a match are the same in the text as it is written.
 */
export function fold(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'")
}

/** The closer of two matches; either may be none. */
function better(a: FuzzyMatch | null, b: FuzzyMatch | null): FuzzyMatch | null {
  if (!a || !b) return a ?? b
  return b.score > a.score ? b : a
}

/** One word against a text. `runOnly`: letters with gaps between them are not looked for, for a caller that would not count them. */
function findWord(word: string, text: string, runOnly: boolean): FuzzyMatch | null {
  const needle = fold(word)
  if (needle.length === 0) return { score: 0, positions: [], loose: false, midWord: false }
  const haystack = fold(text)
  // Lower-casing can change a string's length in a few scripts; positions would then point at the wrong letters.
  const original = haystack.length === text.length ? text : haystack
  return runMatch(needle, haystack, original) ?? (runOnly ? null : scatteredMatch(needle, haystack, original))
}

/** Words of a text that are typed as one (`joinedMatch`). */
function findAsOne(word: string, text: string): FuzzyMatch | null {
  const haystack = fold(text)
  return joinedMatch(fold(word), haystack, haystack.length === text.length ? text : haystack)
}

/**
 * Matches one word (no spaces) against a text, case-insensitively.
 * @returns the score and which characters matched, or null when the word's letters are not all there in order
 */
export function matchWord(word: string, text: string): FuzzyMatch | null {
  return better(findWord(word, text, false), findAsOne(word, text))
}

/** Where in `text` the words start that `word` types as one; -1 where it types no words of it as one. */
export function typedAsOneAt(word: string, text: string): number {
  return findAsOne(word, text)?.positions[0] ?? -1
}

export interface SearchField {
  text: string
  /** How much a match in this field counts, relative to the first field: 1 for a name, less for keywords. */
  weight: number
  /**
   * Only an unbroken run of letters that begins a word counts in this field. For keywords and descriptions:
   * there, letters found inside some word ("red" in "hundred") or at the starts of words that merely follow
   * one another ("ctrl" in "corners … the … rotates … lifts") are a coincidence, not what was asked for.
   */
  wordStartsOnly?: boolean
  /**
   * Only a word that is the whole text counts in this field ("agent" for "Agent", not "ag" and not "agents").
   * For another name an item goes by: it stands in for the name when it is typed out, and is no reason to list
   * the item while it is still being typed.
   */
  wholeOnly?: boolean
}

/** The words of what was typed: it is cut at its spaces. */
export function typedWords(query: string): string[] {
  return query.trim().split(/\s+/).filter(Boolean)
}

/** How a typed word stands in the text that counted for it: only as letters of it in order, or from the start of a word, and then whole or not. */
function standing({ positions, asOne }: FuzzyMatch, text: string): Omit<WordFound, 'field'> {
  const begins = positions.length > 0 && isRun(positions) && startsWord(text, positions[0])
  const whole = (begins || asOne === true) && endsWord(text, positions[positions.length - 1] + 1)
  const inJoined = begins && positions[0] > 0 && isWordChar(text[positions[0] - 1])
  return { whole, begins, ...(asOne ? { asOne } : {}), ...(inJoined ? { inJoined } : {}) }
}

/** Where one typed word is found best among the fields of an item. */
interface BestIn {
  match: FuzzyMatch
  field: number
  /** The score of the match by the weight of its field. */
  score: number
  /** Where it stands in the first field, which is what a row shows: also where another field scored higher for it. */
  marks: readonly number[]
}

/** The best of what `look` finds in each field; the earlier field among equals. */
function bestOf(fields: readonly SearchField[], look: (field: SearchField) => FuzzyMatch | null): BestIn | null {
  let best: BestIn | null = null
  let marks: readonly number[] = []
  for (const [index, field] of fields.entries()) {
    const match = look(field)
    if (!match) continue
    if (index === 0) marks = match.positions
    const score = match.score * field.weight
    if (!best || score > best.score) best = { match, field: index, score, marks }
  }
  return best
}

/** A typed word in a field, by what counts there. */
function foundInField(word: string, field: SearchField, filler: boolean): FuzzyMatch | null {
  // The two lines below drop letters with gaps between them in a field of keywords or of another name.
  const match = findWord(word, field.text, Boolean(field.wordStartsOnly || field.wholeOnly))
  if (!match || (field.wordStartsOnly && (match.loose || match.midWord || !isRun(match.positions)))) return null
  if (field.wholeOnly && match.score !== SCORE_EXACT) return null
  // The letters of "it" or "for" turn up in almost any sentence, scattered or inside a word ("with"): that
  // is not the word. A filler counts where it stands as a word, or begins one.
  return filler && (match.loose || match.midWord) ? null : match
}

/** A typed word among the fields. Where it begins no word of the field it is found best in, it may be words of a name typed as one. */
function bestIn(word: string, fields: readonly SearchField[], filler: boolean): BestIn | null {
  const literal = bestOf(fields, (field) => foundInField(word, field, filler))
  if (filler || (literal && standing(literal.match, fields[literal.field].text).begins)) return literal
  const asOne = bestOf(fields, (field) => (field.wordStartsOnly || field.wholeOnly ? null : findAsOne(word, field.text)))
  return asOne && (!literal || asOne.score > literal.score) ? asOne : literal
}

/** A bonus for finding the words of the query next to each other, in the order typed, in the first field. */
const PHRASE_BONUS = 60

/**
 * Words that hold a sentence together without saying what is wanted. People type a command the way a button or
 * a menu words it ("Stop and clear the packets", "Also use it for"), and one name differs from another mostly
 * in these: such a word found nowhere in an item is no reason to leave the item out.
 */
const FILLERS = new Set(['a', 'an', 'the', 'this', 'that', 'it', 'its', 'and', 'or', 'to', 'of', 'for', 'in', 'on', 'with', 'by', 'as', 'is'])

/**
 * Matches a query of one or more words against the fields of an item. Every word has to match somewhere
 * (each in whichever field suits it best); the score is the average over the words, so more words narrow the
 * list without inflating it.
 *
 * Words of a name that are typed as one are looked for last, only where the word is no beginning of a word of any
 * field: a row that has the word itself is found by it.
 *
 * The one exception is a filler word ("the", "for", "it"…) typed among other words: when it is found nowhere,
 * or only as letters scattered through the text or inside another word, it counts for nothing instead of ruling
 * the item out. It still weighs on the average, so an item that does have the word comes before one that does not.
 *
 * @param fields the first field is the item's name: `positions` refer to it
 * @returns null when some word that matters matches nowhere, or when no word matched at all; else the match, which
 *   also says for each typed word which field counted for it and whether the word stands there whole
 */
export function matchQuery(query: string, fields: readonly SearchField[]): QueryMatch | null {
  const words = typedWords(query)
  if (words.length === 0) return { score: 0, positions: [], loose: false, midWord: false }
  let total = 0
  let loose = false
  let matched = 0
  const positions = new Set<number>()
  const found: WordFound[] = []
  for (const word of words) {
    // A filler can be left out only when something else was typed with it: "the" alone is on its way to "theme".
    const filler = words.length > 1 && FILLERS.has(word.toLowerCase())
    const best = bestIn(word, fields, filler)
    found.push(best ? { field: best.field, ...standing(best.match, fields[best.field].text) } : { field: -1, whole: false, begins: false })
    if (!best) {
      if (filler) continue
      return null
    }
    matched++
    total += best.score
    loose ||= best.match.loose
    for (const p of best.marks) positions.add(p)
  }
  if (matched === 0) return null
  let score = total / words.length
  if (words.length > 1 && fields.length > 0) {
    const phrase = fold(words.join(' '))
    if (fold(fields[0].text).includes(phrase)) score += PHRASE_BONUS
  }
  return { score, positions: [...positions].sort((a, b) => a - b), loose, midWord: false, words: found }
}
