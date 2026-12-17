import { MARK } from './mark'

const KEY = '"contentType"'
const SAID = `"${MARK}"`

const isBlank = (sign: string): boolean => sign === ' ' || sign === '\t' || sign === '\n' || sign === '\r'

/** The first place from `at` on that holds no blank. */
function pastBlanks(text: string, at: number): number {
  while (at < text.length && isBlank(text[at])) at++
  return at
}

/**
 * Whether the head of a file tells a Gliffy file: text that begins with a brace and holds the key, a colon and
 * the mark, with blanks and line breaks round the colon. A file that a wiki stores has no ending, so its bytes
 * must tell it. One walk from the left: each key is asked once, and the blanks after it are stepped once.
 */
export function toldByHead(text: string): boolean {
  if (!text.startsWith('{')) return false
  for (let key = text.indexOf(KEY); key >= 0; key = text.indexOf(KEY, key + KEY.length)) {
    const colon = pastBlanks(text, key + KEY.length)
    if (text[colon] === ':' && text.startsWith(SAID, pastBlanks(text, colon + 1))) return true
  }
  return false
}
