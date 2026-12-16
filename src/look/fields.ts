import { artworkFor } from '../art/registry'
import { DRAWING_LOOKS, SHAPE_FONTS } from '../model/choices'
import type { DrawingLook, ID, IconMode, NodeItem, NodeStyle, ShapeFont } from '../model/types'
import { cameInLookSays, fontNotSetSays, fontWrapsSays, iconModeNotSetSays, iconModeTakenOffSays } from './words'

/**
 * The font of a style as an operation writes it: "mono", or "none" for the usual font; and the way its icon is
 * drawn: "mono" for one colour, or "none" for the icon as it was made. What is taken away is written as
 * `undefined`: laid on a style that stands it takes the key off, and `present` leaves it out of the style a new
 * shape is made with.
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

/** What reads an operation's fields (`Fields` of src/api/fields.ts): the one reading the font needs. */
interface Written {
  oneOf<T extends string>(key: string, allowed: readonly T[]): T | undefined
}

export function readFont(f: Written, style: Partial<NodeStyle>): void {
  const font = f.oneOf<WrittenFont>('font', [...SHAPE_FONTS, NONE])
  if (font !== undefined) style.font = font === NONE ? undefined : font
}

export function readIconMode(f: Written, style: Partial<NodeStyle>): void {
  const iconMode = f.oneOf<WrittenIconMode>('iconMode', [...OFFERED_ICON_MODES, NONE])
  if (iconMode !== undefined) style.iconMode = iconMode === NONE ? undefined : iconMode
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
