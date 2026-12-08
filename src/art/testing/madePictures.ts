/**
 * Pictures made for the cases of what a browser is handed as an image: one for each bound of the count
 * (../textCount.ts) and of what a picture paints (../paintCount.ts), an honest SVG picture and a PNG, as texts
 * and as the addresses of image shapes.
 */

import type { ImageBound } from '../imageText'
import { TEXT_BOUNDS } from '../textCount'

const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`

/** An SVG picture within every bound. */
export const HONEST = svg('<rect width="4" height="4" fill="#1c7ed6"/>')
/** One element more than the count allows. */
export const TOO_MANY = svg('<g/>'.repeat(TEXT_BOUNDS.elements))
/** Groups that stand deeper than the count allows. */
export const TOO_DEEP = svg(`${'<g>'.repeat(TEXT_BOUNDS.around + 1)}${'</g>'.repeat(TEXT_BOUNDS.around + 1)}`)
/** A DOCTYPE that makes an element of a name. */
export const DECLARES = `<!DOCTYPE svg [<!ENTITY more "<g/>">]>${svg('&more;')}`

/**
 * Ten copies of ten copies, `levels` deep: ten to the power of `levels` squares out of a few dozen elements. Six
 * levels held a page's thread for more than three minutes, five for four seconds.
 */
export function copiesOfCopies(levels: number): string {
  let groups = '<g id="l0"><rect width="1" height="1" fill="#1c7ed6"/></g>'
  for (let level = 1; level <= levels; level += 1) {
    groups += `<g id="l${level}">${Array.from({ length: 10 }, (_, at) => `<use href="#l${level - 1}" x="${at}"/>`).join('')}</g>`
  }
  return svg(`<defs>${groups}</defs><use href="#l${levels}"/>`)
}

/** A PNG of one pixel, as the address of an image shape. */
export const PNG_ADDRESS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/** As many bytes at a time as `String.fromCharCode` takes safely as arguments. */
const CHUNK = 0x8000

/** An SVG picture as the address of an image shape: a base64 `data:` URL of its text or of its bytes. */
export function svgAddress(picture: string | Uint8Array): string {
  const bytes = typeof picture === 'string' ? new TextEncoder().encode(picture) : picture
  let binary = ''
  for (let from = 0; from < bytes.length; from += CHUNK) binary += String.fromCharCode(...bytes.subarray(from, from + CHUNK))
  return `data:image/svg+xml;base64,${btoa(binary)}`
}

/** A text as UTF-16 bytes: the little end first or the big one, with a byte order mark or with none. */
export function wideBytes(text: string, little: boolean, mark: boolean): Uint8Array {
  const marked = mark ? `${String.fromCharCode(0xfeff)}${text}` : text
  const bytes = new Uint8Array(marked.length * 2)
  const view = new DataView(bytes.buffer)
  for (let at = 0; at < marked.length; at += 1) view.setUint16(at * 2, marked.charCodeAt(at), little)
  return bytes
}

/** A million squares out of sixty-eight elements. */
export const COPIES_OF_COPIES = copiesOfCopies(6)
/** Two parts that copy each other. */
export const COPIES_ITSELF = svg('<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>')
/** A picture in a picture in a picture. */
export const PICTURE_IN_PICTURES = svg(`<image href="${svgAddress(svg(`<image href="${svgAddress(HONEST)}"/>`))}"/>`)
/** A copy whose address stands behind a text of the DOCTYPE. */
export const HIDDEN = `<!DOCTYPE svg [<!ENTITY part "#l6">]>${svg('<use href="&part;"/>')}`
/** A style sheet that takes its rules from an address: a browser loads it, and nothing here reads it. */
export const NOT_A_PICTURE = svg('<style>@import url("data:text/css,rect%7Bfill:red%7D");</style><rect width="4" height="4"/>')

/**
 * A million squares again, with a line break in every name: an XML parser hands the break on as a space, and
 * every id is written with that space.
 */
export const BREAK_IN_NAMES = COPIES_OF_COPIES.replaceAll('id="l', 'id="l ').replaceAll('href="#l', 'href="#l\n')
/** A marker of ten shapes for the middle, which a group hands to one line of 6,000 corners. */
export const MARKER_COMES_DOWN = svg(`<marker id="k">${'<rect/>'.repeat(10)}</marker><g marker-mid="url(#k)"><polyline points="${'1,1 '.repeat(3000)}"/></g>`)

/** 300 shapes that a style sheet fills with a pattern of 300 shapes, named by a quoted address. */
const filledBySheet = (address: string): string => svg(`<style>.r{fill:url("${address}")}</style><pattern id="px">${'<rect/>'.repeat(300)}</pattern>${'<rect class="r"/>'.repeat(300)}`)
/** The address with a tab written as itself: a browser takes a tab out of an address. */
export const TAB_IN_ADDRESS = filledBySheet('#p\tx')
/** The address with a blank at its end: a browser takes the blanks off the ends of an address. */
export const BLANK_AFTER_ADDRESS = filledBySheet('#px ')

/** `count` shapes that each wear what a style writes. */
const styled = (count: number, style: string): string => svg(`<rect style="${style}"/>`.repeat(count))
/** 2,000 shapes that each wear a blur: a style writes it without a filter element. */
export const BLUR_BY_STYLE = styled(2_000, 'filter:blur(1px)')
/** 100 shapes that each wear a hundred blurs in one value. */
export const BLURS_IN_ONE_VALUE = styled(100, `filter:${'blur(1px) '.repeat(100)}`)
/** One shape that wears a thousand blurs in one value: each works on what the one before it made. */
export const BLURS_ON_ONE_SHAPE = styled(1, `filter:${'blur(1px) '.repeat(1_000)}`)
/** 300 groups, one in the other, that each wear a blur, around one shape. */
export const BLURS_ON_NESTED_GROUPS = svg(`${'<g style="filter:blur(1px)">'.repeat(300)}<rect/>${'</g>'.repeat(300)}`)
/** 12,500 shapes that each blend with what lies under them. */
export const BLEND_BY_STYLE = styled(12_500, 'mix-blend-mode:multiply')
/** One text with 25,000 shadows. */
export const SHADOWS_BY_STYLE = svg(`<text style="text-shadow:${'1px 1px #000,'.repeat(24_999)}1px 1px #000">a</text>`)
/** 4,000 shapes that each wear a mask which a style writes as a gradient. */
export const MASK_BY_STYLE = styled(4_000, 'mask-image:linear-gradient(black,transparent)')
/** 9,000 shapes that each wear one mask of no shape. */
export const MASK_OF_NO_SHAPE = svg(`<mask id="m"/>${'<rect mask="url(#m)"/>'.repeat(9_000)}`)

/** Seventeen blurs on one shape that the shape does not write out: its filter reads the first value of a property that a style sheet registers. */
export const BLURS_BY_A_PROPERTY = svg(`<style>@property --f{syntax:"*";inherits:false;initial-value:blur(1px)}rect{filter:${'var(--f) '.repeat(17)}}</style><rect/>`)
/** The same blurs where the filter reads them out of another attribute of the shape. */
export const BLURS_BY_AN_ATTRIBUTE = svg(`<rect a="${'blur(1px) '.repeat(17)}" style="filter:attr(a type(*))"/>`)
/** The same blurs where the filter calls, seventeen times, a function that a style sheet defines. */
export const BLURS_BY_A_FUNCTION = svg(`<style>@function --b(){result:blur(1px)}rect{filter:${'--b() '.repeat(17)}}</style><rect/>`)

/** A list of `count` layers of a background, each written as `one`. */
export function layersOf(count: number, one: string): string {
  return Array.from({ length: count }, () => one).join(',')
}
/** 5,000 gradients as the background of the picture itself: one style lists them, and no element stands for one. */
export const BACKGROUND_LAYERS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" style="background:${layersOf(5_000, 'linear-gradient(#1c7ed603,#ff000003)')}"/>`
/** A background whose layers stand in a variable: a browser reads the list there, and this walk follows no variable. */
export const BACKGROUND_BY_A_VARIABLE = svg('<g style="--layers:linear-gradient(#1c7ed603,#ff000003)"><foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml" style="background:var(--layers)"/></foreignObject></g>')

/** 60,000 letters of one text on a path: a browser places each letter by itself. */
export const LETTERS_ON_A_PATH = svg(`<path id="line" d="M0 5h10"/><text><textPath href="#line">${'a'.repeat(60_000)}</textPath></text>`)
/** The same letters out of a few thousand bytes: the DOCTYPE names a text of a thousand letters, and the text on the path names it sixty times. */
export const LETTERS_BY_A_NAME = `<!DOCTYPE svg [<!ENTITY letters "${'a'.repeat(1_000)}">]>${svg(`<path id="line" d="M0 5h10"/><text><textPath href="#line">${'&letters;'.repeat(60)}</textPath></text>`)}`

/** The outline of a path in `rows` rows of `width` units, one under the other. */
export function rowsOf(rows: number, width: number): string {
  return Array.from({ length: rows }, (_, at) => `M0 ${at}H${width}`).join('')
}
/** 243 copies of an outline of 100,000 units that a pattern cuts into 27,000 dashes: each is drawn dash by dash. */
export const DASHED_COPIES = svg(`<path d="${rowsOf(100, 1_000)}" stroke="#1c7ed6" stroke-dasharray="1.85"/>`.repeat(243))
/** A dash pattern in percent: a percent is of the box that the picture is drawn into, which no text says. */
export const DASH_IN_PERCENT = svg('<path d="M0 0h10" stroke="#1c7ed6" stroke-dasharray="1%"/>')
/** Eight small rects beside a dash, to which a style sheet gives a width of a million. */
export const SIZED_BY_A_SHEET = svg(`<style>rect{width:1000000px}</style>${'<rect width="1" height="1" stroke="#1c7ed6" stroke-dasharray="4"/>'.repeat(8)}`)
/** Eight small circles beside a dash, to which a style sheet gives a round of half a million. */
export const ROUND_BY_A_SHEET = svg(`<style>circle{r:500000px}</style>${'<circle r="1" stroke="#1c7ed6" stroke-dasharray="4"/>'.repeat(8)}`)
/** Eight rects of one font size in width beside a dash, in a group whose font size is a million. */
export const SIZED_BY_A_FONT = svg(`<style>rect{width:1em}</style><g font-size="1000000">${'<rect height="1" stroke="#1c7ed6" stroke-dasharray="4"/>'.repeat(8)}</g>`)
/** An outline of 100,000 units in a box of ten whose stroke keeps its width: its dashes are in the pixels that the picture is drawn into. */
export const DASHES_IN_PIXELS = svg(`<path d="${rowsOf(100, 1_000)}" stroke="#1c7ed6" stroke-dasharray="5" vector-effect="non-scaling-stroke"/>`)
/** An outline of 10,000 units whose dash an animation writes down to a thousandth. */
export const DASH_BY_AN_ANIMATION = svg(`<path d="${rowsOf(10, 1_000)}" stroke="#1c7ed6"><animate attributeName="stroke-dasharray" values="5;0.001" dur="1s"/></path>`)
/** Eight rects of a hundred percent of a box of a million, beside a dash. */
export const PERCENT_OF_A_HUGE_BOX = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000000 1000000"><style>rect{width:100%;height:100%}</style>${'<rect stroke="#1c7ed6" stroke-dasharray="4"/>'.repeat(8)}</svg>`

/**
 * The outline of a path of `corners` corners, each written as one number: a step to the right and a step down, by
 * turns, each so short that the whole outline sweeps next to nothing of a picture of ten units a side.
 */
export function stairsOf(corners: number): string {
  return `M0 0${'h.0001v.0001'.repeat(corners / 2)}`
}
/** A picture of 1,000 units a side. */
export function wide(inside: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">${inside}</svg>`
}
/** The outline of `count` straight lines between three far corners of a picture of 1,000 units a side, each corner drifting a little: every three places enclose a wide triangle. */
export function farCornersOf(count: number): string {
  const corners = [[60, 60], [940, 60], [500, 940]]
  return `M60 60${Array.from({ length: count }, (_, at) => `L${corners[at % 3][0] + ((at * 7) % 100) - 50} ${corners[at % 3][1] + ((at * 3) % 100) - 50}`).join('')}`
}
/** 15,000 such lines and three copies of them: a browser fills the wide triangles between them one over the other, again for each copy. */
export const FAR_CORNERS = wide(`<defs><path id="p" d="${farCornersOf(15_000)}"/></defs>${'<use href="#p"/>'.repeat(3)}`)
/** One outline of 30,000 corners and 2,187 copies of it by `use`: a browser walks every corner again for each copy. */
export const COPIES_OF_CORNERS = svg(`<defs><path id="p" d="${stairsOf(30_000)}"/></defs>${'<use href="#p"/>'.repeat(2_187)}`)

/**
 * A style that gives the variable `--v0` a value and then `steps` variables more, each of which says the one
 * before it `times` times over: the last, `--v<steps>`, stands for the first value `times` to the power of
 * `steps` times, from a few hundred units of text.
 */
export function multiplied(first: string, times: number, steps: number): string {
  let style = `--v0:${first}`
  for (let step = 1; step <= steps; step += 1) style += `;--v${step}:${`var(--v${step - 1}) `.repeat(times)}`
  return style
}
/** Forty colours: 320 units. */
export const FORTY_COLOURS = '#ffff00 '.repeat(40)
/** 810 shapes whose fill reads a variable that seven variables multiply by three: forty colours 2,187 times over for each shape. */
export const READERS_OF_A_VARIABLE = svg(`<g style="${multiplied(FORTY_COLOURS, 3, 7)}">${'<rect style="fill:var(--v7)"/>'.repeat(810)}</g>`)
/** Two variables on elements inside each other, each made of the other: a browser follows such a ring and multiplies at every step. */
export const RING_OF_VARIABLES = svg('<g style="--a:1"><g style="--b:var(--a) var(--a)"><g style="--a:var(--b) var(--b)"><rect style="fill:var(--a)"/></g></g></g>')

/** A picture whose first line names an encoding in which a walk of its bytes does not see every mark. */
export const ENCODED = `<?xml version="1.0" encoding="Shift_JIS"?>${HONEST}`

/** The bound that a row of the made pictures breaks: what its key says before a colon. */
export function boundOf(row: string): ImageBound {
  return row.split(':')[0] as ImageBound
}

/** The made pictures, each by the bound that it breaks, and after a colon what it is where a bound has more than one. */
export const OVER_FULL = {
  'too-many': TOO_MANY,
  'too-deep': TOO_DEEP,
  declares: DECLARES,
  'paints-too-much': COPIES_OF_COPIES,
  'paints-too-much: a line break in every name': BREAK_IN_NAMES,
  'paints-too-much: a marker that comes down from a group': MARKER_COMES_DOWN,
  'paints-too-much: a tab in a quoted address of a style sheet': TAB_IN_ADDRESS,
  'paints-too-much: a blank at the end of a quoted address': BLANK_AFTER_ADDRESS,
  'paints-too-much: a blur that a style writes on 2,000 shapes': BLUR_BY_STYLE,
  'paints-too-much: a hundred blurs that a style writes in one value on 100 shapes': BLURS_IN_ONE_VALUE,
  'paints-too-much: a thousand blurs that a style writes in one value on one shape': BLURS_ON_ONE_SHAPE,
  'paints-too-much: a blur that a style writes on each of 300 groups, one in the other': BLURS_ON_NESTED_GROUPS,
  'paints-too-much: a blend that a style writes on 12,500 shapes': BLEND_BY_STYLE,
  'paints-too-much: 25,000 shadows that a style writes on one text': SHADOWS_BY_STYLE,
  'paints-too-much: a mask that a style writes as a gradient on 4,000 shapes': MASK_BY_STYLE,
  'paints-too-much: 9,000 wearings of a mask of no shape': MASK_OF_NO_SHAPE,
  'paints-too-much: 5,000 layers of a background that a style lists on the picture itself': BACKGROUND_LAYERS,
  'paints-too-much: 243 copies of an outline of 27,000 dashes': DASHED_COPIES,
  'paints-too-much: 2,187 copies of an outline of 30,000 corners': COPIES_OF_CORNERS,
  'paints-too-much: three copies of 15,000 straight lines between three far corners of a picture': FAR_CORNERS,
  'paints-too-much: a width of a million that a style sheet gives eight rects beside a dash': SIZED_BY_A_SHEET,
  'paints-too-much: a round of half a million that a style sheet gives eight circles beside a dash': ROUND_BY_A_SHEET,
  'paints-too-much: a width of one font size beside a dash, where the font size is a million': SIZED_BY_A_FONT,
  'paints-too-much: a dashed stroke that keeps its width on an outline of 100,000 units in a box of ten': DASHES_IN_PIXELS,
  'paints-too-much: a dash of a thousandth that an animation writes on an outline of 10,000 units': DASH_BY_AN_ANIMATION,
  'paints-too-much: eight rects of a hundred percent of a box of a million, beside a dash': PERCENT_OF_A_HUGE_BOX,
  'paints-too-much: 60,000 letters of a text on a path': LETTERS_ON_A_PATH,
  'paints-too-much: a name of the DOCTYPE that stands for a thousand letters, named sixty times on a path': LETTERS_BY_A_NAME,
  'paints-too-much: 810 shapes that each read a variable which seven variables multiply': READERS_OF_A_VARIABLE,
  'copies-itself': COPIES_ITSELF,
  'picture-inside': PICTURE_IN_PICTURES,
  hidden: HIDDEN,
  encoding: ENCODED,
  'hidden: a filter that reads a property which a style sheet registers': BLURS_BY_A_PROPERTY,
  'hidden: a filter that reads another attribute': BLURS_BY_AN_ATTRIBUTE,
  'hidden: a filter that calls a function of a style sheet': BLURS_BY_A_FUNCTION,
  'hidden: a background that reads its layers from a variable': BACKGROUND_BY_A_VARIABLE,
  'hidden: a dash pattern in percent': DASH_IN_PERCENT,
  'hidden: two variables on elements inside each other, each made of the other': RING_OF_VARIABLES,
  'not-a-picture': NOT_A_PICTURE,
} as const
