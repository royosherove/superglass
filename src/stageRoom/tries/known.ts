import type { FaultRow } from './faults.ts'

/** One thing found where a rule forbids it. */
export interface Known {
  /** The fault row's name. */
  row: FaultRow['name']
  /** The rule's number (./judge.ts). */
  rule: number
  /** The two things as the finding names them: ids of ../ranks.ts, a shape's name, or what the pointer met. */
  a: string
  b: string
  /** How far, in px, main has it (a finding's `px`), where its rule measures: the row fails once the fault has grown past it by more than the tolerance. */
  px?: number
  /** Why it stands: what is known of it. */
  why: string
}

/**
 * THE TABLE IS RED ON MAIN ON ITS FIRST DAY. A row here is green while it is still red and FAILS once it is
 * clear, until it is taken out: the list only grows shorter. Each row was read on main's build
 * at both screen factors, and is found at both. The cut that lays the bar over a selection in the stage's room
 * (the seam) took out the four rows of the bar on a link's plate; the links' cut took out "2 link under the
 * camera bar" (a plate is stood whole inside the stage by the room). Two lines are of rows main
 * has walked only since the view and the voice landed: the row of the view "Phases", and the legend's chip on "Checkpoint" in the voice's row (main's
 * build has it with the microphone off too). MAIN'S OWN PRESS THAT MAKES A SHAPE (a
 * neighbour's connection dot takes it) is cured by two small changes,
 * so its three lines are out; on a base without those cures they are laid again as
 * the group `no-dot`. A FRAME LET GO WHERE THE BAR WISHES TO STAND ("Delete" under the
 * pointer: main's own) is cured by the room's store, which is told anew where the hand
 * rests when the bar comes back (src/scene/stageRoom/room.ts, laid whole with the seam): its line is out.
 */
const PIN_UNDER = 'the view "Phases" at 1280 x 720 with the dock open: the phases\' bar lies on the pin of the shape at the stage\'s top once it is pressed, wholly since the phases are ONE window with no pin\'s room under it (42 px; main\'s bar had 23.8 px of it) (known for the view\'s part of the cut; a base without the view does not walk the row). The name of that shape is drawn there too, its left 40 px of 65 under the phases\' bar: rule 4 reads a name in 3D alone, so the name has no line of its own'
export const KNOWN_ON_MAIN: readonly Known[] = [
  { row: '4 phases bar over a shape', rule: 4, a: 'phases-bar', b: 'here-marker', px: 42, why: PIN_UNDER },
  { row: '7 bar under the foot bars', rule: 4, a: 'legend', b: 'selection-shape', px: 15.1, why: 'the workspace\'s drawing with phases just made, 1280 x 720, flat, the view "Phases": the legend\'s chip (154 x 34) lies on the lower left of "Checkpoint": the view frames the drawing itself and keeps no room for the foot\'s read things. Since the row of the diagrams\' tabs took 30 px of the stage the drawing is framed smaller: the chip leaves the middle of "Checkpoint" clear, so the row presses that shape and finds the chip on it by 15.1 x 22.2 px (before, the chip lay on its middle, a press there opened the legend, and the row knew it by rule 10). Main\'s own, with the microphone off too: the view\'s to cure' },
]
