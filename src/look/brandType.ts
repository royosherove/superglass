import type { FontCut } from '../files/fontCut'
import type { DocSettings, NodeStyle, ShapeFont } from '../model/types'
import type { BrandFont } from './brand'

/**
 * The font of the brand that a drawing wears, for whoever sets the words of its shapes and of its connectors: how
 * wide each letter is, and what the font is called on a page. A drawing whose brand has a font file keeps the widths
 * (../files/fontCut.ts), so words are measured and broken in the same places on every computer, with the file or
 * without it.
 *
 * WHICH WORDS: those of a shape or a connector whose style says no font. One that says the monospace font keeps it.
 *
 * A LETTER WITH NO KEPT WIDTH is drawn in the usual font, also where the file has it: a computer that lacks the file
 * would else measure it otherwise.
 */

export interface BrandType {
  /** What the font is called on a page, by the whole hashes of its files: two drawings with two fonts never meet. */
  readonly id: string
  /** What a file calls it that carries this font and no other. */
  readonly short: string
  /** What the brand calls it. */
  readonly name: string
  /** The hash of the file of each cut. Without a bold one, bold words are drawn in the regular. */
  readonly regular: string
  readonly bold: string
  /** How wide a letter is, as a share of the size of the text. Nothing for a letter that the usual font draws. */
  advance(code: number, bold: boolean): number | undefined
}

/** What the words of a shape or a connector are set in. Absent: the usual font, or the brand's where the drawing has one. */
export type WordFont = ShapeFont | BrandType

/** The style of a shape as its words are drawn: with the font of the brand in it, where it says none (`inBrandType`). */
export type WordStyle = Omit<NodeStyle, 'font'> & { font?: WordFont }

export const isBrandType = (font: WordFont | undefined): font is BrandType => typeof font === 'object'

/** What whoever makes a 3D model of a drawing says of it. `name`: the name of the font, in quotation marks. */
export const modelWordsSay = (name: string): string => `The words of a 3D model are in the usual font, not in the font ${name} of the brand.`

/** What whoever makes a file with drawn words says of the font in it. `name`: the name of the font, in quotation marks. */
export const fontInFileSays = (name: string): string => `The file holds the letters of the font ${name} that it uses.`
/** And where the file has not the font. */
export const fontNotInFileSays = (name: string): string => `The font ${name} of the brand is not here, or may not be put into files: the words of the file are in the usual font.`

const widthsOf = ({ widths }: FontCut): Map<number, number> => new Map(widths.flatMap(([first, run]) => run.map((width, n): [number, number] => [first + n, width / 1000])))

function typeOf({ name, cuts }: BrandFont): BrandType | undefined {
  const regular = cuts?.regular
  if (!regular) return undefined
  const bold = cuts.bold ?? regular
  const widths = widthsOf(regular)
  const boldWidths = bold === regular ? widths : widthsOf(bold)
  return {
    id: `brand-${regular.hash}${bold === regular ? '' : `-${bold.hash}`}`,
    short: `brand-${regular.hash.slice(0, 16)}`,
    name,
    regular: regular.hash,
    bold: bold.hash,
    // A letter that one cut lacks is a letter that the font lacks: a word looks the same as it turns bold.
    advance: (code, isBold) => (widths.has(code) && boldWidths.has(code) ? (isBold ? boldWidths : widths).get(code) : undefined),
  }
}

const known = new WeakMap<BrandFont, BrandType | { none: true }>()
/** The last fonts by what a drawing says of them: a drawing that comes anew from its file or from the server is set in the very same one. */
const bySaying = new Map<string, BrandType>()
const MOST_KEPT = 16

/** One font for all drawings that say the same of it: whoever compares two of them compares what they are. */
function sameOne(font: BrandFont): BrandType | undefined {
  const says = JSON.stringify([font.name, font.cuts])
  const type = bySaying.get(says) ?? typeOf(font)
  if (!type) return undefined
  if (bySaying.size >= MOST_KEPT) bySaying.clear()
  bySaying.set(says, type)
  return type
}

/** The font that the words of a drawing are set in; nothing where its brand has none that was measured. */
export function brandTypeOf(settings: Pick<DocSettings, 'brand'>): BrandType | undefined {
  const font = settings.brand?.font
  if (!font) return undefined
  let found = known.get(font)
  if (!found) known.set(font, (found = sameOne(font) ?? { none: true }))
  return 'none' in found ? undefined : found
}

/** The style of a shape or a connector with the font of the brand in it, where it says none. The same style again for the same two. */
export function inBrandType<S extends { font?: ShapeFont }>(style: S, type: BrandType | undefined): Omit<S, 'font'> & { font?: WordFont } {
  if (!type || style.font !== undefined) return style
  const before = worn.get(style)
  if (before?.font === type) return before as Omit<S, 'font'> & { font?: WordFont }
  const next = { ...style, font: type }
  worn.set(style, next)
  return next
}
const worn = new WeakMap<object, { font: BrandType }>()

/** What two fonts are told apart by, in a key. */
export const fontKey = (font: WordFont | undefined): string => (isBrandType(font) ? font.id : (font ?? ''))

/* WHOSE WORDS ARE MEASURED. The room of a name is asked of its shape alone, in many places, and a shape does not say its drawing. */

let inHand: { type: BrandType | undefined } | null = null
let onThePage: () => BrandType | undefined = () => undefined

/** The font in which words that say none are measured now: that of the drawing in hand, else that of the drawing on the page. */
export const typeInHand = (): BrandType | undefined => (inHand ? inHand.type : onThePage())

/** A drawing in no brand, for `measuredAs`: words are then measured in the usual font. */
export const IN_NO_BRAND: { settings: Pick<DocSettings, 'brand'> } = { settings: {} }

/** Runs what measures the words of a drawing, in the font of that drawing. It is over when `run` answers: nothing may wait in it. */
export function measuredAs<T>(doc: { settings: Pick<DocSettings, 'brand'> }, run: () => T): T {
  const before = inHand
  inHand = { type: brandTypeOf(doc.settings) }
  try {
    return run()
  } finally {
    inHand = before
  }
}

/** The font in which a line of the words of a shape is measured by its letters: nothing where its style says a font. */
export const typeFor = (style: { font?: ShapeFont }): BrandType | undefined => (style.font === undefined ? typeInHand() : undefined)

/** What is kept of a shape for as long as it stands and is measured in one font: a map for each font. */
export function keptByType<K extends WeakKey, V>(): () => WeakMap<K, V> {
  const usual = new WeakMap<K, V>()
  const inBrand = new WeakMap<BrandType, WeakMap<K, V>>()
  return () => {
    const type = typeInHand()
    if (!type) return usual
    let kept = inBrand.get(type)
    if (!kept) inBrand.set(type, (kept = new WeakMap()))
    return kept
  }
}

/** Told once by a page which font its open drawing is set in. */
export function pageMeasuresIn(ask: () => BrandType | undefined): void {
  onThePage = ask
}
