/**
 * The most that a diagram may hold to be put on the still stage: one cost against one budget, two counts, and
 * a bound on the search steps of its routes.
 *
 * The frame of a block runs on the thread of the page that holds it: while its stage is made, that page
 * stands. The cost of a diagram is the sum of a weight for each thing that the stage makes, and the budget is
 * what 750 plain shapes with 1,000 plain connectors cost. That drawing, alone on its page, held the page for
 * about two and a half seconds on the machine that measured; the stands of several diagrams that come into
 * sight together add up.
 *
 * A weight is a time in hundredths of a millisecond, rounded up. Each was measured on the production build of
 * the viewer, each page opened alone by its file address, with made-up drawings of plain shapes in rows of
 * fifty whose connectors each join a shape to another far along the rows, in a frame 1,280 pixels wide drawn
 * on a graphics card. Beside the drawing of 750 with 1,000: 250 shapes more added 0.2 seconds and 500
 * connectors more 0.5; one bend point on each of the 1,000 connectors added 1.1 seconds, and a bend point
 * after the first of a connector far less (4,000 on twenty connectors added 0.4); 400 loops, each with six
 * bends a side and two labels, added 0.7; labels of 1,650 letters on every shape added from 0.9 to 1.7. A
 * drawing that fills the budget with bend points, with loops or with long labels held the page for less than
 * the plain one does. On 21 December 2026 the drawing of 750 with 1,000 held the page from 0.37 to 0.54
 * seconds longer where all its connectors were curved (0.59 in the slowest run): 60 more for a curved one.
 *
 * The weights know nothing of where the shapes stand: where they stand so close that connectors find no lane
 * between them, the router searches longer for a way round each. So the routes have a bound of their own,
 * counted in the router's search steps while they are worked out (./stillRoutes.ts): what the plain drawing
 * of the budget takes, 14.2 million steps on the day it was measured, and about 0.6 seconds more.
 *
 * What may change once a page out there shows a diagram: the budget, the two counts and the bound of the
 * routes only go up, and a weight only goes down. A page that shows today must show after every release.
 */
export const WEIGHTS = {
  shape: 84,
  connector: 80,
  /**
   * More for a connector whose routing is curved, 140 in all: its path is a curve of many short pieces. One with
   * bend points weighs this and what a bent one weighs: that sum is not measured and may go down on a measure.
   */
  curvedConnector: 60,
  /** More for a connector that has bend points: its path is laid by hand. */
  bentConnector: 110,
  bendPoint: 10,
  /** A loop that is drawn. */
  loop: 180,
  /** Each ten letters that a label of a shape or of a connector holds in full: a name under ten letters is in the weight of its thing. */
  tenLetters: 1,
} as const
export const BUDGET = 143_000
/** No more shapes and no more connectors than the plain drawing of the budget holds, so that the reckoning of a cost is itself short. */
export const SHAPES_BOUND = 750
export const CONNECTORS_BOUND = 1000
/** The most search steps that the routes of a diagram may take (`searchSteps` of the router's paths). */
export const ROUTE_STEPS_BOUND = 20_000_000

/**
 * What the bound reads of a diagram: its shapes and its connectors, with their labels, and of a connector its
 * routing (a word of the model's `EdgeRouting`) and its bend points.
 */
interface Counted {
  nodes: Readonly<Record<string, { label?: string }>>
  edges: Readonly<Record<string, { label?: string; routing?: string; waypoints?: readonly unknown[]; waypointsApart?: readonly unknown[] }>>
}

const lettersCost = (label: string | undefined) => Math.floor((label?.length ?? 0) / 10) * WEIGHTS.tenLetters

/**
 * What a diagram costs the still stage, by the weights. Its loops are counted by whoever asks, with the
 * model's reader of loops: this file imports nothing, so that a browser test can read the numbers.
 */
export function costOf(diagram: Counted, loops: number): number {
  let cost = loops * WEIGHTS.loop
  for (const { label } of Object.values(diagram.nodes)) cost += WEIGHTS.shape + lettersCost(label)
  for (const { label, routing, waypoints, waypointsApart } of Object.values(diagram.edges)) {
    const bendPoints = Math.max(waypoints?.length ?? 0, waypointsApart?.length ?? 0)
    const curved = routing === 'curved' ? WEIGHTS.curvedConnector : 0
    const bent = bendPoints > 0 ? WEIGHTS.bentConnector + bendPoints * WEIGHTS.bendPoint : 0
    cost += WEIGHTS.connector + lettersCost(label) + curved + bent
  }
  return cost
}

/** Whether a diagram holds more than the still stage is given: the frame refuses it before the stage is made. */
export function overTheBound(diagram: Counted, loops: number): boolean {
  return Object.keys(diagram.nodes).length > SHAPES_BOUND || Object.keys(diagram.edges).length > CONNECTORS_BOUND || costOf(diagram, loops) > BUDGET
}
