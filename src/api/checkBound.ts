/**
 * The bound of one check of a drawing. The check counts its steps as it walks, each about five nanoseconds of
 * work: one for every two things that it holds against each other by their numbers, and more for what costs
 * more. Past the bound it stops, and its answer says so in one sentence before what it found until then.
 */

/**
 * The most steps of one check, over every diagram that it looks through: about two and a half seconds of work.
 * A drawing of 1,500 shapes and as many connectors is checked whole, and so are one of 1,000 shapes and 2,000
 * connectors, one of 19,000 shapes and 16 connectors and a Sankey of 2,000 bands.
 */
export const CHECK_STEPS_AT_MOST = 500_000_000

/** A finding that is kept in the list counts as so many steps: the list of one check holds 100,000 at the most. */
export const STEPS_OF_A_FINDING = CHECK_STEPS_AT_MOST / 100_000

/** A sentence names a connector with its whole label: each letter of a finding past so many counts as so many steps more, so the list stays within a bound of letters too. */
export const LETTERS_OF_A_USUAL_FINDING = 400
export const STEPS_OF_A_LETTER_SAID = 25

export const findingSteps = (message: string): number => STEPS_OF_A_FINDING + STEPS_OF_A_LETTER_SAID * Math.max(0, message.length - LETTERS_OF_A_USUAL_FINDING)

/** Asking one zone about one shape, whether it lies inside and whether it straddles the edge, counts as so many steps. */
export const STEPS_OF_A_ZONE = 48

/**
 * Fitting the label of one shape on its face counts as so many steps and as many again for each of its letters:
 * the label is laid out letter by letter, once for the check and at each size that is tried for the names of
 * its picture.
 */
export const STEPS_OF_A_LABEL = 400
export const STEPS_OF_A_LETTER = 300

export const labelSteps = (label: string): number => STEPS_OF_A_LABEL + STEPS_OF_A_LETTER * label.length

/** A connector that loops over itself and has a held side or bend points is routed again for each cure that is tried: so many routes at the most. */
export const ROUTES_OF_A_LOOP = 8

/**
 * What the route of one connector counts as, in a diagram of so many shapes and zones and so many connectors,
 * before what its searches take. By measure a route takes 0.1 ms among a few shapes, 0.7 ms among 1,500, 3.8 ms
 * among 5,000, 9 ms among 10,000 and 32 ms among 20,000 (it grows as the shapes times their root), and 0.3 ms
 * more for every 10,000 connectors that it keeps off. A check routes each diagram once: the names of its
 * picture are told from the same routes.
 */
export const routeSteps = (shapes: number, connectors: number): number => Math.ceil(20_000 + 3 * shapes * Math.sqrt(shapes) + 8 * connectors)

/**
 * A route that goes round shapes is found by a search, and the router counts the steps of its searches
 * (`searchSteps` in ../geometry/path.ts): each counts as so many steps of the check, once it is taken. By
 * measure one takes 50 to 90 nanoseconds, in a crowded drawing as in one with room.
 */
export const STEPS_OF_A_SEARCH_STEP = 16

/**
 * Each bend point of a connector counts as so many steps more in its route: the route is laid leg by leg, and
 * every leg is kept for the connectors after it.
 */
export const STEPS_OF_A_BEND_POINT = 10_000

/** Asking whether a connector loops over itself holds every two of its legs against each other: so many steps for every two of its bend points. */
export const STEPS_OF_TWO_BEND_POINTS = 40

/** The band of a Sankey lies where its Sankey lays it and asks about no shape: its route counts as so many steps for every connector of the diagram. */
export const STEPS_OF_A_BAND_AT_A_CONNECTOR = 40

/** Laying one loop, the line from a shape out to another and back, counts as so many steps. */
export const STEPS_OF_A_LOOP = 15_000

/** Holding one leg of a connector's path against one shape that lies near the path counts as so many steps; a shape away from it is passed in one step. */
export const STEPS_OF_A_LEG_AT_A_SHAPE = 4

/** Holding two connectors against each other counts as so many steps, and as many again for every two of their legs. */
export const STEPS_OF_TWO_CONNECTORS = 4
export const STEPS_OF_TWO_LEGS = 2

/** The one sentence of a check that stopped at its bound: every place that answers a check says it first. */
export const TOO_LARGE = 'This drawing is too large to check whole: the check stopped part way, and what follows is what it found until then.'

/** What is said of a diagram that a check which stopped at its bound did not reach. */
export const NOT_REACHED = 'The check did not reach this diagram: the drawing is too large to check whole, and the check stopped before it.'

/** Thrown where a check passes its bound. */
export class CheckStopped extends Error {
  constructor() {
    super(TOO_LARGE)
    this.name = 'CheckStopped'
  }
}

/** The steps of one check as they are counted. */
export interface CheckSteps {
  /** How many were taken. */
  readonly taken: number
  /** True once the bound was passed: nothing more is looked at. */
  readonly spent: boolean
  /** Counts so many more, before they are taken; past the bound it throws `CheckStopped`. */
  take(count: number): void
  /** `take` for a walk that is made all the same: false where that passes the bound. */
  count(more: number): boolean
}

export function checkSteps(bound: number = CHECK_STEPS_AT_MOST): CheckSteps {
  let taken = 0
  const count = (more: number): boolean => {
    taken += more
    return taken <= bound
  }
  return {
    get taken() {
      return taken
    },
    get spent() {
      return taken > bound
    },
    take(more) {
      if (!count(more)) throw new CheckStopped()
    },
    count,
  }
}
