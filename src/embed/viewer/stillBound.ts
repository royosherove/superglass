/**
 * The most that a diagram may hold to be put on the still stage: 2,000 shapes, and twice as many connectors,
 * which is the validator's own ratio of the two.
 *
 * Measured on the first build of the viewer, with made-up drawings of plain shapes that are each joined to the
 * next, in a frame 736 pixels wide drawn on a graphics card: 500 shapes took 3.6 seconds to the first picture
 * and 285 MB of the page's memory, 2,000 took 5.0 seconds and 644 MB, 3,500 took 6.5 seconds and 901 MB. The
 * validator's own bound of 20,000 shapes takes a quarter of a minute and more than 2 GB. So the frame refuses
 * a diagram past this bound before the stage is made.
 *
 * The number only ever goes up: a page that shows today must show after every release.
 */
export const SHAPES_BOUND = 2000

/** Whether a diagram holds more than the still stage is given. */
export const overTheBound = (diagram: { nodes: object; edges: object }): boolean => Object.keys(diagram.nodes).length > SHAPES_BOUND || Object.keys(diagram.edges).length > 2 * SHAPES_BOUND
