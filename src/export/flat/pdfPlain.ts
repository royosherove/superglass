/*
 * THE FIRST RULE OF WHICH SVG PICTURE A PDF TAKES AS PIXELS: one function over the bytes that the count read, with
 * no reader of XML. The PDF's converter writes a picture's outlines from its own text, and certainly draws some
 * pictures otherwise than the stage shows them: such a picture goes into the PDF as the pixels that the hidden
 * frame drew (./pictures.ts). The rule errs to the side of pixels: whatever it cannot tell is no plain picture.
 * The count's own reading of what is plain takes this function's place.
 */

/** The elements that the converter draws otherwise than a browser, or not at all, in small letters. */
const DRAWN_OTHERWISE = 'style|text|a|switch|foreignobject|mask|filter|image|pattern'

/**
 * The opening of such an element, with or without a prefix, in any capitals. It is tried at each "<" alone, and a
 * name is read once from there: the search grows with the length of the text.
 */
const OPENS_ONE = new RegExp(`<(?:[\\w.-]+:)?(?:${DRAWN_OTHERWISE})(?![\\w.:-])`, 'i')

/** What may stand before the root of a picture, each with the letters that end it: an instruction, a comment, a document type. */
const BEFORE_THE_ROOT = [
  ['<?', '?>'],
  ['<!--', '-->'],
  ['<!DOCTYPE', '>'],
] as const

/** Where the root's opening stands in a text: behind blanks and what may stand before a root. -1 where one of those has no end. */
function rootAt(text: string): number {
  let at = 0
  for (;;) {
    while (at < text.length && text.charCodeAt(at) <= 0x20) at += 1
    const before = BEFORE_THE_ROOT.find(([opens]) => text.startsWith(opens, at))
    if (before === undefined) return at
    const end = text.indexOf(before[1], at)
    if (end < 0) return -1
    at = end + before[1].length
  }
}

/**
 * True where the text's root is an `svg` that names a view box. The root's opening is read to its first ">", and
 * what stands between quotation marks is taken out first: a view box that is named inside another value is none,
 * and an opening that is cut inside a value names none.
 */
function rootNamesAViewBox(text: string): boolean {
  const at = rootAt(text)
  const end = at < 0 ? -1 : text.indexOf('>', at)
  if (end < 0 || !/^<svg[\s/>]/.test(text.slice(at, at + 5))) return false
  const opening = text.slice(at, end).replace(/"[^"]*"|'[^']*'/g, '""')
  return /\sviewBox\s*=/.test(opening)
}

/**
 * True for a picture that a PDF takes as pixels, by its bytes: one that holds a byte past ASCII (the converter
 * reads a byte as a letter), a character reference or a declared name for a text (the bytes do not show what they
 * stand for), the opening of an element of `DRAWN_OTHERWISE`, or a root that names no view box (the converter does
 * not fit such a picture into its place).
 */
export function goesIntoAPdfAsPixels(bytes: Uint8Array): boolean {
  for (const byte of bytes) if (byte > 0x7f) return true
  const text = new TextDecoder().decode(bytes)
  return text.includes('&#') || text.includes('<!ENTITY') || OPENS_ONE.test(text) || !rootNamesAViewBox(text)
}
