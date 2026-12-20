import { labelOf } from '../../drawio/label'
import { leaveOut, type Tally } from '../leftOut'

/** The first signs of a text, that many at the most: never cut through a sign that is written as a pair. */
export function firstSigns(text: string, most: number): string {
  if (text.length <= most) return text
  const last = text.charCodeAt(most - 1)
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? most - 1 : most)
}

/** The words that a mark of text in angle brackets begins with: `<b>`, `</b>`, `<color:red>`. A mark changes how words look and holds none. */
const MARK_WORDS: ReadonlySet<string> = new Set(['b', 'i', 'u', 's', 'w', 'color', 'back', 'size', 'font', 'strike', 'plain', 'sub', 'sup'])
const LONGEST_MARK_WORD = 6

/** The signs that, written twice, begin and end words of another look: `**bold**`, `//slanted//`. */
const PAIR_SIGNS = '*/_-~"'

const isLetter = (code: number): boolean => (code >= 65 && code <= 90) || (code >= 97 && code <= 122)

/**
 * Where a mark of text in angle brackets that begins at `at` ends; `at` where none begins there. A mark with a
 * value (`<color:red>`) is one only where an angle closes it: `lastAngle` is the place of the last `>`.
 */
function markEnd(written: string, at: number, lastAngle: number): number {
  const from = written[at + 1] === '/' ? at + 2 : at + 1
  let end = from
  while (end - from <= LONGEST_MARK_WORD && isLetter(written.charCodeAt(end))) end++
  if (!MARK_WORDS.has(written.slice(from, end).toLowerCase())) return at
  if (written[end] === '>') return end + 1
  return written[end] === ':' && at < lastAngle ? written.indexOf('>', end) + 1 : at
}

/**
 * A label as a diagram keeps it. The two signs `\n` break the line. `[[address label]]` keeps its label and
 * loses its address, and a picture (`<img:…>`, `<$sprite>`) goes: no address of the file stays in the diagram.
 * The marks of text go and their words stay: a mark in angle brackets, and a pair of signs that a later pair
 * closes (the two slashes after a colon, as in an address, are no pair). What stands in `<<` … `>>` is no mark.
 * A label that lost a mark is counted once. One walk from the left; a mark that never closes stays words.
 */
export const labelWords = (written: string, tally: Tally): string => labelPart(written, tally).trim()

/** A part of a label, cleaned by itself as a label is, with the blanks at its ends: the parts are joined to one label. */
export function labelPart(written: string, tally: Tally): string {
  const lastLink = written.lastIndexOf(']]')
  const lastAngle = written.lastIndexOf('>')
  /** The last place of each pair of signs, asked once for a sign: a pair before it is closed by a later one. */
  const lastPair = new Map<string, number>()
  const lastOf = (pair: string): number => lastPair.get(pair) ?? lastPair.set(pair, written.lastIndexOf(pair)).get(pair) ?? -1
  const openPairs = new Set<string>()
  const kept: string[] = []
  let marks = false
  let from = 0
  let at = 0
  /** Keeps the words up to here and reads on from a later place. */
  const readOnFrom = (next: number): void => {
    kept.push(written.slice(from, at))
    from = at = next
  }
  while (at < written.length) {
    const sign = written[at]
    const pair = sign === written[at + 1] && PAIR_SIGNS.includes(sign) ? sign + sign : ''
    const afterMark = sign === '<' && written[at - 1] !== '<' ? markEnd(written, at, lastAngle) : at
    if (written.startsWith('\\n', at)) {
      readOnFrom(at + 2)
      kept.push('\n')
    } else if (at < lastLink && written.startsWith('[[', at)) {
      const close = written.indexOf(']]', at + 2)
      const inside = written.slice(at + 2, close)
      const blank = inside.indexOf(' ')
      readOnFrom(close + 2)
      if (blank >= 0) kept.push(inside.slice(blank + 1).trim())
      leaveOut(tally, 'links')
    } else if (at < lastAngle && (written.startsWith('<img:', at) || written.startsWith('<img ', at) || written.startsWith('<$', at))) {
      readOnFrom(written.indexOf('>', at) + 1)
      leaveOut(tally, 'pictures')
    } else if (afterMark > at) {
      readOnFrom(afterMark)
      marks = true
    } else if (pair !== '' && !(pair === '//' && written[at - 1] === ':') && (openPairs.has(pair) || lastOf(pair) >= at + 2)) {
      if (!openPairs.delete(pair)) openPairs.add(pair)
      readOnFrom(at + 2)
      marks = true
    } else at += pair === '' ? 1 : 2
  }
  readOnFrom(at)
  if (marks) leaveOut(tally, 'styles')
  return labelOf(kept.join(''), false)
}
