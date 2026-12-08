/**
 * How many framings the camera rig has begun by itself since the page opened: for shapes that arrived, a stack
 * that changed, a card of the interface that came, went or grew, and what the playback's hold left owed.
 *
 * Whoever watches the camera for a move of the person's compares the count with the one it saw the frame
 * before: a move that begins with a new count is the rig's own, as a move that begins with a stage of another
 * size is the stage's. The playback's hold reads it (`keepInView` of factory/stage.ts), so that Story, which
 * holds the camera from the moment it opens, keeps its hold when the rig frames its drawing clear of its card.
 *
 * A file of its own, with nothing imported: the playback reads it without loading the rig.
 */
let framings = 0

/** The count of the framings the rig has begun by itself. */
export function framingsMade(): number {
  return framings
}

/** The rig is about to move the camera for a framing nobody asked for: said before the camera moves. */
export function noteFraming(): void {
  framings++
}

/**
 * How many times the person has turned the wheel over the stage for a zoom since the page opened (a mouse
 * wheel, a pinch): each a zoom the rig has taken in hand and makes in its own frame callback, a part of it a
 * frame, so that for a frame the camera does not show it.
 *
 * The playback's hold on the camera reads it before it hands the camera a pose (`keepInView` of
 * factory/stage.ts): a count that is another than in the frame before is a zoom by the person, and the hold
 * lets go. A pose handed first would end the zoom in the rig's hand, and the camera would never be found moved.
 */
let wheelTurns = 0

/**
 * The count of the turns of the wheel the rig has taken for a zoom, and of the small moves it has begun for a
 * key, a zoom button, the view cube or two fingers on a trackpad (`Rig.nudge`; lead-addenda 67): each is a move
 * the person asked for of which the camera shows nothing yet.
 */
export function wheelTurnsMade(): number {
  return wheelTurns
}

/** The person has turned the wheel and the rig has taken the zoom in hand: said before any of it is made. */
export function noteWheelTurn(): void {
  wheelTurns++
}
