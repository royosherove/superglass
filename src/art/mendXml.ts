/*
 * A mender of a picture's text that an XML parser refuses. A picture that a person has is often not XML to the
 * letter: copied out of a web page, cut from a larger drawing, edited by hand. A browser's HTML parser forgives
 * all of that, but it copies and nests elements by rules of its own, so no count of the text says what it will
 * build. The reader of pictures therefore mends the everyday faults itself, in one walk of the text with no
 * pattern, and hands the mended text to the XML parser, which builds what the text shows and no more.
 *
 * What is mended, and nothing else:
 *   - what stands before the picture and after it is left out (a web page around it, a blank line before "<?xml");
 *   - a prefix that is used and not declared on the picture is declared there ("xlink:href", "inkscape:label");
 *   - an "&" that begins no reference XML knows becomes "&amp;" ("salt & pepper", "?a=1&b=2", "&nbsp;");
 *   - a "<" that begins no tag becomes "&lt;" ("less < more"), in a quoted value too;
 *   - an attribute's value without quotation marks gets them, and an attribute without a value gets an empty one;
 *   - HTML's elements that have no end tag ("<br>", "<img>") are closed where they stand.
 * An end tag that is missing or does not match, a name in other letters, an attribute said twice: the mended
 * text is still no XML, and the parser says so.
 */

const BANG = 33
const QUOTE = 34
const HASH = 35
const AMPERSAND = 38
const APOSTROPHE = 39
const SLASH = 47
const SEMICOLON = 59
const LESS = 60
const EQUALS = 61
const GREATER = 62
const QUESTION = 63

/** HTML's elements that never have an end tag: a page writes them open, XML wants them closed. */
const NEVER_ENDED = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const LONGEST_NEVER_ENDED = 6

/** The names that XML knows without a DOCTYPE, each with the ";" that ends it. */
const KNOWN_NAMES = ['amp;', 'lt;', 'gt;', 'quot;', 'apos;']
/** No number of a character is longer: "&#x10FFFF;" and "&#1114111;" are the longest. */
const LONGEST_NUMBER = 7

/** The most prefixes that are declared for one picture: each is one more thing said on its top element. */
export const MOST_PREFIXES = 16
/** What an undeclared prefix is declared as: the reader goes by names, so the namespace itself says nothing. */
const UNDECLARED = 'urn:undeclared'

function isBlank(unit: number): boolean {
  return unit === 32 || unit === 9 || unit === 10 || unit === 13 || unit === 12
}

/** True for a unit that the name of an element can begin with. */
function beginsName(unit: number): boolean {
  return (unit >= 65 && unit <= 90) || (unit >= 97 && unit <= 122) || unit === 95 || unit === 58 || unit >= 128
}

function isDigit(unit: number, hex: boolean): boolean {
  return (unit >= 48 && unit <= 57) || (hex && ((unit >= 65 && unit <= 70) || (unit >= 97 && unit <= 102)))
}

/** True where the "&" at this place begins a reference that XML reads without a DOCTYPE: one of its five names, or a character's number. */
function beginsReference(text: string, at: number): boolean {
  if (text.charCodeAt(at + 1) !== HASH) return KNOWN_NAMES.some((name) => text.startsWith(name, at + 1))
  const hex = text.charCodeAt(at + 2) === 120
  const from = at + (hex ? 3 : 2)
  let end = from
  while (end - from < LONGEST_NUMBER && isDigit(text.charCodeAt(end), hex)) end += 1
  return end > from && text.charCodeAt(end) === SEMICOLON
}

/** The place of the first unit from `from` on that ends a name: a blank, "=", ">" or "/". */
function nameEnd(text: string, from: number): number {
  let at = from
  for (; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (isBlank(unit) || unit === EQUALS || unit === GREATER || unit === SLASH) break
  }
  return at
}

function pastBlanks(text: string, from: number): number {
  let at = from
  while (at < text.length && isBlank(text.charCodeAt(at))) at += 1
  return at
}

/** The place after the next `closer`, looked for from `from`; the end of the text where nothing closes. */
function past(text: string, closer: string, from: number): number {
  const at = text.indexOf(closer, from)
  return at < 0 ? text.length : at + closer.length
}

/** Where the picture begins: the first "<svg" that is a start tag and stands in no comment; -1 where there is none. */
function pictureStart(text: string): number {
  for (let at = text.indexOf('<'); at >= 0; at = text.indexOf('<', at)) {
    if (text.startsWith('<!--', at)) {
      at = past(text, '-->', at + 4)
      continue
    }
    const after = text.charCodeAt(at + 4)
    if (text.startsWith('<svg', at) && (isBlank(after) || after === GREATER || after === SLASH)) return at
    at += 1
  }
  return -1
}

/** The mended text as it grows, and what the walk has met of prefixes. */
interface Mending {
  text: string
  /** The most units that the mended text may have. */
  most: number
  pieces: string[]
  /** The units written so far. */
  size: number
  /** How many elements stand open around the place of the walk. */
  open: number
  /** The piece that is kept free on the picture's top element for the prefixes nobody declared. */
  slot: number
  used: Set<string>
  declared: Set<string>
  /** How many prefixes that the picture's top element does not declare are used after it. */
  undeclared: number
}

/** True where the mending has failed already, whatever the rest of the text holds: nothing more is written. */
function isOver(mending: Mending): boolean {
  return mending.size > mending.most || mending.undeclared > MOST_PREFIXES
}

function write(mending: Mending, piece: string): void {
  mending.pieces.push(piece)
  mending.size += piece.length
}

/** How XML wants the unit at this place written where it cannot stand as it is, in a stretch with the quotation mark `around` it. */
function asXmlWantsIt(text: string, at: number, around: number | null): string | null {
  const unit = text.charCodeAt(at)
  if (unit === AMPERSAND) return beginsReference(text, at) ? null : '&amp;'
  if (unit === LESS) return '&lt;'
  return unit === around ? '&quot;' : null
}

/**
 * Writes a stretch that holds no tag: the text between two tags, or an attribute's value. An "&" that begins no
 * reference and a "<" are written as XML wants them, and so is the quotation mark that will stand around the value.
 */
function writePlain(mending: Mending, from: number, to: number, around: number | null): void {
  const { text } = mending
  let kept = from
  for (let at = from; at < to; at += 1) {
    const mended = asXmlWantsIt(text, at, around)
    if (mended === null) continue
    write(mending, text.slice(kept, at))
    write(mending, mended)
    kept = at + 1
    if (isOver(mending)) return
  }
  write(mending, text.slice(kept, to))
}

function notePrefix(mending: Mending, name: string, onTop: boolean): void {
  const colon = name.indexOf(':')
  if (colon <= 0) return
  const prefix = name.slice(0, colon)
  if (prefix === 'xmlns') {
    if (onTop) mending.declared.add(name.slice(colon + 1))
  } else if (prefix !== 'xml' && !mending.used.has(prefix)) {
    mending.used.add(prefix)
    // Once the top element is read, what it declares is known.
    if (mending.open > 0 && !mending.declared.has(prefix)) mending.undeclared += 1
  }
}

/** Writes an attribute's value, read from after its "=", and answers the place after it; -1 where a quoted value never ends. */
function writeValue(mending: Mending, from: number): number {
  const { text } = mending
  const mark = text.charCodeAt(from)
  if (mark === QUOTE || mark === APOSTROPHE) {
    const close = text.indexOf(text[from], from + 1)
    if (close < 0) return -1
    write(mending, text[from])
    writePlain(mending, from + 1, close, null)
    write(mending, text[from])
    return close + 1
  }
  let end = from
  while (end < text.length && !isBlank(text.charCodeAt(end)) && text.charCodeAt(end) !== GREATER) end += 1
  // A "/" that stands before the ">" closes the element; it is not the value's last letter.
  if (end > from && text.charCodeAt(end) === GREATER && text.charCodeAt(end - 1) === SLASH) end -= 1
  write(mending, '"')
  writePlain(mending, from, end, QUOTE)
  write(mending, '"')
  return end
}

/**
 * Writes the start tag that begins at `from` and answers the place after it; -1 where the tag never ends, or where
 * the mending fails before its end.
 */
function writeStartTag(mending: Mending, from: number): number {
  const { text } = mending
  const onTop = mending.open === 0
  const named = nameEnd(text, from + 1)
  const name = text.slice(from + 1, named)
  write(mending, `<${name}`)
  notePrefix(mending, name, false)
  if (onTop) {
    mending.slot = mending.pieces.length
    write(mending, '')
  }
  let closesItself = false
  let at = named
  for (;;) {
    at = pastBlanks(text, at)
    if (at >= text.length || isOver(mending)) return -1
    const unit = text.charCodeAt(at)
    if (unit === GREATER || (unit === SLASH && text.charCodeAt(at + 1) === GREATER)) {
      closesItself = unit === SLASH
      at += closesItself ? 2 : 1
      break
    }
    const end = nameEnd(text, at)
    if (end === at) {
      // A "/" or an "=" that belongs to nothing: left out.
      at += 1
      continue
    }
    const attribute = text.slice(at, end)
    notePrefix(mending, attribute, onTop)
    write(mending, ` ${attribute}=`)
    at = pastBlanks(text, end)
    if (text.charCodeAt(at) !== EQUALS) {
      write(mending, '""')
      continue
    }
    at = writeValue(mending, pastBlanks(text, at + 1))
    if (at < 0) return -1
  }
  const neverEnded = name.length <= LONGEST_NEVER_ENDED && NEVER_ENDED.has(name.toLowerCase())
  write(mending, closesItself || neverEnded ? '/>' : '>')
  if (!closesItself && !neverEnded) mending.open += 1
  return at
}

/** Writes the end tag that begins at `from`, unless it is of an element that never has one, and answers the place after it. */
function writeEndTag(mending: Mending, from: number): number {
  const { text } = mending
  const end = past(text, '>', from + 2)
  const name = text.slice(from + 2, nameEnd(text, from + 2))
  if (name.length <= LONGEST_NEVER_ENDED && NEVER_ENDED.has(name.toLowerCase())) return end
  write(mending, text.slice(from, end))
  mending.open -= 1
  return end
}

/** What stands in the text as it is, each from its opening to its closing: a comment, a CDATA section, an instruction, a declaration. */
const KEPT_WHOLE: [opens: string, closes: string][] = [
  ['<!--', '-->'],
  ['<![CDATA[', ']]>'],
  ['<?', '?>'],
  ['<!', '>'],
]

/** Writes what begins with the "<" at `from` and answers the place after it; -1 where it cannot be mended. */
function writeMarkup(mending: Mending, from: number): number {
  const { text } = mending
  const next = text.charCodeAt(from + 1)
  if (next === SLASH) return writeEndTag(mending, from)
  if (beginsName(next)) return writeStartTag(mending, from)
  const whole = next === BANG || next === QUESTION ? KEPT_WHOLE.find(([opens]) => text.startsWith(opens, from)) : undefined
  if (!whole) {
    write(mending, '&lt;')
    return from + 1
  }
  const end = past(text, whole[1], from + whole[0].length)
  write(mending, text.slice(from, end))
  return end
}

/**
 * The picture in a text that is not well-formed XML, with its everyday faults mended: the stretch from the first
 * "<svg" to the end tag that closes it. Null where the text holds no picture, where the picture or one of its tags
 * never ends, where it uses more than `MOST_PREFIXES` prefixes that it does not declare, and where the mended text
 * would be longer than `most` units. Every step of the walk goes forward, so its work grows with the text and no
 * faster, and it writes no more once the mending has failed.
 */
export function mendXml(text: string, most: number): string | null {
  const start = pictureStart(text)
  if (start < 0) return null
  const mending: Mending = { text, most, pieces: [], size: 0, open: 0, slot: 0, used: new Set(), declared: new Set(), undeclared: 0 }
  let at = writeStartTag(mending, start)
  while (at >= 0 && mending.open > 0 && !isOver(mending)) {
    if (at >= text.length) return null
    const tag = text.indexOf('<', at)
    writePlain(mending, at, tag < 0 ? text.length : tag, null)
    at = tag < 0 ? text.length : writeMarkup(mending, tag)
  }
  if (at < 0) return null
  const missing = [...mending.used].filter((prefix) => !mending.declared.has(prefix))
  if (missing.length > MOST_PREFIXES) return null
  const declarations = missing.map((prefix) => ` xmlns:${prefix}="${UNDECLARED}"`).join('')
  if (mending.size + declarations.length > most) return null
  mending.pieces[mending.slot] = declarations
  return mending.pieces.join('')
}
