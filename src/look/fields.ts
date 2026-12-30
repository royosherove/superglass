import { artworkFor } from '../art/registry'
import { cornerRadius } from '../geometry/outline'
import { DRAWING_LOOKS, LABEL_MODES, SHAPE_FONTS } from '../model/choices'
import { PALETTE } from '../model/defaults'
import type { Swatch } from '../model/defaults'
import { FILL_DIRECTIONS, FILL_RUN_WORDS, shapeFillRun, withFillChosen, withFillRun, withoutFillRun } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import { cornerDrawn, CUT_CORNER, RADIUS_BOUNDS, radiusDrawn, withCorner, withRadius } from '../model/radiusWord'
import type { SaysCorner, SaysRadius } from '../model/radiusWord'
import { NO_STYLE_WORDS, saysNoStyleWord } from '../model/noStyleWord'
import { isPrompt, PROMPT_IS } from '../model/prompt'
import { readSankeys } from '../model/sankey'
import type { Color, DiagramContent, DrawingLook, EdgeItem, EdgeStyle, ID, IconMode, NodeItem, NodeStyle, ShapeFont } from '../model/types'
import { BRACKETS, TAB, titleOnTab, withFrameSaid, withTitleAs, ZONE_WORDS, zoneFrame } from '../model/zoneWords'
import { DOTS_UP_TO, isLargeDrawing } from '../hoverFlow/large'
import { standsByDrawing } from './dashesTravel'
import { GLOW_BOUNDS, HALOS_MOST, glowOf } from './glow'
import type { SaysGlow } from './glow'
import { INKS_DRAWN } from './labelInks'
import { LOOKS, shapeOutOfLook } from './palette'
import type { LookOf } from './palette'
import {
  cameInLookSays,
  fillBesideGradientSays,
  fontNotOnBandsSays,
  fontOffBandsSays,
  fontWrapsSays,
  gradientFromLookSays,
  gradientLaidSays,
  gradientNotDrawnSays,
  gradientOffAloneSays,
  gradientTakesNoNullSays,
  gradientWentSays,
  iconModeNotSetSays,
  iconModeTakenOffSays,
  noGradientToChangeSays,
} from './words'
import type { EndsNamed } from './words'

/**
 * The font of a style as an operation writes it: "mono", or "none" for the usual font; and the way its icon is
 * drawn: "mono" for one colour, "outline" for an outline, or "none" for the icon as it was made. What is taken away is written as
 * `undefined`: laid on a style that stands it takes the key off, and `present` leaves it out of the style a new
 * shape is made with. And the gradient of a fill as an operation writes it: `fillFrom`, `fillTo` and
 * `fillDirection`, kept beside the written style until each shape is known (`layFillRun`).
 */

const NONE = 'none'

export type WrittenFont = ShapeFont | typeof NONE

/**
 * The ways to draw an icon that an operation writes: the ones that a command offers a person ("Icons in one
 * colour" and "Icons as outlines"), in the order in which a refusal names them. No operation gives a drawing a
 * look that a person cannot choose: a way that a file may hold joins this list with the command that offers it.
 */
const OFFERED_ICON_MODES = ['mono', 'outline'] as const satisfies readonly IconMode[]

export type WrittenIconMode = (typeof OFFERED_ICON_MODES)[number] | typeof NONE

/** What reads an operation's fields (`Fields` of src/api/fields.ts): the readings that the font and the gradient need. */
interface Written {
  oneOf<T extends string>(key: string, allowed: readonly T[]): T | undefined
  isNull(key: string): boolean
}

/** What the gradient needs of that reader besides: a colour by its name or as hex, a null that was written, and a field as the operation names it. */
interface WrittenColours extends Written {
  color(key: string, choice: { names: readonly Swatch[] }): Color | undefined
  path(key: string): string
}

/** Reads the word "font" of a style: "mono" is laid, and "none" or null gives the usual font back, which leaves no key. */
export function readFont(f: Written, style: Partial<Pick<NodeStyle, 'font'>>): void {
  if (f.isNull('font')) {
    style.font = undefined
    return
  }
  const font = f.oneOf<WrittenFont>('font', [...SHAPE_FONTS, NONE])
  if (font !== undefined) style.font = font === NONE ? undefined : font
}

export function readIconMode(f: Written, style: Partial<NodeStyle>): void {
  const iconMode = f.oneOf<WrittenIconMode>('iconMode', [...OFFERED_ICON_MODES, NONE])
  if (iconMode !== undefined) style.iconMode = iconMode === NONE ? undefined : iconMode
}

/** What the glow needs of that reader: a number inside two bounds, and a null that was written. */
interface WrittenAmounts {
  number(key: string, min: number, max: number): number | undefined
  isNull(key: string): boolean
}

/**
 * The glow of a style as an operation writes it, of a shape or of a connector: a number inside the bounds. null
 * and 0 take the glow away, and are written as `undefined` as the font "none" is.
 */
export function readGlow(f: WrittenAmounts, style: SaysGlow): void {
  const glow = f.isNull('glow') ? 0 : f.number('glow', GLOW_BOUNDS.least, GLOW_BOUNDS.most)
  if (glow !== undefined) style.glow = glowOf({ glow }) > 0 ? glow : undefined
}

/**
 * The corner radius of a style as an operation writes it: a number inside the bounds that a file keeps, laid by
 * the hand that lays the word in the model. null and 0 take the radius away, and are written as `undefined` as
 * the glow is.
 */
export function readRadius(f: WrittenAmounts, style: SaysRadius): void {
  const radius = f.isNull('radius') ? 0 : f.number('radius', RADIUS_BOUNDS.least, RADIUS_BOUNDS.most)
  if (radius !== undefined) style.radius = withRadius<SaysRadius>({}, radius).radius
}

/** What the corners need of that reader: a null that was written, a field as a reader of the caller's makes it, and a field as the operation names it. */
interface WrittenCorner {
  isNull(key: string): boolean
  taken<T>(key: string, read: (sent: unknown) => T | undefined, refusal: string): T | undefined
  path(key: string): string
}

/** The word of an operation that gives round corners back. No style keeps it: a shape with no word is round. */
const ROUND = 'round'

/**
 * The corners of a style as an operation writes them: "cut", laid by the hand that lays the word in the model.
 * "round" and null take the word off whatever it was, and are written as `undefined` as the radius 0 is. Anything
 * else is no value: refused by one sentence that names the field and shows nothing of what was sent.
 */
export function readCorner(f: WrittenCorner, style: SaysCorner): void {
  const refusal = `"${f.path('corner')}" must be "${CUT_CORNER}", "${ROUND}" or null.`
  const corner = f.isNull('corner') ? ROUND : f.taken('corner', (sent) => (sent === CUT_CORNER || sent === ROUND ? sent : undefined), refusal)
  if (corner !== undefined) style.corner = withCorner<SaysCorner>({}, corner).corner
}

/**
 * How the name of one shape is shown as an operation writes it, whatever the drawing says for the others: one of
 * the two words of the model, laid as it is written, also where the drawing says the same. null gives the shape
 * back to the setting of the drawing, and is written as `undefined` as the corner "round" is. Anything else is
 * no value: refused by one sentence that names the field and shows nothing of what was sent.
 */
export function readLabelMode(f: WrittenCorner, style: Pick<NodeStyle, 'labelMode'>): void {
  const refusal = `"${f.path('labelMode')}" must be ${LABEL_MODES.map((mode) => `"${mode}"`).join(', ')} or null.`
  if (f.isNull('labelMode')) style.labelMode = undefined
  else {
    const mode = f.taken('labelMode', (sent) => LABEL_MODES.find((one) => one === sent), refusal)
    if (mode !== undefined) style.labelMode = mode
  }
}

/**
 * One word of a zone as an operation writes it: the one value that is drawn, laid as written. The off word of
 * the table and null take the word off whatever it was, and are written as `undefined` as the corner "round" is.
 * Anything else is no value: refused by one sentence that names the field and shows nothing of what was sent.
 */
function readZoneWord(f: WrittenCorner, style: Pick<NodeStyle, keyof typeof ZONE_WORDS>, word: keyof typeof ZONE_WORDS): void {
  const { drawn, off } = ZONE_WORDS[word]
  const refusal = `"${f.path(word)}" must be "${drawn}", "${off}" or null.`
  const sent = f.isNull(word) ? off : f.taken(word, (value) => (value === drawn || value === off ? value : undefined), refusal)
  if (sent !== undefined) style[word] = sent === drawn ? drawn : undefined
}

/** The frame of a zone as an operation writes it: "brackets" lays four corner brackets, "whole" and null take them off. */
export function readFrame(f: WrittenCorner, style: Pick<NodeStyle, 'frame'>): void {
  readZoneWord(f, style, 'frame')
}

/** Where a zone lays its title as an operation writes it: "tab" lays it on a tab, "corner" and null take the tab off. */
export function readTitleAs(f: WrittenCorner, style: Pick<NodeStyle, 'titleAs'>): void {
  readZoneWord(f, style, 'titleAs')
}

/**
 * The prompt of one shape as an operation writes it: a sign that the model takes is laid as written. null takes
 * the word off, and is written as `undefined` as the corner "round" is. The words "none", "null" and "undefined",
 * in small or capital letters, would each be a sign of letters where it is meant to take one off, so they are
 * no value here, though a file may say a sign of those letters; nor is anything else that the model does not
 * take: refused by one sentence that names the field and shows nothing of what was sent.
 */
export function readPrompt(f: WrittenCorner, style: Pick<NodeStyle, 'prompt'>): void {
  const words = NO_STYLE_WORDS.map((word) => `"${word}"`)
  const refusal = `"${f.path('prompt')}" must be ${PROMPT_IS} and not the word ${words.slice(0, -1).join(', ')} or ${words[words.length - 1]} in small or capital letters, or null, which takes the prompt off.`
  if (f.isNull('prompt')) style.prompt = undefined
  else {
    const prompt = f.taken('prompt', (sent) => (isPrompt(sent) && !saysNoStyleWord(sent) ? sent : undefined), refusal)
    if (prompt !== undefined) style.prompt = prompt
  }
}

/** The word of an operation that takes the inks of a label off. No style keeps it: a label with no word is one ink. */
const NO_INKS = 'none'

/**
 * The inks of the label of one shape as an operation writes them: a word that this build draws, laid as written.
 * "none" and null take the word off whatever it was, and are written as `undefined` as the corner "round" is.
 * Anything else is no value, a word that only a file of a later build says too: refused by one sentence that
 * names the field and shows nothing of what was sent.
 */
export function readInks(f: WrittenCorner, style: Pick<NodeStyle, 'inks'>): void {
  const refusal = `"${f.path('inks')}" must be ${INKS_DRAWN.map((word) => `"${word}"`).join(', ')}, "${NO_INKS}" or null.`
  const inks = f.isNull('inks') ? NO_INKS : f.taken('inks', (sent) => (sent === NO_INKS ? NO_INKS : INKS_DRAWN.find((word) => word === sent)), refusal)
  if (inks !== undefined) style.inks = inks === NO_INKS ? undefined : inks
}

/** The word of an operation that takes the movement of a line away. No style keeps it: a line with no word stands. */
const STILL = 'still'

/** How the line of a connector moves as an operation writes it, to the letter: a word that is laid as it is written, or the one that takes the word away. */
export const MOVEMENT_WORDS = ['march', 'pulse', STILL] as const

/** What the movement needs of that reader: one of a few words to the letter, and a null that was written. */
interface WrittenWords {
  oneOf<T extends string>(key: string, allowed: readonly T[]): T | undefined
  isNull(key: string): boolean
}

/**
 * How the line of a connector moves as an operation writes it: one of the words. "still" and null take the word
 * away, and are written as `undefined` as a glow of 0 is.
 */
export function readMovement(f: WrittenWords, style: Pick<EdgeStyle, 'animate'>): void {
  const word = f.isNull('animate') ? STILL : f.oneOf('animate', MOVEMENT_WORDS)
  if (word !== undefined) style.animate = word === STILL ? undefined : word
}

/** What an operation wrote of a gradient: an end that it left out is absent, and `to` is null where it takes the gradient off. */
interface RunWritten {
  from?: Color
  to?: Color | null
  direction?: FillDirection
  named: EndsNamed
}

/** What was written of a gradient beside each written style: a style cannot say an end that is taken off, and no shape is known yet. */
const RUN_WRITTEN = new WeakMap<object, RunWritten>()

/**
 * Reads the three words of a gradient beside a written style, after its fill was read. Refused: null at the
 * start or at the direction, either of them beside the null that takes the gradient off, and a fill beside a
 * word that lays or turns a gradient.
 */
export function readFillRun(f: WrittenColours, style: Partial<NodeStyle>, fail: (message: string) => never): void {
  const named = { from: f.path(FILL_RUN_WORDS.from), to: f.path(FILL_RUN_WORDS.to) }
  for (const word of [FILL_RUN_WORDS.from, FILL_RUN_WORDS.direction]) if (f.isNull(word)) fail(gradientTakesNoNullSays(f.path(word), named))
  const from = f.color(FILL_RUN_WORDS.from, { names: PALETTE })
  const to = f.isNull(FILL_RUN_WORDS.to) ? null : f.color(FILL_RUN_WORDS.to, { names: PALETTE })
  const direction = f.oneOf(FILL_RUN_WORDS.direction, FILL_DIRECTIONS)
  if (from === undefined && to === undefined && direction === undefined) return
  if (to === null && (from !== undefined || direction !== undefined)) fail(gradientOffAloneSays(named))
  if (to !== null && style.fill !== undefined) fail(fillBesideGradientSays(f.path('fill')))
  RUN_WRITTEN.set(style, { from, to, direction, named })
}

/** A written style without the fields it takes away: what a new shape is made with. */
export function present<S extends object>(written: S | undefined): S | undefined {
  return written && (Object.fromEntries(Object.entries(written).filter(([, value]) => value !== undefined)) as S)
}

/**
 * Those of the connectors of one diagram whose label is drawn in a font: every one that is no band of a Sankey,
 * which is drawn as no line and bears no label. The Sankeys of the diagram are read once for all of them.
 */
export function connectorsTakingFont(content: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>, edges: readonly EdgeItem[]): EdgeItem[] {
  if (edges.length === 0) return []
  const sankeys = readSankeys(content)
  return edges.filter((edge) => !sankeys.isBand(edge))
}

/** True for a shape that is drawn as an icon: a tile of a shape theme, a maker's picture, a picture of one's own. Only such a shape is given a way to draw its icon. */
export function takesIconMode(node: NodeItem): boolean {
  return node.kind === 'art' && artworkFor(node) !== null
}

/** Where an operation's warnings go: the batch's list, and the operation's own way to add a line to it. */
interface Answer {
  warnings: string[]
  warn(line: string): void
}

/** An answer that can also refuse the operation. */
interface Refusing extends Answer {
  fail(message: string): never
}

interface Counted {
  at: number
  /** What the operation wrote before the sentence: which operation of the batch said it first. */
  head: string
  says: (shapes: number) => string
  shapes: Set<ID>
}

const COUNTED = new WeakMap<string[], Map<string, Counted>>()

/**
 * ONE line of a batch's warnings that counts its shapes: added for the first shape, and kept up to date where it
 * stands for each shape after, so that a batch over a thousand shapes answers in one line.
 */
export function sayCounted(to: Answer, which: string, shape: ID, says: Counted['says']): void {
  const lines = COUNTED.get(to.warnings) ?? new Map<string, Counted>()
  COUNTED.set(to.warnings, lines)
  const said = lines.get(which)
  if (!said) {
    const at = to.warnings.length
    const line = says(1)
    to.warn(line)
    lines.set(which, { at, head: to.warnings[at].slice(0, -line.length), says, shapes: new Set([shape]) })
    return
  }
  // The first shape, written again later in the batch, is said as it stands now.
  if (said.shapes.values().next().value === shape) said.says = says
  said.shapes.add(shape)
  to.warnings[said.at] = said.head + said.says(said.shapes.size)
}

/** True where a counted line of this batch has counted the shape. */
const counted = (to: Answer, which: string, shape: ID): boolean => COUNTED.get(to.warnings)?.get(which)?.shapes.has(shape) ?? false

/** A band of a Sankey as a counted line counts it: by its diagram and its id, so that two diagrams that name a band alike count two. */
const bandOf = (diagram: ID | null, band: ID): string => `${diagram ?? ''} ${band}`

/** Counts a band of a Sankey whose font an operation took off, in ONE line of the batch. */
export function sayFontOffBand(to: Answer, diagram: ID | null, band: ID): void {
  sayCounted(to, 'font off bands', bandOf(diagram, band), fontOffBandsSays)
}

/** Counts a band of a Sankey that a rule matched and whose font was left as it was, in ONE line of the batch: a band that several operations left is counted once. */
export function sayFontLeftOnBand(to: Answer, diagram: ID | null, band: ID): void {
  sayCounted(to, 'font left on bands', bandOf(diagram, band), fontNotOnBandsSays)
}

/**
 * Takes a way to draw an icon that an operation wrote off a shape that is not drawn as one, and says so. `had`:
 * the way the shape had before the operation wrote (a file's own, or one from when it was an icon): it is gone
 * with what was written, and the shape is counted in the line that says taken off: once, also where the batch
 * names it again, when it has none left to take off.
 */
export function keepIconMode(to: Answer, node: NodeItem, written: Partial<NodeStyle> | undefined, had?: NodeStyle['iconMode']): void {
  if (written?.iconMode === undefined || takesIconMode(node)) return
  delete node.style.iconMode
  if (had !== undefined) sayCounted(to, 'icon taken off', node.id, iconModeTakenOffSays)
  else if (!counted(to, 'icon taken off', node.id)) sayCounted(to, 'no icon', node.id, iconModeNotSetSays)
}

/** For shapes that keep a corner radius that an operation wrote and are of a kind that draws none. */
function radiusNotDrawnSays(shapes: number): string {
  return `"radius" rounds the corners of a box, a rounded box and a zone: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no corner radius.`
}

/** Says that a shape keeps the corner radius that an operation wrote on it and draws none: every kind keeps the word, as a file does. */
export function sayRadiusKept(to: Answer, node: NodeItem, written: Partial<NodeStyle> | undefined): void {
  if (written?.radius === undefined || radiusDrawn(node.kind, node.size, node.style) !== undefined) return
  sayCounted(to, 'radius not drawn', node.id, radiusNotDrawnSays)
}

/** For shapes that keep a cut that an operation wrote and are of a kind that draws none. */
function cutNotDrawnSays(shapes: number): string {
  return `"corner" cuts the corners of a box, a rounded box and a zone: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no cut corner.`
}

/** For boxes that keep a cut that an operation wrote and say no radius: the corner of their kind is square, so nothing is cut. */
function cutNeedsRadiusSays(shapes: number): string {
  return `"corner" cuts a corner as wide as its radius: ${shapes} ${shapes === 1 ? 'box has' : 'boxes have'} no "radius" and ${shapes === 1 ? 'stays' : 'stay'} square until one is set.`
}

/**
 * Says that a shape keeps the cut that an operation wrote on it and draws no cut corner: its kind draws none, or
 * it says no radius and the corner of its kind is square. Every kind keeps the word, as a file does.
 */
export function sayCornerKept(to: Answer, node: NodeItem, written: Partial<NodeStyle> | undefined): void {
  if (written?.corner !== CUT_CORNER) return
  const drawn = cornerDrawn(node.kind, node.size, node.style)
  if (drawn === undefined) sayCounted(to, 'cut not drawn', node.id, cutNotDrawnSays)
  else if (drawn.size === undefined && cornerRadius(node.kind, node.size.width, node.size.depth) === 0) sayCounted(to, 'cut needs a radius', node.id, cutNeedsRadiusSays)
}

/** For shapes that keep the brackets that an operation wrote and are no zone. */
function bracketsNotDrawnSays(shapes: number): string {
  return `"frame" lays corner brackets on a zone: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no brackets.`
}

/**
 * Lays what an operation wrote of the dash and of the frame of a shape as the row of the dashes lays them:
 * brackets take a dash off and a dash takes the brackets off, unless the operation wrote both. Says where a
 * shape keeps the brackets and draws none: it is no zone. Every kind keeps the word, as a file does.
 */
export function layFrame(to: Answer, node: NodeItem, written: Partial<NodeStyle> | undefined): void {
  if (written === undefined) return
  node.style = withFrameSaid(node.style, written)
  if (written.frame === BRACKETS && zoneFrame(node.kind, node.style) !== BRACKETS) sayCounted(to, 'brackets not drawn', node.id, bracketsNotDrawnSays)
}

/** For shapes that keep the tab that an operation wrote and are no zone. */
function tabNotDrawnSays(shapes: number): string {
  return `"titleAs" lays the title of a zone on a tab: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no tab.`
}

/**
 * Lays what an operation wrote of the title of a zone, by the hand of the model: a word taken away leaves no
 * key. Says where a shape keeps the tab and draws none: it is no zone. Every kind keeps the word, as a file does.
 */
export function layTitleAs(to: Answer, node: NodeItem, written: Partial<NodeStyle> | undefined): void {
  if (written === undefined || !('titleAs' in written)) return
  node.style = withTitleAs(node.style, written.titleAs)
  if (written.titleAs === TAB && !titleOnTab(node.kind, node.style)) sayCounted(to, 'tab not drawn', node.id, tabNotDrawnSays)
}

/** Whether the look of the drawing coloured the fill of this shape: taken out of the look, the shape has another. */
function fillOfTheLook(node: NodeItem, look: LookOf): boolean {
  return shapeOutOfLook(node, look).style.fill !== node.style.fill
}

/** A fill that an operation wrote alone is one colour: the gradient that the shape had goes off, and one line counts such shapes. */
function chooseOneColour(to: Answer, node: NodeItem, fill: Color): void {
  const chosen = withFillChosen(node, { fill })
  if (!chosen.runTakenOff) return
  node.style = chosen.style
  sayCounted(to, 'gradient off', node.id, gradientWentSays)
}

/**
 * Lays what an operation wrote of a gradient on one shape, before the rest of the written style is laid on it:
 * every laying and every taking off goes through src/model/fillRun.ts, which also says which shape draws one.
 * An end that was left out is the end of the gradient that the shape draws; with none, the start is the fill
 * that the shape shows, unless the look of the drawing coloured it. A shape that draws no gradient loses the
 * words again and keeps the middle. `named`: a shape as a refusal names it. `look`: the look that the shape
 * stands in; absent for a shape that is in none yet.
 */
export function layFillRun(to: Refusing, node: NodeItem, written: Partial<NodeStyle> | undefined, named: (node: NodeItem) => string, look?: LookOf): void {
  if (written === undefined) return
  const run = RUN_WRITTEN.get(written)
  if (run === undefined) {
    if (written.fill !== undefined) chooseOneColour(to, node, written.fill)
    return
  }
  if (run.to === null) {
    node.style = withoutFillRun(node)
    return
  }
  const stood = node.style
  const drawn = shapeFillRun(node) ? stood : undefined
  const end = run.to ?? drawn?.fillTo
  if (end === undefined) return to.fail(noGradientToChangeSays(named(node), run.named))
  const turned = LOOKS.find((each) => each === look?.palette)
  if (run.from === undefined && !drawn && look && turned && fillOfTheLook(node, look)) to.fail(gradientFromLookSays(turned, named(node), run.named))
  node.style = withFillRun(stood, { from: run.from ?? drawn?.fillFrom ?? stood.fill, to: end, direction: run.direction })
  if (shapeFillRun(node) === undefined) {
    node.style = withoutFillRun(node)
    sayCounted(to, 'no gradient', node.id, gradientNotDrawnSays)
    return
  }
  const { fill } = node.style
  if (fill !== stood.fill) sayCounted(to, 'gradient laid', node.id, (shapes) => gradientLaidSays(fill, shapes))
}

/** Says that a shape's words in the font are wider than the shape: `named` as the operation names it, `width` what holds them. */
export function sayFontWraps(to: Answer, node: NodeItem, named: string, width: number): void {
  sayCounted(to, 'wraps', node.id, (shapes) => fontWrapsSays(named, width, shapes))
}

/** Which counted line of a batch counts the new shapes that came in a look: one line for each look. */
const cameIn = (look: DrawingLook): string => `came in ${look}`

/** Says that a new shape came in the look that its drawing is in; nothing where the drawing is in no look. */
export function sayCameInLook(to: Answer, node: NodeItem, look: DrawingLook | undefined): void {
  if (look !== undefined) sayCounted(to, cameIn(look), node.id, (shapes) => cameInLookSays(look, shapes, true))
}

/** The connectors whose movement the operations of a batch wrote, kept beside the batch's warnings: what the answer says of them is said when the batch ends. */
const MOVEMENT_WRITTEN = new WeakMap<string[], Set<ID>>()

/** Notes that an operation wrote how the line of this connector moves, also where it took the word away. */
export function noteMovement(to: Answer, connector: ID, written: Partial<EdgeStyle> | undefined): void {
  if (!written || !Object.hasOwn(written, 'animate')) return
  const noted = MOVEMENT_WRITTEN.get(to.warnings) ?? new Set<ID>()
  MOVEMENT_WRITTEN.set(to.warnings, noted)
  noted.add(connector)
}

/** What becomes of a connector that keeps a word of movement: its dashes travel or its glow breathes, or it stands for the first reason of its drawing that holds. */
type Movement = 'travels' | 'no dashes' | 'breathes' | 'no glow' | 'large'

/** What becomes of a connector that does as its word says: such a line tells where the movement shows, and there is nothing to put right. */
const MOVES: ReadonlySet<Movement> = new Set<Movement>(['travels', 'breathes'])

/** The lines that say what became of the connectors whose movement a batch wrote, in the order in which they are said. */
const MOVEMENT_SAYS: ReadonlyArray<[Movement, (connectors: number) => string]> = [
  ['travels', (n) => `${n} ${n === 1 ? 'connector now has' : 'connectors now have'} dashes that travel while the drawing is open in the app; a picture, a film, a saved file and an embedded page show ${n === 1 ? 'it' : 'them'} still.`],
  ['no dashes', (n) => `${n} ${n === 1 ? 'connector keeps the word and stands still: its line is solid and has' : 'connectors keep the word and stand still: their lines are solid and have'} no dashes to move ("dash": "dashed" or "dotted" makes ${n === 1 ? 'it' : 'them'} move).`],
  ['breathes', (n) => `${n} ${n === 1 ? 'connector now has' : 'connectors now have'} a glow that breathes while the drawing is open in the app (a drawing shows ${HALOS_MOST} halos at the most, and none in dark ink on a light canvas); a picture, a film, a saved file and an embedded page show the glow still.`],
  ['no glow', (n) => `${n} ${n === 1 ? 'connector keeps the word and stands still: its line has' : 'connectors keep the word and stand still: their lines have'} no glow ("glow": a number over ${GLOW_BOUNDS.least} up to ${GLOW_BOUNDS.most} makes ${n === 1 ? 'it' : 'them'} pulse).`],
  ['large', (n) => `${n} ${n === 1 ? 'connector keeps the word and stands still: it is' : 'connectors keep the word and stand still: they are'} in a diagram of more than ${DOTS_UP_TO} connectors, where no line moves.`],
]

/**
 * When a batch ends: one line for each thing that became of the connectors whose movement its operations wrote,
 * as the drawing stands now. A connector is counted once, by the first reason of its drawing that holds: a solid
 * line that says march or a line with no glow that says pulse, then a diagram past the bound of moving lines;
 * else its dashes travel or its glow breathes. One whose word went, or that is gone, is counted nowhere; nor is
 * one whose word this build does not draw, which no operation lays, nor a band of a Sankey, which is no line.
 * Answers the lines of those that move as they were told to.
 */
export function movementLinesAtEnd(warnings: string[], diagrams: Iterable<DiagramContent>): string[] {
  const written = MOVEMENT_WRITTEN.get(warnings)
  if (!written) return []
  const counted = new Map<Movement, number>()
  for (const content of diagrams) {
    const edges = Object.values(content.edges).filter((edge) => written.has(edge.id) && (MOVEMENT_WORDS as readonly unknown[]).includes(edge.style.animate))
    if (edges.length === 0) continue
    const large = isLargeDrawing(content)
    const sankeys = readSankeys(content)
    for (const edge of edges) {
      if (sankeys.isBand(edge)) continue
      const stands = standsByDrawing(edge.style)
      if (stands === 'no word' || stands === 'word not drawn') continue
      const movement = stands !== null ? stands : large ? 'large' : edge.style.animate === 'pulse' ? 'breathes' : 'travels'
      counted.set(movement, (counted.get(movement) ?? 0) + 1)
    }
  }
  for (const [movement, says] of MOVEMENT_SAYS) {
    const connectors = counted.get(movement)
    if (connectors !== undefined) warnings.push(says(connectors))
  }
  return MOVEMENT_SAYS.flatMap(([movement, says]) => (MOVES.has(movement) && counted.has(movement) ? [says(counted.get(movement) ?? 0)] : []))
}

/** When a batch ends: the line of a look that the drawing is no longer in keeps its count and names no way back. */
export function lookLinesAtEnd(warnings: string[], stands: DrawingLook | undefined): void {
  for (const look of DRAWING_LOOKS) {
    const said = COUNTED.get(warnings)?.get(cameIn(look))
    if (said && look !== stands) warnings[said.at] = said.head + cameInLookSays(look, said.shapes.size, false)
  }
}
