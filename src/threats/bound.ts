/**
 * The bound of one reading of trust boundaries. The reading counts its steps, each about ten nanoseconds of
 * work: one for each boundary it lists round a shape, and more for what costs more. Past the bound it stops:
 * nothing is half read and shown as whole. What is not counted is bounded by the size of the drawing: making
 * each boundary and reading each flow once.
 */

/** Asking a boundary whether it holds a shape or another boundary counts as so many steps. */
export const STEPS_TO_ASK = 10

/** Passing a boundary whose box does not hold the place that is asked about counts as so many steps: four comparisons. */
export const STEPS_TO_PASS = 1

/** Meeting a boundary drawn as a line in a list that a flow walks counts as so many steps, each time the flow meets it: one comparison. */
export const STEPS_TO_MEET_A_LINE = 1

/** Asking a boundary drawn as a line on which of its sides the two ends of a flow stand counts as so many steps more, once for a flow: four sums. */
export const STEPS_TO_ASK_A_LINE = 3

/** Looking into one square of a grid of the plan for the boundaries kept there counts as so many steps. */
export const STEPS_TO_LOOK = 10

/** A boundary that a flow leaves or enters is kept in the list of the flow: it counts as so many steps. */
export const STEPS_OF_A_CROSSING = 25

/**
 * Putting the boundary lines that one flow crosses in the order in which it meets them takes about as many
 * comparisons a line as the binary logarithm of their number, each two steps and a half. Up to so many lines
 * that is what a crossing counts; past it, a crossing counts more by as much as the logarithm is more.
 */
export const LINES_A_CROSSING_ORDERS = 1024

/**
 * The most steps of one reading, over the main diagram and every diagram inside a shape: about a second of
 * work with what is not counted. A drawing of 1,000 trust boundaries in twenty chains of fifty, 18,000 shapes
 * and 40,000 flows that each cross fifty boundaries takes 54 million and is read.
 */
export const STEPS_BOUND = 60_000_000

/** The one sentence of a drawing that was not read: every place that answers a reading says it. */
export const NOT_READ = 'Not read as a threat model: its flows cross too many trust boundaries, or its trust boundaries overlap too much.'

/** Thrown where a reading passes its bound; its message is `NOT_READ`. */
export class NotRead extends Error {
  constructor() {
    super(NOT_READ)
    this.name = 'NotRead'
  }
}

/** The steps of one reading as they are counted. */
export interface Steps {
  /** How many were taken. */
  readonly taken: number
  /** Counts so many more, before they are taken; past the bound it throws `NotRead`. */
  take(count: number): void
  /** Gives the bound anew to what a door asks of a reading that was read whole: the steps taken before weigh no more. */
  again(): void
}

export function stepsOf(bound: number = STEPS_BOUND): Steps {
  let [taken, before] = [0, 0]
  return {
    get taken() {
      return taken
    },
    take(count) {
      taken += count
      if (taken - before > bound) throw new NotRead()
    },
    again() {
      before = taken
    },
  }
}

/** What a reading answers, or the sentence where it passed its bound. Any other fault is thrown on. */
export function readOrNot<Read>(read: () => Read): { read: Read } | { notRead: string } {
  try {
    return { read: read() }
  } catch (error) {
    if (error instanceof NotRead) return { notRead: error.message }
    throw error
  }
}
