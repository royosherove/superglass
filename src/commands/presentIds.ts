/**
 * The names of the commands that presenting runs or asks about, once, for whoever needs one without loading all
 * of presenting: the line's buttons (src/ui/modes/ModeNote.tsx), the stage's menu, whose right click is the next
 * slide while presenting (src/scene/overlay/StageContextMenu.tsx), the slides' rule (./slides.ts) and the list
 * of what a key still runs before a room (./presentKeys.ts). ./present.ts defines the first four; the others
 * are commands of the editor that presenting has a button and a key for.
 */

/** Ends presenting, on Esc: what a control that ends it runs, and reads its key from. */
export const END_PRESENTING_COMMAND = 'factory.present.end'
/** The next slide and the one before: what a button or a click that turns the slides runs. */
export const NEXT_SLIDE = 'run.stepForward.present'
export const SLIDE_BEFORE = 'run.stepBack.present'
/** The first slide, on Home (in AI factory the start, before the first step): the key the line names on the last slide. */
export const FIRST_SLIDE = 'run.restart.present'

/** Leaves the diagram inside a shape (src/commands/defs/diagrams.ts): the way out, for a key, a button and "back". */
export const OUT_OF_DIAGRAM = 'diagram.close'
/** "Save this view" (src/commands/defs/view.ts): in Basic a saved view is a slide, made before the room. */
export const SAVE_VIEW = 'view.saveView'

/** "Go to saved view 3" (Alt+3): src/commands/defs/view.ts ends the id of each with the view's place in the list. */
const GO_TO_SAVED_VIEW = /^view\.saved\.(\d+)$/

/** The place in the list of the saved view that this command goes to, counted from 1; undefined for any other command. */
export function savedViewPlace(id: string): number | undefined {
  const place = GO_TO_SAVED_VIEW.exec(id)?.[1]
  return place === undefined ? undefined : Number(place)
}
