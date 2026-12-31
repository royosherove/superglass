// The italic faces of the label font, as the inline editor brings them in: the app loads only the upright ones.
import '@fontsource/barlow-semi-condensed/500-italic.css'
import '@fontsource/barlow-semi-condensed/700-italic.css'
import { beginPaint } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { brandFace, brandFaceNow } from '../brandFaces'
import { isBrandType } from '../../look/brandType'
import type { BrandType, WordFont } from '../../look/brandType'
import { labelFontFamily } from '../fonts'
import { systemFont } from '../nodes/labelText'
import { strokePenName } from './nameByPen'
import { monoLineWidth, NAME_LINE, NAME_PAD, NAME_RIM, NAME_TIE_INK, NAME_TIE_LENGTH, NAME_TIE_WIDE, nameBlock, readHex, tiePaint } from './nameRules'
import type { NameTie, TabSeen } from './nameRules'

/**
 * One readable name painted on a plate: its words at the floor's size in the name's own ink, weight and slant,
 * on a soft rim of the colour they are read against. No box and no tag: the rim alone keeps the words whole
 * where they cross a connector or lie on a shape. The title of a zone that is on a tab lies on that tab, small.
 */

/** The tab under the readable title of a zone: where it lies by the block of the title, and its paint. */
export interface NameTab extends TabSeen {
  paint: string
}

/** What is painted. */
export interface NameWords {
  /** The name's lines, as the document breaks them. */
  lines: readonly string[]
  /** The size of its words, in pixels of the stage. */
  size: number
  bold: boolean
  italic: boolean
  ink: string
  /** The colour the words are read against. */
  rim: string
  /** A zone's title begins at its left edge; every other name is centred. */
  align: 'left' | 'center'
  /** Canvas pixels a pixel of the stage. */
  resolution: number
  /** The hairline that ties the name to its shape where it does not stand under it: which way it runs; null for none. */
  tie?: NameTie | null
  /** How far beyond its place the name stands: that much longer is its hairline. */
  tieOut?: number
  /** The first of its lines that says what its shape links to, where one does: from it on the words are lighter. */
  linkFrom?: number
  /** The tab that the title of a zone lies on, where the zone draws one: painted under everything else; null for none. */
  tab?: NameTab | null
  /** The name is painted in the monospace font (`nameInMono`): its lines begin at one left edge, each as wide as its letters. */
  mono?: boolean
  /** The font of a brand that the name is painted in; none in the monospace font. */
  type?: BrandType
  /** The seed text of a name that the pen writes (`penSeedOfName`), whose lines stand as the usual letters do; none for the usual letters. */
  pen?: string
}

/** The font a canvas is given for a name: the monospace face in its regular or its bold cut, never slanted, that of a brand once it has come, or the label font. */
export function nameFont(size: number, bold: boolean, italic: boolean, font?: WordFont): string {
  if (font === 'mono') return `${bold ? 700 : 400} ${size}px ${labelFontFamily('mono')}`
  return systemFont(size, bold, italic, isBrandType(font) && brandFaceNow(font) ? font : undefined)
}

let measurer: CanvasRenderingContext2D | null | undefined

/**
 * The width of one line of a name at `size` px, as the browser sets it; 0 where there is no canvas to ask. A line
 * in the monospace font is as wide as its letters by the font's one advance, and no canvas is asked.
 */
export function measureName(text: string, size: number, bold: boolean, italic: boolean, font?: WordFont): number {
  if (font === 'mono') return monoLineWidth(text, size)
  if (measurer === undefined) measurer = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measurer) return 0
  measurer.font = nameFont(size, bold, italic, font)
  return measurer.measureText(text).width
}

let fontsLoaded = false
let fontsLoading: Promise<void> | null = null

/**
 * Makes sure the four faces of the label font are there: a canvas paints a fallback font without complaint,
 * and its measured width is then wrong. Resolves either way; names are measured and painted again afterwards.
 */
export function loadNameFonts(): Promise<void> {
  if (fontsLoaded) return Promise.resolve()
  if (typeof document === 'undefined' || !document.fonts) {
    fontsLoaded = true
    return Promise.resolve()
  }
  const faces: Array<[boolean, boolean]> = [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]
  fontsLoading ??= Promise.all(faces.map(([bold, italic]) => document.fonts.load(systemFont(16, bold, italic), 'Name 0123456789'))).then(
    () => {
      fontsLoaded = true
    },
    () => {
      fontsLoaded = true
    },
  )
  return fontsLoading
}

/** Whether the page has the two cuts of the monospace font: not asked yet, being asked, there, or not declared by the page. */
let monoFaces: 'unasked' | 'asked' | 'there' | 'none' = 'unasked'
let monoLoading: Promise<void> | null = null

/** True once the page has answered that it has the face of the monospace font: a readable name is painted in it only then. */
export function pageHasMonoFace(): boolean {
  return monoFaces === 'there'
}

/**
 * Asks the page for the regular and the bold cut of the monospace font, once. A page that declares no such face
 * answers with none, and every name stays in the usual font. Resolves either way; names are made again afterwards.
 */
export function loadMonoNameFonts(): Promise<void> {
  if (monoLoading) return monoLoading
  if (typeof document === 'undefined' || !document.fonts) {
    monoFaces = 'none'
    return (monoLoading = Promise.resolve())
  }
  monoFaces = 'asked'
  monoLoading = Promise.all([false, true].map((bold) => document.fonts.load(nameFont(16, bold, false, 'mono'), 'Name 0123456789'))).then(
    (cuts) => {
      monoFaces = cuts.every((faces) => faces.length > 0) ? 'there' : 'none'
    },
    () => {
      monoFaces = 'none'
    },
  )
  return monoLoading
}

/** Asks for those cuts where a name of the drawing says the font and they are not asked yet: null where none says it, and once they are asked. */
export function monoFontsFor(names: Iterable<{ saysMono: boolean }>): Promise<void> | null {
  if (monoFaces !== 'unasked') return null
  for (const name of names) if (name.saysMono) return loadMonoNameFonts()
  return null
}

/** Asks for the font of the brand of the drawing where a name is painted in it: null once it has come, or cannot, and where none is. */
export function brandFontFor(type: BrandType | undefined, asked: BrandType | undefined): Promise<unknown> | null {
  return type && type !== asked ? brandFace(type) : null
}

/** How far the painted plate reaches past the name's block on every side: the soft part of its rim. */
export const NAME_BLEED = NAME_RIM - NAME_PAD
/** How much further it reaches on the side its hairline runs to, for a name at its place. */
export const NAME_TIE_REACH = NAME_TIE_LENGTH - NAME_BLEED

/** How far a tab reaches past the block of its name and the soft part of the rim, on each side: nothing where they hold it. */
export interface TabReach {
  left: number
  top: number
  right: number
  bottom: number
}

const NO_REACH: TabReach = { left: 0, top: 0, right: 0, bottom: 0 }

/** What a tab reaches past the painted plate of its name: the plate is made that much larger, and stands that much off its block. */
export function tabReach(tab: TabSeen | null | undefined, block: { width: number; height: number }): TabReach {
  if (!tab) return NO_REACH
  const past = (side: number): number => Math.max(0, side - NAME_BLEED)
  return { left: past(-tab.left), top: past(-tab.top), right: past(tab.right - block.width), bottom: past(tab.bottom - block.height) }
}

/** What says a tab apart from every other: two that say the same are painted the same. */
export function tabKey(tab: NameTab | null | undefined): string {
  return tab ? `${tab.left},${tab.top},${tab.right},${tab.bottom},${tab.round.join()},${tab.paint}` : ''
}

/**
 * How far the middle of a painted plate stands right of the middle of its name's block: half of what a hairline
 * to the side adds, and half of what a tab reaches further to the right than to the left.
 */
export function plateOffset(tie: NameTie | null | undefined, reach: TabReach = NO_REACH, tieOut = 0): number {
  const along = NAME_TIE_REACH + tieOut
  return (tie === 'left' ? -along / 2 : tie === 'right' ? along / 2 : 0) + (reach.right - reach.left) / 2
}

/** How far the top of a painted plate stands over the top of its name's block: the soft part of the rim, what a tab reaches over it, and a hairline that runs up. */
export function plateOver(reach: TabReach = NO_REACH, tie?: NameTie | null, tieOut = 0): number {
  return NAME_BLEED + reach.top + (tie === 'up' ? NAME_TIE_REACH + tieOut : 0)
}

/** The outline of a tab on a canvas: a corner of no radius is square. */
function tabOutline(context: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number, [northWest, northEast, southEast, southWest]: TabSeen['round']): void {
  context.beginPath()
  context.moveTo(left + northWest, top)
  context.arcTo(right, top, right, bottom, northEast)
  context.arcTo(right, bottom, left, bottom, southEast)
  context.arcTo(left, bottom, left, top, southWest)
  context.arcTo(left, top, right, top, northWest)
  context.closePath()
}

/**
 * Paints a name on its plate, unless the very same words are on it. Answers the block it takes on the stage
 * (`nameBlock`); the plate is that and the soft part of the rim all round.
 */
export function paintName(plate: Plate, words: NameWords): { width: number; height: number } {
  const { lines, size, bold, italic, ink, rim, resolution } = words
  const mono = words.mono === true
  const font = mono ? 'mono' : words.type
  // Words in the monospace font are set from the left, so that their columns line up, as the shape's own name sets them.
  const align = mono ? 'left' : words.align
  const tie = words.tie ?? null
  const tieOut = tie ? (words.tieOut ?? 0) : 0
  const [tieReach, tieLength] = [NAME_TIE_REACH + tieOut, NAME_TIE_LENGTH + tieOut]
  const tab = words.tab ?? null
  const linkFrom = words.linkFrom ?? lines.length
  const widths = lines.map((line) => measureName(line, size, bold, italic, font))
  const block = nameBlock(widths, size)
  const key = `${lines.join('\n')}|${size}|${bold}|${italic}|${ink}|${rim}|${align}|${resolution}|${block.width}|${tie ?? ''}${tieOut || ''}|${linkFrom}|${tabKey(tab)}${mono ? '|mono' : ''}${words.type && brandFaceNow(words.type) ? `|${words.type.id}` : ''}${words.pen === undefined ? '' : `|pen ${words.pen}`}`
  if (plate.painted === key) return block
  const sideways = tie === 'left' || tie === 'right' ? tieReach : 0
  const reach = tabReach(tab, block)
  const context = beginPaint(
    plate,
    block.width + NAME_BLEED * 2 + sideways + reach.left + reach.right,
    block.height + NAME_BLEED * 2 + (tie === 'down' || tie === 'up' ? tieReach : 0) + reach.top + reach.bottom,
    resolution,
  )
  if (!context) return block
  plate.painted = key
  /** Where the name's block begins on the plate: a hairline to the left and what a tab reaches to the left stand before it, what a tab reaches up over it. */
  const left = reach.left + (tie === 'left' ? tieReach : 0) + NAME_BLEED
  const top = plateOver(reach, tie, tieOut)
  // The tab first, under the words and their rim: whole in its paint, so that it is seen as that colour.
  if (tab) {
    context.fillStyle = tab.paint
    tabOutline(context, left + tab.left, top + tab.top, left + tab.right, top + tab.bottom, tab.round)
    context.fill()
  }
  context.font = nameFont(size, bold, italic, font)
  context.textBaseline = 'alphabetic'
  context.textAlign = align
  context.lineJoin = 'round'
  context.lineCap = 'round'
  const x = left + (align === 'left' ? NAME_PAD : block.width / 2)
  const baseline = (index: number): number => top + NAME_PAD + index * size * NAME_LINE + size * 0.93
  // The hairline first, under the rim: 1 px that is SEEN as the name's ink at seven tenths,
  // from the block's edge across the air to its shape and a little into it. A plate shows a see-through
  // texel of a light colour darker than it is painted (plate.ts), so the line is painted in the colour and at
  // the alpha that come out as that ink at that strength over the colour the name is read against (`tiePaint`).
  if (tie) {
    const inkAs = readHex(ink)
    const against = readHex(rim)
    const paint = inkAs && against ? tiePaint(inkAs, against) : null
    const part = (value: number): number => Math.round(value * 255)
    context.globalAlpha = paint ? paint.alpha : NAME_TIE_INK
    context.fillStyle = paint ? `rgb(${part(paint.color[0])}, ${part(paint.color[1])}, ${part(paint.color[2])})` : ink
    const middle = top + Math.floor(block.height / 2)
    if (tie === 'down') context.fillRect(left + Math.floor(block.width / 2), top + block.height, NAME_TIE_WIDE, tieLength)
    else if (tie === 'up') context.fillRect(left + Math.floor(block.width / 2), top - tieLength, NAME_TIE_WIDE, tieLength)
    else if (tie === 'left') context.fillRect(left - NAME_BLEED - tieReach, middle, tieLength, NAME_TIE_WIDE)
    else context.fillRect(left + block.width, middle, tieLength, NAME_TIE_WIDE)
    context.globalAlpha = 1
  }
  if (words.pen !== undefined && strokePenName(context, { seed: words.pen, lines, widths, size, bold, italic, ink, rim, leftOf: (width) => (align === 'left' ? x : x - width / 2), baseline })) return block
  // The rim: every line's words drawn wide in the colour behind them, soft at its edge; then the words.
  context.strokeStyle = rim
  context.shadowColor = rim
  context.shadowBlur = 1.5
  context.lineWidth = NAME_RIM * 2 - 1.5
  lines.forEach((line, index) => context.strokeText(line, x, baseline(index)))
  context.shadowBlur = 0
  context.shadowColor = 'transparent'
  context.fillStyle = ink
  lines.forEach((line, index) => {
    // What is said of a link is a second line, not more of the name: as light as the hairline, over its own rim.
    context.globalAlpha = index < linkFrom ? 1 : NAME_TIE_INK
    context.fillText(line, x, baseline(index))
  })
  context.globalAlpha = 1
  return block
}
