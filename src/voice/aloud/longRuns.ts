/**
 * A long run of letters and digits that is no word, in a line that is to be read aloud by a speech service: a
 * key or a token of no known form, or a line of the body of a private key. Nobody misses such a run in what is
 * spoken. A hash, an id, a path and a long name are told apart from it and stay. A help and no promise.
 *
 * The line is a stranger's: the walk reads each sign of it a fixed few times.
 */

/** The shortest run that is judged. */
export const RUN_LEAST = 24
/** A part of a run is made of words where its pieces of one kind have so many signs on average, */
const PIECE_LEAST = 3
/** and where it holds no more runs of digits than this: `sha256Sum`, `Panel2`. A key that is counted out holds a digit at every sixth sign. */
const NUMBERS_MOST = 1
/** and no more pieces that begin with two capitals: `XMLHttp`. */
const ACRONYMS_MOST = 1
/** A part of so few signs is short. */
const SHORT_MOST = 3
/** One part of a name may be no word, where it is no longer than this: the hash in the name of a built file. */
const ODD_PART_MOST = 10
/** An id as the app makes one: a head of small letters, an underscore, and so many small letters and digits. */
const ID_HEAD_MOST = 3
const ID_SIGNS = 8

/** The shortest run at a line break that is judged where the line beside it was left out. */
const BREAK_LEAST = 8

const DIGIT = 1
const SMALL = 2
const CAPITAL = 3
const PARTS = 4

/** What a sign is in a run; 0 where it ends one. */
function kindOf(code: number): number {
  if (code >= 48 && code <= 57) return DIGIT
  if (code >= 97 && code <= 122) return SMALL
  if (code >= 65 && code <= 90) return CAPITAL
  // Plus, slash, equals, underscore and dash stand inside a run and part it.
  return code === 43 || code === 47 || code === 61 || code === 95 || code === 45 ? PARTS : 0
}

const isHex = (code: number): boolean => (code >= 48 && code <= 57) || (code >= 97 && code <= 102) || (code >= 65 && code <= 70)

/** Whether the part of a line from `from` to `to` is a number, hex digits alone, short, or made of words. */
function isPlain(line: string, from: number, to: number): boolean {
  const signs = to - from
  if (signs <= SHORT_MOST) return true
  let hex = true
  let pieces = 0
  let numbers = 0
  let acronyms = 0
  let before = 0
  let capitals = 0
  for (let at = from; at < to; at++) {
    const code = line.charCodeAt(at)
    const kind = kindOf(code)
    hex &&= isHex(code)
    // A capital before small letters begins a word with them: no new piece.
    if (kind !== before && !(before === CAPITAL && kind === SMALL)) {
      pieces++
      if (kind === DIGIT) numbers++
    }
    capitals = kind === CAPITAL ? capitals + 1 : 0
    if (capitals === 2) acronyms++
    before = kind
  }
  return hex || (signs >= PIECE_LEAST * pieces && numbers <= NUMBERS_MOST && acronyms <= ACRONYMS_MOST)
}

/** Whether the part from `from` to `to` is the second half of an id of the app: behind a short head of small letters and an underscore. */
function endsId(line: string, runFrom: number, from: number, to: number): boolean {
  if (to - from !== ID_SIGNS || from - 1 <= runFrom || line.charCodeAt(from - 1) !== 95) return false
  for (let at = from; at < to; at++) if (kindOf(line.charCodeAt(at)) === CAPITAL) return false
  let head = from - 1
  while (head > runFrom && from - head <= ID_HEAD_MOST + 1 && kindOf(line.charCodeAt(head - 1)) === SMALL) head--
  const headSigns = from - 1 - head
  return headSigns >= 1 && headSigns <= ID_HEAD_MOST && (head === runFrom || kindOf(line.charCodeAt(head - 1)) === PARTS)
}

/** Whether the run from `from` to `to` is a name: each of its parts is plain or ends an id, but one short part at the most. */
function isName(line: string, from: number, to: number): boolean {
  let odd = 0
  for (let at = from; at <= to; ) {
    let end = at
    while (end < to && kindOf(line.charCodeAt(end)) !== PARTS) end++
    if (end > at && !isPlain(line, at, end) && !endsId(line, from, at, end)) {
      if (end - at > ODD_PART_MOST || ++odd > 1) return false
    }
    at = end + 1
  }
  return true
}

/** Whether a line ends (or, where not `atEnd`, begins) in a sign of a run, blanks at that edge aside. */
export function runAtEdge(line: string, atEnd: boolean): boolean {
  const read = atEnd ? line.trimEnd() : line.trimStart()
  return read !== '' && kindOf(read.charCodeAt(atEnd ? read.length - 1 : 0)) !== 0
}

/** The word at one edge of a line, blanks at that edge aside: its last where `atEnd`, else its first. */
export function wordAtEdge(line: string, atEnd: boolean): string {
  const read = atEnd ? line.trimEnd() : line.trimStart()
  let from = atEnd ? read.length : 0
  let to = from
  if (atEnd) while (from > 0 && !/\s/.test(read[from - 1])) from--
  else while (to < read.length && !/\s/.test(read[to])) to++
  return read.slice(from, to)
}

/**
 * Whether the word at one edge of a line (its last where `atEnd`, else its first) holds a run of `BREAK_LEAST`
 * signs and more that is no name: what is left of a value that lay over a line break, where the line beside it
 * was left out. `walked` counts the signs that the walk reads.
 */
export function oddAtBreak(line: string, atEnd: boolean, walked: { signs: number } = { signs: 0 }): boolean {
  const word = wordAtEdge(line, atEnd)
  walked.signs += 3 * word.length
  for (let at = 0; at < word.length; ) {
    let end = at
    while (end < word.length && kindOf(word.charCodeAt(end)) !== 0) end++
    if (end - at >= BREAK_LEAST && !isName(word, at, end)) return true
    at = end + 1
  }
  return false
}

/** An ordinary word: small letters, capitals, or a capital and small letters, with the marks of a sentence around it. Each sign is read once. */
const ORDINARY_WORD = /^[("'`]*(?:[A-Z]?[a-z]+|[A-Z]+)[.,:;!?)"'`]*$/

/**
 * Whether two lines meet at their break as an ordinary word and a name: the word that ends the line above or
 * begins the line below is an ordinary word, and the word that it meets holds no run that is no name. Joined
 * they would read as one long run; apart they are a sentence and a hash, an id or a name of code beside it.
 */
export function wordMeetsName(above: string, below: string, walked: { signs: number } = { signs: 0 }): boolean {
  const [last, first] = [wordAtEdge(above, true), wordAtEdge(below, false)]
  walked.signs += last.length + first.length
  return (ORDINARY_WORD.test(first) && !oddAtBreak(above, true, walked)) || (ORDINARY_WORD.test(last) && !oddAtBreak(below, false, walked))
}

/**
 * Whether a line holds a run of `RUN_LEAST` signs and more (letters, digits, plus, slash, equals, underscore and
 * dash, with no blank) that holds a capital, a small letter and a digit and is no name. `walked` counts the
 * signs that the walk reads.
 */
export function holdsLongRun(line: string, walked: { signs: number } = { signs: 0 }): boolean {
  walked.signs += line.length
  for (let at = 0; at < line.length; ) {
    let end = at
    let kinds = 0
    for (let kind = kindOf(line.charCodeAt(end)); kind !== 0; kind = kindOf(line.charCodeAt(++end))) kinds |= 1 << kind
    const judged = end - at >= RUN_LEAST && (kinds & 0b1110) === 0b1110
    if (judged) {
      // A judged run is read twice more: by its parts, and for the head of an id.
      walked.signs += 2 * (end - at)
      if (!isName(line, at, end)) return true
    }
    at = end + 1
  }
  return false
}
