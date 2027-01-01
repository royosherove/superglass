import { placesRead } from '../model/layersApart'
import type { ID, NodeItem } from '../model/types'
import { MAIN_DIAGRAM } from './asked'
import { showWhole } from './fields'

/**
 * The bound of one check of a drawing. The check counts its steps as it walks, each about five nanoseconds of
 * work: one for every two things that it holds against each other by their numbers, and more for what costs
 * more. Past the bound it stops, and its answer says so before what it found until then.
 */

/**
 * The most steps of one check, over every diagram that it looks through. A drawing of 1,500 shapes and as many
 * connectors is checked whole, and so are one of 1,000 shapes and 2,000 connectors, one of 19,000 shapes and
 * 16 connectors and a Sankey of 2,000 bands. By measure a check that came to the bound or near it took five
 * seconds at the most on a machine with processors to spare, and up to twice that where every one was taken.
 */
export const CHECK_STEPS_AT_MOST = 500_000_000

/** A finding that is kept in the list counts as so many steps: the list of one check holds 100,000 at the most. */
export const STEPS_OF_A_FINDING = CHECK_STEPS_AT_MOST / 100_000

/** A sentence names a connector with its whole label: each letter of a finding past so many counts as so many steps more, so the list stays within a bound of letters too. */
export const LETTERS_OF_A_USUAL_FINDING = 400
export const STEPS_OF_A_LETTER_SAID = 25

export const findingSteps = (message: string): number => STEPS_OF_A_FINDING + STEPS_OF_A_LETTER_SAID * Math.max(0, message.length - LETTERS_OF_A_USUAL_FINDING)

/** Asking one zone about one shape or zone, whether it lies inside, counts as so many steps. By measure on a busy machine it takes 70 to 110 nanoseconds. */
export const STEPS_OF_A_ZONE = 16

/**
 * A zone that holds something is held against every shape of its diagram once more, for those that straddle its
 * edge: so many steps for each shape. By measure a zone that holds thousands of shapes takes 130 to 150
 * nanoseconds for each over both walks, and up to three times that on a busy machine.
 */
export const STEPS_OF_A_ZONE_EDGE = 32

/**
 * Fitting the label of one shape on its face counts as so many steps and as many again for each of its letters:
 * the label is laid out letter by letter, once for the check and at each size that is tried for the names of
 * its picture. By measure on a busy machine a label of 10,000 letters takes 12 to 17 ms, in words or as one
 * word. A letter outside ASCII counts as more: most of them are not in the font of the labels, and the width
 * of such a letter is told from the ranges of its kind. By measure such a label takes 20 to 27 ms.
 */
export const STEPS_OF_A_LABEL = 400
export const STEPS_OF_A_LETTER = 240
export const STEPS_OF_A_LETTER_OUTSIDE_ASCII = 300

/** How many letters of a text lie outside ASCII. */
function lettersOutsideAscii(text: string): number {
  let count = 0
  for (let at = 0; at < text.length; at++) if (text.charCodeAt(at) > 0x7f) count++
  return count
}

export const labelSteps = (label: string): number => STEPS_OF_A_LABEL + STEPS_OF_A_LETTER * label.length + (STEPS_OF_A_LETTER_OUTSIDE_ASCII - STEPS_OF_A_LETTER) * lettersOutsideAscii(label)

/** The width of a label of a connector is measured for so many steps, and as many again for each of its letters: by measure a letter takes 45 to 80 ns. */
const STEPS_OF_A_WIDTH = 6
export const widthSteps = (label: string): number => STEPS_OF_A_WIDTH * (1 + label.length)

/**
 * A connector that loops over itself and has a held side or bend points is routed again for each cure that is
 * tried and for the way the app itself would take: it counts as so many routes, and then as what the searches
 * of those routes took. By measure on a busy machine such a loop among 1,000 shapes takes 0.6 ms, which is
 * what one route counts as there.
 */
export const ROUTES_OF_A_LOOP = 4

/** Every connector of a diagram counts as so many steps more in the route of each: a route keeps off those laid before it, and once the routes stand every two connectors are held against each other. */
export const STEPS_OF_A_ROUTE_AT_A_CONNECTOR = 8

/**
 * What the route of one connector counts as, in a diagram of so many shapes and zones and so many connectors,
 * before what its searches take. By measure a route takes 0.1 ms among a few shapes, 0.7 ms among 1,500, 3.8 ms
 * among 5,000, 9 ms among 10,000 and 32 ms among 20,000 (it grows as the shapes times their root), and 0.3 ms
 * more for every 10,000 connectors that it keeps off. A check routes each diagram once: the names of its
 * picture are told from the same routes.
 */
export const routeSteps = (shapes: number, connectors: number): number => Math.ceil(20_000 + 3 * shapes * Math.sqrt(shapes)) + STEPS_OF_A_ROUTE_AT_A_CONNECTOR * connectors

/**
 * A route that goes round shapes is found by a search, and the router counts the steps of its searches
 * (`searchSteps` in ../geometry/path.ts): each counts as so many steps of the check, once it is taken. By
 * measure on a busy machine one takes 130 to 160 nanoseconds among shapes that are laid as bricks, where a
 * search is dearest.
 */
export const STEPS_OF_A_SEARCH_STEP = 24

/**
 * Each bend point of a connector counts as so many steps more in its route: the route is laid leg by leg, and
 * every leg is kept for the connectors after it.
 */
export const STEPS_OF_A_BEND_POINT = 10_000

/** Asking whether a connector loops over itself holds every two of its legs against each other: so many steps for every two of its bend points. */
export const STEPS_OF_TWO_BEND_POINTS = 40

/**
 * The band of a Sankey lies where its Sankey lays it and asks about no shape on its way, but it reads how high
 * its two bars stand, and each reading walks the shapes of its diagram: its route counts as nine tenths of a
 * step for every shape times the root of their number. By measure a band takes 0.4 ms among 2,000 shapes,
 * 1.9 ms among 5,500, 3.1 ms among 8,600 and 8 ms among 15,000, half as much again on a busy machine. Like
 * any route it is kept with its drawn path, some 15 KB, and held against every connector of its diagram, so
 * it counts as each of them too: by measure 0.2 to 0.5 ms a band for every 10,000 connectors, which is what
 * bands by the ten thousand take most.
 */
export const bandSteps = (shapes: number, connectors: number): number => Math.ceil(0.9 * shapes * Math.sqrt(shapes)) + STEPS_OF_A_ROUTE_AT_A_CONNECTOR * connectors

/**
 * Reading the Sankeys of a diagram finds the bars of each among all its shapes: so many steps for every shape,
 * for each Sankey. By measure on a busy machine 0.4 to 0.5 microseconds.
 */
export const STEPS_OF_A_SANKEY_AT_A_SHAPE = 100

/**
 * Laying the layers of a diagram apart, as the flat view may draw them, reads where each shape stands and once
 * more for each later place that it has: so many steps for each. By measure 1.0 to 2.2
 * microseconds for a place.
 */
const STEPS_OF_A_PLACE = 500
export const layingSteps = (nodes: Readonly<Record<string, NodeItem>>): number => STEPS_OF_A_PLACE * placesRead(Object.values(nodes))

/** Laying one loop, the line from a shape out to another and back, counts as so many steps. */
export const STEPS_OF_A_LOOP = 15_000

/** Holding one leg of a connector's path against one shape that lies near the path counts as so many steps; a shape away from it is passed in one step. */
export const STEPS_OF_A_LEG_AT_A_SHAPE = 4

/** Holding two connectors against each other counts as so many steps, and as many again for every two of their legs. */
export const STEPS_OF_TWO_CONNECTORS = 4
export const STEPS_OF_TWO_LEGS = 2

/**
 * The most steps of what a check says of reading: what hides what in 3D, and labels that stand too close. It is a
 * count of its own over every diagram, so that a note takes no step from the findings. By measure a grid of 8,000
 * boxes takes 112 million and one of 3,000 takes 22 million.
 */
export const READING_STEPS_AT_MOST = 200_000_000

/** Asking of one body whether it stands between a place and the eye counts as so many steps. */
export const STEPS_OF_A_BODY = 5

/** Holding the letters of two names, or of a name and a text, against each other in the picture counts as so many steps. */
export const STEPS_OF_TWO_FIGURES = 20

/** Every two labels or names that are kept as one pair count as so many steps: a list of them stays within a bound too. */
export const STEPS_OF_A_PAIR = 600

/** How the finding of a check that stopped at its bound begins: every place that answers a check says that finding first. */
export const TOO_LARGE = 'This drawing is too large or too crowded to check whole, and the check stopped part way.'

/** What a check looks for in one diagram, in its order: each is looked for to the end before the next begins (`CheckSteps.whole` counts them). */
const LOOKED_FOR = [
  'shapes that overlap',
  'empty zones',
  'labels that do not fit their shapes',
  'names that a shape covers',
  'connectors through shapes, connectors that double back, connector labels on shapes',
  'connectors along one line',
  'names that cannot be read',
  'crossings, what is hidden in 3D',
]

/** How a part of a drawing is looked at that no check reaches: the fields of a picture, which every door has. */
export const PICTURE_OF_A_PART = 'look at a picture of a part, with "shapes" or "layer"'

/** The operation that arranges the shapes of one diagram, null for the main one, as it is to be sent. */
export const layoutWritten = (diagram: ID | null): string => `{ "op": "layout"${diagram === null ? '' : `, "diagram": ${showWhole(diagram)}`} }`

/** What is known of a check that stopped, for its finding. */
export interface Stopped {
  /** The diagram where it stopped, null for the main one. */
  diagram: ID | null
  /** How many of the things of `LOOKED_FOR` it had looked for to the end there. */
  whole: number
  /** Whether it found anything until then, in any diagram. */
  found: boolean
  /** Whether shapes of that diagram overlap. */
  overlap: boolean
  /** Whether the diagrams before that one took most of the steps, so that a check of it alone goes further. */
  late: boolean
}

/** The finding of a check that stopped: what was looked for to the end and what was not, whether anything was found, and one next step. */
export function tooLargeSaid({ diagram, whole, found, overlap, late }: Stopped): string {
  const [done, open] = [LOOKED_FOR.slice(0, whole), LOOKED_FOR.slice(whole)]
  const looked = done.length === 0 ? 'Nothing was looked for to the end.' : `Looked for to the end: ${done.join(', ')}. Not to the end: ${open.join(', ')}.`
  const next = overlap ? `arrange the shapes with ${layoutWritten(diagram)}, then check again` : late ? `check ${diagram === null ? MAIN_DIAGRAM : showWhole(diagram)} alone` : PICTURE_OF_A_PART
  return `${TOO_LARGE} ${looked} ${found ? 'What follows was found until then.' : 'Nothing was found until then.'} Next: ${next}.`
}

/** What is said of a diagram that a check which stopped at its bound did not reach. */
export const NOT_REACHED = 'The check did not reach this diagram: the drawing is too large or too crowded to check whole, and the check stopped before it.'

/** Thrown where a check passes its bound. `overlapIn`: the diagram, null for the main one, in which it had found shapes that overlap, where whoever throws knows of one. */
export class CheckStopped extends Error {
  readonly overlapIn: ID | null | undefined

  constructor(overlapIn?: ID | null) {
    super(TOO_LARGE)
    this.name = 'CheckStopped'
    this.overlapIn = overlapIn
  }
}

/** What `look` finds, or null where it passes the bound of its steps. */
export function withinSteps<Found>(look: () => Found): Found | null {
  try {
    return look()
  } catch (error) {
    if (error instanceof CheckStopped) return null
    throw error
  }
}

/** The steps of one check as they are counted. */
export interface CheckSteps {
  /** How many were taken. */
  readonly taken: number
  /** True once the bound was passed: nothing more is looked at. */
  readonly spent: boolean
  /** How many may still be taken. */
  readonly left: number
  /** How many of the things that a check looks for it has looked for to the end in the diagram in hand: who looks counts them here. */
  whole: number
  /** Counts so many more, before they are taken; past the bound it throws `CheckStopped`. */
  take(count: number): void
  /** `take` for a walk that is made all the same: false where that passes the bound. */
  count(more: number): boolean
}

/** `within`: the count of a caller that has one bound over several counts. Every step counts there too, and this one is spent once either is. */
export function checkSteps(bound: number = CHECK_STEPS_AT_MOST, within?: CheckSteps): CheckSteps {
  let taken = 0
  const count = (more: number): boolean => {
    taken += more
    const room = within === undefined || within.count(more)
    return taken <= bound && room
  }
  return {
    whole: 0,
    get taken() {
      return taken
    },
    get spent() {
      return taken > bound || within?.spent === true
    },
    get left() {
      return Math.max(0, Math.min(bound - taken, within?.left ?? Infinity))
    },
    take(more) {
      if (!count(more)) throw new CheckStopped()
    },
    count,
  }
}
