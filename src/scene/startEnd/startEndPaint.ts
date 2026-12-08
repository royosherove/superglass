import { clothColour } from '../../startEnd/flag/choice'
import type { EndLook, StartColour, StartLook } from '../../startEnd/flag/choice'
import { FLAG_FORMS, flagBox } from '../../startEnd/flag/forms'
import type { FlagKind, FlagSize } from '../../startEnd/flag/forms'
import { clothHangs, WAVE_REACH } from '../../startEnd/flag/wave'
import { beginPaint } from '../factory/plate'
import type { Plate } from '../factory/plate'

/**
 * The picture of a start flag and of an end flag, like the flags of a race, which fly a little in the wind: a
 * pole with a RECTANGULAR cloth flying to the right of
 * it. START: a cloth of one flat colour with a white play sign. END: the same outline, chequered black and
 * white. A shape that is both: one pole, the start cloth over the end cloth. The two are told apart by PATTERN,
 * with no colour, and both from the app's red marks by FORM: the change's flag is a triangle of cloth, the
 * breakpoint an eight-sided sign, a wait's sign a disc, the pin a drop.
 *
 * Every cloth has two rims, white and then dark outside, so that it stands off a dark and a light canvas and a
 * shape of any colour; the pole is one line of each for the same reason.
 *
 * The wave is PAINTED: four pictures of a look, in each the cloth hangs a quarter of a turn further along its
 * wave (`clothHangs`), so the outline changes and not the shading alone. A picture is painted once for a look
 * and a resolution; a flag on the stage is a stamp of it, and a step of the wave swaps the stamp's picture.
 * Nothing is painted at a frame.
 */

const WHITE = '#ffffff'
/** The outer rim, the dark line of the pole and the dark cloth of "Stop square". */
const DARK = '#0b1728'
const BLACK = '#111111'
/** How wide each of a cloth's two rims is. */
const RIM = 1
/** How wide the upright strips are that a cloth is painted in: each hangs as far as the wave has it there. */
const STRIP = 0.5

/** What a picture shows: which cloths, how large, the person's choice of each cloth, which of the wave's pictures, and how finely it is painted. */
export interface FlagLook {
  kind: FlagKind
  size: FlagSize
  start: StartLook
  colour: StartColour
  end: EndLook
  frame: number
  resolution: number
  /** The flag's shape is so small on the page that a pole, a rim or a sign tells nothing: it is a plain mark (`paintPlain`). */
  plain: boolean
}

/** A stretch of an upright strip of a cloth, from the cloth's own top, in one colour. */
interface Stretch {
  from: number
  to: number
  colour: string
}

/** What a cloth shows inside its rims: its colours down an upright strip `across` from the pole. */
type Pattern = (across: number, cloth: { width: number; height: number }) => Stretch[]

const flat =
  (colour: string): Pattern =>
  (_across, cloth) => [{ from: 0, to: cloth.height, colour }]

/** A flat cloth with a white sign in its middle; `half` says how far the sign reaches up and down from the middle at a place across it. */
const signed =
  (colour: string, half: (fromMiddle: number, cloth: { width: number; height: number }) => number): Pattern =>
  (across, cloth) => {
    const reach = half(across - cloth.width / 2, cloth)
    const middle = cloth.height / 2
    if (reach <= 0) return [{ from: 0, to: cloth.height, colour }]
    return [
      { from: 0, to: middle - reach, colour },
      { from: middle - reach, to: middle + reach, colour: WHITE },
      { from: middle + reach, to: cloth.height, colour },
    ]
  }

/** The play sign: a triangle that points away from the pole, a little over half the cloth high. */
const playSign = (fromMiddle: number, cloth: { height: number }): number => {
  const long = cloth.height * 0.5
  const along = (fromMiddle + long * 0.42) / long
  return along < 0 || along > 1 ? 0 : cloth.height * 0.3 * (1 - along)
}

/** The stop sign: a square, under half the cloth high. */
const stopSquare = (fromMiddle: number, cloth: { height: number }): number => (Math.abs(fromMiddle) <= cloth.height * 0.22 ? cloth.height * 0.22 : 0)

/** A chequer of `across` by `down` squares, black first at the pole's upper corner. */
const chequered =
  (squares: { across: number; down: number }): Pattern =>
  (across, cloth) => {
    const column = Math.min(squares.across - 1, Math.floor((across / cloth.width) * squares.across))
    const high = cloth.height / squares.down
    return Array.from({ length: squares.down }, (_, row) => ({ from: row * high, to: (row + 1) * high, colour: (column + row) % 2 === 0 ? BLACK : WHITE }))
  }

function patternOf(cloth: 'start' | 'end', look: FlagLook): Pattern {
  if (cloth === 'start') return look.start === 'plain' ? flat(clothColour(look.colour)) : signed(clothColour(look.colour), playSign)
  return look.end === 'square' ? signed(DARK, stopSquare) : chequered(FLAG_FORMS[look.size].chequer)
}

/** The cloths a flag flies, from the top of its pole down. */
function clothsOf(kind: FlagKind): Array<'start' | 'end'> {
  return kind === 'both' ? ['start', 'end'] : [kind]
}

/**
 * Paints one cloth in upright strips, each hung as far as the wave has it at that place in this picture. The
 * cloth is lower than its band by the wave's reach above and below, so that it stays inside its band at every
 * picture.
 */
function paintCloth(context: CanvasRenderingContext2D, look: FlagLook, pattern: Pattern, bandTop: number): void {
  const form = FLAG_FORMS[look.size]
  const reach = form.cloth.height * WAVE_REACH
  const cloth = { width: form.cloth.width, height: form.cloth.height - 2 * reach }
  /** On whole pixels of the canvas: two stretches that meet share an edge and nothing shows between them. */
  const whole = (y: number): number => Math.round(y * look.resolution) / look.resolution
  for (let across = 0; across < cloth.width; across += STRIP) {
    const top = whole(bandTop + reach + reach * clothHangs((across + STRIP / 2) / cloth.width, look.frame))
    const x = form.pole + across
    const stretch = (from: number, to: number, colour: string): void => {
      if (to <= from) return
      context.fillStyle = colour
      context.fillRect(x, whole(top + from), STRIP, whole(top + to) - whole(top + from))
    }
    stretch(0, cloth.height, DARK)
    if (across >= cloth.width - RIM) continue
    stretch(RIM, cloth.height - RIM, WHITE)
    if (across >= cloth.width - 2 * RIM) continue
    for (const part of pattern(across, cloth)) stretch(Math.max(part.from, 2 * RIM), Math.min(part.to, cloth.height - 2 * RIM), part.colour)
  }
}

/** How many times its rim a plain mark of an end is wide. */
const PLAIN_RIM_SHARE = 6

/**
 * Paints the plain mark a flag is where it is drawn very small: its box filled, a block for each cloth. A
 * start's block is its cloth's colour; an end's is black in a white rim, so that it stands off a dark and a
 * light canvas and is told from a start's with no colour.
 */
function paintPlain(context: CanvasRenderingContext2D, look: FlagLook): void {
  const { width, height } = flagBox(look.size, look.kind)
  const cloths = clothsOf(look.kind)
  const high = height / cloths.length
  const rim = width / PLAIN_RIM_SHARE
  cloths.forEach((cloth, index) => {
    context.fillStyle = cloth === 'start' ? clothColour(look.colour) : WHITE
    context.fillRect(0, index * high, width, high)
    if (cloth === 'start') return
    context.fillStyle = BLACK
    context.fillRect(rim, index * high + rim, width - 2 * rim, high - 2 * rim)
  })
}

/** Paints a flag into a context whose origin is the upper left corner of the flag's box, one unit a pixel of the stage: the stage's plates and the picture in Settings. */
export function paintFlagInto(context: CanvasRenderingContext2D, look: FlagLook): void {
  if (look.plain) return paintPlain(context, look)
  const form = FLAG_FORMS[look.size]
  const { height } = flagBox(look.size, look.kind)
  context.fillStyle = WHITE
  context.fillRect(0, 0, form.pole / 2, height)
  context.fillStyle = DARK
  context.fillRect(form.pole / 2, 0, form.pole / 2, height)
  clothsOf(look.kind).forEach((cloth, index) => paintCloth(context, look, patternOf(cloth, look), index * form.cloth.height))
}

/** How many pictures were painted since the page loaded: a step of the wave must paint none. */
let painted = 0
export function flagPictures(): number {
  return painted
}

/**
 * Paints a flag on a plate, once for a look: the plate is as large as the flag's box in the table, and its foot,
 * the lower left corner where the pole stands, is the point the plate is put on. Who stamps it says how large
 * it is drawn: smaller where the view is zoomed out.
 */
export function paintFlag(plate: Plate, look: FlagLook): void {
  const key = `${look.kind}|${look.size}|${look.start}|${look.colour}|${look.end}|${look.frame}|${look.resolution}|${look.plain}`
  if (plate.painted === key) return
  const { width, height } = flagBox(look.size, look.kind)
  const context = beginPaint(plate, width, height, look.resolution)
  plate.uniforms.align.value.set(0, 0)
  plate.painted = key
  painted++
  if (context) paintFlagInto(context, look)
}
