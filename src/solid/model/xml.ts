/**
 * XML, WALKED AS BYTES WHILE THEY ARRIVE. The elements, their attributes and the attributes' values are told one
 * at a time to whoever listens, and nothing of the file's length is ever held: what is carried from one piece of
 * the file to the next is where the walk stands, the name and the value in hand, and one number for each element
 * that is open. No text is made of a file's bytes.
 *
 * A DOCUMENT TYPE IS REFUSED, and with it everything a file could declare: no entity is ever grown. The five that
 * XML itself has (`&lt;` `&gt;` `&amp;` `&quot;` `&apos;`) are read in a value; any other reference leaves the
 * value not whole. Text between elements is stepped over, unless whoever listens asks for it: then what stands in
 * an element that holds no element, where it is one word of at most 32 bytes, as a number is written, is told
 * when the element ends. Comments, CDATA and processing instructions are stepped over.
 *
 * A CALLER MAY ASK TWO THINGS MORE OF A WALK (`XmlAsks`); a walk that asks nothing does neither. A bound of its
 * own on the bytes of a value that are kept. And numbered references in a value (`&#10;`, `&#xA;`): each is read
 * once, as the one character that it names, where XML allows that character and it is no control but a tab, a
 * line feed or a carriage return; any other numbered reference leaves the value not whole, as a walk that asks
 * nothing leaves it for every numbered reference. A value never holds more bytes than the file wrote for it.
 */
import { isBlank, isLineEnd } from './bytes'

export const XML_LIMITS = {
  /** Bytes of a name that are kept: a longer one is told as not whole. */
  nameBytes: 64,
  /** Bytes of a value that are kept: a longer one is told as not whole. */
  valueBytes: 512,
  /** Elements that are open inside each other. */
  depth: 64,
  /** Bytes of an element's text that are kept, where it is listened for: a longer one is told as not whole. */
  textBytes: 32,
} as const

/** The most bytes of a value that a caller may ask a walk to keep. */
export const XML_MOST_VALUE_BYTES = 65_536

/** What a caller may ask of a walk beside its listener. */
export interface XmlAsks {
  /** Bytes of a value that are kept, in place of `XML_LIMITS.valueBytes`: a whole number from 1 to `XML_MOST_VALUE_BYTES`. */
  valueBytes?: number
  /** Numbered references are read in a value. */
  numbered?: boolean
}

/** A name or a value in hand. It is the walker's own and is written over by the next one: read it at once. */
export interface Held {
  bytes: Uint8Array
  length: number
  /** False where it was longer than is kept, or held a reference that is not read: it is then no number and no reference. */
  whole: boolean
}

/** Who is told what the walk meets. An answer of false refuses the file and ends the walk. */
export interface XmlListener {
  /** An element begins: its name without its prefix (`m:color` is told as `color`). */
  begins(name: Held): boolean
  /** An attribute of the element that began last: its name as it is written, and its value. */
  attribute(name: Held, value: Held): boolean
  /** Every attribute of that element has been told. */
  begun(): boolean
  /** The innermost open element ends. */
  ends(): boolean
  /**
   * The innermost open element ends next, and this stood in it since its last tag: one word, told as not whole
   * where it was longer than is kept or more than one word. A listener that has no such answer reads no text, and
   * text is then stepped over without a look.
   */
  holds?(words: Held): boolean
  /** Text stands in these bytes of the file, counted from the first byte that the walk took: told as it is met, whichever element is open. */
  stands?(from: number, to: number): void
}

const LESS = 0x3c
const GREATER = 0x3e
const SLASH = 0x2f
const BANG = 0x21
const QUESTION = 0x3f
const EQUALS_SIGN = 0x3d
const DOUBLE_QUOTE = 0x22
const APOSTROPHE = 0x27
const AMPERSAND = 0x26
const SEMICOLON = 0x3b
const COLON = 0x3a
const HASH = 0x23
const SMALL_X = 0x78
const DASH = 0x2d
const CLOSING_BRACKET = 0x5d

/** How a comment and a CDATA section go on after `<!`. Anything else after it is a declaration. */
const COMMENT_OPENS = [DASH, DASH]
const CDATA_OPENS = [0x5b, 0x43, 0x44, 0x41, 0x54, 0x41, 0x5b]

/** The five references XML itself has, their letters as one number, and the byte each stands for. */
const REFERENCES = [
  [0x6c74, LESS],
  [0x6774, GREATER],
  [0x616d70, AMPERSAND],
  [0x71756f74, DOUBLE_QUOTE],
  [0x61706f73, APOSTROPHE],
]
const REFERENCE_LETTERS = 4
/** The letters of a numbered reference between its ampersand and its semicolon: the last character fits in both writings. */
const NUMBERED_LETTERS = 8
/** How a numbered reference is written, where it is one: in tens, in sixteens, or with a letter that is no digit of its writing. */
const NOT_NUMBERED = 0
const TENS = 10
const SIXTEENS = 16
const NOT_READ = -1
/** The first byte of a character of so many bytes, before the bits of the character that it carries. */
const FIRST_BYTE = [0, 0, 0xc0, 0xe0, 0xf0]

/** Where the walk stands. */
const TEXT = 0
const TAG = 1
const NAME = 2
const INSIDE = 3
const ATTRIBUTE = 4
const EQUALS = 5
const QUOTE = 6
const VALUE = 7
const ENTITY = 8
const CLOSING = 9
const END = 10
const END_TAIL = 11
const MARK = 12
const COMMENT = 13
const CDATA = 14
const INSTRUCTION = 15
const REFUSED = 16
/** In a value that a character did not fit in, and in a reference there: nothing more of that value is kept. */
const PAST = 17
const PAST_ENTITY = 18

const NOUGHT = 0x30

const isSpace = (byte: number): boolean => isBlank(byte) || isLineEnd(byte)

const isNameByte = (byte: number): boolean =>
  byte > 0x20 && byte !== LESS && byte !== GREATER && byte !== SLASH && byte !== EQUALS_SIGN && byte !== DOUBLE_QUOTE && byte !== APOSTROPHE && byte !== AMPERSAND

/** What a byte is worth as a digit of a writing in tens or in sixteens; -1 where it is none. */
function digitOf(byte: number, radix: number): number {
  const letter = byte | 0x20
  const digit = byte >= NOUGHT && byte <= 0x39 ? byte - NOUGHT : letter >= 0x61 && letter <= 0x66 ? letter - 0x57 : -1
  return digit < radix ? digit : -1
}

/** Whether a numbered reference may give this character: one that XML allows and that is no control but a tab, a line feed or a carriage return. */
const isRead = (point: number): boolean =>
  point === 0x09 || point === 0x0a || point === 0x0d || (point >= 0x20 && point <= 0x7e) || (point >= 0xa0 && point <= 0xd7ff) || (point >= 0xe000 && point <= 0xfffd) || (point >= 0x10000 && point <= 0x10ffff)

/** The bytes of a value that a walk keeps: what its caller asks, which is the caller's to get right. */
function valueBytesOf(asked: number | undefined): number {
  if (asked === undefined) return XML_LIMITS.valueBytes
  if (!Number.isInteger(asked) || asked < 1 || asked > XML_MOST_VALUE_BYTES) throw new RangeError(`A walk keeps from 1 to ${XML_MOST_VALUE_BYTES} bytes of a value, not ${asked}.`)
  return asked
}

const held = (bytes: number): Held => ({ bytes: new Uint8Array(bytes), length: 0, whole: true })

function begin(what: Held): void {
  what.length = 0
  what.whole = true
}

function add(to: Held, byte: number): void {
  if (to.length < to.bytes.length) to.bytes[to.length++] = byte
  else to.whole = false
}

/** Whether a name or a value in hand is this word. */
export function is(held: Held, word: string): boolean {
  if (held.length !== word.length || !held.whole) return false
  for (let at = 0; at < word.length; at++) if (held.bytes[at] !== word.charCodeAt(at)) return false
  return true
}

/**
 * The rows of a reader's table of the elements it reads, by the place each lies in: a row's first number. A walk
 * that knows its place holds a name against the rows of that place alone, however many elements its reader reads.
 */
export function byPlace<Row extends readonly [inside: number, ...rest: unknown[]]>(rows: readonly Row[], places: number): ReadonlyArray<readonly Row[]> {
  return Array.from({ length: places }, (_, place) => rows.filter(([inside]) => inside === place))
}

/** Whether a name or a value in hand ends with this word. */
export function endsWith(held: Held, word: string): boolean {
  const from = held.length - word.length
  if (from < 0 || !held.whole) return false
  for (let at = 0; at < word.length; at++) if (held.bytes[from + at] !== word.charCodeAt(at)) return false
  return true
}

/** A whole number of ten digits at the most, as an id or an index is written; -1 where the value is none. */
export function wholeOf(value: Held): number {
  if (!value.whole || value.length === 0 || value.length > 10) return -1
  let whole = 0
  for (let at = 0; at < value.length; at++) {
    const digit = value.bytes[at] - NOUGHT
    if (digit < 0 || digit > 9) return -1
    whole = 10 * whole + digit
  }
  return whole
}

export class XmlWalk {
  private readonly listener: XmlListener
  private state = TEXT
  private readonly name: Held
  private readonly value: Held
  /** A number made of all the bytes of the name in hand: an end tag is held against its start by it. */
  private hash = 0
  /** That number for each element that is open. */
  private readonly open: Int32Array
  private depth = 0
  /** The one outermost element has ended. */
  private rooted = false
  /** The bytes taken before the slice in hand, and how many of all the bytes that element had ended by: none while it is open. */
  private taken = 0
  private rootEnd = 0
  private quote = 0
  /** How far a run of bytes has come: of an opening after `<!`, of the bytes that end what is stepped over, of a reference's letters. */
  private run = 0
  private opening = COMMENT_OPENS
  private reference = 0
  /** Whether numbered references are read, how the one in hand is written, and the number that its digits have made: -1 before its first digit. */
  private readonly numbered: boolean
  private radix = NOT_NUMBERED
  private point = -1
  /** What stands between the tags since the last one, where it is listened for, and whether a blank has ended its word. */
  private readonly words: Held
  private wordEnded = false

  constructor(listener: XmlListener, asks: XmlAsks = {}) {
    this.listener = listener
    this.numbered = asks.numbered === true
    this.name = held(XML_LIMITS.nameBytes)
    this.value = held(valueBytesOf(asks.valueBytes))
    this.open = new Int32Array(XML_LIMITS.depth)
    this.words = held(XML_LIMITS.textBytes)
  }

  /** Walks the next bytes of the file. False once the file is refused, and from then on. */
  take(bytes: Uint8Array): boolean {
    let at = 0
    while (at < bytes.length) {
      if (this.state === TEXT) {
        const tag = bytes.indexOf(LESS, at)
        const end = tag < 0 ? bytes.length : tag
        if (this.listener.holds) this.gather(bytes, at, end)
        if (end > at) this.listener.stands?.(this.taken + at, this.taken + end)
        if (tag < 0) break
        this.state = TAG
        at = tag + 1
      } else if (!this.step(bytes[at++])) {
        this.state = REFUSED
        return false
      } else if (this.rooted && this.rootEnd === 0) this.rootEnd = this.taken + at
    }
    this.taken += bytes.length
    return true
  }

  /** How many of the bytes taken the one outermost element had ended by; 0 while it has not ended. */
  rootedBy(): number {
    return this.rootEnd
  }

  /** Whether the bytes taken end where XML may end: after its one outermost element. */
  whole(): boolean {
    return this.state === TEXT && this.rooted
  }

  private step(byte: number): boolean {
    switch (this.state) {
      case TAG:
        return this.tag(byte)
      case NAME:
        if (isNameByte(byte)) return this.named(byte)
        if (!this.listener.begins(this.name)) return false
        this.open[this.depth++] = this.hash
        return this.inside(byte)
      case INSIDE:
        return this.inside(byte)
      case ATTRIBUTE:
        if (isNameByte(byte)) add(this.name, byte)
        else if (byte === EQUALS_SIGN) this.state = QUOTE
        else if (isSpace(byte)) this.state = EQUALS
        else return false
        return true
      case EQUALS:
        if (byte === EQUALS_SIGN) this.state = QUOTE
        return byte === EQUALS_SIGN || isSpace(byte)
      case QUOTE:
        if (byte !== DOUBLE_QUOTE && byte !== APOSTROPHE) return isSpace(byte)
        this.quote = byte
        begin(this.value)
        this.state = VALUE
        return true
      case VALUE:
        return this.valued(byte)
      case ENTITY:
        if (byte === this.quote || byte === LESS) return false
        if (byte === SEMICOLON) this.referred()
        else {
          this.reference = ++this.run > REFERENCE_LETTERS ? -1 : this.reference * 256 + byte
          if (this.numbered) this.digit(byte)
        }
        return true
      case PAST:
        if (byte === this.quote) return this.told()
        if (byte === AMPERSAND) this.state = PAST_ENTITY
        return byte !== LESS
      case PAST_ENTITY:
        if (byte === SEMICOLON) this.state = PAST
        return byte !== this.quote && byte !== LESS
      case CLOSING:
        if (byte !== GREATER) return false
        this.depth--
        this.forget(false)
        return this.listener.begun() && this.ended()
      case END:
        if (!isNameByte(byte)) return this.endTail(byte)
        this.hash = (Math.imul(this.hash, 31) + byte) | 0
        return true
      case END_TAIL:
        return this.endTail(byte)
      case MARK:
        return this.marked(byte)
      case COMMENT:
        return this.stepOver(byte, DASH, 2)
      case CDATA:
        return this.stepOver(byte, CLOSING_BRACKET, 2)
      case INSTRUCTION:
        return this.stepOver(byte, QUESTION, 1)
      default:
        return false
    }
  }

  /** The byte after `<`. */
  private tag(byte: number): boolean {
    this.hash = 0
    this.run = 0
    if (byte === SLASH) this.state = END
    else if (byte === BANG) this.state = MARK
    else if (byte === QUESTION) this.state = INSTRUCTION
    else {
      // XML has one outermost element, and elements lie only so deep in each other.
      if (!isNameByte(byte) || this.depth === XML_LIMITS.depth || this.rooted) return false
      this.forget(true)
      begin(this.name)
      this.state = NAME
      return this.named(byte)
    }
    return true
  }

  /** A byte of an element's name. What stands before a colon is its prefix, which is not told. */
  private named(byte: number): boolean {
    this.hash = (Math.imul(this.hash, 31) + byte) | 0
    if (byte === COLON) begin(this.name)
    else add(this.name, byte)
    return true
  }

  /** A byte inside a start tag, after its name or after an attribute. */
  private inside(byte: number): boolean {
    this.state = INSIDE
    if (isSpace(byte)) return true
    if (byte === GREATER) {
      this.state = TEXT
      return this.listener.begun()
    }
    if (byte === SLASH) this.state = CLOSING
    else if (isNameByte(byte)) {
      begin(this.name)
      add(this.name, byte)
      this.state = ATTRIBUTE
    } else return false
    return true
  }

  /** A byte of an attribute's value. */
  private valued(byte: number): boolean {
    if (byte === this.quote) return this.told()
    if (byte === LESS) return false
    if (byte === AMPERSAND) {
      this.reference = 0
      this.run = 0
      this.state = ENTITY
    } else add(this.value, byte)
    return true
  }

  /** The quote that ends a value: the attribute is told. */
  private told(): boolean {
    this.state = INSIDE
    return this.listener.attribute(this.name, this.value)
  }

  /** A reference in a value has ended: one of XML's own five is the byte it stands for, a numbered one that is read is its character, any other is not read. */
  private referred(): void {
    this.state = VALUE
    if (this.radix !== NOT_NUMBERED) return this.numberedEnds()
    const own = REFERENCES.find(([letters]) => letters === this.reference)
    if (own) add(this.value, own[1])
    else this.value.whole = false
  }

  /** A letter of a reference, where numbered ones are read: `#` begins one, a small `x` after it writes it in sixteens, and every letter after is a digit of its writing, 8 letters at the most. */
  private digit(byte: number): void {
    if (this.run === 1) {
      this.radix = byte === HASH ? TENS : NOT_NUMBERED
      this.point = -1
    } else if (this.radix === TENS && this.run === 2 && byte === SMALL_X) this.radix = SIXTEENS
    else if (this.radix > NOT_NUMBERED) {
      const digit = digitOf(byte, this.radix)
      if (digit < 0 || this.run > NUMBERED_LETTERS) this.radix = NOT_READ
      else this.point = this.point < 0 ? digit : this.point * this.radix + digit
    }
  }

  /** A numbered reference has ended: the character that it names is written into the value, or the value is not whole. */
  private numberedEnds(): void {
    if (this.radix !== NOT_READ && isRead(this.point)) this.character(this.point)
    else this.value.whole = false
    this.radix = NOT_NUMBERED
  }

  /** Writes a character into the value as its bytes of UTF-8, all of them or none: where they do not all fit, the value is not whole and keeps nothing more. */
  private character(point: number): void {
    const { bytes, length } = this.value
    const count = point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4
    if (length + count > bytes.length) {
      this.value.whole = false
      this.state = PAST
      return
    }
    bytes[length] = count === 1 ? point : FIRST_BYTE[count] | (point >> (6 * (count - 1)))
    for (let at = 1; at < count; at++) bytes[length + at] = 0x80 | ((point >> (6 * (count - 1 - at))) & 0x3f)
    this.value.length = length + count
  }

  /** A byte after an end tag's name: the tag must close the element that is open. */
  private endTail(byte: number): boolean {
    this.state = END_TAIL
    if (isSpace(byte)) return true
    if (byte !== GREATER || this.depth === 0 || this.open[this.depth - 1] !== this.hash) return false
    this.depth--
    // What stood in the element since its last tag is told before its end, and then forgotten.
    const heard = this.words.length === 0 || (this.listener.holds?.(this.words) ?? true)
    this.forget(false)
    return heard && this.ended()
  }

  /** Keeps what stands between two tags while it is one word of as many bytes as are kept; anything more is not whole, and is looked at no further. */
  private gather(bytes: Uint8Array, from: number, to: number): void {
    for (let at = from; at < to && this.words.whole; at++) {
      if (isSpace(bytes[at])) this.wordEnded = this.words.length > 0
      else if (this.wordEnded) this.words.whole = false
      else add(this.words, bytes[at])
    }
  }

  /** Forgets what stood between the tags. `fresh`: an element begins, and what follows is its own; else an element has ended, and what follows stands beside it in an element that is no number's: it is not kept. */
  private forget(fresh: boolean): void {
    begin(this.words)
    this.words.whole = fresh
    this.wordEnded = false
  }

  private ended(): boolean {
    this.state = TEXT
    if (this.depth === 0) this.rooted = true
    return this.listener.ends()
  }

  /** A byte after `<!`: a comment or a CDATA section goes on; a document type, or anything else that declares, is refused. */
  private marked(byte: number): boolean {
    if (this.run === 0) this.opening = byte === DASH ? COMMENT_OPENS : CDATA_OPENS
    if (byte !== this.opening[this.run]) return false
    if (++this.run === this.opening.length) {
      this.state = this.opening === COMMENT_OPENS ? COMMENT : CDATA
      // What a CDATA section holds is not read: a word that it parts is not whole.
      if (this.state === CDATA) this.words.whole = false
      this.run = 0
    }
    return true
  }

  /** A byte of what is not read: it ends with `>` after so many of `ender`. */
  private stepOver(byte: number, ender: number, after: number): boolean {
    if (byte === GREATER && this.run >= after) this.state = TEXT
    else this.run = byte === ender ? this.run + 1 : 0
    return true
  }
}
