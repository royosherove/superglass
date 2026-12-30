import { BACKGROUNDS } from '../model/defaults'
import { CANVAS_RUN_WORDS, FILL_DIRECTIONS, FILL_RUN_WORDS } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import { listWords } from '../model/listWords'
import { canvasWaitsUnder } from './canvasLook'
import { madeAutomatic } from './palette'
import type { Look, LookAsked, LookCount } from './palette'

/** What an operation answers of the monospace font, of the way an icon is drawn, of a gradient and of the look of a whole drawing. Each sentence is ONE line of a batch, and counts its shapes. */

/** The id of the shape theme that suits a dark canvas: what a look names for the shapes that it leaves to their theme. */
export const SUITS_A_DARK_CANVAS = 'slate'

const noun = (shapes: number): string => (shapes === 1 ? 'shape' : 'shapes')

/** What the sentences of a font and a band of a Sankey begin with: a band is drawn as no line and bears no label. */
const FONT_IS_FOR_A_LABEL = '"font" is for the label of a connector, and a band of a Sankey bears no label'

/** What refuses an operation that says a font of one connector that is a band of a Sankey: the same for every such operation, with nothing of what was sent. */
export const FONT_NOT_ON_A_BAND = `${FONT_IS_FOR_A_LABEL}: nothing was changed. A connector that says no "value" takes "font".`

/** For the bands of a Sankey among the connectors that a rule gave a font, or took one from. */
export function fontNotOnBandsSays(bands: number): string {
  return `${FONT_IS_FOR_A_LABEL}: the font of ${bands} ${bands === 1 ? 'band' : 'bands'} was left as it was.`
}

/** For the bands of a Sankey that bore a font, among the connectors whose font an operation took back. */
export function fontOffBandsSays(bands: number): string {
  return `${FONT_IS_FOR_A_LABEL}: the font was taken off ${bands} ${bands === 1 ? 'band' : 'bands'} that bore one.`
}

/** What an operation that makes a connector with a font a band says after what it says of the band. */
export const FONT_WENT_WITH_THE_BAND = 'The font of its label was taken off: a band bears no label.'

/** What both sentences of a way to draw an icon begin with: the shapes that are not drawn as an icon, counted. */
const iconModeNotSetOn = (shapes: number): string =>
  `"iconMode" is for a shape that is drawn as an icon (a tile of the shape theme, a maker's picture, a picture of its own): it was not set on ${shapes} other ${noun(shapes)}`

/** For shapes that are not drawn as an icon and were given a way to draw one. */
export function iconModeNotSetSays(shapes: number): string {
  return `${iconModeNotSetOn(shapes)}.`
}

/** For such shapes that had a way before (a file's own, or one from when they were icons): it went with the one they were given. */
export function iconModeTakenOffSays(shapes: number): string {
  return `${iconModeNotSetOn(shapes)}, and the icon mode ${shapes === 1 ? 'that shape' : 'those shapes'} had was taken off.`
}

/**
 * For words in the font that are wider than their shape: the first such shape as the operation names it, with
 * the width that holds its words, and the rest counted.
 */
export function fontWrapsSays(first: string, width: number, shapes: number): string {
  const rest = shapes === 1 ? '' : ` So are the words of ${shapes - 1} more ${noun(shapes - 1)}.`
  return `The monospace words of ${first} are wider than the shape, so a line wraps and its columns no longer line up: a width of ${width} holds them ("size": { "width": ${width} }).${rest}`
}

/** The shapes that a look leaves to a shape theme while another theme would suit the look; none where the theme of the drawing suits already. */
export const leftToTheme = (count: LookCount, shapeTheme: string): number => (shapeTheme === SUITS_A_DARK_CANVAS ? 0 : count.themeDrawn)

type Figure = [count: number, one: string, many?: string]

const counted = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/**
 * For new shapes that came in the look of their drawing. `stands`: the drawing is in that look when the batch
 * ends, so the way back is true and is said.
 */
export function cameInLookSays(look: Look, shapes: number, stands: boolean): string {
  const back = shapes === 1 ? 'it back as it was made' : 'them back as they were made'
  return `${counted(shapes, 'new shape')} came in the ${look} look.${stands ? ` "palette": "none" gives ${back}.` : ''}`
}

/** The figures that are not nought, each with its noun. */
const figured = (figures: Figure[]): string[] => figures.filter(([figure]) => figure > 0).map(([figure, one, many]) => counted(figure, one, many))

/** What `none` brings back, as every page says it after the word `none` (./pagesSay.test.ts). */
export const NONE_BRINGS_BACK = 'brings back every colour that the look turned and nobody changed since'

/** What `none` answers: what came back, each with its figure. */
function lookOffSays(count: LookCount, canvas: boolean): string {
  const back = [
    ...(canvas ? ['the canvas'] : []),
    ...figured([
      [count.fills, 'fill'],
      [count.lines, 'line'],
      [count.inks, 'connector colour'],
      [count.words, 'text colour'],
      [count.washes, 'zone wash', 'zone washes'],
    ]),
  ]
  return back.length === 0 ? 'The drawing is in no look already: nothing came back.' : `The drawing is in no look now: ${listWords(back)} came back.`
}

/**
 * What setSettings answers of a look, in figures and fixed words alone: what turned (or with `none` came back),
 * the colours of a person's own that became automatic, the shapes left to a shape theme with the theme that
 * suits a dark canvas, and the shapes in a fill of their own.
 * @param canvas true where the canvas colour turned
 * @param toTheme `leftToTheme` of the count
 */
export function lookLaidSays(look: LookAsked, count: LookCount, canvas: boolean, toTheme: number): string {
  if (look === 'none') return lookOffSays(count, canvas)
  const parts = [
    ...(canvas ? ['the canvas'] : []),
    ...figured([
      [count.fills, 'fill'],
      [count.lines, 'line'],
      [count.inks, 'connector colour'],
      [count.words, 'text colour'],
      [count.washes, 'zone wash', 'zone washes'],
    ]),
  ]
  const turned = parts.length === 0 ? `The drawing is in the ${look} look already: nothing turned.` : `The drawing is in the ${look} look: ${listWords(parts)} turned.`
  const gone = madeAutomatic(count)
  const which = listWords(figured([[count.ownLines, 'line'], [count.ownInks, 'connector colour'], [count.words, 'text colour']]))
  const automatic = gone > 0 ? ` ${counted(gone, 'colour')} of your own became automatic (${which}).` : ''
  const drawn = toTheme === 1 ? '1 shape is drawn by its shape theme and keeps' : `${toTheme} shapes are drawn by their shape theme and keep`
  const theme = toTheme > 0 ? ` ${drawn} its colours: the shape theme "${SUITS_A_DARK_CANVAS}" suits a dark canvas (setSettings "shapeTheme": "${SUITS_A_DARK_CANVAS}").` : ''
  const own = count.own > 0 ? ` ${count.own === 1 ? '1 shape keeps' : `${count.own} shapes keep`} a fill that is no stock colour.` : ''
  return `${turned}${automatic}${theme}${own}`
}

/** The three words of a gradient under the names of its seat: a shape or the canvas (../model/fillRun.ts). */
type GradientWords = typeof FILL_RUN_WORDS | typeof CANVAS_RUN_WORDS

/** What every text for an agent says of the one colour of a seat that has a gradient. */
const middleIsWritten = (colour: string): string => `the ${colour} of a gradient is the middle of its two colours and is written by the app`

/** What every text for an agent says of the fill of a shape that has a gradient. */
export const FILL_OF_A_GRADIENT = middleIsWritten('fill')

/** What every text for an agent says of the canvas colour of a drawing whose canvas has a gradient. */
export const CANVAS_OF_A_GRADIENT = middleIsWritten('canvas colour')

/** For shapes on which a gradient was laid: the fill that the app wrote on the first of them, and their count. */
export function gradientLaidSays(fill: string, shapes: number): string {
  return shapes === 1
    ? `A gradient was laid on 1 shape: its "fill" is now the middle of the two colours, ${fill}, written by the app.`
    : `A gradient was laid on ${shapes} shapes: the "fill" of each is now the middle of its two colours, written by the app (${fill} on the first).`
}

/** For shapes that had a gradient and were given a fill alone. */
export function gradientWentSays(shapes: number): string {
  return `"fill" made ${counted(shapes, 'shape')} one colour: the gradient that ${shapes === 1 ? 'it' : 'they'} had was taken off.`
}

/** For shapes that were given a gradient and draw none. */
export function gradientNotDrawnSays(shapes: number): string {
  return `${counted(shapes, 'shape')} ${shapes === 1 ? 'is' : 'are'} of a kind that draws no gradient: "fillFrom", "fillTo" and "fillDirection" were not set, and the "fill" is the middle of the two colours.`
}

/** The two ends of a gradient as an operation names them: "style.fillFrom", "set.style.fillTo". */
export interface EndsNamed {
  from: string
  to: string
}

/** Refuses a fill beside a word of a gradient; `fill` as the operation names it. */
export function fillBesideGradientSays(fill: string): string {
  return besideGradient(fill, FILL_RUN_WORDS, FILL_OF_A_GRADIENT)
}

/** The end of what is said of a colour that a gradient takes the place of. */
const leftOut = (colour: string): string => `Leave "${colour}" out.`

/** The form of a gradient as it is sent, for whoever asked for one in the field of the one colour; `colour` as the operation names it. */
const gradientForm = (colour: string, words: GradientWords): string => `A gradient: "${words.from}": "#12355b", "${words.to}": "#f4a261". ${leftOut(colour)}`

/** Said where the fill of a shape was asked to be a gradient; `fill` as the operation names it. */
export const gradientOfShapeForm = (fill: string): string => gradientForm(fill, FILL_RUN_WORDS)

/** Refuses the one colour of a seat beside a word of its gradient; `is` says who writes that colour. */
const besideGradient = (colour: string, words: GradientWords, is: string): string => `"${colour}" is not sent beside "${words.from}", "${words.to}" or "${words.direction}": ${is}. ${leftOut(colour)}`

/** Refuses null at the start or at the direction of a gradient; `to` names the end that takes null. */
const takesNoNull = (word: string, to: string, words: GradientWords): string => `"${word}" takes no null: "${to}": null takes the gradient off, and "${words.from}" and "${words.direction}" go with it.`

/** Refuses a start or a direction beside the null that takes a gradient off. */
const offAlone = (to: string, words: GradientWords): string => `"${to}": null takes the gradient off: leave "${words.from}" and "${words.direction}" out with it.`

/** Refuses null at the start or at the direction of a gradient; `word` as the operation names it. */
export function gradientTakesNoNullSays(word: string, ends: EndsNamed): string {
  return takesNoNull(word, ends.to, FILL_RUN_WORDS)
}

/** Refuses a start or a direction beside the null that takes a gradient off. */
export function gradientOffAloneSays(ends: EndsNamed): string {
  return offAlone(ends.to, FILL_RUN_WORDS)
}

/** Refuses a start or a direction alone on a shape that shows no gradient; `shape` as the operation names it. */
export function noGradientToChangeSays(shape: string, ends: EndsNamed): string {
  return `${shape} shows no gradient to change: send "${ends.to}" to lay one (with "${ends.from}", or it starts at the colour that the shape has).`
}

/** The field of `setSettings` that holds the canvas colour. */
const CANVAS_COLOUR_FIELD = 'background'

/** The way of an agent to a gradient on a canvas that a look colours: the drawing as drawn, by an operation of its own. */
const AS_DRAWN_BEFORE = 'an operation before this one: setSettings "palette": "none", in the same batch or an earlier one'

const quoted = (words: readonly string[]): string => words.map((word) => `"${word}"`).join(', ')

/**
 * What `setSettings` answers and refuses of a gradient of the canvas. Every refusal is a whole fixed sentence:
 * it names the fields of the operation and the words that they take, and nothing of what was sent.
 */
export const canvasGradientSays = {
  /** Both colours were laid: the canvas colour that the app wrote, as six digits. */
  laid: (middle: string): string => `A gradient was laid on the canvas: its "${CANVAS_COLOUR_FIELD}" is now the middle of the two colours, ${middle}, written by the app.`,
  /** A direction alone turned the gradient that the canvas shows. */
  turned: (direction: FillDirection): string => `The gradient of the canvas now runs ${direction}ward.`,
  takenOff: 'The gradient was taken off the canvas.',
  noneStood: 'The canvas has no gradient: nothing was written.',
  /** The look of the same operation coloured the canvas that it gave a gradient: the words of the command of a person, as a sentence of an answer. */
  underLook: (look: Look): string => `${canvasWaitsUnder(look)}.`,
  noColour: `"${CANVAS_RUN_WORDS.from}" and "${CANVAS_RUN_WORDS.to}" each take a colour: # and three or six hex digits, like "#3d6dff", or one of ${quoted(BACKGROUNDS.map((ready) => ready.id))}.`,
  noDirection: `"${CANVAS_RUN_WORDS.direction}" takes one of ${quoted(FILL_DIRECTIONS)}.`,
  /** One colour alone, and a direction alone where the canvas shows no gradient. */
  together: `"${CANVAS_RUN_WORDS.from}" and "${CANVAS_RUN_WORDS.to}" are sent together: the two colours lay a gradient on the canvas, and "${CANVAS_RUN_WORDS.direction}" alone turns a gradient that the canvas shows.`,
  /** The background was asked to be a gradient. */
  form: gradientForm(CANVAS_COLOUR_FIELD, CANVAS_RUN_WORDS),
  /** And so was that of one sub-diagram, which has none. */
  noneInside: 'A gradient is of the whole drawing: a sub-diagram has one colour.',
  besideBackground: besideGradient(CANVAS_COLOUR_FIELD, CANVAS_RUN_WORDS, CANVAS_OF_A_GRADIENT),
  noNull: (word: string): string => takesNoNull(word, CANVAS_RUN_WORDS.to, CANVAS_RUN_WORDS),
  offAlone: offAlone(CANVAS_RUN_WORDS.to, CANVAS_RUN_WORDS),
  /** The look of the drawing colours the canvas: the words of the command of a person, and behind them the way of an agent. */
  waits: (look: Look): string => `${canvasWaitsUnder(look)} (${AS_DRAWN_BEFORE}).`,
} as const

/** Refuses a gradient that would start at a fill that the look of the drawing coloured. */
export function gradientFromLookSays(look: Look, shape: string, ends: EndsNamed): string {
  return `the ${look} look coloured the fill of ${shape}, so no gradient starts at it: send "${ends.from}" with "${ends.to}", or set the drawing as drawn first (setSettings "palette": "none").`
}
