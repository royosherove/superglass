/*
 * What an image's address holds, and whether a browser may be handed it.
 *
 * A browser reads an SVG picture with its XML parser wherever the picture is an image: in an image element, in a
 * texture, in a picture that an export draws. That parser's work is the browser's own and nothing counts it, so
 * a picture's text is counted here first (./textCount.ts), by every door that takes a picture as an image and by
 * everything that draws a picture which a drawing already holds. What the text paints through its references,
 * and through one picture inside it, is reckoned after the count (./paintCount.ts). Only an SVG picture has a
 * text. A photo (a PNG, a JPEG, a GIF, a WebP, a BMP) is told by its bytes and costs what it says: a browser
 * decodes it whole, so the size that its first bytes say is asked here (./photoSize.ts), and one of more pixels
 * than a page draws is handed to no browser either.
 */

import { bytesOfPayload } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import type { PictureSaid, PictureSize } from '../files/pictureSize'
import { sizeWords } from '../files/words'
import { allNodes } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { countedOf } from './counted'
import { MOST_PIXELS, tooManyPixels } from './drawnSize'
import { keptByAddress } from './keptByAddress'
import { hex, PAINT_BOUNDS, PAINT_BROKEN, paintOf, pictureEnds, showsEveryMark, SVG_TYPE, takesLooks } from './paintCount'
import type { Otherwise, PaintBound, PaintWork } from './paintCount'
import { pictureSaid } from '../files/pictureSize'
import { beginsAsFont, photoRead, sizeIsAskedOfBytes, sizeIsAskedOfHead, sizeOfPhoto } from './photoSize'
import { BOUND_BROKEN, brokenBound } from './textCount'
import type { TextBound } from './textCount'

/**
 * Why a picture is not handed to a browser as an image: a bound of the count, of what it paints, more bytes than
 * a picture may have, for a photo more pixels than a page draws, or, for an SVG picture, photos inside it of
 * more pixels than that. An address that is too long to be read is told apart by what its head names: an SVG
 * picture, or anything else, which is said as a photo: what a person can do about each is another thing. On the
 * stage, a photo whose first bytes say no size (`photoSaysNoSize`).
 */
export type ImageBound = TextBound | PaintBound | 'too-long' | 'photo-too-long' | 'too-many-pixels' | 'photos-inside' | 'no-size'

/** The most bytes of an SVG picture that are counted: what a picture of a drawing may weigh. */
const MOST_BYTES = FILE_LIMITS.pictureBytes

/** The longest head that an address is reckoned with: over three times what a drawing's file may hold of one. */
const MOST_HEAD = 1_024

/**
 * The longest address of a picture of `MOST_BYTES`. A byte is written with three characters at the most: a "%"
 * and its two digits, where base64 writes four letters for three bytes. A longer address holds more bytes than
 * a picture may have, or blanks and words that no picture needs.
 */
const MOST_ADDRESS = MOST_HEAD + 3 * MOST_BYTES

const SCHEME = 'data:'
/** How the type of an SVG picture begins. A program that reads a type more widely than a browser takes a type that begins so for one. */
const SVG_TYPE_BEGINS = 'image/svg'
const BASE64 = 'base64'
const TAB = 9
const LINE_FEED = 10
const RETURN = 13
const SPACE = 32
const PERCENT = 37
const SEMICOLON = 59
const EQUALS = 61

/** More bytes than a picture may have, as the end of a sentence about the picture. */
const LARGER = `it is larger than ${sizeWords(MOST_BYTES)}`

/** So many pixels in millions, cut to a tenth: a picture that has more than `pixels` has more than this. */
const millions = (pixels: number): string => String(Math.floor(pixels / 100_000) / 10)

/**
 * More pixels than are drawn of a photo, as the end of a sentence about the picture. The bound is asked of the
 * largest frame that the photo's first bytes allow, which a browser may lay out for it, and a photo may itself
 * have fewer pixels than that: so the sentence says what the photo may unpack to, which is true of both.
 */
const morePixelsThan = (most: number): string => `it may unpack to more than ${millions(most)} million pixels`

/** Each bound as the end of a sentence about the picture. */
const WHY: Record<ImageBound, string> = {
  ...BOUND_BROKEN,
  ...PAINT_BROKEN,
  'too-long': LARGER,
  'photo-too-long': LARGER,
  'too-many-pixels': morePixelsThan(MOST_PIXELS),
  'photos-inside': 'the photos inside it have more pixels than a page draws',
  'no-size': 'its size cannot be read',
}

/** A bound as the end of a sentence about the picture. `most`: the pixels of a photo that are drawn where the sentence is said, where they are fewer than a page draws. */
const whyOf = (bound: ImageBound, most?: number): string => (bound === 'too-many-pixels' && most !== undefined ? morePixelsThan(most) : WHY[bound])

/**
 * What is said of a picture whose text was not read: why, and what comes in instead: another copy of it from a
 * drawing tool, or the picture as a PNG, which has no text to read.
 */
export function notReadBecause(what: string, why: string, copy = 'simpler'): string {
  return `${what} was not read: ${why}. Save a ${copy} copy of it from a drawing tool, or save it as a PNG.`
}

/** What a person can do about a photo that is too large where it was to be added: a copy of another kind is as large. */
const SMALLER_AND_AGAIN = 'Crop it, or save it smaller, and add it again.'

/**
 * What is said of a photo of too many pixels where it was to be added. It was read, so "was not read" would not
 * be true, and a copy of another kind has as many pixels.
 */
const TOO_LARGE_TO_ADD = `That picture is too large to add here (over ${millions(MOST_PIXELS)} million pixels), so it was not added. ${SMALLER_AND_AGAIN}`

/** What a picture that breaks a bound is, for what a person can do about it. */
type Kind = 'svg' | 'encoded' | 'photo' | 'long-photo' | 'unsized'

/**
 * A photo breaks the bound of its pixels, or, where nothing of it was read, that of an address's length, or says
 * no size; an SVG picture whose encoding is not read the bound of that, and an SVG picture any other.
 */
function kindOf(bound: ImageBound): Kind {
  if (bound === 'too-many-pixels') return 'photo'
  if (bound === 'no-size') return 'unsized'
  if (bound === 'photo-too-long') return 'long-photo'
  return bound === 'encoding' ? 'encoded' : 'svg'
}

/** What a person can do about a photo that a drawing holds: a PNG of a photo is larger than the photo. */
const smallerCopy = (which: string): string => `Replace ${which} with a smaller copy.`

/** What a person can do about a photo whose first bytes say no size: a picture program writes its size where it is read. */
const savedAgain = (which: string): string => `Save ${which} again in a picture program.`

/**
 * What a person can do about a picture that breaks a bound, by what the picture is, so that it is true of it.
 * `added`: what is said where the picture was to be added. `held`: the end of what is said of `which` pictures
 * that a drawing already holds. A PNG has no text to read; a picture whose encoding is not read is read once it
 * is saved in UTF-8; a photo has as many pixels in a copy of any other kind, and one that is too long to be read
 * was not read.
 */
const WAY_OUT: Record<Kind, { added: (what: string, why: string) => string; held: (which: string) => string }> = {
  svg: { added: (what, why) => notReadBecause(what, why), held: (which) => `Replace ${which} with a PNG of it.` },
  encoded: { added: (what, why) => notReadBecause(what, why, 'UTF-8'), held: (which) => `Save ${which} again as UTF-8.` },
  photo: { added: () => TOO_LARGE_TO_ADD, held: smallerCopy },
  'long-photo': { added: (what, why) => `${what} was not read: ${why}. ${SMALLER_AND_AGAIN}`, held: smallerCopy },
  unsized: { added: (what, why) => `${what} was not read: ${why}. ${savedAgain('it')}`, held: savedAgain },
}

/** What is said of a picture that was not taken as an image: in the words of the reader of SVG pictures, or of a photo's pixels. */
export function notRead(what: string, bound: ImageBound): string {
  return WAY_OUT[kindOf(bound)].added(what, WHY[bound])
}

/** True for a tab or a line break: a browser takes these out of an address before it reads it. */
function isBreak(unit: number): boolean {
  return unit === TAB || unit === LINE_FEED || unit === RETURN
}

/** True for a blank or a control character: a browser takes these off both ends of an address before it reads it. */
function isEdge(unit: number): boolean {
  return unit <= SPACE
}

/**
 * Where the letters end with which a type spells a word, read as a browser compares a type: capital letters are
 * small ones, spaces before it and breaks inside it do not count. Negative where the type begins otherwise.
 */
function spelled(type: string, word: string): number {
  let matched = 0
  let at = 0
  for (; at < type.length && matched < word.length; at += 1) {
    const unit = type.charCodeAt(at)
    if (isBreak(unit) || (unit === SPACE && matched === 0)) continue
    if ((unit >= 65 && unit <= 90 ? unit + 32 : unit) !== word.charCodeAt(matched)) return -1
    matched += 1
  }
  return matched === word.length ? at : -1
}

/**
 * True for the type that a browser reads with its XML parser: an SVG picture, whatever follows a ";". Read as a
 * browser compares a type: capital letters are small ones, spaces around it and breaks inside it do not count.
 */
export function isSvgType(type: string): boolean {
  let at = spelled(type, SVG_TYPE)
  if (at < 0) return false
  while (at < type.length && (isBreak(type.charCodeAt(at)) || type.charCodeAt(at) === SPACE)) at += 1
  return at === type.length || type.charCodeAt(at) === SEMICOLON
}

/** True where the first bytes are a UTF-16 text's: a byte order mark, or a zero among the first four. */
function isWide(bytes: Uint8Array): boolean {
  const [first, second] = bytes
  if ((first === 0xff && second === 0xfe) || (first === 0xfe && second === 0xff)) return true
  return bytes.subarray(0, 4).includes(0)
}

/**
 * The texts that a browser may read out of a picture's bytes: UTF-8, and both orders of UTF-16 where the first
 * bytes say so. A text of two bytes a letter shows no element to a reader of UTF-8, and a browser reads it whole.
 */
function textsOf(bytes: Uint8Array): string[] {
  const texts = [new TextDecoder().decode(bytes)]
  if (isWide(bytes)) texts.push(new TextDecoder('utf-16le').decode(bytes), new TextDecoder('utf-16be').decode(bytes))
  return texts
}

/**
 * True where a type names a charset in which the count would not see every mark that a browser's parser sees:
 * a browser reads a picture's text in the charset that its type names.
 */
function hidesText(type: string): boolean {
  for (const word of type.toLowerCase().split(';').slice(1)) {
    const equals = word.indexOf('=')
    if (equals < 0 || word.slice(0, equals).trim() !== 'charset') continue
    if (!showsEveryMark(word.slice(equals + 1).replaceAll('"', '').trim())) return true
  }
  return false
}

/** The steps that one verdict has taken, and what the photos that it met weigh together, in copies of a shape. */
interface Verdict extends PaintWork {
  photos: number
}

/**
 * What the SVG picture of these bytes paints, or the bound that it breaks: its bytes, then the count of its
 * text, then what the text paints. `inside`: how many pictures stand around it. `work`: the verdict that it is
 * reckoned for: every reading of the bytes and every picture inside goes on the same count.
 */
function paintedBy(bytes: Uint8Array, inside: number, work: Verdict): number | ImageBound {
  if (bytes.length > MOST_BYTES) return 'too-long'
  let most = 0
  for (const text of textsOf(bytes)) {
    const broken = brokenBound(text)
    if (broken) return broken
    const painted = paintOf(text, (address, otherwise) => paintedInside(address, inside + 1, work, otherwise), work)
    if (typeof painted !== 'number') return painted
    most = Math.max(most, painted)
  }
  return most
}

/** The bound that an SVG picture's bytes break; null where a browser may be handed them. */
export function brokenBytes(bytes: Uint8Array): ImageBound | null {
  const painted = paintedBy(bytes, 0, { steps: 0, photos: 0 })
  return typeof painted === 'number' ? null : painted
}

const files = new WeakMap<Blob, Promise<ImageBound | null>>()

/**
 * The bound that a picture file breaks as an image: null where it is no SVG picture, or one that a browser may
 * be handed. Counted once a file. `type`: the type the file is handed on with, where its own says nothing.
 */
export function brokenFile(file: Blob, type = file.type): Promise<ImageBound | null> {
  if (!isSvgType(type)) return Promise.resolve(null)
  if (hidesText(type)) return Promise.resolve('hidden')
  if (file.size > MOST_BYTES) return Promise.resolve('too-long')
  let counted = files.get(file)
  if (!counted) {
    counted = file.arrayBuffer().then((buffer) => brokenBytes(new Uint8Array(buffer)))
    files.set(file, counted)
  }
  return counted
}

/**
 * The bytes that a browser reads out of the body of an address: its breaks taken out, and a "%" with two
 * hexadecimal digits read as the byte they name.
 */
function bytesOfBody(body: string): Uint8Array {
  const written = new TextEncoder().encode(body)
  const bytes = new Uint8Array(written.length)
  let length = 0
  for (let at = 0; at < written.length; at += 1) {
    const unit = written[at]
    if (isBreak(unit)) continue
    const high = unit === PERCENT ? hex(written[at + 1]) : -1
    const low = high < 0 ? -1 : hex(written[at + 2])
    bytes[length] = low < 0 ? unit : high * 16 + low
    length += 1
    if (low >= 0) at += 2
  }
  return bytes.subarray(0, length)
}

/** How the body of an address is written, by the last word of its head. */
interface Written {
  /** The word says base64, as the rule for addresses compares it: without breaks, without the spaces around it, in small or capital letters. */
  base64: boolean
  /** It says so by that rule alone: a break stands in the word or beside it, and the whole Chromium reads the word with it, as another word. */
  broken: boolean
}

/** How the last word of an address's head says that the body is written. */
function writtenAs(head: string): Written {
  let word = ''
  let broken = false
  for (let at = head.lastIndexOf(';') + 1; at < head.length && word.length <= BASE64.length; at += 1) {
    const unit = head.charCodeAt(at)
    if (isBreak(unit)) broken = true
    else if (unit !== SPACE || (word !== '' && word.length < BASE64.length)) word += head[at]
  }
  const base64 = word.toLowerCase() === BASE64
  return { base64, broken: base64 && broken }
}

/** Where the body of an SVG picture's address begins, how it is written, and whether its type hides its text from the count. */
interface SvgBody extends Written {
  from: number
  hidden: boolean
}

/**
 * Where the head of a `data:` address begins, behind its scheme, read as a browser reads an address: what stands
 * before the scheme does not count where it is a blank or a control character, nor does a tab or a line break
 * among the scheme's letters, and capital letters are small ones. Null where the address begins with no such scheme.
 */
function headBegins(address: string): number | null {
  let at = 0
  while (at < address.length && (isEdge(address.charCodeAt(at)) || address[at].trim() === '')) at += 1
  for (let matched = 0; matched < SCHEME.length; at += 1) {
    const unit = address.charCodeAt(at)
    if (isBreak(unit)) continue
    if ((unit >= 65 && unit <= 90 ? unit + 32 : unit) !== SCHEME.charCodeAt(matched)) return null
    matched += 1
  }
  return at
}

/**
 * The head of a `data:` address, between its scheme and its first comma, and where its body begins; null where the
 * address is no such one: it has no comma, or a "#" before it, where an address ends for a browser: what is left
 * has no comma, and a browser draws nothing of it.
 */
function dataBody(address: string): { head: string; from: number } | null {
  const begins = headBegins(address)
  const comma = begins === null ? -1 : address.indexOf(',', begins)
  const head = begins === null || comma < 0 ? null : address.slice(begins, comma)
  return head === null || head.includes('#') ? null : { head, from: comma + 1 }
}

/** Where an address ends for a browser: before the blanks and the control characters behind it. */
function addressEnds(address: string, from: number): number {
  let end = address.length
  while (end > from && isEdge(address.charCodeAt(end - 1))) end -= 1
  return end
}

/** The body of an SVG picture's address; null where the address holds none. */
function svgBody(address: string): SvgBody | null {
  const body = dataBody(address)
  return body && isSvgType(body.head) ? { from: body.from, ...writtenAs(body.head), hidden: hidesText(body.head) } : null
}

/** True for an address that a browser reads as an SVG picture. */
export const isSvgAddress = (address: string): boolean => svgBody(address) !== null

/**
 * True where an address names the type of an SVG picture, as a browser reads a type, within the longest head that
 * an address is reckoned with: asked of an address that is too long to be read, of which no character behind
 * that head is looked at.
 */
function namesSvg(address: string): boolean {
  const head = address.slice(0, MOST_HEAD)
  const begins = headBegins(head)
  return begins !== null && isSvgType(head.slice(begins).split(',', 1)[0])
}

/**
 * The bytes of the picture of an SVG address, or the bound that the address itself breaks: a part or a view that
 * it names behind a "#" hides what a browser draws of it. Null where its bytes cannot be read: a browser reads
 * base64 by the same rule and draws nothing of it. A byte-order mark before the base64 is no letter of it, and
 * is kept: what the whole Chromium does not draw, the count does not read. A body that is no base64 behind a
 * broken word is read as the browser that keeps the break reads it: as it is written out.
 */
function bytesOfAddress(address: string, { from, base64, broken, hidden }: SvgBody): Uint8Array | 'hidden' | 'too-long' | null {
  const end = hidden ? null : pictureEnds(address, from)
  if (end === null) return 'hidden'
  const body = address.slice(from, Math.min(end, addressEnds(address, from)))
  // The fewest bytes that the body can hold: a "%" with its two digits is one byte, four letters of base64 are three.
  const fewest = (body.includes('%') ? body.length / 3 : body.length) * (base64 ? 0.75 : 1)
  if (fewest > MOST_BYTES) return 'too-long'
  const bytes = bytesOfBody(body)
  if (!base64) return bytes
  try {
    return bytesOfPayload(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes))
  } catch {
    return broken ? bytes : null
  }
}

/** The bytes of the picture that an SVG address holds, as the count reads them; null where it reads none out of the address. */
export function bytesOfSvgAddress(address: string): Uint8Array | null {
  const body = svgBody(address)
  const bytes = body === null ? null : bytesOfAddress(address, body)
  return bytes instanceof Uint8Array ? bytes : null
}

/** A picture as the app itself writes its address: its type in small letters, and its bytes. */
export interface DrawnPicture {
  type: string
  bytes: Uint8Array
}

/** The type of a photo as the app itself writes one. */
const PHOTO_TYPE = /^image\/[a-z0-9.+-]+$/

/**
 * True where a blank stands before the scheme that a browser does not take off an address: the app tells such an
 * address by the wider rule of blanks, and the whole Chromium draws nothing of it.
 */
function beginsWider(address: string): boolean {
  let at = 0
  while (at < address.length && isEdge(address.charCodeAt(at))) at += 1
  return at < address.length && address[at].trim() === ''
}

/**
 * The picture that the whole Chromium draws out of a `data:` address, as the count read it: its type as the app
 * writes one, and its bytes. An SVG picture by its type, and a photo where its first bytes say a photo's size,
 * under the type that the address names. Null where the address is no picture's, where no bytes are read out of
 * it, and where the app reads it wider than that browser does: a blank before the scheme that is none of an
 * address, or a break in the type. Null too for more bytes than a picture may have: the letters of a body say
 * the fewest that it can hold, and an escape among them hides the rest until they are read. Behind a broken
 * word the bytes are the ones that Chromium reads: the body as it is written out.
 */
export function pictureDrawnOf(address: string): DrawnPicture | null {
  const body = dataBody(address)
  if (body === null || beginsWider(address)) return null
  const named = body.head.split(';', 1)[0]
  if ([...named].some((unit) => isBreak(unit.charCodeAt(0)))) return null
  const svg = isSvgType(body.head)
  const type = svg ? SVG_TYPE : named.trim().toLowerCase()
  if (!svg && (!PHOTO_TYPE.test(type) || spelled(type, SVG_TYPE_BEGINS) >= 0)) return null
  const written = writtenAs(body.head)
  const base64 = written.base64 && !written.broken
  if (!svg && sizeOfPhoto(address, body.from, base64) === null) return null
  const bytes = bytesOfAddress(address, { from: body.from, base64, broken: false, hidden: svg && hidesText(body.head) })
  return bytes instanceof Uint8Array && bytes.length <= MOST_BYTES ? { type, bytes } : null
}

/** True for a letter of base64. */
function isBase64Letter(unit: number): boolean {
  return (unit >= 65 && unit <= 90) || (unit >= 97 && unit <= 122) || (unit >= 48 && unit <= 57) || unit === 43 || unit === 47
}

/**
 * True where base64 stands from `from` to the end of an address: its letters, one at the least and of a length
 * that decodes, then the marks that it owes or none, and among them only the blanks that every reader of base64
 * passes (a blank, a tab, a line break: a drawing tool breaks a photo inside a picture into lines). Every reader
 * reads the same bytes out of it. Read unit by unit, in place: an address is megabytes long.
 */
function plainBase64(address: string, from: number): boolean {
  let letters = 0
  let marks = 0
  for (let at = from; at < address.length; at += 1) {
    const unit = address.charCodeAt(at)
    if (isBreak(unit) || unit === SPACE) continue
    if (unit === EQUALS) marks += 1
    else if (marks > 0 || !isBase64Letter(unit)) return false
    else letters += 1
  }
  const owed = (4 - (letters % 4)) % 4
  return letters > 0 && owed < 3 && (marks === 0 || marks === owed)
}

/** What a browser does not read as a letter of a text that is written out: it takes a tab and a line break out of an address, and ends the picture at a "#". */
const READ_OTHERWISE = /[#\t\n\r]/

/**
 * True where every reader reads the same text out of a body that is written out: nothing in it that a browser
 * reads otherwise, and every "%" begins an escape of UTF-8, as `decodeURIComponent` takes one: what reads a body
 * by that function (the PDF's converter) fails on any other.
 */
function plainWrittenOut(body: string): boolean {
  if (READ_OTHERWISE.test(body)) return false
  try {
    decodeURIComponent(body)
    return true
  } catch {
    return false
  }
}

/**
 * True where `head` reads the head of an address and every reader reads the same bytes out of the body behind it,
 * to the address's end: base64 as its letters alone, or, for an SVG picture alone, its text written out. A photo
 * is read alike in base64 only: written out, its bytes are no text. `head` captures the type behind "image/" and,
 * where it stands, the word of base64.
 */
export function readAlike(address: string, head: RegExp): boolean {
  const read = head.exec(address)
  if (read === null) return false
  const from = read[0].length
  return read[2] === undefined ? `image/${read[1]}` === SVG_TYPE && plainWrittenOut(address.slice(from)) : plainBase64(address, from)
}

/** The head of an address as the app itself writes one: the scheme and the type in small letters, the charset or none, base64 or written out. */
const PLAIN_HEAD = /^data:image\/([a-z0-9.+-]+)(?:;charset=utf-8)?(;base64)?,/

/** A character that the app writes into no address of a picture: no letter or mark of base64, none that `encodeURIComponent` writes, none of a head. */
const NOT_THE_APPS = /[^A-Za-z0-9+/=:;,.\-_!~*'()%]/

/**
 * True for the address of a picture as the app itself writes one, to the letter: its head, a body that every
 * reader reads alike, and no character that the app does not write. So nothing stands in it that a writer of XML
 * would change: no blank, no break, no mark that it escapes. One scan tells it: an address is megabytes long.
 */
export const isPlainAddress = (address: string): boolean => !NOT_THE_APPS.test(address) && readAlike(address, PLAIN_HEAD)

/** The bound that the picture of an SVG address breaks. An address whose bytes cannot be read holds no picture. */
function brokenBody(address: string, body: SvgBody): ImageBound | null {
  const bytes = bytesOfAddress(address, body)
  return bytes === null || typeof bytes === 'string' ? bytes : brokenBytes(bytes)
}

/**
 * The pixels of a photo inside an SVG picture that weigh as one copy of a shape. A browser decodes such a photo
 * whole when it draws the picture, and holds it a second time where the picture is also shown as an element of
 * the page. Where a photo is drawn at its own size or larger, that was about 8 milliseconds for each million
 * pixels on a real page, and about 21 megabytes where it was drawn twice. So the photos of a picture that
 * passes, 50 million pixels at the most, are reckoned to hold a page for about half a second and to take about
 * a gigabyte beside what a browser takes by itself.
 */
export const PIXELS_A_PAINT = 1_000

/** What the first bytes of a `data:` address are asked, with where its body begins and whether it is written in base64. */
function askedOfBytes<Answer>(address: string, ask: (address: string, from: number, base64: boolean) => Answer): Answer | null {
  const body = dataBody(address)
  return body && ask(address, body.from, writtenAs(body.head).base64)
}

/**
 * What a photo inside an SVG picture weighs: its pixels, by the largest frame that its first bytes say. The
 * picture is refused for its photos where one has more pixels than a page draws, and where they weigh more
 * together than a picture may paint. Bytes that say no size hide what the picture costs where a browser paints a picture of the
 * address or nothing, and in a style sheet unless they begin as a font begins; where the address may be a label
 * they weigh nothing. The letters that are looked at for the size take steps of the verdict's count: a size may
 * stand a megabyte into a photo, and a picture may hold many.
 */
function paintedByPhoto(address: string, otherwise: Otherwise, work: Verdict): number | ImageBound {
  const read = askedOfBytes(address, photoRead)
  if (read !== null && !takesLooks(work, read.looked)) return 'paints-too-much'
  const frame = read?.said?.frame ?? null
  if (frame === null) return otherwise === 'anything' || (otherwise === 'font' && askedOfBytes(address, beginsAsFont) === true) ? 0 : 'hidden'
  if (tooManyPixels(frame)) return 'photos-inside'
  const paints = Math.floor((frame.width * frame.height) / PIXELS_A_PAINT)
  work.photos += paints
  return work.photos > PAINT_BOUNDS.paints ? 'photos-inside' : paints
}

/**
 * What the picture of an address inside a picture paints, or the bound that it breaks: a photo by its bytes,
 * whatever type the address names, and an SVG picture by its text. `inside`: how many pictures stand around it:
 * one SVG picture may hold another, and that one none. An SVG address inside a picture whose bytes cannot be
 * read is refused: nothing says that a browser reads no picture out of it.
 */
function paintedInside(address: string, inside: number, work: Verdict, otherwise: Otherwise): number | ImageBound {
  const body = svgBody(address)
  if (body === null || isPhotoUnderSvgType(address)) return paintedByPhoto(address, otherwise, work)
  if (inside > 1) return 'picture-inside'
  const bytes = bytesOfAddress(address, body)
  if (bytes === null) return 'not-a-picture'
  return typeof bytes === 'string' ? bytes : paintedBy(bytes, inside, work)
}

/**
 * How many addresses keep their verdict, and how many characters of addresses: a drawing seldom holds more SVG
 * pictures, and an address is megabytes long. An address counts as the page's memory holds it (`countedOf`):
 * twice its length where it holds a letter past Latin-1. As many characters as the room's client keeps in each
 * of its lists (./room/client.ts), which hold the same addresses and count them by the same function.
 */
const KEPT = { addresses: 32, characters: 64_000_000 }
/** Each kept verdict with what its address counts, reckoned once, when the verdict is kept. */
const kept = new Map<string, { verdict: ImageBound | null; counted: number }>()
let keptCharacters = 0

/** The verdict that is kept for an address, which is thereby the one that was used last. Undefined where none is kept. */
function keptVerdict(address: string): ImageBound | null | undefined {
  const known = kept.get(address)
  if (known === undefined) return undefined
  kept.delete(address)
  kept.set(address, known)
  return known.verdict
}

/**
 * Keeps the verdict of an address that had none. Past a bound of `KEPT` the address that was used longest ago
 * goes: its verdict is reckoned again when it is asked for.
 */
function keepVerdict(address: string, verdict: ImageBound | null): void {
  const counted = countedOf(address)
  kept.set(address, { verdict, counted })
  keptCharacters += counted
  for (const [longestAgo, was] of kept) {
    if (kept.size <= KEPT.addresses && keptCharacters <= KEPT.characters) return
    kept.delete(longestAgo)
    keptCharacters -= was.counted
  }
}

/**
 * The bound that the photo of an address breaks: more pixels, by the size that its first bytes say, than a page
 * draws. Null where the address is no `data:` one, and where its bytes tell no size. A body that tells none as
 * base64 behind a broken word is asked as the browser that keeps the break reads it: as it is written out. An
 * address whose type begins as an SVG picture's does and is not that type is no photo: a browser draws no
 * picture of it, and a program that reads a type more widely would read a text out of it that nothing counted,
 * so it is hidden. An address of that type whose first bytes are a photo's is asked as a photo (`askedAsPhoto`).
 * What the first bytes say is kept by the address (./photoSize.ts): the bound is asked of the kept reading at
 * each asking.
 */
function brokenPhoto(address: string): ImageBound | null {
  const body = dataBody(address)
  if (body === null) return null
  if (!askedAsPhoto(address, body)) return 'hidden'
  const said = saidIn(address, body)
  return said && tooManyPixels(said.frame) ? 'too-many-pixels' : null
}

/** The body behind a broken word is asked a second way, as it is written out: the address counts among the kept readings under its first. */
const COUNTED_ALREADY = true

/** What the first bytes of the body of a photo's address say, as a browser reads the body. */
function saidIn(address: string, body: { head: string; from: number }): PictureSaid | null {
  const { base64, broken } = writtenAs(body.head)
  return photoRead(address, body.from, base64).said ?? (broken ? photoRead(address, body.from, false, COUNTED_ALREADY).said : null)
}

/**
 * True where the first bytes of the body of an address are of a kind whose size is asked of its bytes
 * (`sizeIsAskedOfBytes`), as a browser reads the body. `underSvgType`: the address names the type of an SVG picture.
 */
function sizeIsAskedOf(address: string, body: { head: string; from: number }, underSvgType = false): boolean {
  const { base64, broken } = writtenAs(body.head)
  return sizeIsAskedOfHead(address, body.from, base64, underSvgType) || (broken && sizeIsAskedOfHead(address, body.from, false, underSvgType, COUNTED_ALREADY))
}

/**
 * True where the body of a `data:` address is asked as a photo's. Under a type that does not begin as an SVG
 * picture's does: always. Under the type of an SVG picture: where its first bytes are a photo's, which say a
 * photo's size or are a JPEG's, a GIF's or those of a file of boxes that can be no text's, since a browser may tell
 * a picture by its bytes before its type and then decodes the photo; an SVG text that holds the letters of a first
 * box behind its first four is counted as the text that it is. Under any other type that begins as an SVG
 * picture's does: never.
 */
function askedAsPhoto(address: string, body: { head: string; from: number }): boolean {
  if (spelled(body.head, SVG_TYPE_BEGINS) < 0) return true
  return isSvgType(body.head) && (saidIn(address, body) !== null || sizeIsAskedOf(address, body, true))
}

/** True for an address of the type of an SVG picture whose first bytes are a photo's: it is asked as a photo, not as outlines. */
function isPhotoUnderSvgType(address: string): boolean {
  const body = dataBody(address)
  return body !== null && isSvgType(body.head) && askedAsPhoto(address, body)
}

/**
 * What the photo of a `data:` address says in its first bytes: its size, and the largest frame, which a bound is
 * asked of. Null where they say none, for an address that is no such one and for one that is not asked as a
 * photo's (`askedAsPhoto`).
 */
function photoSaid(address: string): PictureSaid | null {
  const body = dataBody(address)
  return body === null || !askedAsPhoto(address, body) ? null : saidIn(address, body)
}

/** The size that the photo of a `data:` address says in its first bytes, for its proportion; null where `photoSaid` is. */
export function sizeSaid(address: string): PictureSize | null {
  return photoSaid(address)?.size ?? null
}

/**
 * True for a JPEG, for a GIF and for a file of boxes (an AVIF) whose first bytes say no size. A JPEG: more
 * segments stand before its frame than are walked, its head is longer than is read, bytes that are no marker
 * stand between two segments, or its bytes end before a frame. A GIF: more blocks stand before its first frame
 * than are walked, or its head is longer than is read. A file of boxes: the picture that is coded in it is not
 * followed within the bytes that are read (src/files/pictureSize.ts), as that of a sequence and of a picture
 * laid of tiles. Nothing but a browser's own answer then bounds the pixels that the browser decodes of it, and
 * that answer comes after the picture is decoded, or may be smaller than the picture (a JPEG's density, the
 * part of a file of boxes that is shown): whoever draws on the stage hands no browser such a photo. A photo as
 * a camera or a drawing tool writes it says its size well within the bytes that are read.
 */
export function photoSaysNoSize(address: string): boolean {
  const body = dataBody(address)
  return body !== null && askedAsPhoto(address, body) && saidIn(address, body) === null && sizeIsAskedOf(address, body)
}

/**
 * The bound that the file of a photo breaks by its first bytes, for a door that hands a person's file to a
 * browser: more pixels than a page draws, by the largest frame that the bytes say, since a browser decodes them
 * all whatever size it answers; and no size, where the bytes are a JPEG's, a GIF's or those of a file of boxes and say none.
 * Null for any other file: what the browser answers of it is asked then. `most`: the pixels that the asker
 * draws, where they are fewer than a page draws.
 */
export function brokenByBytes(head: Uint8Array, most?: number): ImageBound | null {
  const said = pictureSaid(head)
  if (said) return tooManyPixels(said.frame, most) ? 'too-many-pixels' : null
  return sizeIsAskedOfBytes(head) ? 'no-size' : null
}

/**
 * True where what a browser read of a photo is the picture that its first bytes say, as a browser may read one:
 * at the density that the photo names, or turned a quarter as its camera asks. The sides are in proportion,
 * within the pixel that a browser rounds each to.
 */
function readAsSaid(said: PictureSize, read: PictureSize): boolean {
  const inProportion = (width: number, height: number): boolean => Math.abs(read.width * height - read.height * width) <= width + height
  return inProportion(said.width, said.height) || inProportion(said.height, said.width)
}

/**
 * The bound that a photo breaks once a browser has read its size, for whoever draws it on the stage: `most`
 * pixels, asked of the largest frame that the first bytes say as well as of what the browser read, since a
 * browser answers a photo's size by its density and decodes every pixel. A photo of which the browser read another picture than
 * its first bytes say is let go as too large: nothing says how many pixels it decodes. Where the first bytes
 * say no size the browser's answer is all there is: a photo of a kind whose bytes are not read here, since a
 * JPEG, a GIF and a file of boxes that say none are not handed over (`photoSaysNoSize`).
 */
export function brokenByRead(address: string, read: PictureSize, most: number): ImageBound | null {
  const said = photoSaid(address)
  if (said !== null && (!readAsSaid(said.size, read) || tooManyPixels(said.frame, most))) return 'too-many-pixels'
  return brokenBySize(address, read, most)
}

/**
 * The bound that a picture breaks before a browser is handed it, for an asker that draws `most` pixels, fewer
 * than a page draws: a bound of an image's address, or a photo whose first bytes say more pixels than those.
 */
export function brokenFor(address: string, most: number): ImageBound | null {
  const broken = brokenAddress(address)
  if (broken !== null) return broken
  const said = photoSaid(address)
  return said !== null && tooManyPixels(said.frame, most) ? 'too-many-pixels' : null
}

/**
 * The bound that a picture breaks before an element of the page is handed its address, for an asker that draws
 * `most` pixels: what `brokenFor` answers, and no size for a JPEG, a GIF or a file of boxes whose first bytes say none,
 * since nothing that is read here then bounds what a browser decodes of it (`photoSaysNoSize`).
 */
export function brokenBeforeHanded(address: string, most = MOST_PIXELS): ImageBound | null {
  return brokenFor(address, most) ?? (photoSaysNoSize(address) ? 'no-size' : null)
}

/**
 * The bound that a picture breaks by the size that a browser read out of it: asked once the picture has loaded
 * and before anything draws it, since a browser reads kinds of photo whose bytes are not read here. A picture
 * that is drawn from outlines costs what it is drawn at, so an SVG picture is asked nothing, but for a photo
 * under its type. `most`: the pixels that the asker draws, where they are fewer than a page draws.
 */
export function brokenBySize(address: string, size: { width: number; height: number }, most?: number): ImageBound | null {
  return (svgBody(address) === null || isPhotoUnderSvgType(address)) && tooManyPixels(size, most) ? 'too-many-pixels' : null
}

/**
 * The bound that the picture of an image's address breaks: null where a browser may be handed it, and where the
 * address is no `data:` one. An address that is longer than a picture's can be is refused as it stands: nothing
 * of its body is read, whatever it is, and its head alone says whether it is said as an SVG picture or as a
 * photo (`namesSvg`). An SVG picture's count is made once an address: its verdict is kept by the address itself.
 * Any other address is asked as a photo's, and so is a photo under the type of an SVG picture.
 */
export function brokenAddress(address: string): ImageBound | null {
  if (address.length > MOST_ADDRESS) return namesSvg(address) ? 'too-long' : 'photo-too-long'
  const body = svgBody(address)
  if (body === null || isPhotoUnderSvgType(address)) return brokenPhoto(address)
  const known = keptVerdict(address)
  if (known !== undefined) return known
  const verdict = brokenBody(address, body)
  keepVerdict(address, verdict)
  return verdict
}

/** The address of a picture as it may be drawn: itself, or nothing where it is none or its picture breaks a bound. */
export function drawnAddress(address: string | undefined): string | undefined {
  return address !== undefined && brokenAddress(address) === null ? address : undefined
}

/**
 * What stands on the slab of a picture shape whose picture no browser is handed: `notDrawn` where the picture
 * breaks a bound, `notShown` where nothing bounds it or it cannot be read.
 */
export const ON_A_SLAB = { notDrawn: 'Picture not drawn', notShown: 'Picture cannot be shown' } as const

/** What the slab of a picture shape says of a picture that breaks this bound. */
export const saidOnASlab = (bound: ImageBound): string => (bound === 'no-size' ? ON_A_SLAB.notShown : ON_A_SLAB.notDrawn)

/**
 * The bounds that the pictures of a drawing's shapes break, a picture a bound, in whichever of its diagrams.
 * `most`: the pixels of a photo that are drawn where the drawing is shown: a shape of the stage draws fewer than a
 * page, and the stage hands no browser a photo whose first bytes say no size, which a page draws.
 */
export function boundsBrokenIn(doc: ArchDocument, most = MOST_PIXELS): ImageBound[] {
  const onStage = most < MOST_PIXELS
  const bounds: ImageBound[] = []
  for (const { node } of allNodes(doc)) {
    if (node.imageSrc === undefined) continue
    const broken = brokenFor(node.imageSrc, most) ?? (onStage && photoSaysNoSize(node.imageSrc) ? 'no-size' : null)
    if (broken) bounds.push(broken)
  }
  return bounds
}

/**
 * What to do about the pictures of these bounds, said once. Pictures with one way out are said in that way. A
 * PNG comes in for every picture but a photo, so pictures without a photo among them are said as one; with a
 * photo among others, the photos and the others are said apart, and so are the pictures that say no size: a
 * smaller copy of one says none either.
 */
function wayOut(bounds: readonly ImageBound[]): string {
  const ways = new Set(bounds.map((bound) => WAY_OUT[kindOf(bound)].held))
  const which = bounds.length === 1 ? 'it' : 'each'
  if (ways.size === 1) return WAY_OUT[kindOf(bounds[0])].held(which)
  if (!ways.has(smallerCopy)) return WAY_OUT.svg.held(which)
  const unsized = ways.delete(savedAgain) ? [savedAgain('each picture of unknown size')] : []
  // What is left beside the photos' own way is every way for which a PNG comes in.
  const others = ways.size > 1 ? [WAY_OUT.svg.held('each other picture')] : []
  return [smallerCopy('each photo'), ...unsized, ...others].join(' ')
}

/**
 * What is said of one picture of a drawing that is not drawn: why, then what a person can do about it. A reason
 * that is no bound of the count is said in the same way: unless it names another way out, a PNG of the picture
 * comes in, as for an SVG picture that breaks a bound.
 */
export function oneNotDrawn(where: string, why: string, way = WAY_OUT.svg.held('it')): string {
  return `1 picture ${where} is not drawn: ${why}. ${way}`
}

/** A bound's reason as it is said of each of several pictures: its first "it" is each of them, its first "its" each picture's. */
function ofEach(why: string): string {
  return why.replace(/\bit(s?)\b/, (_, owned: string) => (owned === '' ? 'each' : "each picture's"))
}

/** How a sentence ends that says of pictures that they were left out for saying no size: of one picture, and of several. */
export const UNSIZED_LEFT_OUT = { one: `${WHY['no-size']}. ${savedAgain('it')}`, several: `${ofEach(WHY['no-size'])}. ${savedAgain('each')}` }

/**
 * What is said once of pictures that break a bound, a picture a bound: on the stage and in an export a plain
 * slab stands for each, so the sentence ends with what a person can do. Several pictures that break the same
 * bound are said with that bound's reason, which is true of each; where their bounds differ no one reason is
 * true of all, so their number is said and then the first one's reason. `where`: "in it" after the sentence
 * that names the drawing, else "of the drawing". `most`: the pixels of a photo that the bounds were asked with
 * (`boundsBrokenIn`). Nothing where no picture does.
 */
export function notDrawnSays(bounds: readonly ImageBound[], where: string, most?: number): string {
  if (bounds.length === 0) return ''
  const [first] = bounds
  const why = whyOf(first, most)
  if (bounds.length === 1) return oneNotDrawn(where, why, wayOut(bounds))
  const counted = `${bounds.length.toLocaleString('en-US')} pictures ${where} are not drawn`
  const said = bounds.every((bound) => bound === first) ? `: ${ofEach(why)}` : `. The first: ${why}`
  return `${counted}${said}. ${wayOut(bounds)}`
}

/**
 * How it is said that a PDF lacks pictures of a drawing, by where it is said: of the file, once it is made; with
 * the export window's preview, which shows the pictures, before any file is made.
 */
const LACKED_BY_A_PDF: Record<'file' | 'preview', (several: boolean) => string> = {
  file: (several) => `${several ? 'are' : 'is'} left out of this file`,
  preview: () => 'will not be in the PDF',
}

/** How it is said, before the reason, that a PDF lacks so many pictures of a drawing. */
function lackedByAPdf(pictures: number, of: keyof typeof LACKED_BY_A_PDF): string {
  const counted = pictures === 1 ? 'A picture' : `${pictures.toLocaleString('en-US')} pictures`
  return `${counted} of the drawing ${LACKED_BY_A_PDF[of](pictures > 1)}`
}

/**
 * How many bytes the picture of an address has, as the count reads it (`pictureDrawnOf`); null where it reads no
 * picture. The count reads the address whole for it, megabytes of a photo, and the size of a photo that is too
 * large for a PDF is said again with every preview of its drawing: the answer is kept by the address.
 */
const bytesDrawnOf = keptByAddress((address: string): number | null => pictureDrawnOf(address)?.bytes.length ?? null)

/**
 * What is said of the pictures of a drawing, by their addresses, that a PDF leaves out because they are too large
 * for it: its converter reads no address of that length, though the stage draws the picture. A smaller copy is
 * the way out, as for a photo of too many pixels: a PNG of a photo is larger than the photo. Of one picture its
 * own size is said, where the count reads it (`bytesDrawnOf`): a person then knows how far to go down. Nothing
 * where no picture is left out so. `of`: where it is said (`LACKED_BY_A_PDF`).
 */
export function tooLargeForAPdfSays(pictures: readonly string[], of: keyof typeof LACKED_BY_A_PDF): string {
  if (pictures.length === 0) return ''
  if (pictures.length > 1) return `${lackedByAPdf(pictures.length, of)}: each is too large for a PDF. ${smallerCopy('each')}`
  const bytes = bytesDrawnOf(pictures[0])
  const size = bytes === null ? '' : ` (${sizeWords(bytes)})`
  return `${lackedByAPdf(1, of)}: it is too large for a PDF${size}. ${smallerCopy('it')}`
}

/**
 * What is said of so many pictures of a drawing that a PDF leaves out though none is too large for it: its
 * converter loads a picture from an address as the app writes one alone, and the picture under any other address
 * is written so only where the count reads it. A PNG or a JPEG that comes in by the app's own doors is written so.
 * Nothing where no picture is left out so. `of`: where it is said (`LACKED_BY_A_PDF`).
 */
export function notHeldByAPdfSays(pictures: number, of: keyof typeof LACKED_BY_A_PDF): string {
  if (pictures === 0) return ''
  if (pictures > 1) return `${lackedByAPdf(pictures, of)}: a PDF cannot hold them as they are stored. Replace each with a PNG or a JPEG of it.`
  return `${lackedByAPdf(1, of)}: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.`
}

/** The error of a door that did not make an image of a picture: its `cause` is the bound that the picture breaks. */
export function imageRefused(bound: ImageBound): Error {
  return new Error('The picture asks a browser for more than it is handed', { cause: bound })
}

/** The bound in the error of a door that did not make an image of a picture; null for any other error. */
export function refusedBound(error: unknown): ImageBound | null {
  const cause = error instanceof Error ? error.cause : undefined
  return typeof cause === 'string' && Object.hasOwn(WHY, cause) ? (cause as ImageBound) : null
}
