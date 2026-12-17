/**
 * Where the smallest parts of a DOT text end: blanks and comments, a bare word or a number, a quoted string, a
 * string between angle brackets. Each is one walk to the right. The head that tells the format and the scanner
 * of the reader both stand on these, so that telling a file loads no reader.
 */

const TAB = 0x09
const LINE_FEED = 0x0a
const RETURN = 0x0d
const SPACE = 0x20
const QUOTE = 0x22
const HASH = 0x23
const STAR = 0x2a
const MINUS = 0x2d
const POINT = 0x2e
const SLASH = 0x2f
const OPENS = 0x3c
const CLOSES = 0x3e
const BACKSLASH = 0x5c
const UNDERSCORE = 0x5f

const isBlank = (code: number): boolean => code === SPACE || (code >= TAB && code <= RETURN)
const isDigit = (code: number): boolean => code >= 0x30 && code <= 0x39
/** A sign that a bare word may begin with: a letter, an underscore, or any sign past the ASCII ones. */
const isLetter = (code: number): boolean =>
  (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || code === UNDERSCORE || code >= 0x80

/**
 * The place of the first sign at or after `at` that is no blank and stands in no comment (`//` and `#` to the end
 * of the line, and what stands between the two marks of a block comment). The length of the text where nothing
 * is left, and -1 where a block comment never closes.
 */
export function pastBlanks(text: string, at: number): number {
  const end = text.length
  while (at < end) {
    const code = text.charCodeAt(at)
    if (isBlank(code)) at++
    else if (code === HASH || (code === SLASH && text.charCodeAt(at + 1) === SLASH)) {
      while (at < end && text.charCodeAt(at) !== LINE_FEED && text.charCodeAt(at) !== RETURN) at++
    } else if (code === SLASH && text.charCodeAt(at + 1) === STAR) {
      const close = text.indexOf('*/', at + 2)
      if (close < 0) return -1
      at = close + 2
    } else break
  }
  return at
}

/** The place after the bare word or the number that begins at `at`; `at` itself where neither begins there. */
export function bareEnd(text: string, at: number): number {
  let to = at
  if (isLetter(text.charCodeAt(to))) {
    while (isLetter(text.charCodeAt(to)) || isDigit(text.charCodeAt(to))) to++
    return to
  }
  if (text.charCodeAt(to) === MINUS) to++
  const whole = to
  while (isDigit(text.charCodeAt(to))) to++
  if (text.charCodeAt(to) === POINT) {
    let part = to + 1
    while (isDigit(text.charCodeAt(part))) part++
    if (part - whole > 1) return part
  }
  return to > whole ? to : at
}

/** The place after the quote that closes the string opening at `at`; -1 where it never closes. A sign after a backslash closes nothing. */
export function quotedEnd(text: string, at: number): number {
  for (let to = at + 1; to < text.length; to++) {
    const code = text.charCodeAt(to)
    if (code === BACKSLASH) to++
    else if (code === QUOTE) return to + 1
  }
  return -1
}

/** The place after the angle bracket that closes the one opening at `at`, each bracket inside it matched by a count; -1 where it never closes. */
export function angledEnd(text: string, at: number): number {
  let open = 0
  for (let to = at; to < text.length; to++) {
    const code = text.charCodeAt(to)
    if (code === OPENS) open++
    else if (code === CLOSES && --open === 0) return to + 1
  }
  return -1
}

/** The place after the name that begins at `at`, whichever of the four ways it is written; `at` where none begins; -1 where it never closes. */
export function nameEnd(text: string, at: number): number {
  const code = text.charCodeAt(at)
  return code === QUOTE ? quotedEnd(text, at) : code === OPENS ? angledEnd(text, at) : bareEnd(text, at)
}
