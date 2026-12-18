/**
 * The forms of the mark that says the state of a shape, as numbers that every painter reads. A mark is a round
 * light plate with a thin rim and one form in ink on it, and no colour: hollow or full says half of a state,
 * and the cut says the rest. Each form is one filled outline on a grid of 24, y downward, its middle at 12, 12.
 */

/** The side of the grid that the forms are drawn on. */
export const FORM_GRID = 24
/** The light plate under every form: a disc round the middle of the grid, as wide as the grid. */
export const PLATE_RADIUS = 12

/**
 * One step along a closed line: straight to a point, or along a circle round the middle of the grid from one
 * angle to another (degrees; 0 is east and a growing angle turns clockwise on the page).
 */
export type FormStep = { x: number; y: number } | { radius: number; from: number; to: number }

/**
 * A form: closed lines that are filled together. The line that bounds ink runs clockwise on the page and a
 * line that cuts a hole into it runs the other way, so a painter needs no rule of filling.
 */
export type Form = readonly (readonly FormStep[])[]

/** The forms: one for each ready word, and one for any other word. */
export type FormName = 'planned' | 'built' | 'tested' | 'open' | 'closed' | 'other'

/**
 * How far the ink reaches from the middle: two thirds of the plate. The plate stays light round it as a broad
 * rim, so that a full form is a dark disc on a light plate on a fill of any colour, and never a thin ring
 * round a middle that a dark fill swallows.
 */
const INK_REACH = (PLATE_RADIUS * 2) / 3
/** The inner edge of a ring. */
const RING_INNER = INK_REACH / 2

const disc: readonly FormStep[] = [{ radius: INK_REACH, from: 0, to: 360 }]

/**
 * The dot of a built shape: half as wide as the plate. The light of the plate is the wider part round it, so
 * the eye reads a dot on a disc on a dark fill and a dot in a ring on a light one, and never a ring alone.
 */
const dot: readonly FormStep[] = [{ radius: PLATE_RADIUS / 2, from: 0, to: 360 }]

/** A stretch of the ring between two angles. */
function ringStretch(from: number, to: number): readonly FormStep[] {
  return [
    { radius: INK_REACH, from, to },
    { radius: RING_INNER, from: to, to: from },
  ]
}

/** How many dashes the ring of a planned shape has, and how much of each step round the ring is ink. */
const DASHES = 4
const DASH_SHARE = 0.62

/** The ring in dashes, a gap at each of the four sides. */
const dashedRing: Form = Array.from({ length: DASHES }, (_, index) => {
  const step = 360 / DASHES
  const middle = 45 + index * step
  return ringStretch(middle - (step * DASH_SHARE) / 2, middle + (step * DASH_SHARE) / 2)
})

/**
 * The tick that is cut out of a tested shape's disc: its corner low and left of the middle, its long arm up to
 * the right. It is as wide as the disc lets it be, a small bridge of ink left at each of its ends.
 */
const tick: readonly FormStep[] = [
  { x: 9.88, y: 17.44 },
  { x: 18.37, y: 8.95 },
  { x: 15.96, y: 6.55 },
  { x: 9.88, y: 12.63 },
  { x: 8.04, y: 10.79 },
  { x: 5.64, y: 13.2 },
]

/** The bar that is cut out of a closed shape's disc. */
const bar: readonly FormStep[] = [
  { x: 5.5, y: 10.2 },
  { x: 5.5, y: 13.8 },
  { x: 18.5, y: 13.8 },
  { x: 18.5, y: 10.2 },
]

/** A square on its point, as far out as the ink reaches: the form of a word that is not one of the ready ones. */
const diamond: readonly FormStep[] = [
  { x: FORM_GRID / 2, y: FORM_GRID / 2 - INK_REACH },
  { x: FORM_GRID / 2 + INK_REACH, y: FORM_GRID / 2 },
  { x: FORM_GRID / 2, y: FORM_GRID / 2 + INK_REACH },
  { x: FORM_GRID / 2 - INK_REACH, y: FORM_GRID / 2 },
]

/** How wide the rim of the plate is. */
export const RIM_WIDTH = 1

/**
 * The rim of the plate, in ink: a thin line along its edge. On a light fill, where the plate itself is not
 * seen, it bounds the mark: a full form is a disc inside a ring there, and never a bare dark dot that reads as
 * a hole in its shape. On a dark fill it is not seen and the plate is.
 */
export const PLATE_RIM: Form = [
  [{ radius: PLATE_RADIUS, from: 0, to: 360 }],
  [{ radius: PLATE_RADIUS - RIM_WIDTH, from: 360, to: 0 }],
]

/** Everything of a mark that is ink: the rim of its plate first, then the form of its word. */
export const FORMS: Readonly<Record<FormName, Form>> = {
  planned: [...PLATE_RIM, ...dashedRing],
  built: [...PLATE_RIM, dot],
  tested: [...PLATE_RIM, disc, tick],
  open: [...PLATE_RIM, ringStretch(-5, 275)],
  closed: [...PLATE_RIM, disc, bar],
  other: [...PLATE_RIM, diamond],
}
