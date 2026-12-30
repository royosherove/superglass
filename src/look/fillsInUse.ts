import { isHexColor, parseHex, toHex } from '../model/colors'
import { colourParts, drawnFill } from '../model/shapeColours'
import type { Color, NodeItem } from '../model/types'
import { shapeOutOfLook } from './palette'
import type { LookOf } from './palette'

/**
 * The fills that the shapes of a drawing wear, for whoever lists them or asks whether one is worn. A colour is
 * six small digits whichever way a shape spells it. It is the colour that was chosen: a look of the drawing may
 * draw it as another, which stands beside it. A text has no fill. A shape that a later phase draws in another
 * colour wears that one too, and a fill that runs is known by the middle of its two colours.
 */

/** A fill that shapes wear, how a shape that wears it is drawn, and how many wear it. */
export interface FillInUse {
  colour: Color
  /** The fill as the look of the drawing draws it, and the line round it where the look wrote one. */
  seen: { fill: Color; line?: Color }
  count: number
}

const digits = (colour: Color): Color => toHex(parseHex(colour))

/** The fills of one shape by the colour that was chosen, each with how it is drawn. */
function fillsOf(shape: NodeItem, look: LookOf): Map<Color, FillInUse['seen']> {
  const fills = new Map<Color, FillInUse['seen']>()
  if (colourParts(shape).background.field === null) return fills
  const chosen = drawnFill(look.palette ? shapeOutOfLook(shape, look) : shape)
  const drawn = drawnFill(shape)
  if (isHexColor(chosen) && isHexColor(drawn)) {
    const turned = digits(chosen) !== digits(drawn)
    const { stroke } = shape.style
    fills.set(digits(chosen), { fill: digits(drawn), ...(turned && isHexColor(stroke) ? { line: digits(stroke) } : {}) })
  }
  for (const { style } of shape.later ?? []) if (isHexColor(style?.fill) && !fills.has(digits(style.fill))) fills.set(digits(style.fill), { fill: digits(style.fill) })
  return fills
}

/** The fills that these shapes wear, the one that the most wear first, then in the order of the shapes. */
export function fillsInUse(shapes: Iterable<NodeItem>, look: LookOf): FillInUse[] {
  const found = new Map<Color, FillInUse>()
  for (const shape of shapes) {
    for (const [colour, seen] of fillsOf(shape, look)) {
      const row = found.get(colour)
      if (row) row.count++
      else found.set(colour, { colour, seen, count: 1 })
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count)
}

/** The fill among these that a colour names: the one that was chosen as it, else the one that is drawn in it; nothing where no shape wears it. */
export function fillNamed(fills: readonly FillInUse[], colour: Color): FillInUse | undefined {
  return fills.find((fill) => fill.colour === colour) ?? fills.find((fill) => fill.seen.fill === colour)
}
