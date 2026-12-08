/*
 * What an SVG picture paints, reckoned before a browser is handed it as an image.
 *
 * A browser draws a part of a picture again for everything that names it: a `use` draws a copy, a shape draws
 * the clip path, the marker, the filter, the pattern and the mask that it wears, and a gradient asks every
 * gradient that it inherits from. A few lines of copies of copies are millions of shapes, and no count of the
 * text's elements sees them. So the text is walked once more here, as an XML parser reads it: every element
 * counts one, and with each reference what it names. What a style draws by itself, without a part to name (a
 * blur, a blend, a shadow, a mask of a gradient, every layer of a background), weighs on what wears it, and so do
 * the letters of a text and the dashes of a dashed outline. A picture that hides a name or an address from this
 * walk is refused, and so is one that holds anything but pictures.
 *
 * Pure: no DOM, no pattern, no recursion. The walk and the reckoning keep stacks of their own, and every loop
 * that a text can make longer than the text itself takes its steps from one count before it works. So does the
 * walk's own reading of a value: what it asks again at every bracket and at every stroke of an escape.
 */

import { MOST_SIDE } from './drawnSize'

/**
 * The most that a picture may paint, and the most steps that reckoning it may take. One is a copy of a group by
 * `use`: 43 microseconds on the page where the weights below were measured, so the bound is about two seconds.
 */
export const PAINT_BOUNDS = { paints: 50_000, steps: 2_000_000 }

/**
 * What a part costs each time it is drawn for something that names it, beside a group that a `use` copies, which
 * is one: the time of one such drawing on a real page by the time of a copy by `use`, rounded up. Whatever else
 * is named weighs one.
 */
export const PAINT_WEIGHTS = {
  /** A `use` of a symbol: 63 microseconds a copy against 43. */
  symbol: 2,
  /** A `use` of an inner svg: 56. */
  svg: 2,
  /** A marker on a path: 24. */
  marker: 1,
  /** A pattern as a fill: 1.2 for each shape of its tile. */
  pattern: 1,
  /** A mask: 0.3 for each shape in it. */
  mask: 1,
  /** One wearing of a mask, beside what the mask holds: 242 for a mask of no shape, of which the mask and what wears it count two. */
  maskWorn: 4,
  /** A clip path of plain shapes: 0.7 for each of them. */
  clipPath: 1,
  /** A clip path whose shapes wear clip paths: a browser draws it as a picture of its own each time, 570. */
  clipPathOfClipPaths: 14,
  /** One wearing of a filter, for each of its steps: 818 for a blur over the whole picture. */
  filter: 20,
  /** What an `feImage` draws, within the filter that it is a step of: 7,987 for the two together. */
  feImage: 10,
  /** A step along a gradient's `href`: 0.07, a six-hundredth, taken as a hundredth. */
  gradientStep: 0.01,
  /**
   * A stop of a gradient, for every shape that the gradient colours: a browser lays the stops out again for each,
   * 0.36 microseconds a stop. A twentieth: the stops that pass then hold a page for less than half a second.
   */
  stop: 0.05,
  /** One function of a filter that a style writes without a filter element (a blur, a shadow): 1,131 a wearing. */
  styleFilter: 27,
  /** A blend with what lies under a shape: 135. */
  blend: 4,
  /** One shadow of a text or of a box: 70. */
  shadow: 2,
  /**
   * A mask that a style writes as a gradient or an image: 610 a wearing. A picture that a style lays on a box (a
   * layer of a background, the picture of a border, a bullet) weighs the same: a list of some thousand layers is
   * all that a picture may ask for, far below the tens of thousands that ended a real page.
   */
  styleMask: 15,
  /**
   * A letter that a text places by itself: on a path, turned, or spread over a length. A browser keeps about two
   * kilobytes for each and draws it in 7 microseconds, so each weighs a whole copy: the letters that pass then
   * hold a page for less than half a second.
   */
  placedLetter: 1,
  /** A letter at a place of a list, which a browser reads a number for: 13 microseconds. */
  listedLetter: 2,
  /** A letter of a text that runs as it is written: 0.6 microseconds. A part counts the whole tenths of its letters. */
  letter: 0.1,
  /**
   * A dash of a dashed outline: 0.17 microseconds, and 0.39 with round ends. A twentieth, of which a part counts
   * the whole ones: the dashes that pass then hold a page for less than half a second.
   */
  dash: 0.05,
  /**
   * The reach of a letter's outline under a dash, in font sizes, by what a dash of it costs beside a dash of a
   * plain outline: a letter of many strokes whose size is 50,000 reaches of a dash and its gap held a page for
   * 0.7 seconds. Forty: the letters that pass then hold a page for less than half a second.
   */
  letterReach: 40,
  /**
   * A number of an outline, for every drawing of the part that says it. A browser walks each corner again for
   * every copy by `use` and for every shape that wears the outline as a clip path: 0.17 microseconds a corner
   * where straight lines cross the picture and each other. One for every 100, of which a part counts the whole
   * ones: the straight corners that pass then hold a page for less than half a second.
   */
  corner: 0.01,
  /**
   * A square of the picture's shorter side that the outline of a part may sweep, for every drawing of the part. A
   * browser fills an outline by triangles between its places, which it joins two by two from the middle out, and
   * by the bow between each curve and its chord, and it draws a stroke over its stretch times its width: 17 to 35
   * microseconds a square, whether the pieces are straight or curved, and 0.2 for a piece that sweeps next to
   * nothing. Four, of which a part counts the whole ones: the outlines that pass then hold a page for less than
   * half a second.
   */
  swept: 4,
  /**
   * A unit of what a place that reads a variable stands for when it is written out in full, its own units and
   * those of the variables that it reads, on every element that wears the place: a browser reads the whole length
   * again for each, 12 nanoseconds a unit where the units are commas, 17 where they are brackets and 19 where they
   * are words behind an "@", the dearest that was measured of what is weighed: a text with the stroke of an escape,
   * which costs more, hides the picture where it names a variable. One for every 500, of which a part counts the
   * whole ones: the readers that pass then hold a page for less than half a second.
   */
  read: 0.002,
}

/** Why a picture is not handed to a browser for what it paints, each as the end of a sentence about the file. */
export const PAINT_BROKEN = {
  'paints-too-much': `it asks a browser for more drawing than ${PAINT_BOUNDS.paints.toLocaleString('en-US')} copies of a shape`,
  'copies-itself': 'one of its parts copies itself',
  'picture-inside': 'it holds a picture that holds another picture',
  hidden: 'it is written in a way that hides what it draws',
  encoding: 'it names an encoding that is not read here',
  'not-a-picture': 'it holds a file that is not a picture',
}
export type PaintBound = keyof typeof PAINT_BROKEN

/** The type of an SVG picture, which a browser reads with its XML parser. */
export const SVG_TYPE = 'image/svg+xml'

/**
 * How many times its pixels a photo weighs where a picture draws it more than once. A browser that draws on a
 * graphics card decodes a photo once and holds it once, however often it is drawn: on a real page 16,000 copies
 * of a photo of 32 million pixels cost 12 microseconds and 10 kilobytes each, less than a copy of a shape weighs,
 * and 90 copies cost what 30 did, turned or at other sizes. But beside the photo at its own size, copies at other
 * sizes held the page a quarter longer, once, whatever their number. So the second drawing weighs the pixels once
 * more, and every drawing after it only what its element weighs. Every figure here is of a graphics card. A
 * browser that draws without one cuts a photo anew for each image that cuts a part of its own out of it: a
 * picture whose text may say such a cut weighs its photos at every naming (`Walk.slices`).
 */
export const PHOTO_DRAWN_AGAIN = 2

/**
 * What an address may be, where it stands, besides a picture that a browser paints: `nothing`, where a browser
 * paints a picture of it or nothing; `font`, where a style sheet names it, which may hand it to a font's reader;
 * `anything`, where it may be a label, which draws nothing.
 */
export type Otherwise = 'nothing' | 'font' | 'anything'

/**
 * What the picture of an address paints, asked for every address inside the picture of which a browser may paint
 * one: an SVG picture's, and a photo's, which a browser tells by its bytes whatever type the address names. A
 * number, or why the browser is not handed the picture. `otherwise`: what the address may be where its bytes are
 * no picture's.
 */
export type InnerPicture<Bound extends string> = (address: string, otherwise: Otherwise) => number | Bound

/**
 * The steps that one verdict has taken. The walk and the reckoning count on the same, and so does whoever
 * reckons a picture inside the picture: a text buys no more work with pictures inside it. `around`: how many
 * pictures stand around the text that is being walked. One that stands inside another is drawn into the box that
 * the other gives it, which its own text does not say.
 */
export interface PaintWork {
  steps: number
  around?: number
}

/** Takes `more` steps of a verdict's count before they are worked; false, and none taken, where the reckoning has not so many. */
function takes(work: PaintWork, more: number): boolean {
  if (work.steps + more > PAINT_BOUNDS.steps) return false
  work.steps += more
  return true
}

const TAB = 9
const LINE_FEED = 10
const FORM_FEED = 12
const RETURN = 13
const SPACE = 32
const BANG = 33
const QUOTE = 34
const HASH = 35
const PLUS = 43
const COMMA = 44
const HYPHEN = 45
const POINT = 46
const COLON = 58
const APOSTROPHE = 39
const BRACKET = 40
const CLOSING_BRACKET = 41
const STAR = 42
const AT_SIGN = 64
const SLASH = 47
const EQUALS = 61
const SEMICOLON = 59
const GREATER = 62
const SQUARE_BRACKET = 91
const STROKE = 92
const CLOSING_SQUARE_BRACKET = 93
const OPENING_BRACE = 123
const CLOSING_BRACE = 125

const SCHEME = 'data'
/** No type of a picture is written with more letters, spaces counted. */
const LONGEST_TYPE = 40
/** The encodings in which a walk of the bytes sees every mark that an XML parser sees. */
const ENCODINGS = ['utf-8', 'utf8', 'utf-16', 'utf-16le', 'utf-16be', 'us-ascii', 'ascii', 'iso-8859-1', 'latin1', 'windows-1252']

/** True for an encoding, named in small letters, in which a walk of a picture's bytes sees every mark that a browser's parser sees. */
export function showsEveryMark(encoding: string): boolean {
  return ENCODINGS.includes(encoding)
}
/** The attributes with which an animation writes another attribute's value. */
const ANIMATED = ['to', 'from', 'by', 'values']
/** The functions of a filter that a style writes by itself: each is one step on what wears it. */
const FILTER_FUNCTIONS = ['blur', 'drop-shadow', 'brightness', 'contrast', 'grayscale', 'hue-rotate', 'invert', 'opacity', 'saturate', 'sepia']
/**
 * The most functions of a filter that a style may chain on one thing. Each works on what the one before it made,
 * on a wider surface each time: a hundred on one shape held a real page for a tenth of a second, three hundred
 * for half a second, and a thousand took all the memory of the machine.
 */
const MOST_CHAINED = 16
/** The functions that make a picture where a style takes one, as for a mask. */
const PICTURE_FUNCTIONS = ['gradient', 'image-set', 'image', 'cross-fade', 'element', 'paint']
/** What the name of an attribute or of a property says where its value may be an effect of a style. */
const EFFECT_WORDS = ['filter', 'mask', 'shadow', 'blend']
/**
 * What the name of a property begins with where a style lays pictures on a box: the layers of a background, the
 * picture of a border, the bullet of a list, and pictures in place of what a box holds. A browser draws each in
 * an image, on the picture's own box and on a box of HTML inside it. It draws no cursor there.
 */
const LAYS_PICTURES = ['background', 'border-image', 'list-style', 'content']
/** What the older name of such a property begins with. */
const OLDER_NAME = '-webkit-'
/**
 * The names of the property with which a style clips what wears it, and of the two with which it moves what wears
 * it along a way; and the functions with which the value of each says an outline of its own. A browser reads
 * such an outline for every part that wears the style, whatever it draws of it.
 */
const CLIPS = ['clip-path', '-webkit-clip-path', 'offset-path', 'offset']
/** What the names of those properties begin with, the older one without what is written before it. */
const CLIP_WORDS = ['clip-path', 'offset']
const SAYS_AN_OUTLINE = ['path', 'polygon', 'shape']
/** The property with which a style writes letters of its own: before a box, after it, as its bullet. */
const WRITES_LETTERS = 'content'
/** What names, in the value of that property, a text that stands elsewhere: in an attribute, in a counter, in the quotation marks of a language. */
const WRITTEN_ELSEWHERE = ['attr(', 'counter(', 'counters(', 'open-quote', 'close-quote']
/** The properties that hold a text which a browser writes by itself: the quotation marks of a language, and what stands where a word is broken at the end of a line. */
const HOLDS_WRITTEN = ['quotes', 'hyphenate-character']
/** The properties with which a list says its bullet, which may be a quoted text, and the rule of a style sheet that makes bullets of texts. */
const SAYS_BULLETS = ['list-style', 'list-style-type']
const MAKES_BULLETS = 'counter-style'
/**
 * The functions with which a style reads a value that stands elsewhere: in a variable, in another attribute, in
 * a variable of the element around it, in what the surroundings of the page name.
 */
const READ_ELSEWHERE = ['var(', 'attr(', 'inherit(', 'env(']
/** The rules of a style sheet that hand a style such a value: one registers a property with a first value, one defines a function. */
const HANDS_A_VALUE = ['property', 'function']
/** The attributes with which a text gives its letters places of their own where the value lists more than one. */
const PLACES_BY_A_LIST = ['x', 'y', 'dx', 'dy']
/** The attributes with which a text places its letters one by one: a turn for each, a length to spread them over. */
const PLACES_EACH = ['rotate', 'textLength']
/** The property that makes dashes of an outline, and the value with which a stroke keeps its width, and its dashes, in the pixels that the picture is drawn into. */
const DASHES = 'stroke-dasharray'
const KEEPS_ITS_WIDTH = 'non-scaling-stroke'
/** The words that any property takes in place of a value, but the one that takes the value of the part around. */
const WORDS_BUT_INHERIT = ['initial', 'unset', 'revert', 'revert-layer']
/** The words with which a dash pattern says no dash of its own. */
const NO_DASH = ['none', 'inherit', ...WORDS_BUT_INHERIT]
/** The property that says a font size, the one that says it among other things, and the size where nothing says one. */
const FONT_SIZE = 'font-size'
const FONT = 'font'
const FONT_SIZE_UNSAID = 16
/** The units that are one font size of the part around, and the one that is a hundredth of it. */
const FONT_UNITS = ['em', 'rem']
const PERCENT = '%'
/** The words with which a font size keeps the size of the part around, or says a smaller one. */
const KEEPS_SIZE = ['inherit', 'unset', 'smaller']
/** The words with which a font size says the size where nothing says one, or one below it. */
const AT_MOST_UNSAID = ['initial', 'revert', 'revert-layer', 'medium', 'small', 'x-small', 'xx-small']
/** The words with which a font size says a larger one, as they stand among the other words of a `font`. */
const LARGER = ['large', 'x-large', 'xx-large', 'xxx-large', '-webkit-xxx-large', 'larger', 'math']
/** The property that draws a letter larger than its font size says. */
const SIZE_ADJUST = 'font-size-adjust'
/** What one of a unit is in the units of a picture, for the units of a fixed measure. */
const UNITS = new Map([['', 1], ['px', 1], ['in', 96], ['cm', 37.8], ['mm', 3.78], ['pt', 1.334], ['pc', 16]])
/** The ways in which a size is said, in this order: in the units of a picture, in percent of a box, in font sizes. */
const WAYS = 3
const IN_PERCENT = 1
const IN_FONT_SIZES = 2
/** The shapes that are drawn by their sizes, and the attributes that say them. */
const SIZED = ['rect', 'circle', 'ellipse', 'line']
const SIZES = ['width', 'height', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2']
/** The sizes that a style may say as a property: a browser gives such a width and height to a rect and to an inner svg, `r` to a circle, `rx` and `ry` to an ellipse, and nothing to a line. */
const STYLED = SIZES.slice(0, 5)
/** The properties that say a size along the line of writing and across it, each by its name and by the older one that a browser still reads: a width or a height, by a direction of writing that the walk does not read, so each is read as both. */
const STYLED_BY_WRITING = ['inline-size', 'block-size', '-webkit-logical-width', '-webkit-logical-height']
/** The parts whose own style may say such a size: the shapes, and an svg, whose box it is. */
const SIZED_BY_STYLE = [...SIZED, 'svg']
/** The property that says every other at once. */
const ALL = 'all'
/** A shape that says none of its sizes, in any way. */
const NO_SIZES: readonly number[] = new Array<number>(WAYS * SIZES.length).fill(0)
/** The attributes that say a box in which a percent is measured. */
const BOXES = ['viewBox', 'width', 'height']
/** The parts whose width and height are the box of what they draw: an svg, and a `use`, which hands its own to the symbol or the svg that it draws. */
const BOXED_BY_ITS_SIDES = ['svg', 'use']
/** No picture is drawn into more pixels a side: a percent of a picture that names no box is of that, and a stroke that keeps its width runs through no more. */
const WIDEST_BOX = MOST_SIDE
/** The properties with which a style stretches what it is written on, which an animation may write too. */
const STRETCHES = ['transform', 'scale', 'zoom']
/**
 * The parts beside which the walk does not read how far an outline is stretched: those that draw at a scale of
 * their own what stands in them or what they name, by a box that they say or by the box of what wears them, and
 * an animation of a transform. An svg is one where it stands inside another part; a view gives the picture
 * another box where an address names it.
 */
const STRETCHES_UNREAD = ['svg', 'symbol', 'marker', 'pattern', 'mask', 'foreignObject', 'feImage', 'animateTransform', 'view']
/** The attributes with which an animation says whether it adds what it writes to what stands, and the word with which it says that it does. */
const ADDS = ['additive', 'accumulate']
const ADDED = 'sum'
/** The property with which the animations of a style add what they write to one another and to what stands. */
const ADDS_ANIMATIONS = 'animation-composition'
/** The easings that say in numbers how a value goes from one keyframe to the next: a curve by four, and a line through stops. */
const EASES_BY_CURVE = 'cubic-bezier'
const EASES_BY_STOPS = 'linear'
/** What the name of every property of a transition begins with, and the name under which a style sheet says the values that a transition begins from. */
const TRANSITION = 'transition'
const BEGINS_FROM = 'starting-style'
/** The name under which a style sheet says the values that an animation goes through. */
const KEYFRAMES = 'keyframes'
/** How many numbers each command of a path takes at a time. */
/** The property that says how wide a stroke is, the width where nothing says one, and the words with which a declaration says no width of its own. */
const STROKE_WIDTH = 'stroke-width'
const WIDTH_UNSAID = 1
const NO_WIDTH = ['inherit', 'initial', 'unset', 'revert', 'revert-layer']
/** The commands of a path that draw a curve. */
const CURVES = ['c', 's', 'q', 't', 'a']
/**
 * No two places of a picture are further apart, in its shorter sides, where it is drawn into a square: what lies
 * outside the picture costs a browser nothing more, so no piece of an outline counts as longer and no outline as
 * wider.
 */
const FARTHEST = 1.5
/**
 * What one piece of an outline sweeps at the most, in squares of the picture's shorter side, however far it is
 * stretched: a straight piece a triangle over the whole picture, a curved one the picture once more for its bow,
 * and under a stroke each the picture once.
 */
const SWEPT_AT_MOST = { straight: 1, curved: 2, stroked: 1 }
/**
 * What the two ends of a stretch weigh under a stroke, beside twice the square of the stroke's width: a browser
 * draws a round end for 79 microseconds a square of it, and rounds each for 0.2 to 0.4 microseconds however
 * narrow the stroke is. A fortieth of a square: ten stretches weigh one.
 */
const SWEPT_BY_ENDS = 0.025
/** The side, in pixels, of the drawing that every weight was measured on: a stroke that keeps its width is as wide beside the picture as it is in that drawing. */
const MEASURED_SIDE = 1024
/** The attributes with which a clip path, a mask and a pattern say in whose measure their shapes are drawn: in any but the picture's own, a shape is as large as what wears it. */
const MEASURED_BY = ['clipPathUnits', 'maskContentUnits', 'patternContentUnits']
const OWN_MEASURE = 'userSpaceOnUse'
/** The parts that stretch what they draw by a rule that this walk does not read. */
const STRETCHES_BY_ITSELF = ['animateTransform', 'feImage']
/** The sides of the box that a marker gives to what stands in it, and each where it says none. */
const MARKER_SIDES = ['markerWidth', 'markerHeight']
const MARKER_SIDE_UNSAID = 3
/** The inner parts that give a box to what stands in them or to what they copy, and those that fit a viewBox into the box they are given. */
const GIVES_A_BOX = ['use', 'svg', 'marker']
const FITS_A_VIEW = ['svg', 'symbol', 'marker']

const TAKES = new Map([['m', 2], ['l', 2], ['h', 1], ['v', 1], ['c', 6], ['s', 4], ['q', 4], ['t', 2], ['a', 7], ['z', 0]])
/** The command that a unit writes, small or capital, as its small letter: found by the unit, so that a long outline looks no letter up by a text. */
const COMMANDS: (string | undefined)[] = []
for (const letter of TAKES.keys()) for (const written of [letter, letter.toUpperCase()]) COMMANDS[written.charCodeAt(0)] = letter
/** The shapes that are drawn by an outline: an animation or a style may write another in place of their own. */
const OUTLINED = ['path', 'polygon', 'polyline']
/** The parts whose letters a browser draws: a text, and a box of HTML inside the picture. */
const HOLDS_LETTERS = ['text', 'foreignObject']
/** What a DOCTYPE writes before the name that it gives a plain text. */
const NAMES_A_TEXT = '<!ENTITY'
/** No tool gives a text a longer name: a DOCTYPE with a longer one hides what the picture draws, so that a reference is read to that length and no further. */
const LONGEST_NAME = 64
/** The properties that only the element itself wears: what any other property names goes down to all that stands in it. */
const WORN_ONCE = ['clip-path', 'mask', 'mask-image', 'filter']
/** The properties that draw a marker once for a shape: any other draws it at every corner. */
const AT_AN_END = ['marker-start', 'marker-end']
/** How far before a `url(` its property is looked for: a longer value goes down like any other. */
const LONGEST_VALUE = 200
/**
 * The types outside "image/" and "font/" of which nothing is counted: a font as older tools name it (a picture
 * may carry the font of its words), and bytes that say no kind.
 */
const COUNTED_OUT = ['application/font-woff2', 'application/font-woff', 'application/x-font-woff', 'application/x-font-ttf', 'application/x-font-truetype', 'application/x-font-opentype', 'application/font-sfnt', 'application/vnd.ms-fontobject', 'application/x-font-otf', 'application/font-ttf', 'application/vnd.ms-opentype', 'application/x-woff', 'application/octet-stream']
/** No declaration of XML and no instruction that names a style sheet is written longer. */
const LONGEST_INSTRUCTION = 200
/**
 * The most units that a variable, or a declaration that reads one, may stand for when it is written out in full:
 * what the browser of the measures keeps for a variable. A picture that may ask for more is refused.
 */
const LONGEST_VARIABLE = 2_097_152
/** The units that a browser may write around a variable where it writes one out, so that what stands beside it stays apart: a comment before and one after. */
const AROUND_A_VARIABLE = 8
/**
 * The functions with which a variable's value takes a text that this walk does not measure: another attribute's,
 * and the variable of the element around it, which elements inside each other may multiply.
 */
const NOT_MEASURED = ['attr(', 'inherit(']
/** What a place reads where it calls `attr(`: a label, which is any attribute of the element that wears the place. No variable has this name. */
const LABEL = 'attr('
/**
 * How many units that a variable writes out one unit weighs that `attr(` writes out: a browser read a label of
 * 524,288 commas again for each property that named it in 21 milliseconds, 40 nanoseconds a unit, where a
 * variable costs 12 to 19. So a label weighs one for every 200 units.
 */
const LABEL_TIMES = 2.5

/** The value of a hexadecimal digit, or -1. */
export function hex(unit: number): number {
  if (unit >= 48 && unit <= 57) return unit - 48
  const letter = unit | 32
  return letter >= 97 && letter <= 102 ? letter - 87 : -1
}

/** True for a space as XML and a style sheet know one. */
function isSpace(unit: number): boolean {
  return unit === SPACE || unit === TAB || unit === LINE_FEED || unit === RETURN || unit === FORM_FEED
}

/** The place after the next `closer`, looked for from `from`; the end of the text where nothing closes. */
function past(text: string, closer: string, from: number): number {
  const at = text.indexOf(closer, from)
  return at < 0 ? text.length : at + closer.length
}

/** True where `word`, given in small letters, ends right before `end`, whatever its capitals. */
function wordBefore(text: string, end: number, word: string): boolean {
  if (end < word.length) return false
  for (let at = 0; at < word.length; at += 1) {
    if ((text.charCodeAt(end - word.length + at) | 32) !== word.charCodeAt(at)) return false
  }
  return true
}

/** A short text with its capital letters from A to Z as small ones. */
function small(text: string): string {
  let out = ''
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    out += unit >= 65 && unit <= 90 ? String.fromCharCode(unit + 32) : text[at]
  }
  return out
}

/** The text without the units around it that a browser does not count: spaces and what stands below them. */
function trimmed(text: string): string {
  let from = 0
  let to = text.length
  while (from < to && text.charCodeAt(from) <= SPACE) from += 1
  while (to > from && text.charCodeAt(to - 1) <= SPACE) to -= 1
  return text.slice(from, to)
}

const NAMED = new Map([
  ['lt', '<'],
  ['gt', '>'],
  ['amp', '&'],
  ['quot', '"'],
  ['apos', "'"],
])

/** The character that a numbered reference names ("#38", "#x26"); nothing where it names none. */
function numbered(name: string): string | undefined {
  if (name.charCodeAt(0) !== HASH) return undefined
  const sixteen = (name.charCodeAt(1) | 32) === 120
  const from = sixteen ? 2 : 1
  if (name.length === from || name.length > from + 8) return undefined
  let code = 0
  for (let at = from; at < name.length; at += 1) {
    const digit = hex(name.charCodeAt(at))
    if (digit < 0 || (!sixteen && digit > 9)) return undefined
    code = code * (sixteen ? 16 : 10) + digit
  }
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : undefined
}

/**
 * A stretch of the text as an XML parser hands it on: XML's five names and its numbers read. Null where the
 * stretch holds any other reference: that one stands for a text of the DOCTYPE, which this walk does not read.
 */
function plain(raw: string): string | null {
  let at = raw.indexOf('&')
  if (at < 0) return raw
  let out = ''
  let from = 0
  while (at >= 0) {
    const end = raw.indexOf(';', at)
    const name = end < 0 ? '' : raw.slice(at + 1, end)
    const character = NAMED.get(name) ?? numbered(name)
    if (character === undefined) return null
    out += raw.slice(from, at) + character
    from = end + 1
    at = raw.indexOf('&', from)
  }
  return out + raw.slice(from)
}

/**
 * An attribute's value as an XML parser hands it on. A line break, a tab and a return that are written as
 * themselves are each one space, a return with its line feed one; XML's names and numbers are read after that,
 * so a break that a number names stays a break. Null as `plain` answers it.
 */
function handedOn(raw: string): string | null {
  return plain(spaced(raw))
}

/** A text with one space for each of its line breaks and tabs, for a return with its line feed one: as a parser of XML hands them on, and as a style parts its words by them. */
function spaced(text: string): string {
  let out = text
  for (const written of ['\r\n', '\r', '\n', '\t']) if (out.includes(written)) out = out.replaceAll(written, ' ')
  return out
}

/** A value without the tabs and line breaks that a browser takes out of an address before it reads it. */
function bare(value: string): string {
  let out = value
  for (const taken of ['\t', '\n', '\r']) if (out.includes(taken)) out = out.replaceAll(taken, '')
  return out
}

/**
 * The steps that one bracket or one stroke of an escape takes of a verdict's count. The readers of a value ask
 * every word of an effect before each bracket, and read a value with a stroke a second time: a mark costs them
 * more than any other unit of the text, and no picture that a tool writes holds half a million of them.
 */
const STEPS_A_MARK = 2
/**
 * The units of a text that take one step where the text is read for the effects of a style, in each way a
 * browser may read it: such a text is read a dozen times over, so one verdict reads eight million units of them
 * at the most, and four million of a text with an escape, whatever pictures stand inside the picture.
 */
const UNITS_A_STEP = 4

/**
 * The units of a text that take one step where the walk reads a style or a style sheet once more for what it
 * says of dashes, and where it reads the numbers of an outline for the reach of a dash: a picture of nothing but
 * dash patterns, or of nothing but numbers under a dash, is not read to its end for nothing.
 */
const UNITS_A_SCAN = 8

/** Takes the steps that reading the numbers of an outline costs; false, and the picture refused, where the reckoning has not so many. */
function scans<Bound extends string>(walk: Walk<Bound>, text: string): boolean {
  if (takes(walk.work, Math.ceil(text.length / UNITS_A_SCAN))) return true
  refuse(walk, 'paints-too-much')
  return false
}

/** How many brackets and strokes of escapes a text holds. */
function marks(text: string): number {
  let found = 0
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit === BRACKET || unit === STROKE) found += 1
  }
  return found
}

/** The marks that end an address in a style: one that an escape makes ends none, and this walk does not follow it. */
const ENDS_AN_ADDRESS = '"\'() \t\n\r\f'
/** What stands for such a mark in a reading: no text of XML can hold it, so no id is written with it. */
const UNSURE = '\uffff'

/** A character that an escape makes, as a reading keeps it. */
function escaped(character: string): string {
  return ENDS_AN_ADDRESS.includes(character) ? UNSURE : character
}

/** True for an id that this walk cannot be sure of: written with a percent sign, or with an escaped mark. */
function hides(id: string): boolean {
  return id.includes('%') || id.includes(UNSURE)
}

/**
 * A style's text with its escapes read ("\64 " is "d"), as a browser reads them before it looks at an address. A
 * number that names no character (zero, a surrogate, one past the last) is the mark of a character that cannot
 * be read. A stroke that ends the text is that mark in a name and nothing in a quoted text: this walk is not sure
 * which.
 */
function unescaped(css: string): string {
  let out = ''
  let from = 0
  for (let at = css.indexOf('\\'); at >= 0; at = css.indexOf('\\', from)) {
    out += css.slice(from, at)
    let end = at + 1
    let code = 0
    while (end < css.length && end - at <= 6 && hex(css.charCodeAt(end)) >= 0) {
      code = code * 16 + hex(css.charCodeAt(end))
      end += 1
    }
    if (end > at + 1) {
      const names = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
      out += escaped(names ? String.fromCodePoint(code) : '\ufffd')
      if (css.charCodeAt(end) === RETURN && css.charCodeAt(end + 1) === LINE_FEED) end += 1
      if (isSpace(css.charCodeAt(end))) end += 1
    } else if (end < css.length) {
      // A line break after the stroke joins two lines of a quoted text: neither is kept.
      const unit = css.charCodeAt(end)
      if (unit !== LINE_FEED && unit !== RETURN && unit !== FORM_FEED) out += escaped(css[end])
      end += 1
    } else {
      out += UNSURE
    }
    from = end
  }
  return out + css.slice(from)
}

/** The ways in which a browser may read a value: as it stands, and as a style where it holds an escape. */
function readings(value: string): string[] {
  return value.includes('\\') ? [bare(value), bare(unescaped(value))] : [bare(value)]
}

/** True for a unit that the name of a scheme is written with: after one, "data:" begins no address of its own. */
function inScheme(unit: number): boolean {
  const letter = unit | 32
  return (letter >= 97 && letter <= 122) || (unit >= 48 && unit <= 57) || unit === 43 || unit === 45 || unit === 46
}

/**
 * True where the letters before a colon spell the scheme with marks of an escape among them, or between them and
 * the colon. A browser takes a tab or a line break that an escape made out of an address, and reads "data:" there.
 * The look back ends at the first unit that is neither a letter of the scheme nor such a mark, so it never goes
 * behind the colon before this one: the looks of many colons read each stretch once.
 */
function schemeBehindMarks(reading: string, colon: number): boolean {
  let marks = false
  let left = SCHEME.length
  for (let at = colon - 1; left > 0; at -= 1) {
    if (at < 0) return false
    if (reading[at] === UNSURE) marks = true
    else if ((reading.charCodeAt(at) | 32) === SCHEME.charCodeAt(left - 1)) left -= 1
    else return false
  }
  return marks
}

/** True where a `data:` address begins at `from`. */
function isAddress(text: string, from: number): boolean {
  return text[from + SCHEME.length] === ':' && wordBefore(text, from + SCHEME.length, SCHEME)
}

/**
 * The type that an address names after its "data:", as a browser compares types: "" where a blank stands inside
 * it, which makes it no type at all; null where it is too long to be a picture's.
 */
function typeAt(reading: string, from: number): string | null {
  let end = from
  while (end < reading.length && end - from <= LONGEST_TYPE && reading[end] !== ';' && reading[end] !== ',') end += 1
  const type = small(trimmed(reading.slice(from, end)))
  if (type.includes(' ')) return ''
  return end - from > LONGEST_TYPE ? null : type
}

/**
 * True for a type of which nothing is counted. A browser reads an image with its XML parser only where the type
 * is an SVG picture's: a picture of any other type is told by its first bytes, whatever the type says, and has no
 * text. A font and bytes without a kind draw nothing. A word without a slash is no type at all: a browser takes
 * such an address for plain text, as where a label says "data:".
 */
function isCountedOut(type: string): boolean {
  if (!type.includes('/')) return true
  return (type.startsWith('image/') && type !== SVG_TYPE) || type.startsWith('font/') || COUNTED_OUT.includes(type)
}

/**
 * Where a value stands whose addresses are asked. `href`: the whole value is one address. `whole`: another
 * attribute whose whole value a browser reads as one address. `list`: an attribute that lists addresses with
 * blanks between them. `style`: a style, or an attribute that a browser reads as one. `sheet`: a style sheet.
 * `other`: any other attribute, which may be a label.
 */
type Place = 'href' | 'whole' | 'list' | 'style' | 'sheet' | 'other'

/**
 * The attributes, beside an `href`, whose whole value a browser reads as the address of what it draws: a
 * picture, an embedded thing, a film's poster and a background of HTML, and the values of an animation, which
 * may write an `href`.
 */
const WHOLE_ADDRESSES = ['src', 'data', 'poster', 'background', ...ANIMATED]
/** The attribute of HTML that lists the addresses of one picture at several sizes. */
const ADDRESS_LIST = 'srcset'
/** The attributes that a browser reads as a style and paints the pictures of: a style, and a mask, which may name a photo. */
const READ_AS_A_STYLE = ['style', 'mask']

/** Where the value of an attribute of this name stands. */
function placeOf(local: string): Place {
  if (local === 'href') return local
  if (local === ADDRESS_LIST) return 'list'
  if (READ_AS_A_STYLE.includes(local)) return 'style'
  return WHOLE_ADDRESSES.includes(local) ? 'whole' : 'other'
}

/** The blanks at which a browser parts a list of addresses, as a reading keeps them: its tabs and line breaks are taken out. */
const PARTS_A_LIST = ' \f'
/** True for a mark that opens and closes a quoted text in a style. */
const isQuote = (mark: string): boolean => mark === '"' || mark === "'"

/**
 * A look forward for the first of some marks: the place of the first at or after `from`, or the end of the
 * reading. A place that was found is kept, so that the looks of many addresses before one mark read the stretch
 * up to it once.
 */
function firstOf(reading: string, marks: string): (from: number) => number {
  let found = -1
  return (from) => {
    if (found < from) {
      found = from
      while (found < reading.length && !marks.includes(reading[found])) found += 1
    }
    return found
  }
}

/** The mark that stands before an address, blanks between them or none: a quotation mark, a bracket, or anything else; '' at the beginning. */
function markBefore(reading: string, from: number): string {
  let at = from - 1
  while (at >= 0 && reading.charCodeAt(at) <= SPACE) at -= 1
  return at < 0 ? '' : reading[at]
}

/**
 * The place after an address, as a browser ends it: `from` is where the address begins and `comma` its first
 * comma. Where the whole value is one address, the end of the value. In a list, the next blank. Anywhere else
 * the address is a style's: one that begins a quoted text ends where the text closes, blanks and brackets read
 * through, and any other at the first mark that ends an address in a style.
 */
function addressEnds(reading: string, place: Place): (from: number, comma: number) => number {
  if (place === 'href' || place === 'whole') return () => reading.length
  const unquoted = firstOf(reading, place === 'list' ? PARTS_A_LIST : ENDS_AN_ADDRESS)
  return (from, comma) => {
    const quote = place === 'list' ? '' : markBefore(reading, from)
    if (!isQuote(quote)) return unquoted(comma)
    const closes = reading.indexOf(quote, from)
    return closes < 0 ? reading.length : closes
  }
}

/**
 * What an address may be besides a picture, by where it stands. A style sheet names an address in brackets or
 * in a quoted text, and may hand it to a font's reader; any other "data:" of a sheet is the words of a comment
 * or of a selector.
 */
function otherwiseAt(reading: string, from: number, place: Place): Otherwise {
  if (place === 'other') return 'anything'
  if (place !== 'sheet') return 'nothing'
  const before = markBefore(reading, from)
  return before === '(' || isQuote(before) ? 'font' : 'anything'
}

/**
 * Where the picture of an address ends: at the first "#" after `from`, or at the end of the address. What
 * follows a "#" names a part or a view of the picture to a browser, which then draws another box than the
 * picture's own text says: null where anything follows one.
 */
export function pictureEnds(address: string, from: number): number | null {
  const hash = address.indexOf('#', from)
  if (hash < 0) return address.length
  return trimmed(address.slice(hash + 1)) === '' ? hash : null
}

/**
 * What the `data:` addresses in one reading of a value paint, or why the picture is refused. An SVG picture is
 * counted where its address is the whole value, as in an `href`: anywhere else the end of an address is the
 * browser's to say, and the picture hides what it draws; a style sheet may hold none. An address of a type of
 * which nothing else is counted is asked as a photo, to its end: a browser paints the photo of such an address
 * whatever type it names. Any other type is no picture. `inner`: what an SVG picture paints; `photoOf`: what
 * the part that holds the value holds of a photo.
 */
function paintedByAddresses<Bound extends string>(reading: string, inner: InnerPicture<Bound>, photoOf: InnerPicture<Bound>, place: Place): number | Bound | PaintBound {
  let first = 0
  while (first < reading.length && reading.charCodeAt(first) <= SPACE) first += 1
  const ends = addressEnds(reading, place)
  const escapedMark = firstOf(reading, UNSURE)
  let comma = -1
  let paints = 0
  for (let colon = reading.indexOf(':'); colon >= 0; colon = reading.indexOf(':', colon + 1)) {
    const from = colon - SCHEME.length
    if (schemeBehindMarks(reading, colon)) return 'hidden'
    if (!wordBefore(reading, colon, SCHEME) || (from > first && inScheme(reading.charCodeAt(from - 1)))) continue
    if (comma < colon) comma = reading.indexOf(',', colon)
    // Without a comma the address holds nothing, and neither does any address after it.
    if (comma < 0) return paints
    const type = typeAt(reading, colon + 1)
    if (type !== null && isCountedOut(type)) {
      const end = ends(from, comma)
      // A quoted text that closes before the comma holds an address without one, which is nothing.
      if (end <= comma) continue
      const otherwise = otherwiseAt(reading, from, place)
      // A mark that an escape made is not followed: what a browser reads of such an address is not known here.
      const photo = otherwise !== 'anything' && escapedMark(from) < end ? 'hidden' : photoOf(reading.slice(from, end), otherwise)
      if (typeof photo !== 'number') return photo
      paints += photo
      continue
    }
    if (type !== SVG_TYPE) return 'not-a-picture'
    if (from !== first) return 'hidden'
    if (place === 'sheet') return 'not-a-picture'
    const end = pictureEnds(reading, comma)
    if (end === null) return 'hidden'
    const painted = inner(reading.slice(first, end), 'nothing')
    return typeof painted === 'number' ? paints + painted : painted
  }
  return paints
}

/**
 * The id that an address names after its first "#", whatever stands before it, read as a browser reads an
 * address: without its tabs and line breaks, and without the spaces at its two ends. Null where it names none of
 * this text.
 */
function idOf(written: string): string | null {
  const address = trimmed(bare(written))
  const hash = address.indexOf('#')
  return hash < 0 || isAddress(address, 0) ? null : address.slice(hash + 1)
}

/**
 * The id that a `url(` names, read from after its bracket: spaces, a quote, the address to that quote or,
 * unquoted, to a space or a bracket, and of it what follows the "#". Null where it names no part of this text.
 */
function idAfter(text: string, from: number): string | null {
  let at = from
  while (isSpace(text.charCodeAt(at))) at += 1
  const quote = text[at] === '"' || text[at] === "'" ? text[at] : ''
  if (quote) at += 1
  let end = at
  while (end < text.length && (quote ? text[end] !== quote : text[end] !== ')' && text[end] !== '(' && !isSpace(text.charCodeAt(end)))) end += 1
  return idOf(text.slice(at, end))
}

/** How an id is worn: by the element alone, by it and all that stands in it, or so as a marker at one end of a shape. */
type Worn = 'names' | 'down' | 'ends'

/**
 * How the property that a `url(` belongs to is worn. `from`: where its declaration begins; `attribute`: the
 * property where the declaration names none. A value that holds a quoted text, a comment or a bracket before
 * the `url(` is not looked into: what it names goes down, the widest of the three.
 */
function wornAs(text: string, from: number, bracket: number, attribute: string): Worn {
  if (bracket - from > LONGEST_VALUE) return 'down'
  const before = text.slice(from, bracket)
  for (const unit of before) if ('"\'/\\()'.includes(unit)) return 'down'
  const colon = before.indexOf(':')
  const property = colon < 0 ? attribute : small(trimmed(before.slice(0, colon)))
  if (WORN_ONCE.includes(property)) return 'names'
  return AT_AN_END.includes(property) ? 'ends' : 'down'
}

/**
 * No shape has more corners than its outline's text has numbers and closings, and a marker is drawn at each. A
 * number is counted wherever digits begin: never fewer than there are.
 */
function corners(outline: string): number {
  let found = 0
  let inDigits = false
  for (let at = 0; at < outline.length; at += 1) {
    const unit = outline.charCodeAt(at)
    const digit = unit >= 48 && unit <= 57
    if ((digit && !inDigits) || (unit | 32) === 122) found += 1
    inDigits = digit
  }
  return found
}

/** True for a unit that a word of a style is written with: what a name is written with, and the stroke of an escape. */
function inStyleWord(unit: number): boolean {
  return inWord(unit) || unit === STROKE
}

/**
 * True where a text says `word`, given in small letters, whatever its capitals and in any way a browser may read
 * it. `whole`: only as a word of its own, as a browser reads a keyword of a style.
 */
function says(text: string, word: string, whole = false): boolean {
  const first = word.charCodeAt(0)
  for (const reading of readings(text)) {
    for (let end = word.length; end <= reading.length; end += 1) {
      if ((reading.charCodeAt(end - word.length) | 32) !== first || !wordBefore(reading, end, word)) continue
      if (!whole || (!inStyleWord(reading.charCodeAt(end - word.length - 1)) && !inStyleWord(reading.charCodeAt(end)))) return true
    }
  }
  return false
}

/** How often a reading says `word`, given in small letters, whatever its capitals. */
function saysTimes(reading: string, word: string): number {
  const first = word.charCodeAt(0)
  let times = 0
  for (let end = word.length; end <= reading.length; end += 1) {
    if ((reading.charCodeAt(end - word.length) | 32) === first && wordBefore(reading, end, word)) times += 1
  }
  return times
}

/**
 * What the effects of a style weigh on what wears them, how many functions of a filter are among them, and
 * whether all that stands in it wears them too.
 */
interface Effects {
  weight: number
  filters: number
  down: boolean
}

/** True where a text says the name of an effect of a style. */
function saysEffect(text: string): boolean {
  return EFFECT_WORDS.some((word) => saysTimes(text, word) > 0)
}

/**
 * True for an attribute whose whole value is an effect's: one that is named for an effect, and an animation's
 * value, which is written into whatever the animation names.
 */
function namedForEffect(attribute: string): boolean {
  return ANIMATED.includes(attribute) || EFFECT_WORDS.some((word) => attribute.includes(word))
}

/** The place of the mark that ends the quoted text which begins at `at`: its quotation mark again, or the end of its line. */
function quotedEnds(text: string, at: number): number {
  let end = at + 1
  while (end < text.length && text[end] !== text[at] && text[end] !== '\n' && text[end] !== '\r' && text[end] !== '\f') end += 1
  return end
}

/**
 * The declarations of a style, or of a block of a style sheet, parted at every ";" as a browser parts them, a
 * comment a blank in them. Null for a style that holds more than plain declarations, which this walk is not sure
 * to part as a browser does: the stroke of an escape, the "@" of a rule, a brace, a quoted text that its line or
 * the end of the style ends, a comment that does not close, a bracket that does not close, a closer that closes
 * no bracket, and inside brackets a ";", a ":", a comment or a quoted text with a closing bracket in it. So what
 * stands inside brackets ends where the brackets say, also where a browser reads it by other rules: an address
 * to its first closing bracket, a function by the marks that it holds.
 */
function plainDeclarations(style: string): string[] | null {
  if (style.includes('\\')) return null
  const parted: string[] = []
  const closers: string[] = []
  let one = ''
  let from = 0
  for (let at = 0; at < style.length; at += 1) {
    const unit = style[at]
    const inside = closers.length > 0
    if (unit === '"' || unit === "'") {
      const end = quotedEnds(style, at)
      if (style[end] !== unit || (inside && style.slice(at, end).includes(')'))) return null
      at = end
    } else if (unit === '/' && style[at + 1] === '*') {
      const end = style.indexOf('*/', at + 2)
      if (end < 0 || inside) return null
      one += `${style.slice(from, at)} `
      from = end + 2
      at = from - 1
    } else if (unit === '(' || unit === '[') {
      closers.push(unit === '(' ? ')' : ']')
    } else if (unit === ')' || unit === ']') {
      if (closers.pop() !== unit) return null
    } else if (unit === '@' || unit === '{' || unit === '}' || (inside && (unit === ';' || unit === ':'))) {
      return null
    } else if (unit === ';') {
      parted.push(one + style.slice(from, at))
      one = ''
      from = at + 1
    }
  }
  if (closers.length > 0) return null
  parted.push(one + style.slice(from))
  return parted
}

/** The property of a declaration: what stands before its first colon, or all of it where it has none, without the blanks around it. */
function propertyOf(declaration: string): string {
  const colon = declaration.indexOf(':')
  return trimmed(colon < 0 ? declaration : declaration.slice(0, colon))
}

/** True where a declaration is an effect's: its property says the name of one and is no variable. */
function declaresEffect(declaration: string): boolean {
  const name = propertyOf(declaration)
  return !name.startsWith('--') && saysEffect(name)
}

/**
 * The pieces in which a text is asked what it reads from elsewhere. A style of plain declarations is asked by
 * them, so that what one declaration reads is its own. Anything else is asked whole, in every way a browser may
 * read it: the value of an attribute that is named for an effect, the value of an animation, and a style that
 * holds more than plain declarations. `parted`: the pieces are declarations.
 */
function piecesOf(text: string, property: string): { pieces: string[]; parted: boolean } {
  const declarations = namedForEffect(property) ? null : plainDeclarations(text)
  return declarations === null ? { pieces: readings(text), parted: false } : { pieces: declarations.map(bare), parted: true }
}

/**
 * True where a reading takes a value from elsewhere: from a variable, from another attribute, or from a function
 * of the style sheet, which is called by a name that begins with two hyphens.
 */
function readsElsewhere(reading: string): boolean {
  if (READ_ELSEWHERE.some((word) => saysTimes(reading, word) > 0)) return true
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    let from = bracket
    while (from > 0 && inWord(reading.charCodeAt(from - 1))) from -= 1
    if (reading.startsWith('--', from)) return true
  }
  return false
}

/**
 * The effects that a style writes by itself in one reading of a value or of a block of a style sheet: every
 * function of a filter, every blend, every shadow of a text or a box (one for each comma more) and every picture
 * of a mask. A text's shadow goes down: every text in an element takes it. `property`: the attribute that the
 * value is written in: an animation may write its value into a mask.
 */
function effectsIn(reading: string, property: string): Effects {
  const shadows = saysTimes(reading, 'text-shadow') + saysTimes(reading, 'box-shadow')
  const masked = property.includes('mask') || ANIMATED.includes(property) || saysTimes(reading, 'mask') > 0
  let weight = PAINT_WEIGHTS.blend * saysTimes(reading, 'blend-mode')
  let filters = 0
  if (shadows > 0) weight += PAINT_WEIGHTS.shadow * (shadows + saysTimes(reading, ','))
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    const names = (word: string): boolean => wordBefore(reading, bracket, word)
    if (FILTER_FUNCTIONS.some(names)) filters += 1
    else if (masked && (PICTURE_FUNCTIONS.some(names) || (names('url') && idAfter(reading, bracket + 1) === null))) weight += PAINT_WEIGHTS.styleMask
  }
  return { weight: weight + PAINT_WEIGHTS.styleFilter * filters, filters, down: saysTimes(reading, 'text-shadow') > 0 }
}

/** True where the name of a property begins at `at` with one of `words`, before its colon or before a comment. `whole`: the word is the whole name. */
function namesPropertyAt(reading: string, at: number, words: readonly string[], whole: boolean): boolean {
  const from = wordBefore(reading, at + OLDER_NAME.length, OLDER_NAME) ? at + OLDER_NAME.length : at
  for (const word of words) {
    if (!wordBefore(reading, from + word.length, word)) continue
    let end = from + word.length
    if (whole && inWord(reading.charCodeAt(end))) continue
    while (inWord(reading.charCodeAt(end))) end += 1
    while (isSpace(reading.charCodeAt(end))) end += 1
    if (reading[end] === ':' || reading.startsWith('/*', end)) return true
  }
  return false
}

/**
 * True where a reading names a property by one of `words`, given in small letters, whatever its capitals: the
 * word at the head of a name, and the name before its colon. So "background-image:" names "background", and
 * neither "enable-background:" nor the value "content-box" names one. A name in a comment or in a quoted text
 * counts too: the walk does not tell them apart, and counts more for it, never less. Each unit of the reading
 * is looked at once. `whole`: only a name that is one of the words, to its last letter.
 */
function namesProperty(reading: string, words: readonly string[], whole = false): boolean {
  const begins = [...words, OLDER_NAME].map((word) => word.charCodeAt(0))
  let head = true
  for (let at = 0; at < reading.length; at += 1) {
    const unit = reading.charCodeAt(at)
    if (head && begins.includes(unit | 32) && namesPropertyAt(reading, at, words, whole)) return true
    head = !inWord(unit)
  }
  return false
}

/**
 * A reading without the labels that it reads from an attribute. `attr(` with one name between its brackets and
 * nothing more is a text to a browser, never a picture: a blank stands for it here. With a type, a unit or a
 * second value after the name it may be anything, and it stays.
 */
function withoutLabels(reading: string): string {
  const word = 'attr'
  let out = ''
  let from = 0
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    const begins = bracket - word.length
    if (begins < from || !wordBefore(reading, bracket, word) || (begins > 0 && inWord(reading.charCodeAt(begins - 1)))) continue
    let end = bracket + 1
    while (isSpace(reading.charCodeAt(end))) end += 1
    const name = end
    while (inWord(reading.charCodeAt(end))) end += 1
    const named = end > name
    while (isSpace(reading.charCodeAt(end))) end += 1
    if (!named || reading[end] !== ')') continue
    out += `${reading.slice(from, begins)} `
    from = end + 1
  }
  return from === 0 ? reading : out + reading.slice(from)
}

/**
 * What the pictures weigh that one declaration, or one whole reading of a value or of a block of a style sheet,
 * lays on boxes: every function that makes a picture and every address, an id's too, as the picture of a mask
 * weighs. A browser draws each layer of a background, however many one list names, and no element stands for a
 * layer. Null where the reading takes a value from elsewhere, a label apart: a list of layers may stand there,
 * and this walk follows no variable.
 */
function laidOnBoxes(reading: string): number | null {
  if (!namesProperty(reading, LAYS_PICTURES)) return 0
  if (readsElsewhere(withoutLabels(reading))) return null
  let weight = 0
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    if (wordBefore(reading, bracket, 'url') || PICTURE_FUNCTIONS.some((word) => wordBefore(reading, bracket, word))) weight += PAINT_WEIGHTS.styleMask
  }
  return weight
}

/** The property that says the colour behind a box. */
const COLOUR_OF_A_BOX = 'background-color'

/**
 * True where a declaration says the colour behind a box and nothing more: its property is that name, whatever its
 * capitals. Only a property of that length is made small: a longer one is another property, however long it is.
 * A colour lays no picture: whatever its value reads from elsewhere, a browser paints one colour there, or nothing.
 */
function declaresColour(declaration: string): boolean {
  const name = propertyOf(declaration)
  return name.length === COLOUR_OF_A_BOX.length && small(name) === COLOUR_OF_A_BOX
}

/**
 * The places after the colon of every declaration of a reading whose name is `name` to its last letter, given in
 * small letters, whatever its capitals; -1 for one whose colon stands behind a comment, where the walk does not
 * look. A name in a comment or in a quoted text counts too: the walk does not tell them apart, and reads more for
 * it, never less.
 */
function declaredAfter(reading: string, name: string): number[] {
  const first = name.charCodeAt(0)
  const found: number[] = []
  for (let end = name.length; end <= reading.length; end += 1) {
    if ((reading.charCodeAt(end - name.length) | 32) !== first || !wordBefore(reading, end, name)) continue
    if (inWord(reading.charCodeAt(end - name.length - 1)) || inWord(reading.charCodeAt(end))) continue
    let colon = end
    while (isSpace(reading.charCodeAt(colon))) colon += 1
    if (reading[colon] === ':') found.push(colon + 1)
    else if (reading.startsWith('/*', colon)) found.push(-1)
  }
  return found
}

/**
 * The values of every declaration of a reading whose name is `name`, each read once from after its colon to its
 * ";" or "!" or to the "}" of its block; null for one whose colon stands behind a comment, and for one in which
 * a comment opens: such a mark inside a comment ends nothing for a browser, which reads on where this walk
 * stops. A declaration that is named inside a value which was read is none of its own: no unit of a value is
 * read twice.
 */
function valuesOf(reading: string, name: string): (string | null)[] {
  const values: (string | null)[] = []
  let read = 0
  for (const from of declaredAfter(reading, name)) {
    if (from >= 0 && from < read) continue
    let end = Math.max(from, 0)
    let commented = from < 0
    for (let unit = reading.charCodeAt(end), before = 0; from >= 0 && end < reading.length && unit !== SEMICOLON && unit !== CLOSING_BRACE && unit !== BANG; unit = reading.charCodeAt(end)) {
      if (before === SLASH && unit === STAR) commented = true
      before = unit
      end += 1
    }
    values.push(commented ? null : reading.slice(from, end))
    read = Math.max(read, end)
  }
  return values
}

/**
 * What the letters weigh that one declaration, or one whole reading of a value or of a block of a style sheet,
 * writes by itself: the units between the quotation marks of every `content`, each as a letter that runs. A
 * browser writes them before, after or as the bullet of every box that wears the rule, and no letter between two
 * tags stands for them. Each value is read once, to its ";" or to the "}" of its block: a `content` that is
 * named inside a value which was read is no declaration of its own, and what it would write was counted there.
 * Null where a comment hides the value, and where one opens in it outside a quoted text: the value may end in
 * the comment for this walk, and not for a browser.
 */
function writtenBy(reading: string): number | null {
  let units = 0
  let read = 0
  for (const from of declaredAfter(reading, WRITES_LETTERS)) {
    if (from < 0) return null
    if (from < read) continue
    let at = from
    for (let unit = reading.charCodeAt(at); at < reading.length && unit !== SEMICOLON && unit !== CLOSING_BRACE; unit = reading.charCodeAt(at)) {
      if (unit === QUOTE || unit === APOSTROPHE) {
        const end = quotedEnds(reading, at)
        units += end - at - 1
        at = end
      } else if (unit === SLASH && reading.charCodeAt(at + 1) === STAR) {
        return null
      }
      at += 1
    }
    read = at
  }
  return PAINT_WEIGHTS.letter * units
}

/** True where a quoted text that is no address stands in the value of a declaration. */
function saysQuoted(value: string): boolean {
  for (let at = 0; at < value.length; at += 1) {
    const unit = value.charCodeAt(at)
    if (unit !== QUOTE && unit !== APOSTROPHE) continue
    let bracket = at - 1
    while (isSpace(value.charCodeAt(bracket))) bracket -= 1
    if (value[bracket] !== '(' || !wordBefore(value, bracket, 'url')) return true
    at = quotedEnds(value, at)
  }
  return false
}

/**
 * True where the value of a property that holds a text which a browser writes by itself may hold one: a quoted
 * text, a function, which may read one from elsewhere, or a value that the walk does not read. A word alone
 * (none, or the one that leaves the text to the language) writes nothing of the picture's own.
 */
function mayHoldText(value: string | null): boolean {
  return value === null || saysQuoted(value) || value.indexOf('(') >= 0
}

/**
 * True where a reading writes on boxes a text that no `content` of it holds: a `content` that names its text in
 * an attribute, a counter or a quotation mark; quotation marks of the picture's own for a language, and its own
 * text for where a word is broken, under the older name of the property too; a bullet that is a quoted text, or
 * one behind a comment. The walk weighs none of them.
 */
function writesFromElsewhere(reading: string): boolean {
  // One look at each unit tells the readings that name none of these properties, which are nearly all.
  if (!namesProperty(reading, [WRITES_LETTERS, ...HOLDS_WRITTEN, ...SAYS_BULLETS])) return false
  if (namesProperty(reading, [WRITES_LETTERS], true) && WRITTEN_ELSEWHERE.some((word) => saysTimes(reading, word) > 0)) return true
  if (namesProperty(reading, HOLDS_WRITTEN, true) && HOLDS_WRITTEN.some((name) => [name, OLDER_NAME + name].some((written) => valuesOf(reading, written).some(mayHoldText)))) return true
  return SAYS_BULLETS.some((name) => valuesOf(reading, name).some((value) => value === null || saysQuoted(value)))
}

/**
 * What the clips weigh that one declaration, or one whole reading of a value or of a block of a style sheet,
 * writes as outlines of its own, and the ways along which it moves a part: each as a clip path of one shape that
 * is named, with the corners of its outline. A browser clips by it, or reads the way for, every part that wears
 * the rule, and no part of the picture stands for it. Null where a comment hides the value.
 */
function clippedBy(reading: string): number | null {
  // One look at each unit tells the readings that name none of these properties, which are nearly all.
  if (!namesProperty(reading, CLIP_WORDS)) return 0
  let weight = 0
  for (const name of CLIPS) {
    for (const value of valuesOf(reading, name)) {
      if (value === null) return null
      if (SAYS_AN_OUTLINE.some((word) => calls(value, word))) weight += PAINT_WEIGHTS.clipPath * (2 + Math.floor(PAINT_WEIGHTS.corner * corners(value)))
    }
  }
  return weight
}

/**
 * The effects of a style in a value or a block, in every way a browser may read it, with the pictures that it
 * lays on boxes, the letters that it writes on them and the outlines that it clips by. Null where a piece of it takes the value of an effect, or
 * the pictures of a box, from elsewhere: this walk counts what is written out, and follows no variable. A
 * declaration is an effect's by its property; a whole text wherever it says the name of an effect, or is an
 * effect's whole value. A declaration of the colour behind a box is asked for no pictures; a whole text is asked
 * as it stands.
 */
function effectsOf(text: string, property: string): Effects | null {
  const all: Effects = { weight: 0, filters: 0, down: false }
  const { pieces, parted } = piecesOf(text, property)
  for (const piece of pieces) {
    const effect = parted ? declaresEffect(piece) : namedForEffect(property) || saysEffect(piece)
    if (effect && readsElsewhere(piece)) return null
    const laid = parted && declaresColour(piece) ? 0 : laidOnBoxes(piece)
    const written = writtenBy(piece)
    const clipped = clippedBy(piece)
    if (laid === null || written === null || clipped === null) return null
    all.weight += laid + written + clipped
  }
  for (const reading of readings(text)) {
    const one = effectsIn(reading, property)
    all.weight += one.weight
    all.filters += one.filters
    all.down ||= one.down
  }
  return all
}

/**
 * The effects of a style as a name among the ids of what wears them: the mark that no id holds, their weight
 * and their functions of a filter. It names no part: the reckoning adds the weight where a part's paint would
 * stand.
 */
function effectId({ weight, filters }: Effects): string {
  return `${UNSURE}${weight} ${filters}`
}

/** The weight and the functions of a filter of effects that stand among ids; null for the id of a part. */
function effectsOfId(id: string): { weight: number; filters: number } | null {
  if (!id.startsWith(UNSURE)) return null
  const space = id.indexOf(' ')
  return { weight: Number(id.slice(UNSURE.length, space)), filters: Number(id.slice(space + 1)) }
}

/** Where the name of a variable ends that begins at `from` with two hyphens. */
function variableEnds(reading: string, from: number): number {
  let end = from + 2
  while (inWord(reading.charCodeAt(end))) end += 1
  return end
}

/** What a declaration or a text says, as one that gives a variable its value: without an end where it takes a text that this walk does not measure. */
function asValue(place: Said, text: string): void {
  if (NOT_MEASURED.some((word) => saysTimes(text, word) > 0)) place.units = Infinity
}

/** Keeps a place that reads variables, for the picture and for whatever wears it. */
function keep(place: Said, variables: Variables, reads: Said[]): void {
  if (place.reads.length === 0) return
  place.units += AROUND_A_VARIABLE * place.reads.length
  variables.readers.push(place)
  reads.push(place)
}

/**
 * One plain declaration: the variables that it reads, each after a `var(` whatever its capitals, a label for
 * each `attr(`, and the value that it gives where its property is a variable. Its own units are what stands after the colon without each
 * `var(`, the name behind it and one closing bracket: a browser writes the variable there instead. What a
 * variable's own value writes out is paid by the element that wears the declaration, as with any other property.
 * `written`: how long the declaration is as it is written: a browser keeps the comments, tabs and line breaks
 * that the parting took out of it, and reads them again wherever the value is written out.
 */
function variablesDeclared(declaration: string, written: number, variables: Variables, reads: Said[]): void {
  const place: Said = { units: written - declaration.indexOf(':') - 1, reads: [], stands: null }
  for (let bracket = declaration.indexOf('('); bracket >= 0; bracket = declaration.indexOf('(', bracket + 1)) {
    if (wordBefore(declaration, bracket, 'attr')) place.reads.push(LABEL)
    if (!wordBefore(declaration, bracket, 'var')) continue
    let from = bracket + 1
    while (isSpace(declaration.charCodeAt(from))) from += 1
    if (!declaration.startsWith('--', from)) continue
    const end = variableEnds(declaration, from)
    place.reads.push(declaration.slice(from, end))
    place.units -= end - bracket + 'var'.length + 1
  }
  place.units = Math.max(place.units, 0)
  const name = propertyOf(declaration)
  if (name.startsWith('--')) {
    asValue(place, declaration)
    add(variables.given, name, place)
  }
  keep(place, variables, reads)
}

/**
 * A reading that this walk is not sure to part as a browser does: every variable that it names may be read
 * there, and one that it names before a colon, or before a comment, may be given all of it. `written`: the
 * units of the place, which is the text as it is written. `spelled`: false for a text with the stroke of an
 * escape: an escaped mark is a letter of a name to a browser and ends the name for this walk, so where such a
 * text names a variable the place has no end and the picture is refused as hidden. A label that the reading
 * reads by `attr(` is spelled as a browser spells it in one reading or the other.
 */
function variablesNamed(reading: string, written: number, spelled: boolean, variables: Variables, reads: Said[]): void {
  const place: Said = { units: written, reads: [], stands: null }
  let given = false
  for (let at = reading.indexOf('--'); at >= 0; ) {
    const end = variableEnds(reading, at)
    const name = reading.slice(at, end)
    let after = end
    while (isSpace(reading.charCodeAt(after))) after += 1
    const gives = reading.charCodeAt(after) === COLON
    if (gives || reading.startsWith('/*', after)) {
      add(variables.given, name, place)
      given = true
    }
    if (!gives) place.reads.push(name)
    at = reading.indexOf('--', end)
  }
  if (!spelled && (given || place.reads.length > 0)) place.units = Infinity
  if (given) asValue(place, reading)
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    if (wordBefore(reading, bracket, 'attr')) place.reads.push(LABEL)
  }
  keep(place, variables, reads)
}

/**
 * True where a text may name a variable in a way a browser may read it: with two hyphens as they stand, or with
 * the stroke of an escape and what an escape writes a hyphen with, the hyphen itself or its number, 2d. Each
 * unit is looked at once, and the one after a hyphen or a two once more.
 */
function mayNameVariable(text: string): boolean {
  let escapes = false
  let written = false
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit === STROKE) escapes = true
    else if (unit === HYPHEN && text.charCodeAt(at + 1) === HYPHEN) return true
    else if (unit === HYPHEN || (hex(unit) === 2 && hex(text.charCodeAt(at + 1)) === 13)) written = true
  }
  return escapes && written
}

/**
 * True where a text may call `attr(`: before a bracket it holds the word, whatever its capitals, or it holds the
 * stroke of an escape, which may write the word, and a bracket. The stroke is answered before the loop: an answer
 * that the loop reads is asked again at every bracket by an engine that has made the loop fast, a look through
 * the whole text for each (./paintCount.growth.test.ts).
 */
export function mayReadLabel(text: string): boolean {
  if (text.includes('\\')) return text.includes('(')
  for (let bracket = text.indexOf('('); bracket >= 0; bracket = text.indexOf('(', bracket + 1)) {
    if (wordBefore(text, bracket, 'attr')) return true
  }
  return false
}

/**
 * How long each declaration of a style that is plainly a list of them is as it is written: a ";" ends one
 * outside a quoted text and a comment, as the parting ends it. Each unit is looked at once.
 */
function writtenLengths(style: string): number[] {
  const lengths: number[] = []
  let from = 0
  for (let at = 0; at < style.length; at += 1) {
    const unit = style.charCodeAt(at)
    if (unit === QUOTE || unit === APOSTROPHE) {
      at = quotedEnds(style, at)
    } else if (unit === SLASH && style.startsWith('*', at + 1)) {
      at = past(style, '*/', at + 2) - 1
    } else if (unit === SEMICOLON) {
      lengths.push(at - from)
      from = at + 1
    }
  }
  lengths.push(style.length - from)
  return lengths
}

/**
 * What a text that is not read declaration by declaration says of variables and of labels, in each of the `ways`
 * a browser may read it: one place for each, as long as the text is written.
 */
function variablesOfText(text: string, ways: readonly string[], variables: Variables, reads: Said[]): void {
  const spelled = !text.includes('\\')
  for (const reading of ways) variablesNamed(reading, text.length, spelled, variables, reads)
}

/**
 * What a style, or a block of a style sheet, says of variables: declaration by declaration where it is plainly a
 * list of them. A text that can name no variable and read no label is not read.
 */
function variablesOf(style: string, variables: Variables, reads: Said[]): void {
  if (!mayNameVariable(style) && !mayReadLabel(style)) return
  const { pieces, parted } = piecesOf(style, '')
  if (!parted) return variablesOfText(style, pieces, variables, reads)
  const written = writtenLengths(style)
  pieces.forEach((piece, at) => variablesDeclared(piece, written[at], variables, reads))
}

/**
 * The length that each variable stands for when it is written out in full, by a walk that keeps one number for
 * each value and writes no variable out: the longest value that any style gives the name, each value its own
 * units with the length of every variable that it reads. A value that reads its own name, by any ring of names,
 * has no end: the walk does not tell on which elements the values of a ring stand, and where they stand on
 * elements inside each other a browser follows the ring and multiplies at every step. Every value and every read
 * is a step of the reckoning, taken before it is looked at: null where it has not so many.
 */
function lengthsOf(given: Map<string, Said[]>, work: PaintWork): Map<string, number> | null {
  const lengths = new Map<string, number>()
  /** The names that are being reckoned, the innermost last: the value and the read in hand (-1 before the value is begun), its length so far, and the longest. */
  const open: { name: string; values: Said[]; value: number; read: number; length: number; longest: number }[] = []
  const begin = (name: string, values: Said[]): void => void open.push({ name, values, value: 0, read: -1, length: 0, longest: 0 })
  for (const [first, values] of given) {
    if (!lengths.has(first)) begin(first, values)
    while (open.length > 0) {
      if (!takes(work, 1)) return null
      const frame = open[open.length - 1]
      if (frame.value === frame.values.length) {
        lengths.set(frame.name, frame.longest)
        open.pop()
        continue
      }
      const value = frame.values[frame.value]
      if (frame.read < 0 && value.stands !== null) {
        // Reckoned before, or in the hand of a name around this one: a ring.
        frame.longest = Math.max(frame.longest, value.stands)
        frame.value += 1
        continue
      }
      if (frame.read < 0) {
        value.stands = Infinity
        frame.length = value.units
        frame.read = 0
      }
      if (frame.read < value.reads.length) {
        const name = value.reads[frame.read]
        const known = lengths.get(name)
        const read = given.get(name)
        if (known === undefined && read !== undefined) {
          begin(name, read)
          continue
        }
        // A variable that no style gives stands for nothing.
        frame.length += known ?? 0
        frame.read += 1
        continue
      }
      value.stands = frame.length
      frame.longest = Math.max(frame.longest, value.stands)
      frame.value += 1
      frame.read = -1
    }
  }
  return lengths
}

/** True where a text names the function `word` before a bracket, in any way a browser may read it. */
function calls(text: string, word: string): boolean {
  for (const reading of readings(text)) {
    for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
      if (wordBefore(reading, bracket, word)) return true
    }
  }
  return false
}

/** An outline that an attribute of a part says: a path's `d`, or the points of a line. `reach`: the reach of a path, once the sweep has read its numbers: the dash asks it and does not read them again. */
interface Outline {
  points: boolean
  said: string
  reach?: number
}

/** One element of the text. */
interface Part {
  /** Its name without a prefix. */
  name: string
  /** The part around it, or -1. */
  parent: number
  kids: number[]
  ids: string[]
  classes: string[]
  /** The ids that its own attributes name for itself. */
  names: string[]
  /** The ids that its attributes name for itself and for all that stands in it, as a fill does. */
  down: string[]
  /** The ids that go down so as a marker at one end of a shape. */
  ends: string[]
  /** The most corners that its own outline has. */
  corners: number
  /** The ids that it writes into another part's attribute, as an animation does. */
  sets: string[]
  /** The places of its attributes that read a variable or a label; null where none does. */
  reads: Said[] | null
  /** The units of its longest attribute: the most that a label of its own writes out by itself. */
  longest: number
  /** What the pictures in its attributes paint, and after the walk what its letters, its corners and its dashes weigh. */
  holds: number
  /** What the pixels of the photos weigh that its `href` names: a wearing of the part pays them, a copy of it does not. */
  pixels: number
  /** The length that it says for its path: no dash pattern is laid along a longer one. */
  reach: number
  /** The outlines that its attributes say, as they are written: a path, or a list of points. Their numbers are read after the walk, for what they sweep and for the reach of a dash. */
  outlines: Outline[] | null
  /** How far its own transform stretches a length at the most, as it says it, a shrink too: null where it says none. */
  stretched: number | null
  /** The shorter side of the viewBox that it says for what stands in it, where it is an inner part that a browser fits one into: 0 where it says none that a browser takes. */
  view: number
  /** The longer side that it says in a length for the box that it gives to what stands in it, and how many of the two sides it says so. */
  box: number
  sides: number
  /** The sizes of a shape that is drawn by them, as `SIZES` names them, once for each way of saying a size (`WAYS`); null where it says none. */
  sizes: number[] | null
  /** What a letter in it weighs where it gives its letters places of their own, and 0 where it gives none. */
  places: number
  /** How many times the largest font size that is said in a length its own may be: what the parts around it and its own attributes say in font sizes, one times the other. */
  grown: number
  /** True where the part, or a part around it, says a font size in a length by an attribute of its own: its letters have the size where nothing says one only if a rule of a style sheet says so. */
  sized: boolean
  /** The letters between its own tags, under a text: those that run as they are written, those that are placed one by one, and those at the places of a list. */
  letters: number
  placed: number
  listed: number
  /** How many of them stand under a text: a browser draws the outline of such a letter, and dashes it where it has a stroke. */
  outlined: number
}

/** Ids by what a rule's last selector asks of an element. */
interface Asking {
  byClass: Map<string, string[]>
  byId: Map<string, string[]>
  byName: Map<string, string[]>
}

/**
 * What one declaration, or one text that is not parted, says of variables: the units that are its own, the
 * variables that it reads, one for each time it reads one, with `LABEL` for each time it reads a label by
 * `attr(`, and the length that it stands for once that is reckoned.
 */
interface Said {
  units: number
  reads: string[]
  stands: number | null
}

/** What the styles of a picture say of variables: the style sheets' blocks and the elements' own styles. */
interface Variables {
  /** The values that are given to each name. */
  given: Map<string, Said[]>
  /** Every place that reads a variable. */
  readers: Said[]
  /** The places of a block of a style sheet that read a variable, with what its rule asks: null where every element may be meant. */
  sheets: { rule: Asked[] | null; reads: Said[] }[]
}

/** The ids that the style sheets name with `url(#id)`, and what the styles say of variables. */
interface SheetNames {
  /** For the element alone. */
  names: Asking
  /** For the element and all that stands in it. */
  down: Asking
  /** For them so, as a marker at one end of a shape. */
  ends: Asking
  /** Named by a rule that this walk cannot tell the elements of: reckoned for every element. */
  all: string[]
  /** The most functions of a filter that one block of a sheet, or one value of an attribute, writes by itself. */
  mostFilters: number
  variables: Variables
}

/** A photo that an `href` of the picture names, as it was named first. */
interface Photo {
  /** The part that names it first. */
  part: number
  /** What its pixels weigh. */
  pixels: number
  /** True once another `href` names its address again. */
  again: boolean
}

/** What the walk gathers of a picture's text. */
interface Gathered {
  parts: Part[]
  /** The photos that an `href` names, each once. */
  photos: Photo[]
  /** The parts by their ids: an id that is written twice names both. */
  named: Map<string, number[]>
  sheets: SheetNames
  /** The most corners that any outline of the text has: in a shape, in an animation's values, in a style. */
  corners: number
  /** True where an animation or a style may give a shape another outline than its own. */
  outlinesMove: boolean
  /** The texts that may write such an outline: what an animation writes, and a value or a style sheet that says a path. */
  written: string[]
  /**
   * True where the text says "inherit": with that word an element takes the clip path, the mask and the filter
   * of the element around it, so everything that is named goes down to all that stands in the element.
   */
  inherits: boolean
  /** True where an animation may give the letters of a text places of their own: every letter is then weighed as a placed one. */
  lettersMove: boolean
  /** The least reach that a dash takes with its gap in any pattern that the picture says; Infinity where it says no dash. */
  stride: number
  /** The widest box that the picture names: a percent of a size is at the most of that. */
  box: number
  /**
   * True where the reach of an outline is not what the walk reads: an animation writes a size or the length of a
   * path, a size is said in a way that the walk does not read, an svg's box is more than a hundred percent of the
   * box around it.
   */
  reachMoves: boolean
  /** The largest font size that the picture says in a length, and the size where nothing says one wherever a word says that one. */
  font: number
  /** How many times that size a font size may be at the most, where parts say theirs in font sizes of the part around them. */
  fontGrown: number
  /** True where a font size may be another than the walk reads. */
  fontMoves: boolean
  /** True where the picture holds a box of HTML, and true where a style writes on boxes a text that the walk does not weigh: the two together hide what the picture draws. */
  boxes: boolean
  writesFromElsewhere: boolean
  /** The largest that the style sheets say for each size that a style gives (`STYLED`), once for each way of saying a size (`WAYS`). */
  styled: number[]
  /** The longest side that an inner part says for a box in font sizes. */
  boxFonts: number
  /** True where a size is said in font sizes. */
  fontAsked: boolean
  /**
   * What the outermost svg says of its own box: the shorter side of its `viewBox` (0 where it says none, -1 where
   * it says one that a browser may not take), its width and its height in the units of a picture (0 where it
   * does not say one so), and its longer side in font sizes.
   */
  own: { view: number; sides: number[]; fonts: number }
  /** True where a style sheet, or an svg's own style, says a width or a height: the outermost svg may take it for its own. */
  sidesStyled: boolean
  /** True where a stroke keeps its width, and its dashes, in the pixels that the picture is drawn into. */
  keepsWidth: boolean
  /** How far the transforms that the attributes say stretch an outline together at the most: each stretches once on the way to a drawing. */
  stretch: number
  /** True where an outline may be stretched in a way that the walk does not read. */
  stretchMoves: boolean
  /**
   * True where an outline may be drawn larger than the transforms and the boxes of the attributes say: a
   * transform that the walk does not read, or that a style or an animation writes; a pattern that says a
   * `viewBox`; a clip path, a mask or a pattern in the measure of what wears it.
   */
  farMoves: boolean
  /** The largest number of the outermost viewBox: no side of the picture's own box is longer in its units. True beside it where a part says a side of the box that it gives in a way that the walk does not read. */
  ownBox: number
  boxMoves: boolean
  /** The widest stroke that the picture says, in its units, and true where a width may be another than the walk reads. */
  widest: number
  widthMoves: boolean
  /** How many svgs stand in a box of HTML and say no `viewBox` that a browser takes: the box of a percent in such a one is what HTML's layout gives it, which no text of the picture bounds. */
  unboxed: number
  /** True where a style says a transition, and true where a style sheet says the values that a transition begins from: with both, a browser draws what lies on the way from those values. */
  transitions: boolean
  beginsFrom: boolean
  /** True where the picture says, outside keyframes, a pattern of lengths that are all nothing, and true where keyframes write a dash pattern: where they say one end alone, a browser draws the way from the shape's own pattern, with dashes as short as it likes. Beside a transition it draws such a way too, from the moment at which an animation writes a pattern over the one of nothing. */
  dashOfNothing: boolean
  dashKeyframed: boolean
}

function asking(): Asking {
  return { byClass: new Map(), byId: new Map(), byName: new Map() }
}

/** What one selector asks of the element that it styles: a class, else an id, else a name. */
interface Asked {
  by: keyof Asking
  word: string
}

/** True for a unit that a class, an id or a name of a selector is written with. */
function inWord(unit: number): boolean {
  return inScheme(unit) ? unit !== 43 && unit !== 46 : unit === 95 || unit >= 128
}

/**
 * What a selector asks of the element that it styles, read from its last part: ".class" before "#id" before a
 * name. A pseudo-class and a bracket narrow that part and are left out. Null for anything else: every element
 * may be meant.
 */
function asked(selector: string): Asked | null {
  const whole = trimmed(selector)
  let at = whole.length
  while (at > 0 && !isSpace(whole.charCodeAt(at - 1)) && !'>+~'.includes(whole[at - 1])) at -= 1
  let found: Asked | null = null
  while (at < whole.length && whole[at] !== ':' && whole[at] !== '[') {
    const mark = whole[at] === '.' || whole[at] === '#' ? 1 : 0
    let end = at + mark
    while (end < whole.length && inWord(whole.charCodeAt(end))) end += 1
    if (end === at + mark) return null
    const by = mark === 0 ? 'byName' : whole[at] === '.' ? 'byClass' : 'byId'
    if (found === null || (by === 'byClass' && found.by !== 'byClass') || (by === 'byId' && found.by === 'byName')) found = { by, word: whole.slice(at + mark, end) }
    at = end
  }
  return found
}

/** What the selectors before a rule's brace ask, one for each of them; null where any may mean every element. */
function askedBy(prelude: string): Asked[] | null {
  if (trimmed(prelude).startsWith('@')) return null
  const all: Asked[] = []
  for (const selector of prelude.split(',')) {
    const one = asked(selector)
    if (one === null) return null
    all.push(one)
  }
  return all
}

/** Adds every value of `more` to `list`: one at a time, however many they are. */
function append<Value>(list: Value[], more: readonly Value[] | undefined): void {
  if (more) for (const value of more) list.push(value)
}

/** Adds a value to the list under a word. */
function add<Value>(lists: Map<string, Value[]>, word: string, value: Value): void {
  const list = lists.get(word)
  if (list) list.push(value)
  else lists.set(word, [value])
}

/** Every id that a text names with `url(…#id)`, wherever it stands; null where one is written with a percent sign. */
function idsOfUrls(text: string): string[] | null {
  const ids: string[] = []
  for (let bracket = text.indexOf('('); bracket >= 0; bracket = text.indexOf('(', bracket + 1)) {
    const id = wordBefore(text, bracket, 'url') ? idAfter(text, bracket + 1) : null
    if (id === null) continue
    if (hides(id)) return null
    ids.push(id)
  }
  return ids
}

/**
 * Files an id that a style sheet names: under what its rule asks, or for every element where no rule says. A
 * rule of many selectors files it under each: false where that is more than the reckoning's steps.
 */
function fileId(names: SheetNames, rule: Asked[] | null, worn: Worn, id: string, work: PaintWork): boolean {
  if (rule === null) names.all.push(id)
  else if (!takes(work, rule.length)) return false
  else for (const one of rule) add(names[worn][one.by], one.word, id)
  return true
}

/**
 * Files the places of a block of a style sheet that read a variable, for the elements that `rule` asks, with the
 * values that the block gives.
 */
function fileReaders(variables: Variables, rule: Asked[] | null, block: string): void {
  const reads: Said[] = []
  variablesOf(block, variables, reads)
  if (reads.length > 0) variables.sheets.push({ rule, reads })
}

/**
 * Files the effects of a style that one block of a style sheet writes, for the elements of the innermost rule
 * that stands open, and the variables that the block reads. Answers why the picture is refused, or null.
 */
function fileEffects(names: SheetNames, open: (Asked[] | null)[], block: string, work: PaintWork): PaintBound | null {
  const rule = open.length > 0 ? open[open.length - 1] : null
  fileReaders(names.variables, rule, block)
  const effects = effectsOf(block, '')
  if (effects === null) return 'hidden'
  if (effects.weight === 0) return null
  names.mostFilters = Math.max(names.mostFilters, effects.filters)
  return fileId(names, rule, effects.down ? 'down' : 'names', effectId(effects), work) ? null : 'paints-too-much'
}

/**
 * The place after an address without quotation marks, read from the bracket that opens it behind "url": a
 * browser ends such an address at the next closing bracket, whatever stands in it. Null where the bracket is one
 * like any other: before an address in quotation marks, which is read as a quoted text, and where "url" ends a
 * longer name or follows a "#" or an "@", which a browser reads as another word.
 */
function pastAddress(sheet: string, bracket: number): number | null {
  const before = sheet.charCodeAt(bracket - 'url'.length - 1)
  if (inWord(before) || before === HASH || before === AT_SIGN) return null
  let at = bracket + 1
  while (isSpace(sheet.charCodeAt(at))) at += 1
  return sheet[at] === '"' || sheet[at] === "'" ? null : past(sheet, ')', at)
}

/**
 * Reads the `url(#id)` of a style sheet's rules into `names`, each under what its rule's last selector asks. An
 * at-rule, a selector that this walk does not follow and a place outside every rule name their ids for every
 * element. Brackets are followed as a browser follows them. Answers why the picture is refused, or null.
 */
function readRules(sheet: string, names: SheetNames, work: PaintWork): PaintBound | null {
  /** Where the block in hand begins: what stands between two braces is one rule's own. */
  let block = 0
  /** What each open rule asks; null where every element may be meant. */
  const open: (Asked[] | null)[] = []
  /** What closes each bracket that stands open: between brackets a brace opens and closes no rule, and a ";" ends nothing. */
  const closers: string[] = []
  /** Where the selector or the declaration in hand begins, and whether a quoted text or a comment stands in it. */
  let begins = 0
  let tame = true
  for (let at = 0; at < sheet.length; at += 1) {
    const unit = sheet[at]
    const inBrackets = closers.length > 0
    if (unit === '/' && sheet[at + 1] === '*') {
      at = past(sheet, '*/', at + 2) - 1
      tame = false
    } else if (unit === '"' || unit === "'") {
      at = quotedEnds(sheet, at)
      tame = false
    } else if (unit === '(' && wordBefore(sheet, at, 'url')) {
      const id = idAfter(sheet, at + 1)
      if (id !== null && hides(id)) return 'hidden'
      if (id !== null && !fileId(names, open.length > 0 ? open[open.length - 1] : null, tame ? wornAs(sheet, begins, at, '') : 'down', id, work)) return 'paints-too-much'
      const after = pastAddress(sheet, at)
      if (after === null) closers.push(')')
      else at = after - 1
    } else if (unit === '(' || unit === '[') {
      closers.push(unit === '(' ? ')' : ']')
    } else if (inBrackets) {
      if (unit === '{') closers.push('}')
      else if (unit === closers[closers.length - 1]) closers.pop()
    } else if (unit === '{' || unit === '}') {
      // Each brace files what its block writes: a step, so that a sheet of nothing but braces is not read to its end.
      if (!takes(work, 1)) return 'paints-too-much'
      const broken = fileEffects(names, open, sheet.slice(block, at), work)
      if (broken) return broken
      block = at + 1
      const around = open.length === 0 || open[open.length - 1] !== null
      if (unit === '}') open.pop()
      else open.push(around ? askedBy(sheet.slice(begins, at)) : null)
    }
    if (!inBrackets && (unit === '{' || unit === '}' || unit === ';')) {
      begins = at + 1
      tame = true
    }
  }
  // A rule that the sheet never closes is a rule all the same.
  return fileEffects(names, open, sheet.slice(block), work)
}

/**
 * Reads a style sheet's `url(#id)` into `names`. A sheet with an escape is not followed rule by rule: each way
 * of reading it names its ids for every element. Answers why the picture is refused, or null.
 */
function readSheet(sheet: string, names: SheetNames, work: PaintWork): PaintBound | null {
  if (!sheet.includes('\\')) return readRules(sheet, names, work)
  for (const reading of [sheet, unescaped(sheet)]) {
    const ids = idsOfUrls(reading)
    if (ids === null) return 'hidden'
    append(names.all, ids)
  }
  fileReaders(names.variables, null, sheet)
  const effects = effectsOf(sheet, '')
  if (effects === null) return 'hidden'
  names.mostFilters = Math.max(names.mostFilters, effects.filters)
  if (effects.weight > 0) names.all.push(effectId(effects))
  return null
}

/** True where a reading opens the rule "@name", given in small letters, whatever its capitals. */
function opensRule(reading: string, name: string): boolean {
  for (let at = reading.indexOf('@'); at >= 0; at = reading.indexOf('@', at + 1)) {
    if (wordBefore(reading, at + 1 + name.length, name)) return true
  }
  return false
}

/**
 * True for a style sheet that may hand a style a value which this walk does not follow: one that registers a
 * property or defines a function, and one that imports a `data:` address, whatever type the address says.
 */
function handsValues(sheet: string): boolean {
  for (const reading of readings(sheet)) {
    if (HANDS_A_VALUE.some((name) => opensRule(reading, name))) return true
    if (opensRule(reading, 'import') && saysTimes(reading, `${SCHEME}:`) > 0) return true
  }
  return false
}

/** The walk of a picture's text: what it has gathered, and the parts that stand open. */
interface Walk<Bound extends string> {
  gathered: Gathered
  inner: InnerPicture<Bound>
  work: PaintWork
  /** The parts around the place of the walk, the innermost last. */
  open: number[]
  /** How many style elements are among them, and the text of the outermost one. */
  styles: number
  sheet: string
  /** How many of them hold letters that a browser draws, how many of those are texts, how many give the letters in them places of their own, and how many of those by a list. */
  texts: number
  outlining: number
  placing: number
  listing: number
  /** The names that the DOCTYPE gives to plain texts, each with the letters that it stands for. */
  standsFor: Map<string, number>
  /** The animations outside every text that write a place or a turn: one that names a part by its address may write it into a text. */
  movers: number[]
  /** The animation that has said that it writes the dash pattern, and the part whose attributes last said what an animation writes: -1 for none. */
  dashWriter: number
  wrote: number
  /** The photos that an `href` named, by their addresses. */
  photos: ByAddress<Photo>
  /** True where the text may say that an image cuts a part of its own out of a photo: it holds the word of the cut, or a reference, which may spell it. A browser that draws without a graphics card cuts the photo anew for each such image, so the photos of such a picture weigh at every naming. */
  slices: boolean
  /** Why the picture is refused, as soon as the walk knows. */
  refused: Bound | PaintBound | null
}

/**
 * Takes the steps that looking at so many units of a text costs, one for every four as where a text is read for
 * its effects; false, and none taken, where the reckoning has not so many.
 */
export function takesLooks(work: PaintWork, units: number): boolean {
  return takes(work, Math.ceil(units / UNITS_A_STEP))
}

/** Refuses the picture for the first reason that the walk meets. */
function refuse<Bound extends string>(walk: Walk<Bound>, why: Bound | PaintBound): void {
  walk.refused ??= why
}

/** How many units at each end of an address tell it from another before the two are compared whole. */
const ENDS_COMPARED = 32
/** How many addresses that agree in their length and in both ends are kept to be compared whole: a value seldom names more that differ only inside. */
const KEPT_ALIKE = 4

/** What is kept of addresses, by their own text. `of`: what was kept of this address. `keep`: keeps it, where there is room. */
interface ByAddress<Kept> {
  of(address: string): Kept | undefined
  keep(address: string, kept: Kept): void
}

/**
 * Keeps something of each address by the address's own text: two addresses are one where their texts are equal,
 * unit for unit, and never otherwise. An address is megabytes long and many may end at one mark, so they are
 * told apart by their length and their two ends, and only those that agree in these are compared whole: no
 * address is read once for each of the others, and none is copied. One that finds no room among those is not
 * kept, and is new to whoever asks for it again.
 */
function byAddress<Kept>(): ByAddress<Kept> {
  const alike = new Map<string, [string, Kept][]>()
  const key = (address: string): string => `${address.length} ${address.slice(0, ENDS_COMPARED)} ${address.slice(-ENDS_COMPARED)}`
  return {
    of: (address) => alike.get(key(address))?.find(([one]) => one === address)?.[1],
    keep(address, kept) {
      const same = alike.get(key(address))
      if (same === undefined) alike.set(key(address), [[address, kept]])
      else if (same.length < KEPT_ALIKE) same.push([address, kept])
    },
  }
}

/** Tells whether an address of a value was asked before. */
function askedBefore(): (address: string) => boolean {
  const asked = byAddress<true>()
  return (address) => {
    if (asked.of(address)) return true
    asked.keep(address, true)
    return false
  }
}

/** The letters by which a type names an SVG picture. */
const SVG_LETTERS = 'svg'

/**
 * True where the head of an address, before its comma, holds the letters "svg" one after the other, in either
 * case and whatever else stands between them: whoever reads a type through blanks, breaks and capital letters
 * may take such an address for an SVG picture's.
 */
function maySaySvg(address: string): boolean {
  let matched = 0
  for (let at = 0; at < address.length && address[at] !== ','; at += 1) {
    const letter = address.charCodeAt(at) | 32
    if (letter < 97 || letter > 122) continue
    if (letter === SVG_LETTERS.charCodeAt(matched)) matched += 1
    else matched = letter === SVG_LETTERS.charCodeAt(0) ? 1 : 0
    if (matched === SVG_LETTERS.length) return true
  }
  return false
}

/**
 * What the part at `at` holds of a photo that its `href` names, for every copy of the part: nothing. A browser
 * decodes a photo once and holds it once, however often the picture draws it. So its pixels weigh on the
 * picture, and each part that names it keeps them for whatever wears the part. The photo is asked where it is
 * named first, and once more where it is named again: whoever is asked sums what the photos of a picture weigh,
 * and a photo that is drawn again weighs twice. Answers why the picture is refused where the photo is. An
 * address that may be an SVG picture's is no photo: a browser draws such a picture anew at every naming, so the
 * part holds what it paints, as it holds a picture inside.
 */
function photoOnce<Bound extends string>(walk: Walk<Bound>, at: number, address: string, otherwise: Otherwise): number | Bound {
  if (maySaySvg(address)) return walk.inner(address, otherwise)
  let photo = walk.photos.of(address)
  if (photo?.again !== true) {
    const pixels = walk.inner(address, otherwise)
    if (typeof pixels !== 'number') return pixels
    if (photo) {
      photo.again = true
    } else {
      photo = { part: at, pixels, again: false }
      walk.photos.keep(address, photo)
      walk.gathered.photos.push(photo)
    }
  }
  walk.gathered.parts[at].pixels += photo.pixels
  return 0
}

/**
 * What a value, or a style sheet's text, holds as `data:` addresses, in every way a browser may read it. A
 * browser reads a value in one way and draws the picture of an address once: an address that two readings share
 * is reckoned once. An `href` is an address that no browser reads as a style, so it has one reading. Each
 * address takes steps before it is asked, more for a longer head: whoever asks it looks for its comma, and many
 * addresses may stand before one. `photoOf`: what the part that holds the value holds of a photo.
 */
function held<Bound extends string>(walk: Walk<Bound>, value: string, place: Place, photoOf: InnerPicture<Bound> = walk.inner): number {
  let paints = 0
  const before = askedBefore()
  const once = (asked: InnerPicture<Bound>): InnerPicture<Bound | PaintBound> => (address, otherwise) => {
    if (!takesLooks(walk.work, 1 + address.indexOf(','))) return 'paints-too-much'
    return before(address) ? 0 : asked(address, otherwise)
  }
  for (const reading of place === 'href' ? [bare(value)] : readings(value)) {
    const painted = paintedByAddresses(reading, once(walk.inner), once(photoOf), place)
    if (typeof painted === 'number') paints += painted
    else refuse(walk, painted)
  }
  return paints
}

/** The id of a value that is an address with a "#" and nothing else, added to `ids`. A percent sign hides its name. */
function hashed<Bound extends string>(walk: Walk<Bound>, value: string, ids: string[]): void {
  const id = idOf(value)
  if (id === null) return
  if (hides(id)) refuse(walk, 'hidden')
  else ids.push(id)
}

/** The ids that a value names with `url(#id)`: for the part alone where the property is one that it alone wears. */
function urlsOf<Bound extends string>(walk: Walk<Bound>, value: string, part: Part, attribute: string): void {
  for (const reading of readings(value)) {
    let begins = 0
    let ends = reading.indexOf(';')
    for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
      while (ends >= 0 && ends < bracket) {
        begins = ends + 1
        ends = reading.indexOf(';', begins)
      }
      const id = wordBefore(reading, bracket, 'url') ? idAfter(reading, bracket + 1) : null
      if (id === null) continue
      if (hides(id)) refuse(walk, 'hidden')
      else if (ANIMATED.includes(attribute)) part.sets.push(id)
      else part[wornAs(reading, begins, bracket, attribute)].push(id)
    }
  }
}

/**
 * The effects that a style writes by itself in an attribute's value, as one more name of the part: for the part,
 * for all that stands in it too, or, in an animation's value, for what the animation writes it into. Only a
 * style, an animation's value and an attribute that is named for an effect can write one.
 */
function effectsWorn<Bound extends string>(walk: Walk<Bound>, value: string, part: Part, attribute: string): void {
  const animated = ANIMATED.includes(attribute)
  if (!writesEffects(attribute)) return
  const effects = effectsOf(value, attribute)
  if (effects === null) {
    refuse(walk, 'hidden')
    return
  }
  walk.gathered.sheets.mostFilters = Math.max(walk.gathered.sheets.mostFilters, effects.filters)
  if (effects.weight > 0) part[animated ? 'sets' : effects.down ? 'down' : 'names'].push(effectId(effects))
}

/**
 * What an attribute's value says of variables, for the part: a style as `variablesOf` reads it, and any other
 * value as a text that may read every variable it names.
 */
function variablesSaid<Bound extends string>(walk: Walk<Bound>, value: string, part: Part, attribute: string): void {
  if (!mayNameVariable(value) && !mayReadLabel(value)) return
  const { variables } = walk.gathered.sheets
  const reads = (part.reads ??= [])
  if (attribute === 'style') variablesOf(value, variables, reads)
  else variablesOfText(value, readings(value), variables, reads)
}

/**
 * True for an attribute that no browser reads as a property of a style: one with a prefix, an id, a class, a
 * label for a reader of the screen, and one that an author names "data-".
 */
function isLabel(name: string, local: string): boolean {
  return name.includes(':') || local === 'id' || local === 'class' || local.startsWith('aria-') || local.startsWith('data-')
}

/**
 * What a value or a style sheet can do to an element from elsewhere. An animation's values may be an outline; a
 * style gives a shape another outline where it calls `path(`; the word "inherit" hands down what is worn, where
 * a browser reads it as a word of a style: not in a `label`. An attribute that is read as a value, by `attr(`
 * with a type, a unit or a second value, hides the picture: its text may be anything a style can say, and a
 * browser reads it again for each property that names it. A style may write on a box a text that the walk does
 * not weigh: one that a `content` names and does not hold, a quotation mark, a bullet.
 */
function fromElsewhere<Bound extends string>(walk: Walk<Bound>, text: string, animates: boolean, label: boolean): void {
  const { gathered } = walk
  if (readings(text).some((reading) => calls(withoutLabels(reading), 'attr'))) refuse(walk, 'hidden')
  if (!label && says(text, 'inherit', true)) gathered.inherits = true
  if (!label && readings(text).some(writesFromElsewhere)) gathered.writesFromElsewhere = true
  const outline = calls(text, 'path')
  if (outline) gathered.outlinesMove = true
  if (outline || animates) gathered.corners = Math.max(gathered.corners, corners(text))
  if (outline || animates) gathered.written.push(text)
}

/**
 * The attribute that an animation writes. One that writes an outline gives a shape more corners than its own;
 * one that writes a class or an id gives an element the rules of a style sheet that the walk cannot foresee,
 * and one that writes a variable gives a style a value that the walk does not follow. One that writes a size,
 * or the box in which a percent of a size is measured, moves the reach of an outline; one that writes a
 * transform or a font size gives the reach of a dash another measure than the text says.
 */
function outlineNamed<Bound extends string>(walk: Walk<Bound>, animated: string): void {
  if (animated === 'd' || animated === 'points') walk.gathered.outlinesMove = true
  else if (animated === FONT_SIZE || animated === FONT || animated === SIZE_ADJUST) walk.gathered.fontMoves = true
  else if (animated === 'class' || animated === 'id' || animated.startsWith('--')) refuse(walk, 'hidden')
  else if (PLACES_EACH.includes(animated) || PLACES_BY_A_LIST.includes(animated)) lettersNamed(walk)
  else if (animated === DASHES) dashNamed(walk)
  else if (SIZES.includes(animated) || BOXES.includes(animated) || animated === 'pathLength') walk.gathered.reachMoves = true
  else if (STRETCHES.includes(animated)) walk.gathered.stretchMoves = walk.gathered.farMoves = true
  else if (animated === STROKE_WIDTH) walk.gathered.widthMoves = true
}

/**
 * An animation that says that it writes the dash pattern: what it writes is read from here on. One whose values
 * stand before this name in its tag hides what the picture draws.
 */
function dashNamed<Bound extends string>(walk: Walk<Bound>): void {
  const at = walk.open[walk.open.length - 1]
  if (walk.wrote === at) refuse(walk, 'hidden')
  else walk.dashWriter = at
}

/**
 * What an animation writes, or how it writes it. Where the animation has said that it writes the dash pattern,
 * each pattern of its `values` is one that the picture says, and so is the one that a `set` writes. On the way
 * between a pattern and a value that says no dash a browser draws dashes as short as it likes, and so it does
 * from whatever stands where an animation begins there or adds to it: such an animation hides what the picture
 * draws.
 */
function patternWritten<Bound extends string>(walk: Walk<Bound>, at: number, attribute: string, value: string): void {
  walk.wrote = at
  if (walk.dashWriter !== at) return
  if (ADDS.includes(attribute)) {
    if (says(value, ADDED)) refuse(walk, 'hidden')
    return
  }
  let from = attribute === 'values' || (attribute === 'to' && walk.gathered.parts[at].name === 'set') ? 0 : -1
  // The place after the last unit that counts, found once: asked of the rest at every pattern, the blanks behind a long list are looked at again for each.
  let last = value.length
  while (last > 0 && value.charCodeAt(last - 1) <= SPACE) last -= 1
  while (from >= 0 && from < last) {
    const said = strideAt(value, from)
    const read = said !== null && said.stride !== Infinity && (said.end === value.length || value[said.end] === ';')
    dashSaid(walk, read ? said : null)
    from = read ? said.end + 1 : -1
  }
  if (from < 0) refuse(walk, 'hidden')
}

/**
 * An animation that writes a turn, a length or a place. Under a text it may place the letters of that text one
 * by one; so may one that stands elsewhere and names a part by its address, which the end of the walk asks.
 */
function lettersNamed<Bound extends string>(walk: Walk<Bound>): void {
  if (walk.texts > 0) walk.gathered.lettersMove = true
  else walk.movers.push(walk.open[walk.open.length - 1])
}

/**
 * What a letter weighs under a part of a text that says this attribute: a placed letter's weight for a turn or a
 * length, a listed letter's for a list of more than one place, and 0 for any other.
 */
function letterPlacedBy(attribute: string, value: string): number {
  if (PLACES_EACH.includes(attribute)) return PAINT_WEIGHTS.placedLetter
  if (!PLACES_BY_A_LIST.includes(attribute)) return 0
  const list = trimmed(value)
  for (let at = 0; at < list.length; at += 1) if (list[at] === ',' || isSpace(list.charCodeAt(at))) return PAINT_WEIGHTS.listedLetter
  return 0
}

/** A part that gives the letters in it places of their own, by the weight of such a letter: the heaviest that its attributes say. */
function placesBy<Bound extends string>(walk: Walk<Bound>, part: Part, weight: number): void {
  if (weight <= part.places) return
  if (part.places === 0) walk.placing += 1
  if (weight === PAINT_WEIGHTS.listedLetter) walk.listing += 1
  part.places = weight
}

/**
 * True for an attribute whose value may write an effect of a style: a style, an animation's value, and an
 * attribute that is named for an effect.
 */
function writesEffects(attribute: string): boolean {
  return attribute === 'style' || namedForEffect(attribute)
}

/**
 * Takes the steps that reading a value or a style sheet costs, before anything reads it: two for each of its
 * marks, or, where that is more, for each of its readings one for every four of its units where it is read for
 * effects, and one for every eight more where it is read for what it says of dashes. False, and the picture
 * refused, where the reckoning has not so many.
 */
function affords<Bound extends string>(walk: Walk<Bound>, text: string, forEffects: boolean, forDashes: boolean): boolean {
  const read = (forEffects ? Math.ceil(text.length / UNITS_A_STEP) : 0) + (forDashes ? Math.ceil(text.length / UNITS_A_SCAN) : 0)
  if (takes(walk.work, Math.max(STEPS_A_MARK * marks(text), read * (text.includes('\\') ? 2 : 1)))) return true
  refuse(walk, 'paints-too-much')
  return false
}

/** The words of a list that spaces part, each once. */
function wordsOf(list: string): Set<string> {
  const words = new Set<string>()
  let from = 0
  for (let end = 0; end <= list.length; end += 1) {
    if (end < list.length && !isSpace(list.charCodeAt(end))) continue
    if (end > from) words.add(list.slice(from, end))
    from = end + 1
  }
  return words
}

/** One attribute of the part at `at`: its id and classes, the parts that it names, the pictures that it holds. */
function attribute<Bound extends string>(walk: Walk<Bound>, at: number, name: string, raw: string): void {
  const part = walk.gathered.parts[at]
  const local = name.slice(name.lastIndexOf(':') + 1)
  const value = handedOn(raw)
  if (value === null) {
    // A namespace and the extensions that a part asks for are no names and no addresses of the picture.
    if (name !== 'xmlns' && !name.startsWith('xmlns:') && local !== 'requiredExtensions') refuse(walk, 'hidden')
    return
  }
  if (!affords(walk, value, writesEffects(local), local === 'style')) return
  part.longest = Math.max(part.longest, value.length)
  if (local === 'id') {
    part.ids.push(value)
    add(walk.gathered.named, value, at)
  } else if (local === 'class') {
    for (const word of wordsOf(value)) part.classes.push(word)
  } else if (local === 'href') {
    // A link names where it goes, not what it draws.
    if (part.name !== 'a') hashed(walk, value, part.names)
  } else if (local === 'values') {
    for (const one of value.split(';')) hashed(walk, one, part.sets)
  } else if (ANIMATED.includes(local)) {
    hashed(walk, value, part.sets)
  } else if (local === 'd' || local === 'points') {
    part.corners = Math.max(part.corners, corners(value))
    walk.gathered.corners = Math.max(walk.gathered.corners, part.corners)
    ;(part.outlines ??= []).push({ points: local === 'points', said: value })
  } else if (local === 'attributeName') {
    outlineNamed(walk, trimmed(value))
  } else if (local === DASHES) {
    const said = strideAt(value, 0)
    dashSaid(walk, said !== null && said.end < value.length ? null : said)
    ownPattern(walk.gathered, value, 0, said)
  } else if (local === 'pathLength') {
    part.reach = Math.max(part.reach, Math.abs(lengthOf(value) ?? Infinity))
  } else if (local === 'style') {
    dashesSaid(walk, value, SIZED_BY_STYLE.includes(part.name), part)
    // A style under a prefix is nothing to a browser: what it says of a font size is no size of the part's own.
    fontsSaid(walk.gathered, name === local ? part : null, value)
  } else if (name === FONT_SIZE) {
    fontSaid(walk.gathered, part, value)
  } else if (local === SIZE_ADJUST) {
    walk.gathered.fontMoves = true
  } else if (local === 'transform') {
    stretched(walk.gathered, value)
  } else if (local === STROKE_WIDTH) {
    widthSaid(walk.gathered, value)
  }
  if (name === 'transform' || name === 'patternTransform') ownStretch(walk.gathered, part, value)
  if (name === BOXES[0]) viewed(walk.gathered, part, value)
  else if (part.parent >= 0 && GIVES_A_BOX.includes(part.name) && (BOXES.includes(name) || MARKER_SIDES.includes(name))) fitsInto(walk.gathered, part, value)
  // A clip path, a mask or a pattern in the measure of what wears it draws its shapes as large as that.
  if (MEASURED_BY.includes(local) && trimmed(value) !== OWN_MEASURE) walk.gathered.farMoves = true
  if ((local === 'vector-effect' || ANIMATED.includes(local)) && says(value, KEEPS_ITS_WIDTH)) walk.gathered.keepsWidth = true
  if (ANIMATED.includes(local) || ADDS.includes(local)) patternWritten(walk, at, local, value)
  // A box is an attribute without a prefix too: one under a prefix would write over the picture's own box, which a browser reads from the other.
  if (BOXES.includes(name)) boxed(walk, name, value)
  // A size is an attribute without a prefix: one under a prefix is nothing to a browser, and takes no size away.
  if (SIZED.includes(part.name) && SIZES.includes(name)) sized(walk, part, SIZES.indexOf(name), value)
  if (walk.texts > 0) placesBy(walk, part, letterPlacedBy(local, value))
  fromElsewhere(walk, value, ANIMATED.includes(local), isLabel(name, local))
  const place = placeOf(local)
  // An attribute that an author names "data-" is read by no browser: what it says is a label.
  if (!local.startsWith('data-')) part.holds += held(walk, value, place, place === 'href' && !walk.slices ? (address, otherwise) => photoOnce(walk, at, address, otherwise) : walk.inner)
  urlsOf(walk, value, part, local)
  effectsWorn(walk, value, part, local)
  // Every attribute, a label and an address too: `attr(` writes the text of any attribute of its element into a style.
  variablesSaid(walk, value, part, local)
}

/** A start tag: a new part in the part that stands open. */
function opens<Bound extends string>(walk: Walk<Bound>, name: string): number {
  const local = name.slice(name.lastIndexOf(':') + 1)
  const parent = walk.open.length > 0 ? walk.open[walk.open.length - 1] : -1
  const at = walk.gathered.parts.push({ name: local, parent, kids: [], ids: [], classes: [], names: [], down: [], ends: [], corners: 0, sets: [], reads: null, longest: 0, holds: 0, pixels: 0, reach: 0, outlines: null, stretched: null, view: 0, box: 0, sides: 0, sizes: null, places: 0, grown: parent >= 0 ? walk.gathered.parts[parent].grown : 1, sized: parent >= 0 && walk.gathered.parts[parent].sized, letters: 0, placed: 0, listed: 0, outlined: 0 }) - 1
  if (parent >= 0) walk.gathered.parts[parent].kids.push(at)
  walk.open.push(at)
  // An svg in a box of HTML takes its font size, and its own box where it says no viewBox, from what stands around it there, by rules that no text of the picture says.
  if (local === 'svg' && walk.texts > 0) {
    walk.gathered.fontMoves = true
    walk.gathered.unboxed += 1
  }
  // A browser reads the text of a style element alone: the text of an element inside it is no part of the sheet, and this walk would join it.
  if (walk.styles > 0) refuse(walk, 'hidden')
  if (parent >= 0 && STRETCHES_UNREAD.includes(local)) walk.gathered.stretchMoves = true
  if (STRETCHES_BY_ITSELF.includes(local)) walk.gathered.farMoves = true
  if (local === 'style') walk.styles += 1
  if (HOLDS_LETTERS.includes(local)) walk.texts += 1
  if (local === HOLDS_LETTERS[0]) walk.outlining += 1
  if (local === HOLDS_LETTERS[1]) walk.gathered.boxes = true
  // A text on a path places every letter by itself.
  if (local === 'textPath') placesBy(walk, walk.gathered.parts[at], PAINT_WEIGHTS.placedLetter)
  return at
}

/**
 * The end of the outermost style element, `part`: its text is a style sheet, and may hold no address but a plain
 * picture's. A browser decodes the photo of such an address once, however many elements a rule lays it on: it
 * weighs on the style element.
 */
function sheetEnds<Bound extends string>(walk: Walk<Bound>, part: Part): void {
  if (affords(walk, walk.sheet, true, true)) {
    part.holds += held(walk, walk.sheet, 'sheet')
    if (handsValues(walk.sheet)) refuse(walk, 'hidden')
    // A rule that makes bullets of texts writes them on the items of a list, and the walk weighs no such text.
    if (readings(walk.sheet).some((reading) => opensRule(reading, MAKES_BULLETS))) walk.gathered.writesFromElsewhere = true
    fromElsewhere(walk, walk.sheet, false, false)
    dashesSaid(walk, walk.sheet, true)
    fontsSaid(walk.gathered, null, walk.sheet)
    const broken = readSheet(walk.sheet, walk.gathered.sheets, walk.work)
    if (broken) refuse(walk, broken)
  }
  walk.sheet = ''
}

/** An end tag, or the end of a tag that closes itself. */
function closes<Bound extends string>(walk: Walk<Bound>): void {
  const at = walk.open.pop()
  if (at === undefined) return
  const part = walk.gathered.parts[at]
  if (HOLDS_LETTERS.includes(part.name)) walk.texts -= 1
  if (part.name === HOLDS_LETTERS[0]) walk.outlining -= 1
  if (part.places > 0) walk.placing -= 1
  if (part.places === PAINT_WEIGHTS.listedLetter) walk.listing -= 1
  if (part.name !== 'style') return
  walk.styles -= 1
  if (walk.styles === 0) sheetEnds(walk, part)
}

/**
 * The letters of a stretch between two tags under a text or a box of HTML, for the part that stands open: every unit as it is
 * written, and for each name of the DOCTYPE the letters that it stands for, each time it is named. A name that
 * the DOCTYPE does not give stands for nothing: a browser draws no letter for it. One whose text is not reckoned
 * hides what the picture draws. `asWritten`: no reference is read in it.
 */
function lettersBetween<Bound extends string>(walk: Walk<Bound>, stretch: string, asWritten: boolean): void {
  let letters = stretch.length
  for (let at = asWritten ? -1 : stretch.indexOf('&'); at >= 0; at = stretch.indexOf('&', at + 1)) {
    let end = at + 1
    while (end < stretch.length && end - at <= LONGEST_NAME + 1 && stretch[end] !== ';') end += 1
    const stands = stretch[end] === ';' ? (walk.standsFor.get(stretch.slice(at + 1, end)) ?? 0) : 0
    if (stands === Infinity) {
      refuse(walk, 'hidden')
      return
    }
    letters += stands
  }
  const part = walk.gathered.parts[walk.open[walk.open.length - 1]]
  part[walk.listing > 0 ? 'listed' : walk.placing > 0 ? 'placed' : 'letters'] += letters
  if (walk.outlining > 0) part.outlined += letters
}

/**
 * A stretch between two tags: part of a style sheet where a style element stands open, and letters where a text
 * or a box of HTML does. `asWritten`: no reference is read in it.
 */
function between<Bound extends string>(walk: Walk<Bound>, text: string, from: number, to: number, asWritten: boolean): void {
  if (walk.styles === 0 && walk.texts > 0 && from < to) lettersBetween(walk, text.slice(from, to), asWritten)
  if (walk.styles === 0 || from >= to) return
  const read = asWritten ? text.slice(from, to) : plain(text.slice(from, to))
  if (read === null) refuse(walk, 'hidden')
  else walk.sheet += read
}

/**
 * An instruction. Only one whose name begins "xml" says anything to a browser, and no other is read. Such a one
 * may name an encoding, wherever it says the word: one in which this walk does not see every mark is not read,
 * and refuses the picture by a bound of its own. A style sheet that it names in an address or in a part is
 * hidden from the walk. A tool writes such an instruction short: a longer one is refused unread.
 */
function instruction<Bound extends string>(walk: Walk<Bound>, written: string): void {
  if (!wordBefore(written, 3, 'xml')) return
  if (written.length > LONGEST_INSTRUCTION) {
    refuse(walk, 'hidden')
    return
  }
  const body = small(bare(written))
  if (body.startsWith('xml-stylesheet') && (body.includes(`${SCHEME}:`) || body.includes('#') || body.includes('&'))) refuse(walk, 'hidden')
  for (let named = body.indexOf('encoding'); named >= 0; named = body.indexOf('encoding', named + 1)) {
    let from = named + 'encoding'.length
    while (isSpace(body.charCodeAt(from)) || body[from] === '=') from += 1
    const end = body.indexOf(body[from], from + 1)
    if (!showsEveryMark(body.slice(from + 1, end < 0 ? body.length : end))) refuse(walk, 'encoding')
  }
}

/** Reads a start tag from after its name: each attribute goes to the part at `part`. Answers the place after the tag. */
function readTag<Bound extends string>(walk: Walk<Bound>, text: string, from: number, part: number): number {
  let at = from
  while (at < text.length) {
    const unit = text.charCodeAt(at)
    if (unit === GREATER) {
      if (text.charCodeAt(at - 1) === SLASH) closes(walk)
      return at + 1
    }
    if (isSpace(unit) || unit === SLASH) {
      at += 1
      continue
    }
    let end = at
    while (end < text.length && !isSpace(text.charCodeAt(end)) && text.charCodeAt(end) !== EQUALS && text.charCodeAt(end) !== GREATER) end += 1
    const name = text.slice(at, end)
    at = end
    while (isSpace(text.charCodeAt(at))) at += 1
    if (text.charCodeAt(at) !== EQUALS) continue
    at += 1
    while (isSpace(text.charCodeAt(at))) at += 1
    const quote = text.charCodeAt(at)
    if (quote !== QUOTE && quote !== APOSTROPHE) continue
    const close = text.indexOf(text[at], at + 1)
    const stop = close < 0 ? text.length : close
    attribute(walk, part, name, text.slice(at + 1, stop))
    at = stop + 1
  }
  return text.length
}

/**
 * The place after a declaration, read from after its "<!": its quoted texts are passed over, and so are the
 * comments and the instructions between its square brackets.
 */
function pastDeclaration(text: string, from: number): number {
  let between = false
  for (let at = from; at < text.length; at += 1) {
    const unit = text[at]
    if (unit === '"' || unit === "'") at = past(text, unit, at + 1) - 1
    else if (unit === '[') between = true
    else if (unit === ']') between = false
    else if (!between && unit === '>') return at + 1
    else if (between && text.startsWith('<!--', at)) at = past(text, '-->', at + 4) - 1
    else if (between && text.startsWith('<?', at)) at = past(text, '?>', at + 2) - 1
  }
  return text.length
}

/** True for a unit that the name of an element can begin with. */
function beginsName(unit: number): boolean {
  return (unit >= 65 && unit <= 90) || (unit >= 97 && unit <= 122) || unit === 95 || unit === 58 || unit >= 128
}

/** True for a digit. */
function isDigit(unit: number): boolean {
  return unit >= 48 && unit <= 57
}

/**
 * The number that a text writes at `from`, with the place after it; null where none begins there. One that is
 * written past the largest that a program holds is none either: a browser does not take it, and no reckoning
 * goes on with a number that has no end.
 */
function numberAt(text: string, from: number): { value: number; end: number } | null {
  const end = numberEnds(text, from)
  if (end < 0) return null
  const value = numberRead(text, from, end)
  return Number.isFinite(value) ? { value, end } : null
}

/** True for the sign that a number may begin with. */
function isSign(unit: number): boolean {
  return unit === PLUS || unit === HYPHEN
}

/** The place after the number that a text writes at `from`; -1 where none begins there. */
function numberEnds(text: string, from: number): number {
  let end = isSign(text.charCodeAt(from)) ? from + 1 : from
  const digits = end
  while (isDigit(text.charCodeAt(end))) end += 1
  const whole = end - digits
  if (text.charCodeAt(end) === POINT) end += 1
  const point = end
  while (isDigit(text.charCodeAt(end))) end += 1
  if (whole === 0 && end === point) return -1
  if ((text.charCodeAt(end) | 32) === 101) {
    let power = isSign(text.charCodeAt(end + 1)) ? end + 2 : end + 1
    const first = power
    while (isDigit(text.charCodeAt(power))) power += 1
    if (power > first) end = power
  }
  return end
}

/** The powers of ten by which the digits behind a point divide: a program holds each of them exactly. */
const TENS = [1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15]

/**
 * The number that a text writes from `from` to the end that `numberEnds` found there, as `Number` reads it. One
 * of at most fifteen digits and no power is reckoned from its digits, so that a long outline makes no text for
 * each of its numbers: a program holds such digits and the power of ten of their point exactly, and their one
 * division rounds as the reading of the text does. Any other number is read from its text: at once, with no
 * walk through its digits first, where it is written with more units than fifteen digits and a point take.
 */
function numberRead(text: string, from: number, end: number): number {
  const first = text.charCodeAt(from)
  let at = isSign(first) ? from + 1 : from
  if (end - at > TENS.length) return Number(text.slice(from, end))
  let whole = 0
  let digits = 0
  /** How many digits stand behind the point; -1 before one. */
  let behind = -1
  for (; at < end; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit === POINT) behind = 0
    else if (!isDigit(unit)) break
    else {
      whole = whole * 10 + (unit - 48)
      digits += 1
      if (behind >= 0) behind += 1
    }
  }
  if (at < end || digits >= TENS.length) return Number(text.slice(from, end))
  const value = behind > 0 ? whole / TENS[behind] : whole
  return first === HYPHEN ? -value : value
}

/**
 * A size as it is written, with the way in which it is said (`WAYS`): a number, alone or with a unit of a fixed
 * measure, in the units of a picture; a percent; a count of font sizes. Null for any other: a unit of the page,
 * a unit that a font measures by its own numbers, a reckoning, a word.
 */
function measured(written: string): { size: number; way: number } | null {
  const text = trimmed(written)
  const number = numberAt(text, 0)
  if (number === null || text.length - number.end > 3) return null
  const unit = small(text.slice(number.end))
  const fixed = UNITS.get(unit)
  if (fixed !== undefined) return { size: number.value * fixed, way: 0 }
  if (unit === '%') return { size: number.value, way: IN_PERCENT }
  return FONT_UNITS.includes(unit) ? { size: number.value, way: IN_FONT_SIZES } : null
}

/** A length in the units of a picture; null for a size that is said in any other way. */
function lengthOf(written: string): number | null {
  const said = measured(written)
  return said !== null && said.way === 0 ? said.size : null
}

/**
 * The least reach that one dash of a pattern takes with its gap, read from `from` to the end of the declaration,
 * with the place after it: the least sum of two lengths that follow one another, the last with the first, and
 * twice a length that stands alone. A browser lays the dense part of a pattern on every outline, however long
 * its other lengths are. Infinity where the pattern says no dash of its own (a word like "none", lengths that
 * are all nothing, a length below nothing, which a browser does not take). Null where a length cannot be read: a
 * percent is of the box that the picture is drawn into, a unit of a font, a reckoning and a variable are not in
 * the text either, and lengths that add up past the largest number are no pattern that this walk reckons with.
 */
function strideAt(text: string, from: number): { stride: number; end: number } | null {
  let sum = 0
  let count = 0
  let below = false
  let least = Infinity
  let first = 0
  let last = 0
  let at = from
  for (;;) {
    while (isSpace(text.charCodeAt(at)) || text[at] === ',') at += 1
    if (at >= text.length || text[at] === ';' || text[at] === '}' || text[at] === '!') break
    let end = at
    while (end < text.length && !isSpace(text.charCodeAt(end)) && !',;}!'.includes(text[end])) end += 1
    const word = text.slice(at, end)
    at = end
    if (count === 0 && NO_DASH.includes(small(word.slice(0, 12)))) continue
    const length = lengthOf(word)
    if (length === null) return null
    if (length < 0) below = true
    if (count === 0) first = length
    else least = Math.min(least, last + length)
    last = length
    sum += length
    count += 1
  }
  if (!Number.isFinite(sum)) return null
  return { stride: below || sum === 0 ? Infinity : Math.min(least, last + first), end: at }
}

/**
 * A pattern that the picture says outside keyframes, read from `from`: one of lengths that are all nothing, or
 * of a length below nothing, is a pattern in numbers that says no dash. The word for no dash is none: a browser
 * draws no way from it to a pattern of dashes.
 */
function ownPattern(gathered: Gathered, text: string, from: number, said: { stride: number } | null): void {
  let at = from
  while (isSpace(text.charCodeAt(at))) at += 1
  if (said !== null && said.stride === Infinity && numberAt(text, at) !== null) gathered.dashOfNothing = true
}

/** A dash pattern that the picture says: the least reach of a dash and its gap is kept, and a pattern that cannot be read hides what the picture draws. */
function dashSaid<Bound extends string>(walk: Walk<Bound>, said: { stride: number } | null): void {
  if (said === null) refuse(walk, 'hidden')
  else walk.gathered.stride = Math.min(walk.gathered.stride, said.stride)
}

/**
 * What a style, or a style sheet, says of dashes and of what their reach is measured by, in every way a browser
 * may read it: each pattern after the name of the property, a stroke that keeps its width, a transform, and with
 * `sizes` the sizes that a style gives a shape or a box. `part`: the part whose own style the text is; none for
 * a style sheet, whose sizes the walk does not follow to a shape. A style's animation goes between the values
 * that its keyframes say, and the walk weighs the largest: an easing that leaves its ends and animations that
 * add what they write draw a size, a font size or a pattern that the text does not say, and move the reach.
 */
function dashesSaid<Bound extends string>(walk: Walk<Bound>, text: string, sizes: boolean, part: Part | null = null): void {
  const { gathered } = walk
  const first = DASHES.charCodeAt(0)
  for (const reading of readings(text)) {
    // Only a style sheet holds keyframes.
    const moving = part === null ? keyframed(reading) : []
    let block = 0
    for (let end = DASHES.length; end <= reading.length; end += 1) {
      if ((reading.charCodeAt(end - DASHES.length) | 32) !== first || !wordBefore(reading, end, DASHES)) continue
      let colon = end
      while (isSpace(reading.charCodeAt(colon))) colon += 1
      // The name without its colon declares nothing, as where a transition names the property; behind a comment the walk does not look.
      if (reading[colon] !== ':' && !reading.startsWith('/*', colon)) continue
      const said = reading[colon] === ':' ? strideAt(reading, colon + 1) : null
      while (block < moving.length && moving[block + 1] < end) block += 2
      // On the way between a pattern that says no dash and one of dashes, the keyframes of an animation draw dashes as short as a browser likes.
      const keyframed = block < moving.length && moving[block] < end
      const read = keyframed && said !== null && said.stride === Infinity ? null : said
      dashSaid(walk, read)
      if (read === null) return
      if (keyframed) gathered.dashKeyframed = true
      else ownPattern(gathered, reading, colon + 1, read)
    }
    if (saysTimes(reading, KEEPS_ITS_WIDTH) > 0) gathered.keepsWidth = true
    if (namesProperty(reading, STRETCHES)) gathered.stretchMoves = gathered.farMoves = true
    for (const value of valuesOf(reading, STROKE_WIDTH)) widthSaid(gathered, value ?? '')
    if (leavesItsEnds(reading) || namesProperty(reading, [ADDS_ANIMATIONS], true)) gathered.reachMoves = true
    if (namesProperty(reading, [TRANSITION])) gathered.transitions = true
    if (saysWhereToBegin(reading)) gathered.beginsFrom = true
    if (sizes) declared(gathered, part, reading)
  }
}

/** A font size in a length, said for a part or, with null, by a rule of a style sheet: the largest of the picture is kept. */
function sizedAt(gathered: Gathered, part: Part | null, size: number): void {
  gathered.font = Math.min(Number.MAX_VALUE, Math.max(gathered.font, size))
  if (part !== null) part.sized = true
}

/**
 * A font size that the picture says. The largest in a length is kept. One in font sizes or in percent is so many
 * times the size of the part around: a part's own multiplies what the parts around it say, and one that makes a
 * font larger in a rule of a style sheet, which any part inside any other may wear, is not followed. A word may
 * keep the size of the part around or say the size where nothing says one; anything else (a reckoning, a unit of
 * the page, a word that grows) may make a font larger than the walk reads. `part`: null for a rule of a sheet.
 */
function fontSaid(gathered: Gathered, part: Part | null, value: string): void {
  const text = small(trimmed(value))
  const number = numberAt(text, 0)
  const unit = number === null ? text : text.slice(number.end)
  const fixed = number === null ? undefined : UNITS.get(unit)
  const times = number === null ? 0 : Math.abs(number.value) / (unit === PERCENT ? 100 : 1)
  if (fixed !== undefined) sizedAt(gathered, part, times * fixed)
  else if (AT_MOST_UNSAID.includes(text)) sizedAt(gathered, part, FONT_SIZE_UNSAID)
  else if (number === null || (unit !== PERCENT && !FONT_UNITS.includes(unit))) gathered.fontMoves ||= !KEEPS_SIZE.includes(text)
  else if (times <= 1) return
  else if (part === null) gathered.fontMoves = true
  else {
    const around = part.parent >= 0 ? gathered.parts[part.parent].grown : 1
    part.grown = Math.max(part.grown, around * times)
    gathered.fontGrown = Math.max(gathered.fontGrown, part.grown)
  }
}

/** A word of a `font` without what follows its stroke, as the height of a line is written after a size. */
function beforeStroke(word: string): string {
  const stroke = word.indexOf('/')
  return stroke < 0 ? word : word.slice(0, stroke)
}

/** True for a word of a `font` that says a size: one that is written with a unit after its number, and a word that names a size. */
function saysSize(word: string): boolean {
  return LARGER.includes(small(word)) || AT_MOST_UNSAID.includes(small(word)) || (numberAt(word, 0)?.end ?? word.length) < word.length
}

/**
 * True where the value of a `font` opens a bracket before its first quotation mark, where its size stands: a
 * function may reckon the size, or read it from elsewhere. From the first quoted text on the value names
 * families of fonts, and a bracket in such a name is a letter of it.
 */
function reckonsSize(value: string): boolean {
  for (let at = 0; at < value.length; at += 1) {
    const unit = value.charCodeAt(at)
    if (unit === BRACKET) return true
    if (unit === QUOTE || unit === APOSTROPHE) return false
  }
  return false
}

/**
 * What a style, or a style sheet, says of font sizes, in every way a browser may read it: the value after the
 * name of the property that says one, and among the words of a `font` each that is written with a unit or says
 * a size by a word (a number alone is the weight of the letters there, and what follows a stroke the height of a
 * line). A tab and a line break part two words there, where an address loses them. A size that a comment hides,
 * one that a function of a `font` reckons, and a property that draws a letter larger than its size, may make a
 * font larger than the walk reads.
 */
function fontsSaid(gathered: Gathered, part: Part | null, text: string): void {
  for (const reading of readings(spaced(text))) {
    for (const value of valuesOf(reading, FONT_SIZE)) {
      if (value === null) gathered.fontMoves = true
      else fontSaid(gathered, part, value)
    }
    for (const value of valuesOf(reading, FONT)) {
      if (value === null || reckonsSize(value)) gathered.fontMoves = true
      else for (const word of wordsOf(value)) if (saysSize(beforeStroke(word))) fontSaid(gathered, part, beforeStroke(word))
    }
    if (namesProperty(reading, [SIZE_ADJUST], true)) gathered.fontMoves = true
  }
}

/**
 * True where a reading says an easing that may take a value past the two that it goes between: a curve whose
 * second or fourth number is not from 0 to 1; a line through stops of which one is not, or stands at a place of
 * its own, from where a browser draws the line on past its last stop; and one whose numbers the walk does not
 * read. An easing that is a word, and one that goes in steps, stay between the two. The first that leaves its
 * ends is the last that is read.
 */
function leavesItsEnds(reading: string): boolean {
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    const curve = eases(reading, bracket, EASES_BY_CURVE)
    if (!curve && !eases(reading, bracket, EASES_BY_STOPS)) continue
    const close = reading.indexOf(')', bracket)
    const numbers = close < 0 ? null : numbersOf(reading.slice(bracket + 1, close))
    if (numbers === null || (curve && numbers.length !== 4)) return true
    if (numbers.some((number, at) => (!curve || at % 2 === 1) && !(number >= 0 && number <= 1))) return true
  }
  return false
}

/**
 * Where the keyframes of a reading of a style sheet stand, as places in pairs: the brace that opens each and the
 * brace that closes it. A browser closes a brace or a bracket by the mark of its own kind alone, the innermost
 * that stands open first: a closing brace inside a round or a square bracket ends nothing for it. Keyframes in
 * which such a brace, a comment, a quoted text or a stroke stands run to the end of the reading: the walk does
 * not tell which braces a browser reads there. Each unit is looked at once.
 */
function keyframed(reading: string): number[] {
  const stretches: number[] = []
  for (let at = reading.indexOf('@'); at >= 0; at = reading.indexOf('@', at + 1)) {
    const name = wordBefore(reading, at + 1 + OLDER_NAME.length, OLDER_NAME) ? at + 1 + OLDER_NAME.length : at + 1
    if (!wordBefore(reading, name + KEYFRAMES.length, KEYFRAMES)) continue
    const from = reading.indexOf('{', name)
    if (from < 0) break
    // The marks that close what stands open, the innermost last.
    const open: number[] = []
    let end = from
    for (; end < reading.length; end += 1) {
      const unit = reading.charCodeAt(end)
      const closedBy = unit === OPENING_BRACE ? CLOSING_BRACE : unit === BRACKET ? CLOSING_BRACKET : unit === SQUARE_BRACKET ? CLOSING_SQUARE_BRACKET : 0
      if (closedBy > 0) open.push(closedBy)
      else if (unit === open[open.length - 1]) open.pop()
      else if (unit === CLOSING_BRACE || unit === QUOTE || unit === APOSTROPHE || unit === STROKE || (unit === SLASH && reading.charCodeAt(end + 1) === STAR)) end = reading.length
      if (open.length === 0) break
    }
    stretches.push(from, end)
    at = end
  }
  return stretches
}

/** True where the word before a bracket is the name of an easing, whole and whatever its capitals. */
function eases(reading: string, bracket: number, easing: string): boolean {
  return wordBefore(reading, bracket, easing) && !inWord(reading.charCodeAt(bracket - easing.length - 1))
}

/** True where a reading of a style sheet says the values that a transition begins from. */
function saysWhereToBegin(reading: string): boolean {
  for (let at = reading.indexOf('@'); at >= 0; at = reading.indexOf('@', at + 1)) {
    if (wordBefore(reading, at + 1 + BEGINS_FROM.length, BEGINS_FROM)) return true
  }
  return false
}

/**
 * The sizes that the declarations of a reading say, of those which a style gives a shape or a box (`STYLED`,
 * and a size along the line of writing or across it); `all`, which says every size at once, moves the reach
 * where it may take them from the part around.
 * Each value is read once, whatever names stand inside it, so the reading is looked at a fixed number of times
 * for each unit. A name in a comment or in a quoted text counts too: the walk does not tell them apart, and
 * counts more for it, never less; a value behind a comment is not read. `part`: as `dashesSaid` takes it.
 */
function declared(gathered: Gathered, part: Part | null, reading: string): void {
  for (const [which, name] of STYLED.entries()) {
    for (const value of valuesOf(reading, name)) sizeSaid(gathered, part, which, value ?? '')
  }
  for (const name of STYLED_BY_WRITING) {
    for (const value of valuesOf(reading, name)) for (const side of [0, 1]) sizeSaid(gathered, part, side, value ?? '')
  }
  for (const value of valuesOf(reading, ALL)) if (takesFromAround(value)) gathered.reachMoves = true
}

/**
 * True where a value of `all` may give a part the sizes of the part around it. No size takes its value from
 * there by itself: with the word that makes every property do so, a shape or a box takes the size that the own
 * style of a group says, which the walk does not follow. A value that the walk does not read may be that word;
 * any other word gives a part no size that its own text does not say.
 */
function takesFromAround(value: string | null): boolean {
  return value === null || !WORDS_BUT_INHERIT.includes(small(trimmed(value)))
}

/** A size as it is said, kept in a list that holds `count` sizes once for each way of saying one, where it is larger than what the list holds in its way. */
function kept(gathered: Gathered, sizes: number[], count: number, at: number, said: { size: number; way: number }): void {
  sizes[said.way * count + at] = Math.max(sizes[said.way * count + at], Math.abs(said.size))
  if (said.way === IN_FONT_SIZES) gathered.fontAsked = true
}

/**
 * A size that a style gives. A shape's own style gives it to that shape, and an svg's own to its box; what a
 * style sheet gives is kept as the largest of its kind, for every shape that a browser may give it to. One that
 * the walk does not read moves the reach, and so does a box of more than a hundred percent of the box around it.
 */
function sizeSaid(gathered: Gathered, part: Part | null, which: number, value: string): void {
  const said = measured(value)
  const shape = part !== null && SIZED.includes(part.name)
  const side = BOXES.includes(STYLED[which])
  if (side && !shape) gathered.sidesStyled = true
  if (said === null || (!shape && overTheBox(said, STYLED[which]))) gathered.reachMoves = true
  else if (part === null) kept(gathered, gathered.styled, STYLED.length, which, said)
  else if (shape) kept(gathered, (part.sizes ??= [...NO_SIZES]), SIZES.length, which, said)
  else if (side) boxSaid(gathered, part, said)
}

/** True for a width or a height of more than a hundred percent. */
function overTheBox(said: { size: number; way: number }, size: string): boolean {
  return said.way === IN_PERCENT && BOXES.includes(size) && Math.abs(said.size) > 100
}

/**
 * A width or a height that a part says for its box, in an attribute or in its own style: in a length or in font
 * sizes it widens the box in which a percent is measured. The outermost svg's sides in font sizes are kept
 * apart: they are such a box only where it says no viewBox.
 */
function boxSaid(gathered: Gathered, part: Part, said: { size: number; way: number }): void {
  const size = Math.abs(said.size)
  if (said.way === 0) gathered.box = Math.max(gathered.box, size)
  if (said.way !== IN_FONT_SIZES) return
  if (part.parent < 0) gathered.own.fonts = Math.max(gathered.own.fonts, size)
  else gathered.boxFonts = Math.max(gathered.boxFonts, size)
  if (part.parent >= 0) gathered.fontAsked = true
}

/** The numbers of a list that blanks and commas part; null where anything else stands in it. */
function numbersOf(list: string): number[] | null {
  const numbers: number[] = []
  for (let at = 0; ; ) {
    while (isSpace(list.charCodeAt(at)) || list[at] === ',') at += 1
    if (at >= list.length) return numbers
    const number = numberAt(list, at)
    if (number === null) return null
    numbers.push(number.value)
    at = number.end
  }
}

/** How far each transform of an attribute stretches a length at the most, by its numbers: a move and a turn not at all, a matrix by the longest that it makes of a length of one. */
const STRETCHED_BY = new Map<string, (numbers: number[]) => number>([
  ['translate', () => 1],
  ['rotate', () => 1],
  ['scale', (numbers) => Math.max(Math.abs(numbers[0]), Math.abs(numbers[numbers.length - 1]))],
  [
    'matrix',
    ([a, b, c, d]) => {
      const squares = a * a + b * b + c * c + d * d
      return Math.sqrt((squares + Math.sqrt(Math.max(0, squares * squares - 4 * (a * d - b * c) ** 2))) / 2)
    },
  ],
])

/**
 * How far the transforms of an attribute's list stretch an outline together at the most. Null for a list that
 * the walk does not read to its end: a skew, a word that names no transform, numbers that are not a transform's.
 */
function stretchOf(list: string): number | null {
  let stretch = 1
  for (let at = 0; ; ) {
    while (isSpace(list.charCodeAt(at)) || list[at] === ',') at += 1
    if (at >= list.length) return stretch
    const bracket = list.indexOf('(', at)
    const close = list.indexOf(')', bracket + 1)
    const numbers = bracket < 0 || close < 0 ? null : numbersOf(list.slice(bracket + 1, close))
    // No transform has a longer name: a longer word is not read, and not made small either.
    const by = numbers === null ? undefined : STRETCHED_BY.get(small(trimmed(list.slice(at, Math.min(bracket, at + 12)))))?.(numbers)
    if (by === undefined || !Number.isFinite(stretch * by)) return null
    stretch *= by
    at = close + 1
  }
}

/** A transform that an attribute says: how far it stretches goes with all the others; one that the walk does not read may stretch an outline as far as it likes. */
function stretched(gathered: Gathered, list: string): void {
  const stretch = stretchOf(list)
  if (stretch === null) gathered.stretchMoves = true
  else gathered.stretch = Math.min(Number.MAX_VALUE, gathered.stretch * Math.max(1, stretch))
}

/**
 * A transform that a part says for itself, in an attribute without a prefix: how far it stretches a length at
 * the most is kept as it is said, a shrink too, and the larger where it is said twice. One that the walk does not
 * read may stretch as far as it likes.
 */
function ownStretch(gathered: Gathered, part: Part, list: string): void {
  const stretch = stretchOf(list)
  if (stretch === null) gathered.farMoves = true
  else part.stretched = Math.max(part.stretched ?? 0, stretch)
}

/**
 * A viewBox that a part says. The outermost part's is the picture's own, and no box in it is wider than its
 * numbers. An inner part's is fitted into the box that the part is given, so what stands in it is drawn at
 * another size: its shorter side is kept. A pattern's box is measured by what wears the pattern, which the walk
 * does not follow.
 */
function viewed(gathered: Gathered, part: Part, value: string): void {
  if (part.parent < 0) for (const number of numbersOf(value) ?? []) gathered.ownBox = Math.max(gathered.ownBox, Math.abs(number))
  else if (part.name === 'pattern') gathered.farMoves = true
  else if (FITS_A_VIEW.includes(part.name)) part.view = Math.max(part.view, shorterSide(value))
}

/**
 * A side that an inner part says for the box that it gives: the width or the height of a copy or of an inner svg,
 * a side of a marker. A length is kept; a percent is of a box that is no wider than the widest; any other is not
 * read.
 */
function fitsInto(gathered: Gathered, part: Part, value: string): void {
  const said = measured(value)
  if (said?.way === 0) {
    part.box = Math.min(Number.MAX_VALUE, Math.max(part.box, Math.abs(said.size)))
    part.sides += 1
  } else if (said?.way !== IN_PERCENT || Math.abs(said.size) > 100) gathered.boxMoves = true
}

/**
 * The width of a stroke as an attribute or a declaration says it: the widest of the picture is kept. A word that
 * keeps the width or sets it back says none; any other that is no length (a percent, a font size, a variable, a
 * reckoning) may be any width.
 */
function widthSaid(gathered: Gathered, value: string): void {
  const width = lengthOf(value)
  if (width !== null) gathered.widest = Math.min(Number.MAX_VALUE, Math.max(gathered.widest, Math.abs(width)))
  else if (!NO_WIDTH.includes(small(trimmed(value)))) gathered.widthMoves = true
}

/** The distance between two places. */
function apart(x: number, y: number, toX: number, toY: number): number {
  return Math.hypot(toX - x, toY - y)
}

/**
 * No outline of a path is longer than its reach: the sum of the distances between the corners that its commands
 * say, a curve by the corners that lead it. An arc is at the most half of its ellipse, or the whole one where it
 * says the large arc, and the ellipse grows where its radii are too small for the two ends. The walk reads the
 * numbers once and ends at the first thing that is no path, as a browser draws a path to its first fault.
 * `piece`: told each piece as it is read: its command without its capital, its two ends and its reach; the first
 * place of a move is told as a piece of no reach.
 */
function reachOfPath(d: string, piece?: (kind: string, x: number, y: number, toX: number, toY: number, stretch: number) => void): number {
  let reach = 0
  let [x, y, startX, startY, leadX, leadY] = [0, 0, 0, 0, 0, 0]
  /** The command in hand: its letter without its capital, how many numbers it takes, and whether its places are told from the last place. */
  let [kind, takes, relative] = ['', 0, false]
  /** The kind of curve that the last command drew: the next smooth one of that kind mirrors its last leading corner. */
  let curve = ''
  /** The numbers of the piece in hand: one list for the whole outline. */
  const numbers = [0, 0, 0, 0, 0, 0, 0]
  let at = 0
  for (;;) {
    at = pastBlanks(d, at)
    if (at >= d.length) return reach
    const letter = COMMANDS[d.charCodeAt(at)]
    if (letter !== undefined) {
      kind = letter
      takes = TAKES.get(letter) ?? 0
      relative = d[at] === letter
      at += 1
      if (letter !== 'z') continue
      reach += apart(x, y, startX, startY)
      piece?.(letter, x, y, startX, startY, apart(x, y, startX, startY))
      ;[x, y, curve] = [startX, startY, '']
      continue
    }
    if (takes === 0) return reach
    for (let read = 0; read < takes; read += 1) {
      at = pastBlanks(d, at)
      const unit = d.charCodeAt(at)
      // The two flags of an arc are one digit each, 0 or 1.
      const flag = kind === 'a' && (read === 3 || read === 4)
      const end = flag ? (unit === 48 || unit === 49 ? at + 1 : -1) : numberEnds(d, at)
      if (end < 0) return reach
      numbers[read] = flag ? unit - 48 : numberRead(d, at, end)
      if (!Number.isFinite(numbers[read])) return reach
      at = end
    }
    const toX = kind === 'v' ? x : told(relative, x, numbers[kind === 'h' ? 0 : takes - 2])
    const toY = kind === 'h' ? y : told(relative, y, numbers[kind === 'v' ? 0 : takes - 1])
    const before = reach
    if (kind === 'c' || kind === 's' || kind === 'q' || kind === 't') {
      const family = kind === 'c' || kind === 's' ? 'c' : 'q'
      const smooth = kind === 's' || kind === 't'
      const mirrors = smooth && curve === family
      const firstX = !smooth ? told(relative, x, numbers[0]) : mirrors ? 2 * x - leadX : x
      const firstY = !smooth ? told(relative, y, numbers[1]) : mirrors ? 2 * y - leadY : y
      // The second leading corner of a curve that says two; a curve of one leading corner is led by it to its end.
      const second = kind === 'c' ? 2 : kind === 's' ? 0 : -1
      const lastX = second < 0 ? firstX : told(relative, x, numbers[second])
      const lastY = second < 0 ? firstY : told(relative, y, numbers[second + 1])
      reach += apart(x, y, firstX, firstY) + apart(firstX, firstY, lastX, lastY) + apart(lastX, lastY, toX, toY)
      leadX = lastX
      leadY = lastY
      curve = family
    } else if (kind === 'a') {
      const [wide, narrow] = [Math.max(Math.abs(numbers[0]), Math.abs(numbers[1])), Math.min(Math.abs(numbers[0]), Math.abs(numbers[1]))]
      const straight = apart(x, y, toX, toY)
      reach += narrow === 0 ? straight : Math.max(straight, (numbers[3] === 1 ? 6.3 : 3.15) * wide * Math.max(1, (0.71 * straight) / narrow))
      curve = ''
    } else {
      if (kind !== 'm') reach += apart(x, y, toX, toY)
      curve = ''
    }
    piece?.(kind, x, y, toX, toY, reach - before)
    x = toX
    y = toY
    if (kind === 'm') {
      ;[startX, startY] = [x, y]
      // After the first place of a move, every place more is the end of a line.
      kind = 'l'
    }
  }
}

/** The place after the blanks and commas that part the numbers of a list from `from` on. */
function pastBlanks(list: string, from: number): number {
  let at = from
  for (let unit = list.charCodeAt(at); isSpace(unit) || unit === COMMA; unit = list.charCodeAt(at)) at += 1
  return at
}

/** The place that a number tells: from the last place `from` where the command tells its places so, the number itself where not. */
function told(relative: boolean, from: number, number: number): number {
  return relative ? from + number : number
}

/** The reach of a line through the places that a list of points says, back to its first place. */
function reachOfPoints(points: string): number {
  let reach = 0
  let [firstX, firstY, lastX, lastY, x] = [0, 0, 0, 0, 0]
  /** How many numbers are read: every second one ends a place, which is joined to the place before it. */
  let read = 0
  for (let at = pastBlanks(points, 0); ; at = pastBlanks(points, at)) {
    const end = numberEnds(points, at)
    const number = end < 0 ? NaN : numberRead(points, at, end)
    if (!Number.isFinite(number)) break
    at = end
    read += 1
    if (read % 2 === 1) {
      x = number
      continue
    }
    if (read === 2) [firstX, firstY] = [x, number]
    else reach += apart(lastX, lastY, x, number)
    lastX = x
    lastY = number
  }
  return read < 4 ? 0 : reach + apart(lastX, lastY, firstX, firstY)
}

/**
 * One size of a shape that is drawn by its sizes: a length, a percent of a box, or a count of font sizes. A size
 * that the shape's own style may say too is kept as the larger of the two; one that cannot be read moves the
 * reach of the shape.
 */
function sized<Bound extends string>(walk: Walk<Bound>, part: Part, at: number, written: string): void {
  const said = measured(written)
  part.sizes ??= [...NO_SIZES]
  if (said === null) walk.gathered.reachMoves = true
  else if (at < STYLED.length) kept(walk.gathered, part.sizes, SIZES.length, at, said)
  else part.sizes[said.way * SIZES.length + at] = said.size
  if (said?.way === IN_FONT_SIZES) walk.gathered.fontAsked = true
}

/** The number that a text writes at `from` as a browser takes one: with a digit after its point, where it has a point. Null for any other. */
function takenAt(text: string, from: number): { value: number; end: number } | null {
  const number = numberAt(text, from)
  const point = text.indexOf('.', from)
  return number === null || (point >= 0 && point < number.end && !isDigit(text.charCodeAt(point + 1))) ? null : number
}

/**
 * The shorter side of a `viewBox` as a browser takes one: four numbers that blanks or one comma part, each with
 * a digit after its point, and the third and the fourth above nothing. -1 for any other: a browser may
 * then draw the picture without it.
 */
function shorterSide(viewBox: string): number {
  const numbers: number[] = []
  let at = 0
  while (numbers.length < 4) {
    while (isSpace(viewBox.charCodeAt(at))) at += 1
    if (numbers.length > 0 && viewBox[at] === ',') at += 1
    while (isSpace(viewBox.charCodeAt(at))) at += 1
    const number = takenAt(viewBox, at)
    if (number === null) return -1
    numbers.push(number.value)
    at = number.end
  }
  return trimmed(viewBox.slice(at)) === '' && numbers[2] > 0 && numbers[3] > 0 ? Math.min(numbers[2], numbers[3]) : -1
}

/**
 * A box that an attribute says, in which a percent of a size is measured: the largest number of a `viewBox`, a
 * width or a height as a length or in font sizes. A percent there is of the box around it, and an svg or a `use`
 * that says more than a hundred of them draws into a box wider than the widest that the picture names: that and
 * any other width move the reach. What the outermost svg says is the picture's own box, each side where a
 * browser takes it: one above nothing, with a digit after its point. An svg in a box of HTML has a box of its
 * own only where it says a `viewBox`.
 */
function boxed<Bound extends string>(walk: Walk<Bound>, attribute: string, value: string): void {
  const { gathered } = walk
  const part = gathered.parts[walk.open[walk.open.length - 1]]
  if (attribute === BOXES[0]) {
    for (let at = 0; at < value.length; at += 1) {
      const number = numberAt(value, at)
      if (number === null) continue
      gathered.box = Math.max(gathered.box, Math.abs(number.value))
      at = number.end - 1
    }
    const shorter = shorterSide(value)
    if (part.parent < 0) gathered.own.view = shorter
    else if (part.name === 'svg' && walk.texts > 0 && shorter > 0) gathered.unboxed -= 1
    return
  }
  const said = measured(value)
  if (said === null || (BOXED_BY_ITS_SIDES.includes(part.name) && overTheBox(said, attribute))) gathered.reachMoves = true
  else boxSaid(gathered, part, said)
  if (said?.way === 0 && said.size > 0 && part.parent < 0 && takenAt(trimmed(value), 0) !== null) gathered.own.sides[BOXES.indexOf(attribute) - 1] = said.size
}

/** No outline that the attributes of a part say is longer: the longest reach of its paths and its points, or the length that it says for its path. */
function reachOfOutlines(part: Part): number {
  let reach = part.reach
  for (const outline of part.outlines ?? []) reach = Math.max(reach, outline.points ? reachOfPoints(outline.said) : (outline.reach ?? reachOfPath(outline.said)))
  return reach
}

/** What a size of a list that holds `count` sizes once for each way of saying one (`WAYS`) comes to in the units of a picture, way by way: a percent is of `box`, a font size is `font`. */
function inUnits(sizes: readonly number[], count: number, at: number, box: number, font: number): number[] {
  return [sizes[at], (sizes[count + at] / 100) * box, sizes[2 * count + at] * font]
}

/**
 * No outline of a shape that is drawn by its sizes is longer: a rect by its two sides twice, a circle and an
 * ellipse by their widest round, a line by its two steps. `styled`: the largest that the style sheets give of
 * each size (`STYLED`): a rect, a circle and an ellipse take whichever is larger, their own or a sheet's.
 */
function reachOfSizes(part: Part, styled: number[], box: number, font: number): number {
  if (!SIZED.includes(part.name)) return 0
  const [width, height, r, rx, ry, x1, y1, x2, y2] = SIZES.map((_, at) => inUnits(part.sizes ?? NO_SIZES, SIZES.length, at, box, font).reduce((sum, one) => sum + one))
  if (part.name === 'rect') return 2 * (Math.max(Math.abs(width), styled[0]) + Math.max(Math.abs(height), styled[1]))
  if (part.name === 'line') return Math.abs(x2 - x1) + Math.abs(y2 - y1)
  return 6.3 * Math.max(Math.abs(r), Math.abs(rx), Math.abs(ry), part.name === 'circle' ? styled[2] : Math.max(styled[3], styled[4]))
}

/**
 * The shorter side of the picture's own box: of its `viewBox`, else of its width and its height where no style
 * may give it others. Nothing, or less, where the outermost svg says no box that the walk reads.
 */
function ownSide(gathered: Gathered): number {
  const { own, sidesStyled } = gathered
  return own.view !== 0 ? own.view : sidesStyled ? 0 : Math.min(...own.sides)
}

/**
 * By how much the reach of an outline in its own units is multiplied where a stroke keeps its width: its dashes
 * are then in the pixels that the picture is drawn into, of which no drawing has more than the widest box a side.
 * So an outline runs through at the most that many pixels for the shorter side of the picture's own box, never
 * fewer than its own units, times what the transforms stretch it. The picture's own box is its `viewBox`, else
 * its width and its height where no style may give it others. Null where the walk does not read the box or a
 * stretch, and for a picture inside a picture, which is drawn into whatever box the other gives it.
 */
function pixelsOf<Bound extends string>(walk: Walk<Bound>): number | null {
  const { stretch, stretchMoves } = walk.gathered
  const shorter = ownSide(walk.gathered)
  if (stretchMoves || (walk.work.around ?? 0) > 0 || !(shorter > 0)) return null
  return Math.min(Number.MAX_VALUE, Math.max(1, WIDEST_BOX / shorter) * stretch)
}

/**
 * After the last tag, where the picture says a dash: every outline may take it, from a group, from a rule of a
 * style sheet or from what copies it, and the walk does not follow which. So each part weighs the dashes that
 * its own outline has at the most, by the least reach of a dash and its gap that the picture says, and counts
 * the whole twentieths, itself being the first. Where an outline may be another than the text says, the picture
 * hides what it draws; a reach that cannot be reckoned is one without an end, and refuses the picture, and so
 * does a pattern in which two lengths that follow one another are both nothing. The numbers of an outline are
 * read here and nowhere else, for a step of the reckoning for every eight units of them: a picture that says no
 * dash pays nothing for them.
 */
function weighDashes<Bound extends string>(walk: Walk<Bound>): void {
  const { gathered } = walk
  const { styled } = gathered
  // No font is larger: the largest size that the picture says in a length, or the size where nothing says one, times what the parts say in font sizes of the part around them.
  const font = Math.min(Number.MAX_VALUE, Math.max(gathered.font, FONT_SIZE_UNSAID) * gathered.fontGrown)
  if (gathered.stride === Infinity) return
  const pixels = gathered.keepsWidth ? pixelsOf(walk) : 1
  // The outermost svg's sides in font sizes are the box of a percent only where it says no box for what stands in it.
  const ownFonts = gathered.own.view > 0 ? 0 : gathered.own.fonts
  // A picture inside another that says no box of its own takes the box that the other gives it: a percent in it is of that box, which its own text does not say.
  const boxless = (walk.work.around ?? 0) > 0 && !(ownSide(gathered) > 0)
  if (gathered.reachMoves || gathered.outlinesMove || gathered.unboxed > 0 || pixels === null || boxless || (gathered.fontMoves && (gathered.fontAsked || ownFonts > 0)) || (gathered.transitions && (gathered.beginsFrom || gathered.dashOfNothing)) || (gathered.dashOfNothing && gathered.dashKeyframed)) refuse(walk, 'hidden')
  // A width or a height that a style sheet gives may be an inner svg's: it widens the box of a percent as an attribute does.
  const wide = [0, 1].flatMap((side) => [styled[side], styled[IN_FONT_SIZES * STYLED.length + side] * font])
  const box = Math.min(Number.MAX_VALUE, Math.max(gathered.box, ...wide, font * Math.max(gathered.boxFonts, ownFonts)))
  const largest = STYLED.map((_, at) => Math.max(...inUnits(styled, STYLED.length, at, box, font)))
  for (const part of gathered.parts) {
    if ((part.outlines ?? []).some(({ said }) => !scans(walk, said))) return
    const dashes = (PAINT_WEIGHTS.dash * (pixels ?? 1) * (reachOfOutlines(part) + reachOfSizes(part, largest, box, font))) / gathered.stride
    // Lengths that add up past the largest number leave a reach that cannot be reckoned: it is one without an end.
    part.holds += Number.isNaN(dashes) ? Infinity : Math.floor(dashes)
  }
}

/**
 * After the last tag, where the picture says a dash: a browser dashes the outline of every letter of a text that
 * has a stroke, and the walk does not follow which has one. So each such letter weighs the dashes that its outline has at
 * the most: the largest font size of the picture, or the size where nothing says one if that is larger and no
 * part around the letter says its own, by the reach of a letter's outline in font sizes, over the least reach of
 * a dash and its gap; a part counts the whole twentieths. A dash grows with a transform as a letter does, so a
 * transform changes nothing. Where a letter may be larger than the font sizes that the walk reads, the picture
 * hides what it draws.
 */
function weighDashedLetters<Bound extends string>(walk: Walk<Bound>): void {
  const { gathered } = walk
  if (gathered.stride === Infinity) return
  const each = (PAINT_WEIGHTS.dash * PAINT_WEIGHTS.letterReach * gathered.fontGrown) / gathered.stride
  let outlined = false
  for (const part of gathered.parts) {
    if (part.outlined === 0) continue
    outlined = true
    const dashes = each * part.outlined * (part.sized ? gathered.font : Math.max(gathered.font, FONT_SIZE_UNSAID))
    // A size of nothing under a dash of nothing leaves no number: such a reach is one without an end.
    part.holds += Number.isNaN(dashes) ? Infinity : Math.floor(dashes)
  }
  if (outlined && gathered.fontMoves) refuse(walk, 'hidden')
}

/**
 * Reads the names that a DOCTYPE gives to plain texts ("<!ENTITY", a name, a text between quotation marks), each
 * with the letters of its text: the longest, where a name is given twice. A text that holds a reference of its
 * own is kept as one without an end: what it stands for is not reckoned here. False where a name is longer than
 * a reference is read.
 */
function readNames(declaration: string, standsFor: Map<string, number>): boolean {
  let [end, quote, closes] = [0, 0, -1]
  for (let at = declaration.indexOf(NAMES_A_TEXT); at >= 0; at = declaration.indexOf(NAMES_A_TEXT, at + 1)) {
    let from = at + NAMES_A_TEXT.length
    while (isSpace(declaration.charCodeAt(from))) from += 1
    // A name that begins inside the one before it ends where that one ends: the end, the mark behind it and what closes the mark are found once.
    if (from >= end) {
      end = from
      while (end < declaration.length && !isSpace(declaration.charCodeAt(end)) && declaration[end] !== '"' && declaration[end] !== "'") end += 1
      quote = end
      while (isSpace(declaration.charCodeAt(quote))) quote += 1
      closes = declaration[quote] === '"' || declaration[quote] === "'" ? declaration.indexOf(declaration[quote], quote + 1) : -1
    }
    if (closes < 0) continue
    if (end - from > LONGEST_NAME) return false
    const name = declaration.slice(from, end)
    const value = declaration.slice(quote + 1, closes)
    standsFor.set(name, value.includes('&') ? Infinity : Math.max(standsFor.get(name) ?? 0, value.length))
  }
  return true
}

/**
 * After the last tag: what the letters of each part weigh goes to what the part holds. A letter that is placed
 * by itself weighs a copy, one at a place of a list two; of the letters that run a part counts the whole tenths,
 * itself being the first. Where an animation may place the letters of a text, every letter is one of a list.
 */
function weighLetters<Bound extends string>(walk: Walk<Bound>): void {
  const { gathered } = walk
  const { placedLetter, listedLetter, letter } = PAINT_WEIGHTS
  if (walk.movers.some((at) => gathered.parts[at].names.length > 0)) gathered.lettersMove = true
  for (const part of gathered.parts) {
    if (gathered.lettersMove) part.holds += listedLetter * (part.letters + part.placed + part.listed)
    else part.holds += listedLetter * part.listed + placedLetter * part.placed + Math.floor(letter * part.letters)
  }
}

/**
 * After the last tag: what the corners of each part's own outline weigh goes to what the part holds, so that
 * whatever names the part pays for them at each drawing: a copy by `use`, a shape that wears it as a clip path
 * or as a mask, a marker, a pattern. Where an animation or a style may give a shape another outline, each shape
 * that is drawn by an outline weighs the most corners of the picture. A part counts the whole weights.
 */
function weighCorners(gathered: Gathered): void {
  for (const part of gathered.parts) {
    const most = gathered.outlinesMove && OUTLINED.includes(part.name) ? gathered.corners : part.corners
    part.holds += Math.floor(PAINT_WEIGHTS.corner * most)
  }
}

/** A list of points as the outline of a path that begins at its first place and closes: a fill closes it so. */
function asPath(points: string): string {
  return `M${points}z`
}

/**
 * The outlines that a text may write: each value of an animation's list, as a path or as a list of points, and
 * what stands between the quotation marks after each `path(`, once. Each unit is looked at a fixed number of times.
 */
function outlinesWritten(reading: string): string[] {
  const found = reading.split(';').map((value) => (numberAt(trimmed(value), 0) === null ? value : asPath(value)))
  let quote = 0
  for (let bracket = reading.indexOf('('); bracket >= 0; bracket = reading.indexOf('(', bracket + 1)) {
    // A `path(` before the place where the look from an earlier one ended finds what that one found: once is enough.
    if (bracket < quote || !wordBefore(reading, bracket, 'path')) continue
    quote = bracket + 1
    while (quote < reading.length && !isQuote(reading[quote]) && reading[quote] !== ')') quote += 1
    const closes = isQuote(reading[quote]) ? reading.indexOf(reading[quote], quote + 1) : -1
    if (closes >= 0) found.push(reading.slice(quote + 1, closes))
  }
  return found
}

/** What the outline of a path may sweep: how many of its pieces are straight and how many curved, the squares of its units that its fill may cover, the stretch of all its pieces, how many stretches it draws from one move to the next, and its reach. */
interface Swept {
  straight: number
  curved: number
  filled: number
  stretch: number
  stretches: number
  reach: number
}

/** No outline holds so many runs that wait: a run of twice as many pieces stands at each next place. */
const RUNS_AT_MOST = 64

/**
 * What an outline may sweep, by the pass that reads its numbers once. From one move to the next a fill covers the
 * triangles that join its pieces two by two, then the joined ones two by two, to the whole stretch, closed where
 * it does not close itself: none is larger than half the box round the places that it joins. On top of them it
 * covers the bow of each curve, which lies in the ellipse round the curve's two ends that its reach allows.
 * `far`: no piece counts as longer, no box as wider or taller, and no bow as larger than a triangle of such a
 * box, in the outline's own units.
 */
function sweptBy(d: string, far: number): Swept {
  const swept = { straight: 0, curved: 0, filled: 0, stretch: 0, stretches: 0, reach: 0 }
  /**
   * The boxes of the runs of pieces that wait to be joined, a run of twice as many pieces at each next place:
   * the left, the top, the right and the bottom of each in one list for the whole outline; `waits` says at
   * which of the first `used` places a run stands.
   */
  const boxes = new Float64Array(4 * RUNS_AT_MOST)
  const waits = new Uint8Array(RUNS_AT_MOST)
  let used = 0
  let [startX, startY, lastX, lastY, pieces] = [0, 0, 0, 0, 0]
  /** The box in hand: a piece's own, then joined with each run that it meets. */
  let [left, top, right, bottom] = [0, 0, 0, 0]
  const within = (most: number): number => (most <= far ? most : far)
  /** Joins the box in hand with the run that waits at a place and counts half of the joined box. */
  const joins = (place: number): void => {
    left = Math.min(boxes[4 * place], left)
    top = Math.min(boxes[4 * place + 1], top)
    right = Math.max(boxes[4 * place + 2], right)
    bottom = Math.max(boxes[4 * place + 3], bottom)
    swept.filled += 0.5 * within(right - left) * within(bottom - top)
    waits[place] = 0
  }
  /** Takes the run that waits at a place in hand as it is. */
  const lifts = (place: number): void => {
    left = boxes[4 * place]
    top = boxes[4 * place + 1]
    right = boxes[4 * place + 2]
    bottom = boxes[4 * place + 3]
    waits[place] = 0
  }
  /** Takes one piece in: it is joined with the run that waits at its place, and the joined run is carried on. */
  const takes = (x: number, y: number, toX: number, toY: number): void => {
    left = Math.min(x, toX)
    top = Math.min(y, toY)
    right = Math.max(x, toX)
    bottom = Math.max(y, toY)
    let place = 0
    while (waits[place] === 1) joins(place++)
    boxes[4 * place] = left
    boxes[4 * place + 1] = top
    boxes[4 * place + 2] = right
    boxes[4 * place + 3] = bottom
    waits[place] = 1
    if (place >= used) used = place + 1
    lastX = toX
    lastY = toY
    pieces += 1
  }
  const ends = (): void => {
    // One piece alone encloses nothing with the line that closes it.
    if (pieces > 1 && (lastX !== startX || lastY !== startY)) takes(lastX, lastY, startX, startY)
    let lifted = false
    for (let place = 0; place < used; place += 1) {
      if (waits[place] === 0) continue
      if (lifted) joins(place)
      else lifts(place)
      lifted = true
    }
    if (pieces > 0) swept.stretches += 1
    used = 0
    pieces = 0
  }
  swept.reach = reachOfPath(d, (kind, x, y, toX, toY, stretch) => {
    if (kind === 'm') {
      ends()
      ;[startX, startY] = [toX, toY]
      return
    }
    const reach = within(stretch)
    swept.stretch += reach
    if (CURVES.includes(kind)) {
      swept.curved += 1
      // The bow is reckoned before anything is cut short: a curve that is far longer than the picture bows over all of it.
      const bow = (Math.PI / 4) * stretch * Math.sqrt(Math.max(0, stretch * stretch - apart(x, y, toX, toY) ** 2))
      swept.filled += bow <= 0.5 * far * far ? bow : 0.5 * far * far
    } else {
      swept.straight += 1
    }
    takes(x, y, toX, toY)
    if (kind === 'z') ends()
  })
  ends()
  return swept
}

/**
 * How many times larger than its own numbers say each part's outline may be drawn, wherever a browser draws the
 * part. A part stretches what stands in it by its transform and by fitting its viewBox into the box that it is
 * given: a marker into its own sides, a symbol into the largest copy where every copy says both sides, an inner
 * svg into its own where it says both, and each of them else into the widest box of the picture; a marker by the
 * widest stroke besides. A part is drawn where it stands, or wherever something names it or a part around it by
 * an id: so what stretches it from itself up to the nearest part with an id counts as it is said, a shrink too;
 * what stands above that counts at least one each; and so does every part in which something stands that names
 * a part, since a drawing may come down through each of those once.
 */
function stretchOfParts(gathered: Gathered): number[] {
  const { parts, sheets } = gathered
  let [widest, copy, sized] = [Math.max(gathered.ownBox, ...gathered.own.sides), 0, true]
  for (const part of parts) {
    widest = Math.max(widest, part.box)
    if (part.name !== 'use') continue
    copy = Math.max(copy, part.box)
    if (part.sides < 2) sized = false
  }
  const given = (part: Part): number => {
    if (part.name === 'marker') return Math.max(part.box, MARKER_SIDE_UNSAID)
    if (!sized) return widest
    // An inner svg may be copied too, into the sides that its copy says.
    return part.name === 'symbol' ? copy : part.sides === 2 ? Math.max(part.box, copy) : widest
  }
  const own = parts.map((part) => (part.stretched ?? 1) * (part.view > 0 ? given(part) / part.view : 1) * (part.name === 'marker' ? Math.max(1, gathered.widest) : 1))
  const [said, above, all, names] = [new Float64Array(parts.length), new Float64Array(parts.length), new Float64Array(parts.length), new Uint8Array(parts.length)]
  // A rule of a style sheet, and an animation, may give a name to any part.
  const anyNames = sheets.all.length > 0 || [sheets.names, sheets.down, sheets.ends].some((asking) => asking.byClass.size + asking.byId.size + asking.byName.size > 0) || parts.some((part) => part.sets.length > 0)
  let through = 1
  for (let at = parts.length - 1; at >= 0; at -= 1) {
    const part = parts[at]
    if (anyNames || part.names.length + part.down.length + part.ends.length > 0) names[at] = 1
    if (names[at] === 0) continue
    if (part.parent >= 0) names[part.parent] = 1
    through = Math.min(Number.MAX_VALUE, through * Math.max(1, own[at]))
  }
  return parts.map((part, at) => {
    const up = part.parent
    all[at] = Math.min(Number.MAX_VALUE, Math.max(1, own[at]) * (up < 0 ? 1 : all[up]))
    said[at] = own[at] * (up < 0 || part.ids.length > 0 ? 1 : said[up])
    above[at] = up < 0 ? 1 : part.ids.length > 0 ? all[up] : above[up]
    return said[at] * above[at] * through
  })
}

/**
 * After the last tag: what the outline of each part may sweep goes to what the part holds, so that whatever names
 * the part pays for it at each drawing, as for its corners. In squares of the shorter side of the picture's own
 * box: what its fill may cover, its stretch times the widest stroke that the picture says, and for the two ends
 * of each stretch twice the square of that width, each as many times larger as the picture may draw the part. A
 * width that the walk does not read is as wide as the picture; a stroke that keeps its width is as wide as in the
 * drawing that the weights were measured on. No outline sweeps more than its pieces would if each swept the whole
 * picture, and that much where the walk does not read the picture's box, a stretch, or the box that an inner
 * viewBox is fitted into. The numbers of an outline take a step for every eight units. A part counts the whole
 * weights.
 */
function weighSwept<Bound extends string>(walk: Walk<Bound>): void {
  const { gathered } = walk
  const side = ownSide(gathered)
  // A style may give a copy or an inner svg other sides than its attributes say; a marker's sides are its attributes' alone.
  const fitted = (styled: boolean): boolean => gathered.parts.some((part) => part.view > 0 && !(styled && part.name === 'marker'))
  const read = !gathered.farMoves && side > 0 && !(gathered.boxMoves && fitted(false)) && !(gathered.sidesStyled && fitted(true))
  const stretches = stretchOfParts(gathered)
  /** The squares that an outline may sweep where it is drawn `by` times as large as its numbers say. */
  const squaresOf = (outline: string, by: number, path?: Outline): number => {
    // An outline that a transform makes nothing of sweeps nothing.
    if (read && by === 0) return 0
    const swept = sweptBy(outline, read ? (FARTHEST * side) / by : 0)
    if (path) path.reach = swept.reach
    const most = SWEPT_AT_MOST.straight * swept.straight + SWEPT_AT_MOST.curved * swept.curved + SWEPT_AT_MOST.stroked * (swept.straight + swept.curved)
    const wide = gathered.widthMoves ? 1 : Math.min(1, gathered.keepsWidth ? gathered.widest / MEASURED_SIDE : (gathered.widest * by) / side)
    const whole = read ? (swept.filled * by * by) / (side * side) + ((swept.stretch * by) / side) * wide + swept.stretches * (SWEPT_BY_ENDS + 2 * wide * wide) : Infinity
    return whole <= most ? whole : most
  }
  // An outline that is written from elsewhere may be any shape's: the one that sweeps most, at the largest stretch of a shape that is drawn by an outline.
  let elsewhere = 0
  if (gathered.outlinesMove) {
    let most = 0
    for (const [at, part] of gathered.parts.entries()) if (OUTLINED.includes(part.name)) most = Math.max(most, stretches[at])
    for (const text of gathered.written) {
      if (!scans(walk, text)) return
      for (const reading of readings(text)) for (const outline of outlinesWritten(reading)) elsewhere = Math.max(elsewhere, squaresOf(outline, most))
    }
  }
  for (const [at, part] of gathered.parts.entries()) {
    let squares = OUTLINED.includes(part.name) ? elsewhere : 0
    for (const outline of part.outlines ?? []) {
      if (!scans(walk, outline.said)) return
      squares = Math.max(squares, outline.points ? squaresOf(asPath(outline.said), stretches[at]) : squaresOf(outline.said, stretches[at], outline))
    }
    part.holds += Math.floor(PAINT_WEIGHTS.swept * squares)
  }
}

/**
 * After the last tag: what the places that read a variable weigh goes to what each part holds. A part pays for
 * every unit that such a place stands for when it is written out, its own units with those of the variables that
 * it reads: a browser writes the whole declaration out again for each element that wears it. The places are
 * those of the part's own attributes, and those of the blocks of the style sheets whose rule may style it: a
 * rule that asks by a word for the parts of that word, any other for every part. A part counts the whole weights
 * of all its units together, so many small readers weigh as one long one. A rule of many selectors files its
 * units under each: steps, taken before. A picture in which a variable, or a place that reads one, may stand for
 * more than a browser keeps is refused: the walk does not foresee what a browser makes of it. A place that reads
 * a label by `attr(` pays for what the label may write out, each time it reads one and on each part that wears
 * it: the walk does not tell which attribute is read, so it is the part's longest, with what the part's own
 * places stand for, at the weight of a label.
 */
function weighReaders<Bound extends string>(walk: Walk<Bound>): void {
  const { parts, sheets } = walk.gathered
  const { given, readers } = sheets.variables
  const lengths = lengthsOf(given, walk.work)
  if (lengths === null) return refuse(walk, 'paints-too-much')
  /** What a place stands for: a variable's value as it was reckoned, any other by its units and what it reads. */
  const standsFor = (place: Said): number => {
    if (place.stands !== null) return place.stands
    let units = place.units
    for (const name of place.reads) units += lengths.get(name) ?? 0
    return units
  }
  const unitsOf = (places: readonly Said[]): number => {
    let units = 0
    for (const place of places) units += standsFor(place)
    return units
  }
  /** How many times the places read a label. */
  const labelsOf = (places: readonly Said[]): number => {
    let labels = 0
    for (const place of places) for (const name of place.reads) if (name === LABEL) labels += 1
    return labels
  }
  let longest = 0
  for (const length of lengths.values()) longest = Math.max(longest, length)
  for (const place of readers) longest = Math.max(longest, standsFor(place))
  if (longest > LONGEST_VARIABLE) return refuse(walk, 'hidden')
  /** The units, and the reads of a label, of the blocks whose rule may style every part, and of those that ask by a word. */
  const forAll = { units: 0, labels: 0 }
  const forWord = new Map<string, { units: number; labels: number }>()
  const key = (by: keyof Asking, word: string): string => `${by} ${word}`
  const sum = (to: { units: number; labels: number }, more: { units: number; labels: number } | undefined): void => {
    to.units += more?.units ?? 0
    to.labels += more?.labels ?? 0
  }
  for (const { rule, reads } of sheets.variables.sheets) {
    const block = { units: unitsOf(reads), labels: labelsOf(reads) }
    if (rule === null) sum(forAll, block)
    else if (!takes(walk.work, rule.length)) return refuse(walk, 'paints-too-much')
    else {
      for (const { by, word } of rule) {
        const asked = forWord.get(key(by, word)) ?? { units: 0, labels: 0 }
        sum(asked, block)
        forWord.set(key(by, word), asked)
      }
    }
  }
  for (const part of parts) {
    const own = unitsOf(part.reads ?? [])
    const worn = { units: own, labels: labelsOf(part.reads ?? []) }
    sum(worn, forAll)
    sum(worn, forWord.get(key('byName', part.name)))
    for (const word of part.classes) sum(worn, forWord.get(key('byClass', word)))
    for (const id of part.ids) sum(worn, forWord.get(key('byId', id)))
    // Each read of a label writes out an attribute of the part: at the most its longest, with what the part's own places stand for.
    part.holds += Math.floor(PAINT_WEIGHTS.read * (worn.units + LABEL_TIMES * worn.labels * (part.longest + own)))
  }
}

/**
 * After the last tag: what an animation sets goes to the part around it and to every part that it names, for
 * them and for all that stands in them. False where that is more than the reckoning's steps: the parts are
 * counted before one of them is looked up.
 */
function handSets(gathered: Gathered, work: PaintWork): boolean {
  for (const part of gathered.parts) {
    if (part.sets.length === 0) continue
    let named = 1
    for (const id of part.names) named += gathered.named.get(id)?.length ?? 0
    if (!takes(work, named * part.sets.length)) return false
    const set = [part.parent, ...part.names.flatMap((id) => gathered.named.get(id) ?? [])]
    for (const at of set) if (at >= 0) append(gathered.parts[at].down, part.sets)
  }
  return true
}

/** What paints the pictures inside a picture, saying on the one count of steps, while it is asked, that a picture stands around them. */
function around<Bound extends string>(inner: InnerPicture<Bound>, work: PaintWork): InnerPicture<Bound> {
  return (address, whole) => {
    work.around = (work.around ?? 0) + 1
    const painted = inner(address, whole)
    work.around -= 1
    return painted
  }
}

/** Walks the text as an XML parser reads it; answers what it gathered, or why the picture is refused. */
function gather<Bound extends string>(text: string, inner: InnerPicture<Bound>, work: PaintWork): Gathered | Bound | PaintBound {
  const sheets = { names: asking(), down: asking(), ends: asking(), all: [], mostFilters: 0, variables: { given: new Map(), readers: [], sheets: [] } }
  const walk: Walk<Bound> = { gathered: { parts: [], photos: [], named: new Map(), sheets, corners: 0, outlinesMove: false, written: [], inherits: false, lettersMove: false, stride: Infinity, box: WIDEST_BOX, reachMoves: false, boxes: false, writesFromElsewhere: false, font: 0, fontGrown: 1, fontMoves: false, styled: new Array<number>(WAYS * STYLED.length).fill(0), boxFonts: 0, fontAsked: false, own: { view: 0, sides: [0, 0], fonts: 0 }, sidesStyled: false, keepsWidth: false, stretch: 1, stretchMoves: false, farMoves: false, ownBox: 0, boxMoves: false, widest: WIDTH_UNSAID, widthMoves: false, unboxed: 0, transitions: false, beginsFrom: false, dashOfNothing: false, dashKeyframed: false }, inner: around(inner, work), work, open: [], styles: 0, sheet: '', texts: 0, outlining: 0, placing: 0, listing: 0, standsFor: new Map(), movers: [], dashWriter: -1, wrote: -1, photos: byAddress(), slices: text.includes('slice') || text.includes('&'), refused: null }
  let from = 0
  let at = text.indexOf('<')
  while (at >= 0 && walk.refused === null) {
    between(walk, text, from, at, false)
    if (text[at + 1] === '/') {
      closes(walk)
      from = past(text, '>', at + 2)
    } else if (text[at + 1] === '?') {
      from = past(text, '?>', at + 2)
      instruction(walk, text.slice(at + 2, from - 2))
    } else if (text.startsWith('<!--', at)) {
      from = past(text, '-->', at + 4)
    } else if (text.startsWith('<![CDATA[', at)) {
      from = past(text, ']]>', at + 9)
      between(walk, text, at + 9, from - 3, true)
    } else if (text[at + 1] === '!') {
      from = pastDeclaration(text, at + 2)
      if (!readNames(text.slice(at + 2, from), walk.standsFor)) refuse(walk, 'hidden')
    } else if (beginsName(text.charCodeAt(at + 1))) {
      let end = at + 2
      while (end < text.length && !isSpace(text.charCodeAt(end)) && text.charCodeAt(end) !== GREATER && text.charCodeAt(end) !== SLASH) end += 1
      from = readTag(walk, text, end, opens(walk, text.slice(at + 1, end)))
    } else {
      from = at + 1
    }
    at = text.indexOf('<', from)
  }
  // A style element that the text never closes is a style sheet all the same.
  between(walk, text, from, text.length, false)
  if (walk.styles > 0) sheetEnds(walk, walk.gathered.parts[walk.open[walk.open.length - 1]])
  // The letters of a text that a style names and does not hold are written on boxes of HTML, and nowhere else.
  if (walk.gathered.boxes && walk.gathered.writesFromElsewhere) refuse(walk, 'hidden')
  weighLetters(walk)
  weighCorners(walk.gathered)
  weighSwept(walk)
  weighDashes(walk)
  weighDashedLetters(walk)
  weighReaders(walk)
  if (walk.refused === null && !handSets(walk.gathered, work)) return 'paints-too-much'
  return walk.refused ?? walk.gathered
}

/**
 * A weight that is reckoned twice. `copied`: what one more drawing of a part costs a browser that holds the
 * part's photos already, which is all that a `use` asks for. `worn`: the same with the pixels of every photo
 * that the part reaches, each time it reaches one: whatever wears a part (a fill, a mask, a marker, a filter)
 * draws it anew into a picture of its own.
 */
interface Twice {
  copied: number
  worn: number
}

/** The parts that are drawn only for what wears them. */
const WORN = ['pattern', 'mask', 'marker', 'filter', 'clipPath']

/** True where the part `by` draws `part` as a copy: a `use`, of anything but a part that is drawn only for what wears it. */
function copies(by: Part, part: Part): boolean {
  return by.name === 'use' && !WORN.includes(part.name)
}

/**
 * What a part paints with all that stands in it: one for itself, its kids and what it names for itself; all of
 * that once more for each thing that goes down to what stands in it; and what it holds. Never more than one
 * above the bound.
 */
function wholeOf(kids: number, once: number, down: number, holds: number): number {
  const most = PAINT_BOUNDS.paints + 1
  return Math.min(Math.min(1 + kids + once, most) * (1 + Math.min(down, most)) + holds, most)
}

/** One part whose paint is being reckoned, with the place among the things that it draws. */
interface Frame {
  part: number
  /**
   * The ids that it names, in six runs: its own for itself, its own that go down, its own that go down as a
   * marker at an end, and the style sheets' three in that order. `runs`: where each run after the first begins.
   */
  ids: string[]
  runs: number[]
  /** Which kid, then which id, then which part of that id, is reckoned next. */
  kid: number
  id: number
  twin: number
  /** The largest among the parts of the id in hand, and which part is the largest as it is worn: -1 before the first. */
  largest: Twice
  heaviest: number
  /** What its kids paint, what it paints through the ids for itself, and through those that go down. */
  kids: Twice
  once: Twice
  down: Twice
  /** The functions of a filter that styles write on it, and the most that are chained on anything that it draws. */
  filters: number
  below: number
  /** The least depth of a part that a style sheet named while it stood open: what was reckoned under it holds only there. */
  cut: number
  /** True where the part, or anything that it draws, wears a clip path. */
  clips: boolean
}

const NEW = 0
const OPEN = 1
const DONE = 2

/** True for a gradient: a part that is named for its colours. Nothing of it is drawn, and its stops are laid out for each shape that it colours. */
function isGradient(part: Part): boolean {
  return part.name.endsWith('Gradient')
}

/**
 * Reckons what the parts paint, each part once: one for itself, its kids and what each id that it names paints
 * by the weight of its kind (the largest part of an id that is written twice); all of that once more for each
 * id that goes down to what stands in it; and what its attributes hold. A gradient that is named adds its stops,
 * which are all that stands in it, and the steps to the gradients it inherits from, with what those add. Each
 * part is reckoned twice in one pass: as a `use` copies it, and as it is worn; a `use` adds the first, whatever
 * else names a part adds the second, and the picture is the sum of the first.
 */
class Reckoning {
  private readonly gathered: Gathered
  private readonly state: Uint8Array
  /** What a part paints with all that stands in it, for a copy of it and where it is worn, and what it paints through the ids that it names. */
  private readonly whole: Float64Array
  private readonly worn: Float64Array
  private readonly through: Float64Array
  /** One for a part that a `use` copies, and after the reckoning for all that stands in such a part. */
  private readonly copied: Uint8Array
  /** How deep an open part stands. */
  private readonly depth: Int32Array
  /** One for a part that wears a clip path, or draws anything that does. */
  private readonly clips: Uint8Array
  /** The most functions of a filter that styles chain on a part and on anything that it draws. */
  private readonly chained: Int32Array
  private readonly work: PaintWork

  constructor(gathered: Gathered, work: PaintWork) {
    const count = gathered.parts.length
    this.gathered = gathered
    this.work = work
    this.state = new Uint8Array(count)
    this.whole = new Float64Array(count)
    this.worn = new Float64Array(count)
    this.through = new Float64Array(count)
    this.copied = new Uint8Array(count)
    this.depth = new Int32Array(count)
    this.clips = new Uint8Array(count)
    this.chained = new Int32Array(count)
  }

  /** The lists of ids that one kind of style sheet rule names for a part: the sheets' own lists, none of them copied. */
  private asked(lists: Asking, part: Part): string[][] {
    const found = [lists.byName.get(part.name) ?? []]
    for (const word of part.classes) found.push(lists.byClass.get(word) ?? [])
    for (const word of part.ids) found.push(lists.byId.get(word) ?? [])
    return found
  }

  /**
   * A frame for the part at `at`. Its kids, its classes, its ids and every id that it names are steps, taken
   * before one id is copied: null where the reckoning has not so many.
   */
  private frame(at: number, depth: number): Frame | null {
    const part = this.gathered.parts[at]
    const { names, down, ends, all } = this.gathered.sheets
    // A gradient wears nothing: what a style sheet names is for what is drawn.
    const sheets = isGradient(part) ? [] : [[all, ...this.asked(names, part)], this.asked(down, part), this.asked(ends, part)]
    const runs = [[part.names], [part.down], [part.ends], ...sheets]
    let steps = 1 + part.kids.length + part.classes.length + part.ids.length
    for (const run of runs) for (const list of run) steps += list.length
    if (!takes(this.work, steps)) return null
    this.state[at] = OPEN
    this.depth[at] = depth
    const ids: string[] = []
    const begin: number[] = []
    for (const run of runs) {
      if (run !== runs[0]) begin.push(ids.length)
      for (const list of run) append(ids, list)
    }
    return { part: at, ids, runs: begin, kid: 0, id: 0, twin: 0, largest: { copied: 0, worn: 0 }, heaviest: -1, kids: { copied: 0, worn: 0 }, once: { copied: 0, worn: 0 }, down: { copied: 0, worn: 0 }, filters: 0, below: 0, cut: Infinity, clips: false }
  }

  /** Which of the frame's runs the id in hand is of. */
  private run(frame: Frame): number {
    let run = 0
    while (run < frame.runs.length && frame.runs[run] <= frame.id) run += 1
    return run
  }

  /** How often a marker is drawn for the part that names it: once at an end, else at every corner that a shape may have. */
  private drawn(by: Part, atAnEnd: boolean): number {
    if (atAnEnd) return 1
    // Only a shape draws a marker at its own corners: what stands in a part, and what a `use` copies, wears the marker too.
    const isShape = by.kids.length === 0 && by.name !== 'use'
    return Math.max(1, isShape && by.corners > 0 && !this.gathered.outlinesMove ? by.corners : this.gathered.corners)
  }

  /** What a part adds to the part `by` that names it: all that it paints, as `lane` holds it, by the weight of its kind. `atAnEnd`: named as a marker at one end. */
  private added(at: number, by: Part, atAnEnd: boolean, lane: Float64Array): number {
    const part = this.gathered.parts[at]
    if (isGradient(part)) return PAINT_WEIGHTS.stop * part.kids.length + PAINT_WEIGHTS.gradientStep * (part.names.length + part.down.length) + this.through[at]
    const kind = part.name === 'clipPath' && this.clips[at] === 1 ? 'clipPathOfClipPaths' : part.name
    const weight = (Object.hasOwn(PAINT_WEIGHTS, kind) ? PAINT_WEIGHTS[kind as keyof typeof PAINT_WEIGHTS] : 1) * (by.name === 'feImage' ? PAINT_WEIGHTS.feImage : 1)
    const worn = part.name === 'mask' ? PAINT_WEIGHTS.maskWorn : 0
    return Math.min(weight * lane[at] * (part.name === 'marker' ? this.drawn(by, atAnEnd) : 1) + worn, PAINT_BOUNDS.paints + 1)
  }

  /** Takes a reckoned kid into the frame. */
  private takeKid(frame: Frame, kid: number): void {
    frame.kids.copied += this.whole[kid]
    frame.kids.worn += this.worn[kid]
    frame.below = Math.max(frame.below, this.chained[kid])
    if (this.clips[kid] === 1) frame.clips = true
    frame.kid += 1
  }

  /** Takes a reckoned part of the id in hand into the frame: the largest part of an id counts. */
  private takeTwin(frame: Frame, twin: number): void {
    const part = this.gathered.parts[twin]
    const by = this.gathered.parts[frame.part]
    const atAnEnd = this.run(frame) % 3 === 2
    const worn = this.added(twin, by, atAnEnd, this.worn)
    if (worn > frame.largest.worn) frame.heaviest = twin
    frame.largest.worn = Math.max(frame.largest.worn, worn)
    frame.largest.copied = Math.max(frame.largest.copied, copies(by, part) ? this.added(twin, by, atAnEnd, this.whole) : worn)
    frame.below = Math.max(frame.below, this.chained[twin])
    if (part.name === 'clipPath' || this.clips[twin] === 1) frame.clips = true
    frame.twin += 1
  }

  /**
   * Adds what the id in hand paints to the frame, and takes the next id in hand. The effects of a style name no
   * part: their weight is what they add. Of the parts of an id that a `use` copies, the one that weighs most
   * with its photos is the one copied.
   */
  private idDone(frame: Frame): void {
    const effects = effectsOfId(frame.ids[frame.id])
    if (effects) {
      frame.largest.copied = frame.largest.worn = effects.weight
      frame.filters += effects.filters
    } else if (frame.heaviest >= 0 && copies(this.gathered.parts[frame.part], this.gathered.parts[frame.heaviest])) {
      this.copied[frame.heaviest] = 1
    }
    const into = this.run(frame) % 3 === 0 && !this.gathered.inherits ? frame.once : frame.down
    into.copied += frame.largest.copied
    into.worn += frame.largest.worn
    frame.largest.copied = frame.largest.worn = 0
    frame.heaviest = -1
    frame.twin = 0
    frame.id += 1
  }

  /** The next part that the frame needs and that is not reckoned yet; -1 where the frame has all it needs. */
  private next(frame: Frame): number | PaintBound {
    const part = this.gathered.parts[frame.part]
    while (frame.kid < part.kids.length) {
      const kid = part.kids[frame.kid]
      // A kid that stands open has named, on its way, the part around it.
      if (this.state[kid] === OPEN) return 'copies-itself'
      if (this.state[kid] === NEW) return kid
      this.takeKid(frame, kid)
    }
    while (frame.id < frame.ids.length) {
      const twins = this.gathered.named.get(frame.ids[frame.id]) ?? []
      while (frame.twin < twins.length) {
        const twin = twins[frame.twin]
        if (!takes(this.work, 1)) return 'paints-too-much'
        if (this.state[twin] === NEW) return twin
        if (this.state[twin] === DONE) {
          this.takeTwin(frame, twin)
          continue
        }
        if (this.run(frame) < 3) return 'copies-itself'
        // A style sheet that names a part for what stands in that part is cut there, as a browser cuts it.
        frame.cut = Math.min(frame.cut, this.depth[twin])
        frame.twin += 1
      }
      this.idDone(frame)
      if (frame.once.copied + frame.down.copied > PAINT_BOUNDS.paints) return 'paints-too-much'
    }
    return -1
  }

  /** Hands a part that was reckoned under a cut to the frame that asked for it: as its kid, or as a part of the id in hand. */
  private hand(above: Frame, at: number): void {
    if (above.kid < this.gathered.parts[above.part].kids.length) this.takeKid(above, at)
    else this.takeTwin(above, at)
  }

  /** What a copy of the part at `top` paints with all that stands in it, or why the picture is refused. */
  paints(top: number): number | PaintBound {
    const stack: Frame[] = []
    for (let needs: number | PaintBound = top; ; needs = this.next(stack[stack.length - 1])) {
      if (typeof needs !== 'number') return needs
      if (needs >= 0) {
        const under = this.frame(needs, stack.length)
        if (under === null) return 'paints-too-much'
        stack.push(under)
        continue
      }
      const frame = stack[stack.length - 1]
      // With "inherit" a part may take the filter of any part around it: the longest list of the picture is taken for each.
      this.chained[frame.part] = (this.gathered.inherits ? this.gathered.sheets.mostFilters : frame.filters) + frame.below
      if (this.chained[frame.part] > MOST_CHAINED) return 'paints-too-much'
      const part = this.gathered.parts[frame.part]
      this.whole[frame.part] = wholeOf(frame.kids.copied, frame.once.copied, frame.down.copied, part.holds)
      this.worn[frame.part] = wholeOf(frame.kids.worn, frame.once.worn, frame.down.worn, part.holds + part.pixels)
      this.through[frame.part] = Math.min(frame.once.worn + frame.down.worn, PAINT_BOUNDS.paints + 1)
      this.clips[frame.part] = frame.clips ? 1 : 0
      stack.pop()
      if (stack.length === 0) {
        this.state[frame.part] = DONE
        return this.whole[frame.part]
      }
      // What was reckoned while a part above it was cut holds only under that part: elsewhere it is reckoned again.
      const above = stack[stack.length - 1]
      const kept = frame.cut >= stack.length
      this.state[frame.part] = kept ? DONE : NEW
      if (kept) continue
      above.cut = Math.min(above.cut, frame.cut)
      this.hand(above, frame.part)
    }
  }

  /**
   * What the photos weigh that the picture's `href`s name, once every part is reckoned: each its pixels once, and
   * `PHOTO_DRAWN_AGAIN` times where the picture draws it more than once: another `href` names its address again,
   * or a `use` copies the part that names it first, or a part around that one.
   */
  photos(): number {
    const { parts, photos } = this.gathered
    if (photos.length === 0) return 0
    // A part is written after the part around it: one pass hands a copy down to all that stands in it.
    for (let at = 0; at < parts.length; at += 1) if (parts[at].parent >= 0 && this.copied[parts[at].parent] === 1) this.copied[at] = 1
    let weight = 0
    for (const photo of photos) weight += photo.pixels * (photo.again || this.copied[photo.part] === 1 ? PHOTO_DRAWN_AGAIN : 1)
    return weight
  }
}

/**
 * What a picture's text paints: every element once, and with each reference what it names. Answers the number,
 * never more than one above the bound, or why a browser is not handed the picture. `inner`: what the SVG picture
 * of a `data:` address inside the text paints. `work`: the count of steps that this verdict goes on, which
 * `inner` goes on too.
 */
export function paintOf<Bound extends string>(text: string, inner: InnerPicture<Bound>, work: PaintWork = { steps: 0 }): number | Bound | PaintBound {
  const gathered = gather(text, inner, work)
  if (typeof gathered === 'string') return gathered
  const reckoning = new Reckoning(gathered, work)
  let paints = 0
  for (let at = 0; at < gathered.parts.length; at += 1) {
    if (gathered.parts[at].parent >= 0) continue
    const painted = reckoning.paints(at)
    if (typeof painted !== 'number') return painted
    paints += painted
    // Whatever is not within the bound is refused, and a sum that is no number is not within it.
    if (!(paints <= PAINT_BOUNDS.paints)) return 'paints-too-much'
  }
  paints += reckoning.photos()
  return paints <= PAINT_BOUNDS.paints ? paints : 'paints-too-much'
}
