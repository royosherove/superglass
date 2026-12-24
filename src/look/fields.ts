import { artworkFor } from '../art/registry'
import { DRAWING_LOOKS, SHAPE_FONTS } from '../model/choices'
import { PALETTE } from '../model/defaults'
import type { Swatch } from '../model/defaults'
import { FILL_DIRECTIONS, FILL_RUN_WORDS, shapeFillRun, withFillChosen, withFillRun, withoutFillRun } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import { RADIUS_BOUNDS, radiusDrawn, withRadius } from '../model/radiusWord'
import type { SaysRadius } from '../model/radiusWord'
import type { Color, DrawingLook, ID, IconMode, NodeItem, NodeStyle, ShapeFont } from '../model/types'
import { GLOW_BOUNDS, glowOf } from './glow'
import type { SaysGlow } from './glow'
import { LOOKS, shapeOutOfLook } from './palette'
import type { LookOf } from './palette'
import {
  cameInLookSays,
  fillBesideGradientSays,
  fontNotSetSays,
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
 * drawn: "mono" for one colour, or "none" for the icon as it was made. What is taken away is written as
 * `undefined`: laid on a style that stands it takes the key off, and `present` leaves it out of the style a new
 * shape is made with. And the gradient of a fill as an operation writes it: `fillFrom`, `fillTo` and
 * `fillDirection`, kept beside the written style until each shape is known (`layFillRun`).
 */

const NONE = 'none'

export type WrittenFont = ShapeFont | typeof NONE

/**
 * The ways to draw an icon that an operation writes: the one that a command offers a person ("Icons in one
 * colour"). A file may hold another (`ICON_MODES` has "outline", which no command offers and which is still a
 * slab in 3D): the file's reader keeps it, and no operation gives a drawing a look that a person cannot choose.
 */
const OFFERED_ICON_MODES = ['mono'] as const satisfies readonly IconMode[]

export type WrittenIconMode = (typeof OFFERED_ICON_MODES)[number] | typeof NONE

/** What reads an operation's fields (`Fields` of src/api/fields.ts): the readings that the font and the gradient need. */
interface Written {
  oneOf<T extends string>(key: string, allowed: readonly T[]): T | undefined
}

/** What the gradient needs of that reader besides: a colour by its name or as hex, a null that was written, and a field as the operation names it. */
interface WrittenColours extends Written {
  color(key: string, choice: { names: readonly Swatch[] }): Color | undefined
  isNull(key: string): boolean
  path(key: string): string
}

export function readFont(f: Written, style: Partial<NodeStyle>): void {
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

/** The font is drawn on a text shape and a note: their words are the shape. */
export function takesFont(node: Pick<NodeItem, 'kind'>): boolean {
  return node.kind === 'text' || node.kind === 'note'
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
function sayCounted(to: Answer, which: string, shape: ID, says: Counted['says']): void {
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

/** Takes a font that an operation wrote off a shape that is no text and no note, and says so. */
export function keepFont(to: Answer, node: NodeItem, written: Partial<NodeStyle> | undefined): void {
  if (written?.font === undefined || takesFont(node)) return
  delete node.style.font
  sayCounted(to, 'not set', node.id, fontNotSetSays)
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

/** When a batch ends: the line of a look that the drawing is no longer in keeps its count and names no way back. */
export function lookLinesAtEnd(warnings: string[], stands: DrawingLook | undefined): void {
  for (const look of DRAWING_LOOKS) {
    const said = COUNTED.get(warnings)?.get(cameIn(look))
    if (said && look !== stands) warnings[said.at] = said.head + cameInLookSays(look, said.shapes.size, false)
  }
}
