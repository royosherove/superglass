/**
 * THE FLOOR of the view's room: the view keeps room for its window and for the tools'
 * band while the drawing, fitted with that room kept, all phases at once, stands at this per cent or more. Under
 * it nothing of the drawing would be read (42 shapes at a laptop's size stand at 5 to 11 per cent with the
 * room), so the view keeps none: the window lies over the drawing's top until its x puts it away. A floor and
 * not a cost: what the room takes of a drawing does not part a small drawing from a large one, and what a person
 * needs is a drawing they can read.
 */
export const FLOOR = 20

/** Whether the view keeps its room for a drawing that stands at this per cent with the room kept. */
export const roomIsKept = (percentWithRoom: number): boolean => percentWithRoom >= FLOOR
