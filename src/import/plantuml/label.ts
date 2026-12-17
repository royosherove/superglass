import { labelOf } from '../../drawio/label'
import { leaveOut, type Tally } from '../leftOut'

/** The first signs of a text, that many at the most: never cut through a sign that is written as a pair. */
export function firstSigns(text: string, most: number): string {
  if (text.length <= most) return text
  const last = text.charCodeAt(most - 1)
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? most - 1 : most)
}

/**
 * A label as a diagram keeps it. The two signs `\n` break the line. `[[address label]]` keeps its label and
 * loses its address, and a picture (`<img:…>`, `<$sprite>`) goes: no address of the file stays in the diagram.
 * One walk from the left; a mark that never closes stays words.
 */
export function labelWords(written: string, tally: Tally): string {
  const lastLink = written.lastIndexOf(']]')
  const lastAngle = written.lastIndexOf('>')
  const kept: string[] = []
  let from = 0
  let at = 0
  /** Keeps the words up to here and reads on from a later place. */
  const readOnFrom = (next: number): void => {
    kept.push(written.slice(from, at))
    from = at = next
  }
  while (at < written.length) {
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
    } else at++
  }
  readOnFrom(at)
  return labelOf(kept.join(''), false).trim()
}
