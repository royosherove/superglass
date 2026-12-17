import { labelOf } from '../../drawio/label'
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

/** Counts the pictures and the links that the tags of the words ask for. The tags themselves are taken off with the label's other tags. */
function countTags(words: string, said: Tally): void {
  for (let at = words.indexOf('<'); at >= 0; at = words.indexOf('<', at + 1)) {
    const name = words.slice(at + 1, at + 5).toLowerCase()
    if (name.startsWith('img')) leaveOut(said, 'pictures')
    else if (name === 'a' || name.startsWith('a ') || name.startsWith('a>')) leaveOut(said, 'links')
  }
}

/**
 * The label of the words of a node, a link or a subgraph: text, never markup. An icon, a picture and a link are
 * counted and gone, a tag is taken off and its words kept, a written line break breaks the line.
 */
export function labelOfWords(written: string, said: Tally): string {
  const markdown = written.length > 1 && written.startsWith(TICK) && written.endsWith(TICK)
  const words = withoutIcons(markdown ? withoutLinks(written.slice(1, -1), said) : written, said)
  countTags(words, said)
  return labelOf(words.split(LINE_BREAK_WRITTEN).join('\n'), true)
}
