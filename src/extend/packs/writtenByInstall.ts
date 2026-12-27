import { parseArtwork, serializeArtwork } from '../../art/parse'
import type { ArtTag } from '../../art/parse'
import { brokenBound } from '../../art/textCount'
import type { WordsLaid } from './packIconSet'
import { pictureWorded } from './wordedPictures'

/**
 * What an install writes of a picture of a pack: never the text as it came unless every part of it is a part of
 * a drawing, or is inert.
 *
 * - A picture that the app keeps as it is (one in the artwork format, read with no problem) is written as the
 *   app writes it out: the format and nothing else.
 * - Any other picture is one that the page redraws in a browser, and no code without a browser has a form of
 *   it. It is written as it came only where one walk of its text finds what draws and what is inert, each by a
 *   closed list: a root `svg` that says the namespace of SVG; groups, the elements that draw, gradients, clips, masks and a `use` of a part of
 *   the same file; titles and comments of plain words; attributes of listed names with plain values. Such a
 *   picture is left out where the walk finds anything else, or cannot read the text to its end, and the walk
 *   says which (`PictureLeft`).
 * - The words of its `<text>` elements are laid as paths of their letters first (./wordedPictures.ts), and the
 *   picture is judged and held to its bytes with them. A picture with a word that is not kept whole is left out.
 *
 * Pure: it reads no file. Whoever read the picture hands its text.
 */

/**
 * Why an install writes nothing of a picture: what the walk met first; `bare` for one that holds nothing to leave
 * but whose root does not say the namespace of SVG; `heavy` for one that is past its bound as it would be written;
 * or `words` for one with a `<text>` element that is not kept whole as paths of its letters.
 */
export type PictureLeft =
  | 'script' | 'style' | 'foreign' | 'frame' | 'image' | 'anchor' | 'text' | 'animation' | 'second'
  | 'event' | 'reference' | 'prefix' | 'namespace' | 'unknown' | 'value' | 'entity'
  | 'doctype' | 'instruction' | 'comment' | 'deep' | 'unread' | 'bare' | 'heavy' | 'words'

/** The elements that draw, each by its tag: all that the app redraws of any picture. */
const DRAWS: Readonly<Record<ArtTag, true>> = { path: true, rect: true, circle: true, ellipse: true, line: true, polyline: true, polygon: true }
const DRAWN = Object.keys(DRAWS)
const ROOT = 'svg'
const GRADIENTS = ['linearGradient', 'radialGradient']
/** The elements that cut what is drawn: nothing inside one refers on. */
const CUTS = ['clipPath', 'mask']
/** The elements that say a picture in words: they hold plain text and no element. */
const WORDS = ['title', 'desc']
const USE = 'use'
/** What a root, a group and the list of a picture's own parts hold. */
const PARTS = ['g', 'defs', USE, ...DRAWN, ...GRADIENTS, ...CUTS, ...WORDS]

/** A table that is read by a name out of a picture's text. It has no prototype: no name answers that is no row of it. */
const table = <Row>(rows: Record<string, Row>): Readonly<Record<string, Row>> => Object.freeze(Object.assign(Object.create(null) as Record<string, Row>, rows))
/** The row of a table under a name out of a picture's text: its own, or none. */
const rowOf = <Row>(rows: Readonly<Record<string, Row>>, name: string): Row | undefined => (Object.hasOwn(rows, name) ? rows[name] : undefined)

/** What each element holds, by its name as SVG writes it: an element that is no row here is no part of a picture that is written as it came. */
const HOLDS = table<readonly string[]>({
  [ROOT]: PARTS,
  g: PARTS,
  defs: PARTS,
  mask: ['g', ...DRAWN, ...WORDS],
  clipPath: [...DRAWN, ...WORDS],
  linearGradient: ['stop'],
  radialGradient: ['stop'],
  stop: [],
  [USE]: [],
  title: [],
  desc: [],
  ...Object.fromEntries(DRAWN.map((tag) => [tag, []])),
})

const leftFor = (left: PictureLeft, ...tags: string[]): Record<string, PictureLeft> => Object.fromEntries(tags.map((tag) => [tag, left]))
/** The elements that are named as what they are where a picture is left, by their names in small letters. */
const NAMED = table<PictureLeft>({
  ...leftFor('script', 'script'),
  ...leftFor('style', 'style'),
  ...leftFor('foreign', 'foreignobject'),
  ...leftFor('frame', 'iframe', 'frame', 'object', 'embed'),
  ...leftFor('image', 'image', 'img', 'feimage'),
  ...leftFor('anchor', 'a'),
  ...leftFor('text', 'text', 'tspan', 'textpath', 'tref'),
  ...leftFor('animation', 'animate', 'animatetransform', 'animatemotion', 'animatecolor', 'set', 'mpath', 'discard'),
  ...leftFor('second', ROOT),
})

/** The attributes that an element of a picture may say: where it lies, how it is painted, what it is called. */
const SAID = new Set([
  ...['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy', 'points', 'd', 'transform'],
  ...['fill', 'stroke', 'color', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'display', 'visibility', 'style'],
  ...['stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'vector-effect'],
  ...['offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'spreadMethod'],
  ...['clip-path', 'mask', 'clipPathUnits', 'maskUnits', 'maskContentUnits'],
  ...['id', 'class', 'role', 'focusable', 'aria-hidden', 'aria-label', 'data-name'],
  // What a picture of the artwork format says of itself: one that a drawing program saved again may keep it.
  ...['data-height', 'data-label', 'data-role', 'data-raise', 'data-line'],
])
/** What a root says of itself, and no other element may. */
const OF_THE_ROOT = new Set(['viewBox', 'version', 'preserveAspectRatio', 'baseProfile'])
/** The attributes by which a root declares a namespace: that of SVG, and that of a reference with a prefix. */
const DECLARES_SVG = 'xmlns'
const DECLARES_PREFIX = 'xmlns:xlink'
const DECLARE = [DECLARES_SVG, DECLARES_PREFIX]
/** The attributes whose name has a prefix and that are taken all the same, each with what it may say: the two namespaces on the root, and how blanks are kept. */
const NAMESPACES = table<RegExp>({
  [DECLARES_SVG]: /^http:\/\/www\.w3\.org\/2000\/svg$/,
  [DECLARES_PREFIX]: /^http:\/\/www\.w3\.org\/1999\/xlink$/,
  'xml:space': /^(?:preserve|default)$/,
})
/** The attributes that refer to a part, the one of them with a prefix, and the elements that may say one. */
const PREFIXED = 'xlink:href'
const REFERS = ['href', PREFIXED]
const MAY_REFER = [USE, ...GRADIENTS]

const BLANK = '[ \\t\\r\\n]'
const NAME = '[A-Za-z_][A-Za-z0-9_.:-]*'
const VALUE = `(?:"([^"<]*)"|'([^'<]*)')`
/** The blanks of XML, and no other: a blank of another kind is a character that the walk does not know. */
const BLANKS = new RegExp(`${BLANK}*`, 'y')
/** One tag whole: its name, attributes with a value between marks, and how it ends. */
const TAG = new RegExp(`<(/?)(${NAME})((?:${BLANK}+${NAME}${BLANK}*=${BLANK}*${VALUE})*)${BLANK}*(/?)>`, 'y')
const ATTRIBUTE = new RegExp(`(${NAME})${BLANK}*=${BLANK}*${VALUE}`, 'g')
/** The declaration that may open a file of XML: its version, that it is written in UTF-8, whether it stands alone, and nothing else. */
const DECLARATION = new RegExp(`^<\\?xml${BLANK}+version${BLANK}*=${BLANK}*["']1\\.[0-9]+["'](?:${BLANK}+encoding${BLANK}*=${BLANK}*["'][Uu][Tt][Ff]-8["'])?(?:${BLANK}+standalone${BLANK}*=${BLANK}*["'](?:yes|no)["'])?${BLANK}*\\?>`)
/** A value that names no place and holds no mark of a language: numbers, words, a colour, the brackets of a transform. */
const PLAIN_VALUE = /^[A-Za-z0-9 \t\r\n_#.,%()+-]*$/
/** The value of a style: plain, with the colon and the semicolon that part its sayings. */
const STYLE_VALUE = /^[A-Za-z0-9 \t\r\n_#.,%()+:;-]*$/
/** A part of the same file: a hash and a name. */
const SAME_FILE = /^#[A-Za-z_][A-Za-z0-9_.-]*$/
/** A paint or a cut that points at something, in any letters, with what follows it where that is a part of the same file. */
const POINTS = /url\((#[A-Za-z_][A-Za-z0-9_.-]*\))?/gi
/** Words that hold no tag, no reference, no character that is obeyed and none that XML does not take. */
// oxlint-disable-next-line no-control-regex -- the controls are exactly what plain words do not hold
const PLAIN_WORDS = /^[^<>&\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff]*$/
/** The references that XML knows by itself, and a character by its number, in tens or in sixteens. */
const REFERENCE = /&(?:amp|lt|gt|quot|apos|#([0-9]{1,7})|#x([0-9A-Fa-f]{1,6}));/g
/** Whether XML takes the character of this number: a tab, the two ends of a line and what is written, but no half of a pair and no number past the last. */
const isACharacter = (code: number): boolean => code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff)
/** How deep the elements of a picture stand, one in the other, and how many of them use a part, at the most. */
const DEEPEST = 64
const USES_MOST = 64

/** What the walk keeps of an element that it takes. */
interface Taken {
  /** The name that its parts are used by, where it has one. */
  id: string | undefined
  /** The attributes by which it declares a namespace: a root alone has any. */
  declares: readonly string[]
}

/** One element that is open. */
interface Open extends Taken {
  name: string
}

/** What the walk keeps of the parts that are used: a part that uses a part is not followed. */
interface Used {
  count: number
  /** The names that a `use` refers to. */
  targets: Set<string>
  /** The names of the elements that hold a `use`. */
  using: Set<string>
}

/** Why an element may not say these attributes; or, where each is of the closed list, said once, with a plain value: what the walk keeps of it and the part that it refers to. */
function saidPlainly(name: string, attributes: string, open: readonly Open[]): { left: PictureLeft } | (Taken & { refers: string | undefined }) {
  const seen = new Map<string, string>()
  const inACut = open.some((element) => CUTS.includes(element.name))
  for (const [, key, inDouble, inSingle] of attributes.matchAll(ATTRIBUTE)) {
    const value = inDouble ?? inSingle ?? ''
    if (seen.has(key)) return { left: 'unread' }
    seen.set(key, value)
    if (/^on/i.test(key)) return { left: 'event' }
    const namespace = rowOf(NAMESPACES, key)
    if (namespace !== undefined) {
      if ((key !== 'xml:space' && name !== ROOT) || !namespace.test(value)) return { left: 'namespace' }
      continue
    }
    if (REFERS.includes(key)) {
      if (!MAY_REFER.includes(name) || !SAME_FILE.test(value)) return { left: 'reference' }
      if (key === PREFIXED && !open.at(0)?.declares.includes(DECLARES_PREFIX)) return { left: 'prefix' }
      continue
    }
    if (key.includes(':')) return { left: 'namespace' }
    if (!(SAID.has(key) || (name === ROOT && OF_THE_ROOT.has(key)))) return { left: 'unknown' }
    if (value.includes('&')) return { left: 'entity' }
    if ([...value.matchAll(POINTS)].some((points) => points[1] === undefined)) return { left: 'reference' }
    if (!(key === 'style' ? STYLE_VALUE : PLAIN_VALUE).test(value)) return { left: 'value' }
    if (inACut && (key === 'mask' || key === 'clip-path')) return { left: 'deep' }
  }
  return { id: seen.get('id'), declares: DECLARE.filter((key) => seen.has(key)), refers: REFERS.map((key) => seen.get(key)).find((value) => value !== undefined) }
}

/** What stays of a reference in a title: nothing where XML reads it, the reference itself where its number is of no character that XML takes. */
function referenceKept(reference: string, tens: string | undefined, sixteens: string | undefined): string {
  const code = tens !== undefined ? Number.parseInt(tens, 10) : sixteens !== undefined ? Number.parseInt(sixteens, 16) : null
  return code === null || isACharacter(code) ? '' : reference
}

/** Why the words between two tags are not taken; null where they are blanks, or plain words of a title. */
function wordsLeft(words: string, inside: string | undefined): PictureLeft | null {
  if (inside !== undefined && WORDS.includes(inside)) {
    const plain = words.replace(REFERENCE, referenceKept)
    return plain.includes('&') ? 'entity' : PLAIN_WORDS.test(plain) ? null : 'unread'
  }
  BLANKS.lastIndex = 0
  BLANKS.exec(words)
  if (BLANKS.lastIndex === words.length) return null
  return words.includes('&') ? 'entity' : 'text'
}

/** Where a comment that begins here ends, or why it is not taken: a comment holds plain words and no two hyphens on end. */
function commentEnd(text: string, at: number): number | PictureLeft {
  const end = text.indexOf('-->', at + 4)
  if (end < 0) return 'unread'
  const inside = text.slice(at + 4, end)
  return PLAIN_WORDS.test(inside.replace(/&/g, '')) && !inside.includes('--') && !inside.endsWith('-') ? end + 3 : 'comment'
}

/** What begins at a "<" that begins no tag: why the picture is left for it. */
function notATag(text: string, at: number): PictureLeft {
  if (text.startsWith('<?', at)) return 'instruction'
  return /^<!doctype/i.test(text.slice(at, at + 9)) ? 'doctype' : 'unread'
}

/**
 * Why a picture's text is more than a drawing; null where it is a root `svg` of the namespace of SVG with what
 * draws and what is inert inside it, each of a closed list, and nothing else. One walk from the first character to the last, with no
 * second try: what the walk cannot read to the end is left.
 */
export function moreThanADrawing(text: string): PictureLeft | null {
  const open: Open[] = []
  const used: Used = { count: 0, targets: new Set(), using: new Set() }
  let rooted = false
  let bare = false
  let at = DECLARATION.exec(text)?.[0].length ?? 0
  while (at < text.length) {
    const tagAt = text.indexOf('<', at)
    const words = wordsLeft(text.slice(at, tagAt < 0 ? text.length : tagAt), open.at(-1)?.name)
    if (words !== null) return words
    if (tagAt < 0) break
    if (text.startsWith('<!--', tagAt)) {
      const end = commentEnd(text, tagAt)
      if (typeof end !== 'number') return end
      // A title holds words alone: a comment in one is not read.
      if (WORDS.includes(open.at(-1)?.name ?? '')) return 'unread'
      at = end
      continue
    }
    TAG.lastIndex = tagAt
    const tag = TAG.exec(text)
    if (!tag) return notATag(text, tagAt)
    at = TAG.lastIndex
    const [, ends, name, attributes, , , alone] = tag
    if (ends) {
      if (attributes !== '' || alone !== '' || open.pop()?.name !== name) return 'unread'
      continue
    }
    const left = elementLeft(name, attributes, open, rooted, used)
    if (typeof left === 'string') return left
    // The first element that is taken is the root.
    if (!rooted) bare = !left.declares.includes(DECLARES_SVG)
    rooted = true
    if (!alone) open.push({ name, ...left })
  }
  if (!rooted || open.length > 0) return 'unread'
  if ([...used.targets].some((target) => used.using.has(target))) return 'deep'
  return bare ? 'bare' : null
}

/**
 * Why an element that opens here is not taken, or what the walk keeps of it: `used` gets what it uses.
 * One root, first; every other element where its holder holds such a one. An element that is left is named as
 * what it is where the app has a word for it; one of a picture that stands in a wrong place is not read.
 */
function elementLeft(name: string, attributes: string, open: readonly Open[], rooted: boolean, used: Used): PictureLeft | Taken {
  if (name.includes(':')) return 'namespace'
  const holder = open.at(-1)?.name
  const stands = name === ROOT ? !rooted : holder !== undefined && (rowOf(HOLDS, holder)?.includes(name) ?? false)
  if (!stands) return rowOf(NAMED, name.toLowerCase()) ?? (rowOf(HOLDS, name) ? 'unread' : 'unknown')
  if (open.length >= DEEPEST) return 'deep'
  const said = saidPlainly(name, attributes, open)
  if ('left' in said) return said.left
  if (name === USE && said.refers !== undefined) {
    used.count += 1
    if (used.count > USES_MOST || open.some((element) => CUTS.includes(element.name))) return 'deep'
    used.targets.add(said.refers.slice(1))
    for (const { id } of open) if (id !== undefined) used.using.add(id)
  }
  return { id: said.id, declares: said.declares }
}

/**
 * What an install writes of a picture, `most` bytes at the most, or why it writes nothing of it. A picture that
 * the app keeps as it is goes as the app writes it out, and any other as it came where it is a drawing and
 * nothing more. Both are judged with the words of the picture as paths, and `laid` says how many were laid.
 */
export function pictureToWrite(text: string, most: number): { writes: string; laid?: WordsLaid } | { left: PictureLeft } {
  const worded = pictureWorded(text)
  if (worded.words === 'notKept') return { left: 'words' }
  const read = worded.text
  const { artwork, problems } = parseArtwork(read)
  const kept = artwork !== null && problems.length === 0 && brokenBound(read) === null
  const left = kept ? null : moreThanADrawing(read)
  if (left !== null) return { left }
  const writes = kept ? serializeArtwork(artwork) : read
  if (new TextEncoder().encode(writes).length > most) return { left: 'heavy' }
  return worded.words === 'laid' ? { writes, laid: worded.laid } : { writes }
}
