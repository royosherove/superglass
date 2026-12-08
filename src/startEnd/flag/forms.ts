/**
 * How large a start or an end flag is: THE TABLE of its three sizes, in pixels of the stage, and which of them
 * a flag wears for the room its shape has and the most a person lets it be. A flag is a pole with one cloth flying to the right of it, or two
 * (a shape that is both a start and an end: start over end). Its box is pole and cloth together; its foot, the
 * foot of the pole, is the box's lower LEFT corner, and the first cloth's top is the box's top. The table says a
 * flag at 100 per cent and nearer: zoomed out it is drawn smaller, in the same form (`boxAcross`).
 */

/** From the least to the largest. */
const SIZES = ['small', 'medium', 'large'] as const
export type FlagSize = (typeof SIZES)[number]

/** Which cloths a flag flies. */
export type FlagKind = 'start' | 'end' | 'both'

export interface FlagForm {
  /** Pole and one cloth together. */
  box: { width: number; height: number }
  /** How wide the pole is; it is as tall as the flag's box. */
  pole: number
  cloth: { width: number; height: number }
  /** How many squares a chequered cloth has across and down. */
  chequer: { across: number; down: number }
}

export const FLAG_FORMS: Readonly<Record<FlagSize, FlagForm>> = {
  small: { box: { width: 20, height: 26 }, pole: 2, cloth: { width: 18, height: 12 }, chequer: { across: 2, down: 2 } },
  medium: { box: { width: 26, height: 32 }, pole: 2, cloth: { width: 24, height: 16 }, chequer: { across: 2, down: 2 } },
  large: { box: { width: 38, height: 46 }, pole: 2, cloth: { width: 36, height: 24 }, chequer: { across: 3, down: 2 } },
}

/** The room a flag takes: with two cloths the pole is taller by the second one. */
export function flagBox(size: FlagSize, kind: FlagKind): { width: number; height: number } {
  const { box, cloth } = FLAG_FORMS[size]
  return { width: box.width, height: box.height + (kind === 'both' ? cloth.height : 0) }
}

/**
 * The room a flag takes where it is drawn `across` pixels wide: its table's box made smaller in one proportion,
 * in whole pixels, and never larger than the table has it.
 */
export function boxAcross(box: { width: number; height: number }, across: number): { width: number; height: number } {
  return across >= box.width ? box : { width: across, height: Math.round((box.height * across) / box.width) }
}

/** A flag is Large where its shape is this wide on the screen or wider, and stays Large until the shape is under `SHRINKS_UNDER`. */
export const GROWS_AT = 64
export const SHRINKS_UNDER = 56

/**
 * The size a flag wears for the room its shape has: Large where the shape's box on the screen is wide enough,
 * Medium where it is small. `shapeWidth` is the shape's width at 100 per cent, and its width as it is where the
 * view is nearer: zooming out makes a flag smaller (`boxAcross`) and turns no flag from one size to the other.
 * In steps, never smoothly, and with slack between the two so that a shape at the
 * edge of one does not turn its flag at every move: `was` is the size the flag wore before. Never larger than
 * `most`, a person's choice in Settings: the app itself never goes under Medium, so Small is worn only where
 * a person asks for it.
 */
export function sizeForRoom(shapeWidth: number, was: FlagSize | null, most: FlagSize): FlagSize {
  const large = was === 'large' ? shapeWidth >= SHRINKS_UNDER : shapeWidth >= GROWS_AT
  const byRoom: FlagSize = large ? 'large' : 'medium'
  return SIZES.indexOf(byRoom) > SIZES.indexOf(most) ? most : byRoom
}
