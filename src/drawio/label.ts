import { cleanText } from '../model/line'

/** What a reference in an HTML label is read as: the five of XML and the blank that does not break. */
const REFERENCES: ReadonlyArray<readonly [name: string, read: string]> = [
  ['lt;', '<'],
  ['gt;', '>'],
  ['amp;', '&'],
  ['quot;', '"'],
  ['apos;', "'"],
  ['nbsp;', ' '],
]

const BREAK = /^br(?![a-z0-9])/i
const OPENS_A_TAG = /[a-z/!?]/i

/**
 * The words of an HTML label: its tags dropped, a `br` read as a line break, a reference read once (words that
 * spell a tag after that stay words). One pass: a tag that never closes stays words, and is looked for no further.
 */
export function wordsOfHtml(html: string): string {
  const lastClose = html.lastIndexOf('>')
  const words: string[] = []
  let from = 0
  let at = 0
  while (at < html.length) {
    const mark = html[at]
    const reference = mark === '&' ? REFERENCES.find(([name]) => html.startsWith(name, at + 1)) : undefined
    const tagEnd = mark === '<' && at < lastClose && OPENS_A_TAG.test(html.charAt(at + 1)) ? html.indexOf('>', at) : -1
    if (!reference && tagEnd < 0) {
      at++
      continue
    }
    words.push(html.slice(from, at))
    if (reference) {
      words.push(reference[1])
      at += 1 + reference[0].length
    } else {
      if (BREAK.test(html.slice(at + 1, tagEnd))) words.push('\n')
      at = tagEnd + 1
    }
    from = at
  }
  words.push(html.slice(from))
  return words.join('')
}

/** A label as a diagram keeps it: the words of an HTML label or the value as it is, cleaned as every text of a diagram is. */
export const labelOf = (value: string, html: boolean): string => cleanText(html ? wordsOfHtml(value) : value, 'label')
