import { isHexColor, parseHex, toHex } from './colors'
import { PALETTE } from './defaults'
import type { Color } from './types'

/**
 * The one table of how a Sankey looks: its styles and its colour themes by the word that a file says, and the
 * numbers of the picture and of the run. A file reads a number of the look here and writes none of its own;
 * a number that a picture shows to be wrong is changed here.
 *
 * A word comes from a file, so it is looked up in a Map and never as a key of an object.
 */

/** What a bar, the words beside it and a band need against the canvas (a bar is slim: it is read as a line is). */
export const SANKEY_READS = { bar: 3, words: 4.5, wash: 1.3 } as const

/** A colour that does not read goes toward the ink of its canvas in this many even steps, and stops at the first that reads. */
export const SANKEY_PUSH = { steps: 16 } as const

export type SankeyStyleWord = 'ribbons' | 'paper' | 'outline' | 'labelled'
export type SankeyThemeWord = 'drawing' | 'pastel' | 'meaning' | 'one'

export interface SankeyStyle {
  /** Whether this build draws it; a style that is not built yet is drawn as Ribbons. */
  built: boolean
  /** How thick a bar is along the flow. */
  barThickness: number
  /** How much of a band is seen over what is under it: 1 hides it. */
  bandStrength: number
  /** The line along a band: none, a hairline that is darker than the band, or two lines in the ink. */
  edge: 'none' | 'hairline' | 'ink'
  /** The course of a band: one S, or level, slant, level. */
  course: 'curve' | 'slant'
  /** Where a band takes its colour from: both ends blended, the end through which less flows, the ink, the bar it reaches. */
  bandFrom: 'ends' | 'lesser' | 'ink' | 'target'
  /** The words by a bar: its name and amount, its name alone, or name and amount on a plate. */
  words: 'nameAmount' | 'name' | 'plate'
  /** Where the words of a bar lie: on the side of its column, or just past the end of the bar that no band comes to. */
  wordsAt: 'column' | 'openEnd'
}

const RIBBONS: SankeyStyle = { built: true, barThickness: 16, bandStrength: 0.5, edge: 'none', course: 'curve', bandFrom: 'ends', words: 'nameAmount', wordsAt: 'column' }

export const SANKEY_STYLES: ReadonlyMap<SankeyStyleWord, SankeyStyle> = new Map<SankeyStyleWord, SankeyStyle>([
  ['ribbons', RIBBONS],
  ['paper', { built: true, barThickness: 6, bandStrength: 1, edge: 'hairline', course: 'slant', bandFrom: 'lesser', words: 'nameAmount', wordsAt: 'openEnd' }],
  ['outline', { built: false, barThickness: 16, bandStrength: 0.15, edge: 'ink', course: 'curve', bandFrom: 'ink', words: 'name', wordsAt: 'column' }],
  ['labelled', { built: false, barThickness: 24, bandStrength: 0.45, edge: 'none', course: 'curve', bandFrom: 'target', words: 'plate', wordsAt: 'column' }],
])

export interface SankeyTheme {
  /** Whether a person can choose it in this build; a theme that is not built yet has no row and no command. */
  built: boolean
  /** Whether the hue of a bar is thinned into the canvas as it is drawn; nothing is written for it. */
  pale: boolean
  /** How much of the hue is left where it is thinned. */
  hueLeft?: number
  /**
   * The swatches of a theme that brings its own, by what each is for: the first is written into every bar
   * when the theme is chosen. A theme without them wears the hues that are dealt to new bars.
   */
  deals?: Readonly<Record<string, string>>
}

export const SANKEY_THEMES: ReadonlyMap<SankeyThemeWord, SankeyTheme> = new Map<SankeyThemeWord, SankeyTheme>([
  ['drawing', { built: true, pale: false }],
  // Not offered yet: a bar is drawn in its full fill, so only the bands would be pale.
  ['pastel', { built: false, pale: true, hueLeft: 0.5 }],
  ['meaning', { built: true, pale: false, deals: { neutral: 'slate', good: 'green', bad: 'red' } }],
  ['one', { built: true, pale: false, deals: { all: 'teal' } }],
])

/**
 * On a dark canvas a band that wears a hue is drawn at least this strong: weaker, more than half of what is
 * seen is the dark canvas, and orange is seen as brown.
 */
export const SANKEY_ON_DARK = { strength: 0.7 } as const

/** How far the edge of a bar or a band stands from its fill toward the ink before it is made to read. */
export const SANKEY_EDGE_TOWARD_INK = 0.35

/** The numbers of the picture that no style changes. */
export const SANKEY_PICTURE = {
  /** How high a bar stands. */
  barHeight: 28,
  /** No bar is shorter than this across the flow, so that a bar through which nothing flows is still seen. */
  leastBar: 2,
  /** How high the first column of a Sankey stands above its last at the most, however many columns step down. */
  staircaseMost: 200,
  /** A band has one piece of mesh for so many units of its length, between the two bounds. */
  mesh: { every: 8, least: 16, most: 48 },
  /** How far a band lies above the base of its bar. */
  bandAbove: 3,
  /** Each level stretch of a band that runs level, slant, level, as a share of its run: the least, a wide band on a steep slant has more. */
  levelShare: 0.25,
  /** How thick the hairline along each long side of a band is, in a style that has one. */
  hairline: 1,
  /** A band thinner than this is a line of this thickness in the ink. */
  thinBand: 1,
  /**
   * While a bar or a band is pointed at: how strongly a band that is not up or down the flow from it is drawn,
   * as a share of its strength, and how many seconds the change takes.
   */
  fade: { rest: 0.2, seconds: 0.15 },
  /** How far the words stand from their bar. */
  wordsAway: 6,
  /**
   * The words beside a bar: how high a letter is, a line as a share of that, from how many letter heights of
   * bar on the name stands over the amount, how long a name may be before it is cut, and how far the plate
   * under the words that lie over bands reaches past them.
   */
  words: { size: 14, line: 1.2, twoLinesFrom: 2.4, cutAt: 200, platePad: 3 },
  /** How thick the dashed outline of a picked band is. */
  pickedOutline: 2,
} as const

/** A Sankey as it is made: its frame by its columns and by the bars of its fullest column, and its look. */
export const SANKEY_NEW = {
  along: { each: 220, least: 440, most: 1600 },
  across: { each: 56, least: 240, most: 900 },
  style: 'ribbons',
  theme: 'drawing',
  fall: 70,
} as const satisfies { style: SankeyStyleWord; theme: SankeyThemeWord; [key: string]: unknown }

/** The run of a Sankey: one speed and one dot size for all its bands. */
export const SANKEY_RUN = {
  /** Units a second, on every band. */
  speed: 120,
  dotRadius: 3,
  /** The weight of the band of the largest amount; the others have their share of it. */
  weight: 1000,
  /** The most that a weight may be. */
  weightMost: 1_000_000,
  /** The most dots a second that one bar sends. */
  dotsASecond: 100,
  /** The share of the cap of a drawing that the dots alive stay under. */
  shareOfCap: 0.75,
  /** The seconds in which every band sends its whole amount once. */
  roundSeconds: 20,
} as const

/** Whether a word is one of the styles, built or not. */
export function isSankeyStyle(word: unknown): word is SankeyStyleWord {
  return typeof word === 'string' && SANKEY_STYLES.has(word as SankeyStyleWord)
}

/** Whether a word is one of the colour themes. */
export function isSankeyTheme(word: unknown): word is SankeyThemeWord {
  return typeof word === 'string' && SANKEY_THEMES.has(word as SankeyThemeWord)
}

/** The style that is drawn for the word of a file: Ribbons for a word that is not known, not built yet or left out. */
export function sankeyStyleDrawn(word: unknown): SankeyStyleWord {
  return isSankeyStyle(word) && SANKEY_STYLES.get(word)?.built ? word : 'ribbons'
}

/** The knobs of the style that is drawn for the word of a file. */
export function sankeyStyleOf(word: unknown): SankeyStyle {
  return SANKEY_STYLES.get(sankeyStyleDrawn(word)) ?? RIBBONS
}

/** The colour theme that is drawn for the word of a file: the drawing colours for a word that is not known or left out. */
export function sankeyThemeDrawn(word: unknown): SankeyThemeWord {
  return isSankeyTheme(word) ? word : 'drawing'
}

/** The swatches that are never dealt to a bar: they are the greys of the palette. */
const NO_HUE = new Set(['white', 'smoke', 'slate', 'ink'])

/** The hues that are dealt to new bars, in the order of the palette. */
export const SANKEY_HUES: readonly Color[] = PALETTE.filter((one) => !NO_HUE.has(one.id)).map((one) => one.color)

/**
 * The fill of the next bar of a Sankey whose bars wear `worn`: the first hue that no bar wears, and where
 * every hue is worn the first that the fewest wear. It looks only at what is worn now, so a bar that is
 * taken away changes no other bar, and its hue is the next to be dealt.
 */
export function nextHue(worn: Iterable<string>): Color {
  const bars = new Map<Color, number>(SANKEY_HUES.map((hue) => [hue, 0]))
  for (const fill of worn) {
    const hue = isHexColor(fill) ? toHex(parseHex(fill)) : undefined
    const count = hue === undefined ? undefined : bars.get(hue)
    if (hue !== undefined && count !== undefined) bars.set(hue, count + 1)
  }
  let next = SANKEY_HUES[0]
  for (const hue of SANKEY_HUES) if ((bars.get(hue) ?? 0) < (bars.get(next) ?? 0)) next = hue
  return next
}
