import { wordsOfHtml } from '../../drawio/label'
import { cutTo } from '../../model/line'
import { DOT_LIMITS } from './limits'

/** What stands for the escapes of a label that name a thing: `N` the node, `G` the graph, and on an edge `E`, `T` and `H`. */
export type Fills = ReadonlyMap<string, string>

/** What a label says, within the characters that may be kept; `cut`: it says more. */
export interface Said {
  text: string
  cut: boolean
}

/** The line breaks of a label and its backslash. */
const ESCAPES: ReadonlyMap<string, string> = new Map([
  ['n', '\n'],
  ['l', '\n'],
  ['r', '\n'],
  ['\\', '\\'],
])

/** The signs of a record that a backslash before them makes words: the ones that part its fields, and a blank. */
const WORDS_IN_A_RECORD: ReadonlySet<string> = new Set(['{', '}', '|', '<', '>', ' '])

/** How many signs of a label are read where `most` may be kept. */
const readOf = (most: number): number => most * DOT_LIMITS.labelRead

/** The stretch of a label that is read: it ends at a whole letter. */
const stretchOf = (raw: string, most: number): string => cutTo(raw, readOf(most))

/**
 * The first `most` characters of what a plain label says, read from a bounded stretch of it: a longer label
 * counts as cut. An escape is written out while the label is cut and never before, and what stands for it takes
 * no more room than is left; an escape that names nothing here stays as it is written. The cut never falls
 * inside a letter.
 */
export function said(raw: string, most: number, fills: Fills): Said {
  const read = stretchOf(raw, most)
  const longer = read.length < raw.length
  let out = ''
  let from = 0
  let at = read.indexOf('\\')
  for (; at >= 0 && at + 1 < read.length && out.length + at - from < most; at = read.indexOf('\\', at + 2)) {
    const as = ESCAPES.get(read[at + 1]) ?? fills.get(read[at + 1])
    if (as === undefined) continue
    const room = most - out.length - (at - from)
    out += read.slice(from, at)
    if (as.length > room) return { text: out + cutTo(as, room), cut: true }
    out += as
    from = at + 2
  }
  // Where the stretch ends between a backslash and its letter, that backslash is no word.
  const end = longer && at === read.length - 1 ? at : read.length
  const rest = most - out.length
  return { text: out + cutTo(read.slice(from, end), rest), cut: longer || end - from > rest }
}

/**
 * What the label of a record says: each field on a line of its own. A bar ends a field, the braces that turn the
 * fields and a port between angle brackets are no words, and a backslash before one of those signs makes it a
 * word. One walk to the right over a bounded stretch of the label.
 */
export function fieldsSaid(raw: string, most: number, fills: Fills): Said {
  const read = stretchOf(raw, most).length
  let out = ''
  /** Lays words up to one sign past what is kept: by that sign the cut tells a whole letter from half of one. */
  const lay = (words: string): void => {
    out += words.slice(0, most + 1 - out.length)
  }
  let at = 0
  while (at < read) {
    const sign = raw[at]
    if (sign === '\\' && at + 1 < read) {
      const next = raw[at + 1]
      lay(WORDS_IN_A_RECORD.has(next) ? next : (ESCAPES.get(next) ?? fills.get(next) ?? sign + next))
      at += 2
    } else if (sign === '<') {
      at++
      while (at < read && raw[at] !== '>') at += raw[at] === '\\' ? 2 : 1
      at++
    } else {
      if (sign === '|') lay('\n')
      else if (sign !== '{' && sign !== '}') lay(sign)
      at++
    }
  }
  const lines = cutTo(out, most)
    .split('\n')
    .map((line) => line.trim())
  return { text: lines.filter((line) => line !== '').join('\n'), cut: raw.length > read || out.length > most }
}

/**
 * The words of a label that stands between angle brackets, on the lines that it had: a row of a table is a line
 * and its cells stand side by side. No tag and nothing that a tag names is kept. A bounded stretch of the label
 * is read, up to the last tag that ends in it, so that no half of a tag is taken for words.
 */
export function wordsSaid(raw: string, most: number): Said {
  const read = readOf(most)
  const whole = raw.length <= read
  const words = wordsOfHtml(whole ? raw : raw.slice(0, raw.lastIndexOf('>', read - 1) + 1))
  return { text: cutTo(words, most), cut: !whole || words.length > most }
}
