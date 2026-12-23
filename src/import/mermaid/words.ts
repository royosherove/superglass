import { labelOf, wordsOfHtml } from '../../drawio/label'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'

/** A word that names an icon of a font: `fa:fa-car`. */
const ICON = /^fa[a-z]?:fa-/
const LINE_BREAK_WRITTEN = '\\n'
const TICK = '`'

/** The words without the icons that they name, each counted. */
function withoutIcons(words: string, said: Tally): string {
  if (!words.includes(':fa-')) return words
  const all = words.split(' ')
  const kept = all.filter((word) => !ICON.test(word))
  leaveOut(said, 'icons', all.length - kept.length)
  return kept.join(' ')
}

/** The words of a Markdown string with each link as its words alone: `[words](address)` keeps `words`. Each link is counted and its address read by nobody. */
function withoutLinks(words: string, said: Tally): string {
  const kept: string[] = []
  let from = 0
  for (;;) {
    const open = words.indexOf('[', from)
    const middle = open < 0 ? -1 : words.indexOf('](', open)
    const close = middle < 0 ? -1 : words.indexOf(')', middle)
    if (close < 0) break
    kept.push(words.slice(from, open), words.slice(open + 1, middle))
    leaveOut(said, 'links')
    from = close + 1
  }
  kept.push(words.slice(from))
  return kept.join('')
}

/** Whether nothing stands at a side of a mark of Markdown: the edge of the words, a blank or a line end. */
const isGap = (sign: string | undefined): boolean => sign === undefined || sign === ' ' || sign === '\t' || sign === '\n' || sign === '\r'

/**
 * The words of a Markdown string without its marks of bold and italic: a run of `*` or of `_` at the edge of a
 * word goes and the words stay. A run that stands alone (`2 * 3`), and a `_` inside a word, are no marks.
 */
function withoutMarks(words: string): string {
  const kept: string[] = []
  let from = 0
  let at = 0
  while (at < words.length) {
    const sign = words[at]
    if (sign !== '*' && sign !== '_') {
      at++
      continue
    }
    let after = at
    while (words[after] === sign) after++
    const before = isGap(words[at - 1])
    const behind = isGap(words[after])
    if (before === behind && (before || sign === '_')) {
      at = after
      continue
    }
    kept.push(words.slice(from, at))
    from = at = after
  }
  kept.push(words.slice(from))
  return kept.join('')
}

const OPENS_A_TAG = '<'
const CLOSES_A_TAG = '/'

const isLetter = (sign: string | undefined): boolean => sign !== undefined && ((sign >= 'a' && sign <= 'z') || (sign >= 'A' && sign <= 'Z'))

/** Whether the cleaning of a label keeps nothing of a sign: asked between two letters, where no edge of the label is trimmed with it. */
const drawsNothing = (sign: string): boolean => labelOf(`a${sign}a`, false) === 'aa'

/** The place after the signs from a place on that draw nothing. A pair of halves is one sign; a letter and a slash are asked of nobody. */
function pastUnseen(words: string, from: number): number {
  let at = from
  while (at < words.length && !isLetter(words[at]) && words[at] !== CLOSES_A_TAG) {
    const sign = String.fromCodePoint(words.codePointAt(at) as number)
    if (!drawsNothing(sign)) break
    at += sign.length
  }
  return at
}

/**
 * The words with every tag in sight: the signs that draw nothing are gone from between an angle sign and the name
 * of its tag, before the slash of a tag that closes and after it. The cleaning of the label would take them out
 * after the tags were sought. Such signs anywhere else stay for the cleaning, which reads them by their neighbours.
 * One walk: a run holds no angle sign, so no sign is asked twice.
 */
function withTagsInSight(words: string): string {
  const kept: string[] = []
  let from = 0
  /** Leaves out the signs from a place up to another, where there are any. */
  const cut = (run: number, end: number): void => {
    if (end === run) return
    kept.push(words.slice(from, run))
    from = end
  }
  for (let at = words.indexOf(OPENS_A_TAG); at >= 0; at = words.indexOf(OPENS_A_TAG, at + 1)) {
    const run = at + OPENS_A_TAG.length
    const end = pastUnseen(words, run)
    if (words[end] !== CLOSES_A_TAG) {
      if (isLetter(words[end])) cut(run, end)
      continue
    }
    cut(run, end)
    const name = pastUnseen(words, end + CLOSES_A_TAG.length)
    if (isLetter(words[name])) cut(end + CLOSES_A_TAG.length, name)
  }
  if (from === 0) return words
  kept.push(words.slice(from))
  return kept.join('')
}

/** Counts the pictures and the links that the tags of the words ask for. The tags themselves are taken off with the label's other tags. */
function countTags(words: string, said: Tally): void {
  for (let at = words.indexOf(OPENS_A_TAG); at >= 0; at = words.indexOf(OPENS_A_TAG, at + 1)) {
    const name = words.slice(at + 1, at + 5).toLowerCase()
    if (name.startsWith('img')) leaveOut(said, 'pictures')
    else if (name === 'a' || name.startsWith('a ') || name.startsWith('a>')) leaveOut(said, 'links')
  }
}

/** The signs that an entity code names by a word: `#quot;`. */
const NAMED: ReadonlyMap<string, string> = new Map([['quot', '"'], ['amp', '&'], ['lt', '<'], ['gt', '>'], ['apos', "'"], ['nbsp', ' ']]) // prettier-ignore
/** The most signs between the `#` and the `;` of an entity code. */
const CODE_SIGNS = 7
const LAST_CODE_POINT = 0x10ffff

/** The sign that an entity code names: a word of the fixed list, or the number of a code point. Null: it is no code. */
function signOf(code: string): string | null {
  const named = NAMED.get(code)
  if (named !== undefined) return named
  if (code === '') return null
  let point = 0
  for (const digit of code) {
    if (digit < '0' || digit > '9') return null
    point = point * 10 + Number(digit)
  }
  return point > LAST_CODE_POINT || (point >= 0xd800 && point <= 0xdfff) ? null : String.fromCodePoint(point)
}

/** The words with each entity code as the sign that it names (`#quot;`, `#35;`). A `#` that begins no code stays as it is written. */
function decoded(words: string): string {
  const kept: string[] = []
  let from = 0
  for (let at = words.indexOf('#'); at >= 0; at = words.indexOf('#', at + 1)) {
    const length = words.slice(at + 1, at + 2 + CODE_SIGNS).indexOf(';')
    const sign = length < 0 ? null : signOf(words.slice(at + 1, at + 1 + length))
    if (sign === null) continue
    kept.push(words.slice(from, at), sign)
    from = at + length + 2
    at = from - 1
  }
  kept.push(words.slice(from))
  return kept.join('')
}

/**
 * The label of the words of a node, a link or a subgraph: text, never markup. An icon, a picture and a link are
 * counted and gone, a tag is taken off and its words kept, past the signs that draw nothing before its name, a
 * written line break breaks the line, and the marks of a Markdown string go. An entity code is read last, so the sign that it names is a letter of the label.
 */
export function labelOfWords(written: string, said: Tally): string {
  const words = withTagsInSight(withoutMarkdown(written, said))
  countTags(words, said)
  return labelOf(decoded(wordsOfHtml(onLines(words))), false)
}

/**
 * The words of a line of a box, where a type is written between angle signs: text as a label is, but no tag is
 * read in it. Every angle sign is a letter of the line, so nothing of it is taken off or counted as a picture.
 */
export function lineOfWords(written: string, said: Tally): string {
  return labelOf(decoded(onLines(withoutMarkdown(written, said))), false)
}

/** The words without the icons that they name and, of a Markdown string, without its ticks, its links and its marks. */
function withoutMarkdown(written: string, said: Tally): string {
  const markdown = written.length > 1 && written.startsWith(TICK) && written.endsWith(TICK)
  return withoutIcons(markdown ? withoutMarks(withoutLinks(written.slice(1, -1), said)) : written, said)
}

/** The words with each written line break as the end of a line. */
const onLines = (words: string): string => words.split(LINE_BREAK_WRITTEN).join('\n')
