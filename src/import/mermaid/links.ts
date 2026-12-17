import { DEFAULT_EDGE_STYLE } from '../../model/defaults'
import type { ArrowHead } from '../../model/types'
import type { Drawn } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { idLength } from './nodes'
import { endsLine, isBlank, pastBlanks, runOf, seek, wordsUpTo } from './signs'
import type { Place } from './signs'
import { labelOfWords } from './words'

type Style = NonNullable<Drawn['connectors'][number]['style']>

/** A link as a statement writes it. `drawn: false`: it only holds two nodes together and makes no connector. */
export type Link = { drawn: true; style: Style; label?: string } | { drawn: false }

/** A line of a link: the sign that it is drawn with, twice at the least, and how a connector shows it. */
const LINES: ReadonlyArray<{ sign: string; style: Style }> = [
  { sign: '-', style: {} },
  { sign: '=', style: { width: 2 * DEFAULT_EDGE_STYLE.width } },
]
const DOTTED: Style = { dash: 'dotted' }
const HIDDEN = '~'
const HEADS: ReadonlyMap<string, ArrowHead> = new Map([['o', 'dot'], ['x', 'bar']]) // prettier-ignore

const beginsLine = (text: string, at: number): boolean => text.startsWith('--', at) || text.startsWith('-.', at) || text.startsWith('==', at)

/** The head that a link ends in at a place: `>`, or `o` or `x` where a blank, a word of the link or the end follows; 'none' where no head stands. */
function headAt(text: string, at: number): ArrowHead {
  if (text[at] === '>') return 'arrow'
  const after = text[at + 1]
  const ends = after === undefined || isBlank(after) || endsLine(after) || after === ';' || after === '|'
  return (ends && HEADS.get(text[at])) || 'none'
}

/** The line of a link from a place: its style, where it ends, and whether it is longer than a link need be. `open`: a short line with no head, after which words and the line's end follow. */
type Line = { style: Style; end: number; head: ArrowHead; longer: boolean; open?: string }

/** A line of one repeated sign: with a head two signs are enough, with none three. */
function plainLine(text: string, at: number, sign: string, style: Style): Line | null {
  const count = runOf(text, at, sign)
  const head = headAt(text, at + count)
  if (count < 2) return null
  if (head !== 'none') return { style, end: at + count + 1, head, longer: count > 2 }
  if (count > 2) return { style, end: at + count, head, longer: count > 3 }
  return { style, end: at + count, head, longer: false, open: sign + sign }
}

/** A dotted line: `-`, one dot or more, `-`. */
function dottedLine(text: string, at: number): Line | null {
  const dots = runOf(text, at + 1, '.')
  const after = at + 1 + dots
  if (text[after] !== '-') return dots === 1 ? { style: DOTTED, end: after, head: 'none', longer: false, open: '.-' } : null
  const head = headAt(text, after + 1)
  return { style: DOTTED, end: after + (head === 'none' ? 1 : 2), head, longer: dots > 1 }
}

function lineAt(text: string, at: number): Line | null {
  if (text.startsWith('-.', at)) return dottedLine(text, at)
  const line = LINES.find(({ sign }) => text[at] === sign)
  return line ? plainLine(text, at, line.sign, line.style) : null
}

/** The end of a line whose words stand in its middle (`-- words -->`): from the mark that closes the words. */
function closingLine(text: string, at: number, open: string): Line | null {
  const line = open === '.-' ? dottedLine(text, at - 1) : plainLine(text, at, open[0], {})
  return line && !line.open ? line : null
}

/**
 * The link at the place: an id of its own or none (read past), a head at its start or none, its line, its words in
 * either spelling. Null where none is read. What a connector does not carry is counted.
 */
export function linkAt(place: Place, said: Tally): Link | null {
  const { text } = place
  const named = idLength(place)
  if (text[place.at + named] === '@' && text[place.at + named + 1] !== '{') place.at += named + 1
  let at = place.at
  if (text[at] === HIDDEN) {
    const count = runOf(text, at, HIDDEN)
    if (count < 3) return null
    place.at = at + count
    leaveOut(said, 'layoutHints')
    return { drawn: false }
  }
  const start: ArrowHead = text[at] === '<' ? 'arrow' : ((beginsLine(text, at + 1) && HEADS.get(text[at])) || 'none')
  if (start !== 'none') at++
  const first = lineAt(text, at)
  if (!first) return null
  let line = first
  let words: string | undefined
  place.at = first.end
  if (first.open) {
    const closes = seek(place, [first.open])
    const last = closes && closingLine(text, closes.at, first.open)
    if (!closes || !last) return null
    words = text.slice(place.at, closes.at)
    line = { ...last, style: first.style }
    place.at = last.end
  } else if (text[pastBlanks(text, place.at)] === '|') {
    place.at = pastBlanks(text, place.at) + 1
    const read = wordsUpTo(place, ['|'])
    if (!read) return null
    words = read.words
  }
  const label = words === undefined ? '' : labelOfWords(words.trim(), said)
  if (line.longer) leaveOut(said, 'layoutHints')
  if (start === 'bar' || line.head === 'bar') leaveOut(said, 'styles')
  return { drawn: true, style: { ...(start !== 'none' && { arrowStart: start }), arrowEnd: line.head, ...line.style }, ...(label && { label }) }
}
