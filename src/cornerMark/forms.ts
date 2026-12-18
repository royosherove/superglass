/**
 * The forms of the mark that says the state of a shape, as numbers that every painter reads. A mark is a round
 * light plate with one form in ink on it, and no colour: hollow or full says half of a state, and the cut says
 * the rest. Each form is one filled outline on a grid of 24, y downward, its middle at 12, 12.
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

/** How far the ink reaches from the middle: the plate stays light round it. */
const INK_REACH = 9.5
/** The inner edge of a ring. */
const RING_INNER = 5.5

const disc: readonly FormStep[] = [{ radius: INK_REACH, from: 0, to: 360 }]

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

/** The tick that is cut out of a tested shape's disc: its corner low and left of the middle, its long arm up to the right. */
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

/** A square on its point: the form of a word that is not one of the ready ones. */
const diamond: readonly FormStep[] = [
  { x: 12, y: 1.5 },
  { x: 22.5, y: 12 },
  { x: 12, y: 22.5 },
  { x: 1.5, y: 12 },
]

export const FORMS: Readonly<Record<FormName, Form>> = {
  planned: dashedRing,
  built: [disc],
  tested: [disc, tick],
  open: [ringStretch(-5, 275)],
  closed: [disc, bar],
  other: [diamond],
}
