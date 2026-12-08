/*
 * A walk of a picture's text, made before a browser's XML parser is handed it. That parser takes time by the
 * number of elements and by how deep they stand, and what it builds of a text is the browser's own work: nothing
 * counts it. So the reader counts the text first, unit by unit and with no pattern, and refuses a picture that
 * asks the parser for too much. The count is of the text as an XML parser reads it and holds for no other: an
 * HTML parser builds elements that a text does not show, so a picture's text is handed to none.
 */

/** What the walk finds in a picture's text. */
export interface TextCount {
  /**
   * How often a name follows a "<", wherever that stands: in a comment, a style sheet or a quoted value too.
   * An XML parser makes no more elements of the text, unless the text declares some (`declares`); it can make fewer.
   */
  elements: number
  /** How many elements stand around the deepest one, as an XML parser reads the text. */
  deepest: number
  /**
   * True where the DOCTYPE declares more than names for plain texts: an XML parser builds elements, attributes
   * and text of such declarations that the text itself does not show.
   */
  declares: boolean
}

const QUOTE = 34
const PERCENT = 37
const AMPERSAND = 38
const APOSTROPHE = 39
const SLASH = 47
const LESS = 60
const GREATER = 62
const QUESTION = 63
const BRACKET_OPENS = 91
const BRACKET_CLOSES = 93

/** True for a unit that the name of an element can begin with for an XML parser. */
function beginsName(unit: number): boolean {
  return (unit >= 65 && unit <= 90) || (unit >= 97 && unit <= 122) || unit === 95 || unit === 58 || unit >= 128
}

/** The place after the next `closer`, looked for from `from`; the end of the text where nothing closes. */
function past(text: string, closer: string, from: number): number {
  const at = text.indexOf(closer, from)
  return at < 0 ? text.length : at + closer.length
}

/** The place after the quoted stretch that opens at `at`. */
function pastQuoted(text: string, at: number): number {
  return past(text, text[at], at + 1)
}

/** Where a start tag ends, read from after its name began, and whether it closes itself. Quoted values are passed over. */
function tagEnd(text: string, from: number): { at: number; closesItself: boolean } {
  for (let at = from; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit === QUOTE || unit === APOSTROPHE) at = pastQuoted(text, at) - 1
    else if (unit === GREATER) return { at: at + 1, closesItself: text.charCodeAt(at - 1) === SLASH }
  }
  return { at: text.length, closesItself: false }
}

/** True for a blank as XML knows it. */
function isBlank(unit: number): boolean {
  return unit === 32 || unit === 9 || unit === 10 || unit === 13
}

function pastBlanks(text: string, from: number): number {
  let at = from
  while (at < text.length && isBlank(text.charCodeAt(at))) at += 1
  return at
}

/** True for a unit that ends the name of an entity, as far as the walk follows one: a blank, a quotation mark, or the start or end of a tag. */
function endsName(unit: number): boolean {
  return isBlank(unit) || unit === QUOTE || unit === APOSTROPHE || unit === LESS || unit === GREATER
}

const ENTITY = '<!ENTITY'

/**
 * True where the declaration at this place names a plain text: "<!ENTITY", a name, and a text between quotation
 * marks. An entity that is kept outside the picture's text (SYSTEM, PUBLIC), with a file that no parser reads
 * (NDATA) or without, names none: what a parser does with it is not in the text to count.
 */
function namesPlainText(text: string, at: number): boolean {
  if (!text.startsWith(ENTITY, at)) return false
  const name = pastBlanks(text, at + ENTITY.length)
  let after = name
  while (after < text.length && !endsName(text.charCodeAt(after))) after += 1
  const value = text.charCodeAt(pastBlanks(text, after))
  return after > name && (value === QUOTE || value === APOSTROPHE)
}

/** True where the stretch holds what a parser can make markup of: a "<", or an "&" that may stand for one. */
function holdsMarkup(text: string, from: number, to: number): boolean {
  for (let at = from; at < to; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit === LESS || unit === AMPERSAND) return true
  }
  return false
}

/**
 * Reads a declaration from after its "<!" to its end. Of a DOCTYPE it reads what stands between the square
 * brackets: comments and instructions are passed over, and everything else must name a plain text, which is
 * an entity that is no parameter, whose value stands in the text itself and holds no markup.
 */
function declaration(text: string, from: number): { at: number; declares: boolean } {
  let declares = false
  let between = false
  for (let at = from; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit === QUOTE || unit === APOSTROPHE) {
      const end = pastQuoted(text, at)
      if (between && holdsMarkup(text, at + 1, end - 1)) declares = true
      at = end - 1
    } else if (unit === BRACKET_OPENS) {
      between = true
    } else if (unit === BRACKET_CLOSES) {
      between = false
    } else if (!between) {
      if (unit === GREATER) return { at: at + 1, declares }
    } else if (unit === PERCENT) {
      declares = true
    } else if (unit === LESS) {
      if (text.startsWith('<!--', at)) at = past(text, '-->', at + 4) - 1
      else if (text.startsWith('<?', at)) at = past(text, '?>', at + 2) - 1
      else if (!namesPlainText(text, at)) declares = true
    }
  }
  return { at: text.length, declares }
}

/**
 * The most that a text may ask of a parser: so many elements, and so many of them around one. The second is
 * as deep as the reader of pictures follows the nesting.
 */
export const TEXT_BOUNDS = { elements: 50_000, around: 500 }

/**
 * Why a text is not handed to a parser, each as the end of a sentence about the file. The first is said of a
 * text that begins more than so many elements: a "<" before a letter in a script, a style sheet or a comment is
 * counted as one, so the picture itself may hold fewer.
 */
export const BOUND_BROKEN = {
  'too-many': `it has more than ${TEXT_BOUNDS.elements.toLocaleString('en-US')} elements`,
  'too-deep': `its elements stand more than ${TEXT_BOUNDS.around} deep, one in the other`,
  declares: 'its DOCTYPE declares more than names for plain texts',
}
export type TextBound = keyof typeof BOUND_BROKEN

/** How often a name follows a "<" in the text. */
function begins(text: string): number {
  let found = 0
  for (let at = text.indexOf('<'); at >= 0; at = text.indexOf('<', at + 1)) {
    if (beginsName(text.charCodeAt(at + 1))) found += 1
  }
  return found
}

/**
 * Counts a picture's text. The depth follows the text as an XML parser reads it: an end tag in a comment, in a
 * CDATA section or in a quoted value closes nothing.
 */
export function countText(text: string): TextCount {
  let open = 0
  let most = 0
  let declares = false
  let at = text.indexOf('<')
  while (at >= 0 && at < text.length) {
    const next = text.charCodeAt(at + 1)
    if (next === SLASH) {
      open = Math.max(0, open - 1)
      at = past(text, '>', at + 2)
    } else if (next === QUESTION) {
      at = past(text, '?>', at + 2)
    } else if (text.startsWith('<!--', at)) {
      at = past(text, '-->', at + 4)
    } else if (text.startsWith('<![CDATA[', at)) {
      at = past(text, ']]>', at + 9)
    } else if (text.startsWith('<!', at)) {
      const end = declaration(text, at + 2)
      declares ||= end.declares
      at = end.at
    } else if (beginsName(next)) {
      open += 1
      most = Math.max(most, open)
      const end = tagEnd(text, at + 2)
      if (end.closesItself) open -= 1
      at = end.at
    } else {
      at += 1
    }
    at = text.indexOf('<', at)
  }
  return { elements: begins(text), deepest: Math.max(0, most - 1), declares }
}

/**
 * Whether a picture's text may be handed to a browser's XML parser at all: null where it may, else the bound
 * that it breaks. Asked before the text goes to that parser by any road: an image element reads an SVG picture
 * with it too.
 */
export function brokenBound(text: string): TextBound | null {
  const counted = countText(text)
  if (counted.declares) return 'declares'
  if (counted.elements > TEXT_BOUNDS.elements) return 'too-many'
  return counted.deepest > TEXT_BOUNDS.around ? 'too-deep' : null
}
