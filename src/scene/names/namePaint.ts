// The italic faces of the label font, as the inline editor brings them in: the app loads only the upright ones.
import '@fontsource/barlow-semi-condensed/500-italic.css'
import '@fontsource/barlow-semi-condensed/700-italic.css'
import { beginPaint } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { systemFont } from '../nodes/labelText'
import { NAME_LINE, NAME_PAD, NAME_RIM, NAME_TIE_INK, NAME_TIE_LENGTH, NAME_TIE_WIDE, nameBlock, readHex, tiePaint } from './nameRules'
import type { NameTie } from './nameRules'

/**
 * One readable name painted on a plate: its words at the floor's size in the name's own ink, weight and slant,
 * on a soft rim of the colour they are read against. No box and no tag: the rim alone keeps the words whole
 * where they cross a connector or lie on a shape.
 */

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
  /** The first of its lines that says what its shape links to, where one does: from it on the words are lighter. */
  linkFrom?: number
}

let measurer: CanvasRenderingContext2D | null | undefined

/** The width of one line of a name at `size` px, as the browser sets it; 0 where there is no canvas to ask. */
export function measureName(text: string, size: number, bold: boolean, italic: boolean): number {
  if (measurer === undefined) measurer = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  if (!measurer) return 0
  measurer.font = systemFont(size, bold, italic)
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

/** How far the painted plate reaches past the name's block on every side: the soft part of its rim. */
export const NAME_BLEED = NAME_RIM - NAME_PAD
/** How much further it reaches on the side its hairline runs to. */
export const NAME_TIE_REACH = NAME_TIE_LENGTH - NAME_BLEED

/** How far the middle of a painted plate stands right of the middle of its name's block: half of what a hairline to the side adds. */
export function plateOffset(tie: NameTie | null | undefined): number {
  return tie === 'left' ? -NAME_TIE_REACH / 2 : tie === 'right' ? NAME_TIE_REACH / 2 : 0
}

/**
 * Paints a name on its plate, unless the very same words are on it. Answers the block it takes on the stage
 * (`nameBlock`); the plate is that and the soft part of the rim all round.
 */
export function paintName(plate: Plate, words: NameWords): { width: number; height: number } {
  const { lines, size, bold, italic, ink, rim, align, resolution } = words
  const tie = words.tie ?? null
  const linkFrom = words.linkFrom ?? lines.length
  const widths = lines.map((line) => measureName(line, size, bold, italic))
  const block = nameBlock(widths, size)
  const key = `${lines.join('\n')}|${size}|${bold}|${italic}|${ink}|${rim}|${align}|${resolution}|${block.width}|${tie ?? ''}|${linkFrom}`
  if (plate.painted === key) return block
  const sideways = tie === 'left' || tie === 'right' ? NAME_TIE_REACH : 0
  const context = beginPaint(plate, block.width + NAME_BLEED * 2 + sideways, block.height + NAME_BLEED * 2 + (tie === 'down' ? NAME_TIE_REACH : 0), resolution)
  if (!context) return block
  plate.painted = key
  /** Where the name's block begins on the plate: a hairline to the left stands before it. */
  const left = (tie === 'left' ? NAME_TIE_REACH : 0) + NAME_BLEED
  context.font = systemFont(size, bold, italic)
  context.textBaseline = 'alphabetic'
  context.textAlign = align
  context.lineJoin = 'round'
  context.lineCap = 'round'
  const x = left + (align === 'left' ? NAME_PAD : block.width / 2)
  const baseline = (index: number): number => NAME_RIM + index * size * NAME_LINE + size * 0.93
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
    const middle = NAME_BLEED + Math.floor(block.height / 2)
    if (tie === 'down') context.fillRect(left + Math.floor(block.width / 2), NAME_BLEED + block.height, NAME_TIE_WIDE, NAME_TIE_LENGTH)
    else if (tie === 'left') context.fillRect(0, middle, NAME_TIE_LENGTH, NAME_TIE_WIDE)
    else context.fillRect(left + block.width, middle, NAME_TIE_LENGTH, NAME_TIE_WIDE)
    context.globalAlpha = 1
  }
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
