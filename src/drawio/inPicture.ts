/**
 * WHERE A DRAWING STANDS IN A PICTURE. draw.io may save a drawing as an SVG picture whose own element carries the
 * whole draw.io file in one attribute, `content`, under the escapes of XML. Here the opening tag of that element
 * is walked to the value of that attribute. Nothing else of the picture is read.
 *
 * The bytes are a stranger's: ONE WALK FROM THE LEFT, which never goes back further than the name it has just
 * passed, reads each byte by its place and makes nothing. Whoever tells a file by its first bytes and whoever
 * takes the drawing out ask this one walk, so that they cannot differ on which attribute it is or where its
 * value begins. This file imports nothing, so that the teller loads none of the reader.
 *
 * A PICTURE IS WALKED ONLY WHERE IT IS WRITTEN IN UTF-8, so that the element the walk comes to is the element that
 * every reader of the picture comes to: a declaration that names another encoding, or a control byte before the
 * element, which no text of XML holds, and the svg element is not the first of such bytes.
 */

const TAB = 0x09
const LINE_FEED = 0x0a
const CARRIAGE_RETURN = 0x0d
const BLANK = 0x20
const DOUBLE_QUOTE = 0x22
const APOSTROPHE = 0x27
const SLASH = 0x2f
const LESS = 0x3c
const EQUALS_SIGN = 0x3d
const GREATER = 0x3e
const OPENING_BRACKET = 0x5b

/** The byte order mark of UTF-8, which may stand before everything. */
const BYTE_ORDER_MARK = String.fromCharCode(0xef, 0xbb, 0xbf)

/** What may stand before the element and ends at the first mark of its own: a declaration or an instruction, and a comment. */
const ENDS_AT_ITS_MARK = [
  { opens: '<?', closes: '?>' },
  { opens: '<!--', closes: '-->' },
] as const
const DOCTYPE = '<!DOCTYPE'
/** The declaration of XML, which stands before everything but the byte order mark, and the name under which it says how the bytes are written. */
const DECLARATION = '<?xml'
const ENCODING = 'encoding'
/** The one encoding in which a picture is walked, as a page names it, and in small letters. */
export const WRITTEN_IN = 'UTF-8'
const UTF_8 = WRITTEN_IN.toLowerCase()
const ELEMENT = '<svg'
const ATTRIBUTE = 'content'
const ESCAPED_LESS = '&lt;'
const ESCAPED_GREATER = '&gt;'

/**
 * Why the walk did not come to the attribute. `noSvg`: the svg element is not the first of bytes written in UTF-8; `declares`: a doctype with
 * a bracketed part stands before it; `broken`: its opening tag is not written as XML writes one; `none`: the tag
 * closed without the attribute; `open`: the bytes ended inside the tag.
 */
export type NotFound = 'noSvg' | 'declares' | 'broken' | 'none' | 'open'

/** How the walk ended: at the attribute, whose value begins at the byte `value` and ends at the next byte `quote`; or why not. */
export type InPicture = { found: true; value: number; quote: number } | { found: false; why: NotFound }

const NOT: { [Why in NotFound]: InPicture } = {
  noSvg: { found: false, why: 'noSvg' },
  declares: { found: false, why: 'declares' },
  broken: { found: false, why: 'broken' },
  none: { found: false, why: 'none' },
  open: { found: false, why: 'open' },
}

/** The white space of XML. */
const isSpace = (byte: number): boolean => byte === BLANK || byte === TAB || byte === LINE_FEED || byte === CARRIAGE_RETURN

const isQuote = (byte: number): boolean => byte === DOUBLE_QUOTE || byte === APOSTROPHE

/** Whether a byte ends the name of an attribute. */
const endsName = (byte: number): boolean => isSpace(byte) || isQuote(byte) || byte === EQUALS_SIGN || byte === GREATER || byte === SLASH || byte === LESS

function afterSpace(bytes: Uint8Array, at: number): number {
  while (at < bytes.length && isSpace(bytes[at])) at++
  return at
}

/** Whether `word`, of letters that are one byte each, stands at `at`. */
function standsAt(bytes: Uint8Array, word: string, at: number): boolean {
  for (let letter = 0; letter < word.length; letter++) if (bytes[at + letter] !== word.charCodeAt(letter)) return false
  return true
}

/** The place after the first `mark` from `from` on; -1 where the bytes end before one. */
function afterMark(bytes: Uint8Array, mark: string, from: number): number {
  for (let at = from; at + mark.length <= bytes.length; at++) if (standsAt(bytes, mark, at)) return at + mark.length
  return -1
}

/** What stands in place of a place: the bytes ended before the thing did; a doctype opens a bracketed part. */
const UNENDED = -1
const BRACKETED = -2

/**
 * The place after a doctype that opened before `from`: after its first `>`, where no bracketed part opens before
 * that. A quoted part, in either quote, runs to its like: nothing inside it ends the doctype or opens a
 * bracketed part, and bytes that end inside it leave the doctype unended.
 */
function afterDoctype(bytes: Uint8Array, from: number): number {
  let quote: number | null = null
  for (let at = from; at < bytes.length; at++) {
    const byte = bytes[at]
    if (quote !== null) {
      if (byte === quote) quote = null
    } else if (isQuote(byte)) quote = byte
    else if (byte === GREATER) return at + 1
    else if (byte === OPENING_BRACKET) return BRACKETED
  }
  return UNENDED
}

/** A capital letter of ASCII as its small one; any other byte as it is. */
const small = (byte: number): number => (byte >= 0x41 && byte <= 0x5a ? byte + 0x20 : byte)

/**
 * Whether a declaration opens at `at` that names an encoding other than UTF-8, in any capitals. No declaration,
 * and one that names no encoding, is of UTF-8.
 */
function declaresOther(bytes: Uint8Array, at: number): boolean {
  if (!standsAt(bytes, DECLARATION, at)) return false
  const named = attributesFrom(bytes, at + DECLARATION.length, ENCODING)
  if (!named.found) return false
  for (let letter = 0; letter < UTF_8.length; letter++) if (small(bytes[named.value + letter]) !== UTF_8.charCodeAt(letter)) return true
  return bytes[named.value + UTF_8.length] !== named.quote
}

/** Whether a control byte stands before `to`: any below a blank but the white space of XML. An encoding that switches its letters does so by one. */
function controlBefore(bytes: Uint8Array, to: number): boolean {
  for (let at = 0; at < to; at++) {
    const byte = bytes[at]
    if (byte < BLANK && !isSpace(byte)) return true
  }
  return false
}

/** The place after the name of the svg element, where that element is the first of bytes written in UTF-8; else why it is not. */
function afterElementName(bytes: Uint8Array): number | InPicture {
  let at = standsAt(bytes, BYTE_ORDER_MARK, 0) ? BYTE_ORDER_MARK.length : 0
  if (declaresOther(bytes, at)) return NOT.noSvg
  for (;;) {
    at = afterSpace(bytes, at)
    const before = ENDS_AT_ITS_MARK.find(({ opens }) => standsAt(bytes, opens, at))
    if (before !== undefined) at = afterMark(bytes, before.closes, at + before.opens.length)
    else if (standsAt(bytes, DOCTYPE, at)) at = afterDoctype(bytes, at + DOCTYPE.length)
    else break
    if (at === BRACKETED) return NOT.declares
    if (at === UNENDED) return NOT.noSvg
  }
  const after = at + ELEMENT.length
  const first = standsAt(bytes, ELEMENT, at) && after < bytes.length && (isSpace(bytes[after]) || bytes[after] === GREATER)
  return first && !controlBefore(bytes, at) ? after : NOT.noSvg
}

/**
 * Walks the attributes of an opening tag from `from`, a place after the name of the element or after the quote
 * that ends a value, attribute by attribute and quote by quote, in either quote of XML: to the value of the first
 * attribute of this name, or to the end of the tag where it has none or none is sought.
 */
function attributesFrom(bytes: Uint8Array, from: number, sought: null): Exclude<InPicture, { found: true }>
function attributesFrom(bytes: Uint8Array, from: number, sought: string): InPicture
function attributesFrom(bytes: Uint8Array, from: number, sought: string | null): InPicture {
  let at = from
  for (;;) {
    const spaced = afterSpace(bytes, at)
    if (spaced >= bytes.length) return NOT.open
    const first = bytes[spaced]
    if (first === GREATER) return NOT.none
    if (first === SLASH) return spaced + 1 >= bytes.length ? NOT.open : bytes[spaced + 1] === GREATER ? NOT.none : NOT.broken
    // An attribute stands after white space, and has a name.
    let ends = spaced
    while (ends < bytes.length && !endsName(bytes[ends])) ends++
    if (spaced === at || ends === spaced) return NOT.broken
    const equals = afterSpace(bytes, ends)
    if (equals >= bytes.length) return NOT.open
    if (bytes[equals] !== EQUALS_SIGN) return NOT.broken
    const opens = afterSpace(bytes, equals + 1)
    if (opens >= bytes.length) return NOT.open
    const quote = bytes[opens]
    if (!isQuote(quote)) return NOT.broken
    if (sought !== null && ends - spaced === sought.length && standsAt(bytes, sought, spaced)) return { found: true, value: opens + 1, quote }
    // The value of another attribute: on to the quote that ends it. XML writes no `<` in a value.
    at = opens + 1
    for (let byte = bytes[at]; at < bytes.length && byte !== quote; byte = bytes[++at]) if (byte === LESS) return NOT.broken
    if (at >= bytes.length) return NOT.open
    at++
  }
}

/**
 * Walks to the value of the first attribute `content` of the svg element. The same word in the value of another
 * attribute, before the element, after its tag, behind a prefix or as the end of a longer name is not that
 * attribute.
 */
export function contentOf(bytes: Uint8Array): InPicture {
  const named = afterElementName(bytes)
  return typeof named === 'number' ? attributesFrom(bytes, named, ATTRIBUTE) : named
}

/** How the opening tag goes on after the quote that ends a value, which stands before `from`: `none` where it closes as XML writes it; else why it does not. */
export function tagAfter(bytes: Uint8Array, from: number): NotFound {
  return attributesFrom(bytes, from, null).why
}

/**
 * Whether the bytes are of an SVG that carries a drawing, as far as they hold it: the value of the attribute
 * begins with the escaped `<` and one of `words`, the elements that a draw.io file begins with, and that word ends
 * at white space, at a slash or at the escaped `>`. Bytes that end before the word has ended do not say so.
 */
export function carriesDrawing(bytes: Uint8Array, words: readonly string[]): boolean {
  const place = contentOf(bytes)
  if (!place.found || !standsAt(bytes, ESCAPED_LESS, place.value)) return false
  const word = place.value + ESCAPED_LESS.length
  return words.some((one) => {
    const after = word + one.length
    return standsAt(bytes, one, word) && after < bytes.length && (isSpace(bytes[after]) || bytes[after] === SLASH || standsAt(bytes, ESCAPED_GREATER, after))
  })
}
