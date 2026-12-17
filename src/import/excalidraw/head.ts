/** What the name of a library of shapes ends in: such a file is told by its name too, so that its reader can say what it is. */
export const LIBRARY_ENDINGS = ['.excalidrawlib'] as const

const KEY = '"type"'
const TYPE = '"excalidraw'

const isBlank = (sign: string | undefined): boolean => sign === ' ' || sign === '\t' || sign === '\n' || sign === '\r'

/** The first place from `at` on that holds no blank. */
function pastBlanks(text: string, at: number): number {
  while (isBlank(text[at])) at++
  return at
}

/**
 * Whether the first bytes of a file, as text, are those of an Excalidraw file: an object that holds the key
 * `type`, a colon and a word that begins `excalidraw` (a drawing, what is copied from one, a library). One walk
 * from the left: every `type` is asked once, and the search goes on behind it.
 */
export function isExcalidraw(text: string): boolean {
  if (!text.startsWith('{')) return false
  for (let at = text.indexOf(KEY); at >= 0; at = text.indexOf(KEY, at + KEY.length)) {
    const colon = pastBlanks(text, at + KEY.length)
    if (text[colon] === ':' && text.startsWith(TYPE, pastBlanks(text, colon + 1))) return true
  }
  return false
}
