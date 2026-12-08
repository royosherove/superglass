/**
 * THE RULE OF A MARK, in its one place: what travels in a run (a piece of work in AI
 * factory, a dot of data in Basic) takes the mark of the FIRST marked shape it leaves and keeps it all the way.
 * A mark says where it came from, so a marked shape later on its way changes nothing of it: that shape marks
 * what starts there and what reaches it with no mark.
 *
 * Both readers of a mark ask this at the moment something leaves a shape: the reading of a run's record for
 * AI factory's stage (./carried.ts) and Basic's flow as a dot sets out along a connector (sim/engine.ts). What
 * stands for a mark is theirs: the marked shape's id there, its colour here.
 */

/** What something carries once it has left a marked shape: the mark it came with, or else that shape's. */
export function markOnLeaving<Mark extends string>(carried: Mark | null, shapes: Mark): Mark
/** The same of any shape: one with no mark (null) leaves what it carries as it is. */
export function markOnLeaving<Mark extends string>(carried: Mark | null, shapes: Mark | null): Mark | null
export function markOnLeaving<Mark extends string>(carried: Mark | null, shapes: Mark | null): Mark | null {
  return carried ?? shapes
}
