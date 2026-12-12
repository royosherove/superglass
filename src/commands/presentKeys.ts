import { CLEAR_ALL, TO_BREAKPOINT } from '../ui/breakpoints/ids'
import { END_PRESENTING_COMMAND, FIRST_SLIDE, NEXT_SLIDE, OUT_OF_DIAGRAM, SAVE_VIEW, savedViewPlace, SLIDE_BEFORE } from './presentIds'

/**
 * THE KEYS WHILE PRESENTING (the app is used live, in front of an audience, where once
 * Tab and Delete deleted a shape, the letter A and a click added one whose text took
 * the keyboard from the clicker, the full stop changed the speed of what played). In
 * front of a room a key runs only what this file lists, and every other chord of the app does nothing: no stray
 * key changes the drawing, arms a tool, opens a field or a dialog, changes what plays or leaves the interface that
 * is presented. Presenting ends by Esc, by Shift+5 and by its own button, and by nothing else a key does.
 *
 * ONE LIST, ASKED IN ONE PLACE: where a key press becomes a command (`installHotkeys` of ./registry.ts). Not in
 * the block that is heard first while presenting (./present.ts): that block wins the chords it has, and a command
 * that silenced the others would carry every chord of the app, counted anew whenever a view registers its own.
 * Not beside each command either: the list says what STAYS, so a command that is written tomorrow is silent
 * before a room without a line of its own.
 *
 * KEYS ALONE. The list of commands is on the list, and what a person chooses there runs as it always did, as do
 * the buttons of the line while presenting and a script: none of them is a stray key. "Spotlight while
 * presenting" has no key and so no row here: the line's checkbox and the list of commands turn it. A paste that
 * the browser makes with no key of the app's (Shift+Insert, its Edit menu) is no key press that becomes a
 * command: it is kept off the drawing where the pointer is (./presentPointer.ts).
 */
const HEARD: ReadonlySet<string> = new Set([
  // The slides' own keys and the ways out (./present.ts, src/commands/defs/factory.ts): Esc; the arrows, Enter,
  // Backspace, the Page keys and Home; Shift+5; and out of a diagram a person went into by a shape's
  // chip, which the line offers as a button with this key on it.
  END_PRESENTING_COMMAND,
  NEXT_SLIDE,
  SLIDE_BEFORE,
  FIRST_SLIDE,
  'factory.present',
  OUT_OF_DIAGRAM,
  // What plays, by the presenter's own key of Play, Space. AI factory's telling plays by itself, as the keys' sentence says, and
  // ' and ; are the playback's own steps. Basic's data flow, which presenting paused, plays
  // and pauses: nothing moves before a room unasked, and a stray Space changes no drawing.
  'run.toggle',
  'run.stepForward',
  'run.stepBack',
  'flow.toggle',
  // A slide made before the room ("Save this view"), with the way to take it back and to lay it again.
  SAVE_VIEW,
  'edit.undo',
  'edit.redo',
  // The keys that move the view and leave the drawing as it is.
  'view.fit',
  'view.zoomIn',
  'view.zoomOut',
  'view.zoomReset',
  'view.2d',
  'view.3d',
  'view.toggleMode',
  'view.top',
  'view.front',
  'view.side',
  'view.iso',
  'view.projection',
  'run.follow',
  'factory.waits.next',
  // A breakpoint that was prepared stops what is presented (src/factory/breakStop.ts): the way on to the next
  // one, and the way to be rid of them all without leaving the room. The presenter's own key of Play goes on, as ever.
  TO_BREAKPOINT,
  CLEAR_ALL,
  // The list of commands: the door to everything else, by a person's own choice.
  'help.palette',
  'help.palette.fromField',
])

/** The ways to orbit the 3D view, one command for each arrow (src/commands/defs/view.ts), by how their ids begin. */
const ORBIT = 'view.orbit.'

/** Whether a key still runs this command while the stage is being presented: one of the list, a saved view's own key (Alt+1 to Alt+9) or a way to orbit. */
export function heardWhilePresenting(id: string): boolean {
  return HEARD.has(id) || savedViewPlace(id) !== undefined || id.startsWith(ORBIT)
}
