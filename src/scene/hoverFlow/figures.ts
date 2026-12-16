/*
 * The figures of the dots that show on the drawing which way a shape's connectors carry, and of the still
 * arrowhead that stands for them where less motion is asked and on a large drawing: each stands here once. Sizes are in pixels of the
 * stage: a dot and an arrowhead keep their size at every zoom.
 */

/** From one dot of a line to the next. A line shorter than two of these on the screen gets no dot. */
export const SPACE_PX = 28

/** How wide a dot is, without its rim. Under the least tile of work, so that a dot is never taken for work. */
export const DOT_PX = 6

/** A dot is at least this many times as wide as the line it is on: a wide line still shows its dots. */
export const DOT_PER_LINE = 1.5

/** Where less motion is asked and on a large drawing a line gets one still arrowhead: it is this many times as long as a dot of that line is wide. */
export const HEAD_PER_DOT = 2

/** How wide the base of that arrowhead is, as a share of its length. Never narrower than the dot it stands for. */
export const HEAD_WIDE = 0.8

/** The rim round a dot, in the colour of the ground: it sets the dot off from its own line, which has its colour. */
export const RIM_PX = 1

/** The most dots one line gets: a longer line spaces them wider. */
export const MOST_A_LINE = 24

/** How many dots the mesh has room for. Connectors get their dots in the document's order until the room is full; the rest get none. */
export const ROOM = 4096
