import { serializeArtwork } from '../art/parse'
import type { ArtElement } from '../art/parse'
import { INK_DARK, parseHex, toHex } from '../model/colors'
import { PALETTE } from '../model/defaults'
import type { Color } from '../model/types'
import { Fields, show } from './fields'
import type { Fail } from './fields'
import { LEGEND_SAMPLE } from './lineLegendRows'

/**
 * The rows of a legend that say what the colours of a drawing mean: a fill, and the words of whoever sent it.
 * The words are drawn as text and joined into no picture; a picture holds numbers of this file and a colour in
 * six digits.
 */

/** The most colours of a legend, and the most letters that the words of one may have. */
export const LEGEND_COLOURS_MOST = 12
export const LEGEND_WORDS_MOST = 80

/** A colour, in six small digits, and what it means. */
export interface ColourMeaning {
  colour: Color
  words: string
}

const LIKE = '{ "colours": { "#2f7d5b": "We bake it", "smoke": "We buy it" } }'

/**
 * The colours of an operation with their words, in the order sent; null where the operation names none. A colour
 * is read as any fill of a shape is: by its name, or as # and hex digits.
 */
export function readColourMeanings(f: Fields, fail: Fail): ColourMeaning[] | null {
  const sent = f.object('colours')
  if (!sent) return null
  const written = Object.keys(sent.source())
  if (written.length === 0) return fail(`"colours" names no colour. Give each colour its words, like ${LIKE}, or leave "colours" out for a legend of the connectors alone.`)
  if (written.length > LEGEND_COLOURS_MOST) return fail(`"colours" names ${written.length} colours, and a legend lists ${LEGEND_COLOURS_MOST} at the most. Leave out those that need no words.`)
  const byColour = new Map<Color, string>()
  return written.map((key) => {
    // The key is the colour: it is handed to the reader of colours as the value of a field of its own name.
    const colour = toHex(parseHex(new Fields({ [key]: key }, fail, 'colours.').color(key, { names: PALETTE }) as Color))
    const before = byColour.get(colour)
    if (before !== undefined) return fail(`"colours" names one colour twice, as ${show(before)} and as ${show(key)}. Give it one line of words.`)
    byColour.set(colour, key)
    return { colour, words: legendWordsSent(sent, key, 'what the colour means, in a few words', fail) }
  })
}

/** The words of a row as they were sent: one line, within the bound. */
export function legendWordsSent(f: Fields, key: string, what: string, fail: Fail): string {
  const words = f.requiredText(key, what, { max: LEGEND_WORDS_MOST, kept: 'label' }).trim()
  if (/[\n\u2028\u2029]/.test(words)) return fail(`${show(f.path(key))} is one line of a legend: write its words without a line break.`)
  return words
}

/** Where the patch of colour lies in a sample: as far from its sides as the line of a connector's sample. */
const PATCH = { x: 6, y: 1, width: LEGEND_SAMPLE.width - 12, height: LEGEND_SAMPLE.depth - 2, rx: 3 } as const
/** How tall a patch stands in 3D: flat on the legend, so that it hides no row behind it. */
const PATCH_HEIGHT = 2
/** The hair round the patch, in the ink of the canvas: a white patch is seen on a white ground, a black one on a black. */
const EDGE = { width: 1, opacity: 0.45 } as const

/** The line round a patch where the look of the drawing draws the shapes of the colour with a line of their own. */
const LINED = { width: 1.5, opacity: 1 } as const

/**
 * The sample of a colour: a patch of it in the artwork format, as large as the sample of a connector. The patch is
 * the body of the picture, so it wears the fill of its shape, and the picture keeps the colour that was sent.
 * `line` is the line that the look of the drawing draws round the shapes of the colour.
 */
export function colourSample(colour: Color, line?: Color): string {
  const geometry = Object.fromEntries(Object.entries(PATCH).map(([name, value]) => [name, String(value)]))
  const patch: ArtElement = { tag: 'rect', geometry, fill: colour, stroke: null, strokeWidth: 0, lineCap: 'butt', lineJoin: 'round', fillRule: 'nonzero', opacity: 1, role: 'body', raise: null }
  const round = line === undefined ? EDGE : LINED
  const edge: ArtElement = { ...patch, fill: null, stroke: line ?? INK_DARK, strokeWidth: round.width, opacity: round.opacity, role: 'detail', ...(line === undefined ? { line: 'canvas' as const } : {}) }
  return serializeArtwork({ ...LEGEND_SAMPLE, elements: [patch, edge], bodyFill: colour, height: PATCH_HEIGHT, label: 'below' })
}

/** The line of a row for a reader who sees no sample: the words, the colour, and how many shapes wear it. */
export function colourSaid({ colour, words }: ColourMeaning, worn: number): string {
  const by = worn === 0 ? 'which no shape wears' : `worn by ${worn.toLocaleString('en-US')} ${worn === 1 ? 'shape' : 'shapes'}`
  return `${show(words)}, ${colour}, ${by}`
}
