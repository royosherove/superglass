/**
 * Every word of the two commands that find a shape of the open diagram, "Connect this shape to…" and the one
 * that goes to a shape (`BY_NAME_TITLE`): each command's row in the list, why it is greyed, the dialog and the
 * message afterwards. One place, so that the list, the dialog and their tests say the same. What a ROW of a
 * found shape says is the finder's (src/find/words.ts).
 */

export const TITLE = 'Connect this shape to…'
export const HINT = 'A connector from this shape to another one, by its name'
export const KEYWORDS = 'join link arrow back loop return way back existing line'

export const BY_NAME_TITLE = 'Go to anything on this drawing…'
/**
 * Short enough to be read whole on its row beside the title (src/commands/defs/rowsAndPlacing.test.ts holds the
 * room: 59 letters beside this title), ALSO WHERE "find" IS TYPED: the row then wears the chip "also: find", and
 * the line has 253 px (49 letters of these). "With what it connects to": a going frames the item with its
 * surroundings (../find/surroundings.ts).
 */
export const BY_NAME_HINT = 'A name or kind of shape, with what it connects to'
export const BY_NAME_KEYWORDS = 'find search go to jump take pick locate named where which'

/**
 * Why "Connect this shape to…" is greyed: nothing, several shapes or a connector is selected. It names the way
 * to one shape that needs no walk.
 */
export const SELECT_ONE = `Select one shape first: “${BY_NAME_TITLE}” finds it`
/** Why "Connect this shape to…" is greyed: no other shape can be reached, or a connector leads to each of them already. */
export const NO_OTHER = 'There is no other shape to connect to'
/** Why the command that goes to a shape is greyed. */
export const NO_SHAPES = 'The diagram has no shapes yet'
/** Said in the place of its dialog where the diagram has shapes and none of them is on the stage: there is nowhere to go. */
export const NONE_ON_STAGE = 'There is no shape to go to here: every shape is on a hidden layer or is not showing now.'

/** What the part of the list is called whose rows cannot be chosen. Each of its rows says its own reason. */
export const NOT_TO_CHOOSE = 'Cannot be chosen'

/** Why a listed shape cannot be chosen, in words. */
export interface Barred {
  /** What its row says, in the place of what the shape is. */
  row: string
  /** The same as the head of a sentence that names the shape: "Reviewer is on the hidden layer “Tools”". */
  why: string
  /** What brings the shape within reach, as a sentence; absent where no one step does. */
  cure?: string
}

/** What a row says where a connector already leads there from the shape in hand. */
export const ALREADY = 'Already connected'

/** Why a shape that a connector already leads to from the shape in hand cannot be chosen. */
export function alreadyLeads(from: string, to: string): Barred {
  return { row: ALREADY, why: `${from} already leads to ${to}` }
}

/**
 * What keeps the keyboard from a shape: its layer is hidden, locked, dimmed (other layers are kept bright) or
 * faded by the zoom; or the shape is not drawn for another reason ('away': its layer waits to be revealed or is
 * above a cut, "show only" left it out, a solid layer hides it).
 */
export type Obstacle = 'hidden' | 'locked' | 'dimmed' | 'faded' | 'away'

/**
 * Why a shape the keyboard cannot reach cannot be chosen.
 * @param name the shape's name
 * @param layer its layer's name; empty where the layer has none
 */
export function outOfReach(obstacle: Obstacle, name: string, layer: string): Barred {
  const onLayer = (state: string): string => `${name} is on ${layer ? `the ${state} layer “${layer}”` : `a ${state} layer`}`
  switch (obstacle) {
    case 'hidden':
      return { row: 'On a hidden layer', why: onLayer('hidden'), cure: 'Show the layer to reach it.' }
    case 'locked':
      return { row: 'On a locked layer', why: onLayer('locked'), cure: 'Unlock the layer to reach it.' }
    case 'dimmed':
      return { row: 'On a dimmed layer', why: onLayer('dimmed') }
    case 'faded':
      return { row: 'On a layer the zoom has faded', why: `${name} is on ${layer ? `“${layer}”, ` : ''}a layer the zoom has faded`, cure: 'Zoom out to reach it.' }
    case 'away':
      return { row: 'Not showing now', why: `${name} is not showing now` }
  }
}

/**
 * Said once where going to a shape selected nothing: it is on the stage and out of hand, so it was brought into
 * view and marked. It ends with what brings the shape within reach, where one step does.
 */
export function broughtIntoView(barred: Barred): string {
  return [`${barred.why}: it is shown, not selected.`, barred.cure].filter(Boolean).join(' ')
}

/**
 * Said in ONE message where going to a shape selected nothing and the caller has a sentence of its own about
 * what the shape stands for (a decision that is about it): that sentence, then why, short, by the words of the
 * shape's row: "… Its shape is on a locked layer: not selected." It is said as the going starts, so it does not
 * say "shown": that is only true once the camera rests.
 */
export function notSelected(said: string, barred: Barred): string {
  return `${said} Its shape is ${barred.row.charAt(0).toLowerCase()}${barred.row.slice(1)}: not selected.`
}

/** What the search field and the list are called while a shape to connect to is asked for. */
export const SEARCH = 'Type the name of the shape to connect to'
/** Kinds of shape the field gives as examples: each finds something on the drawing the app opens with (../find/drawingItems.test.ts). */
export const BY_NAME_EXAMPLES = ['agent', 'trigger', 'channel'] as const
/** The same while a shape to go to is asked for, and that dialog's title. */
export const BY_NAME_SEARCH = `Type a name, or a kind of shape: ${BY_NAME_EXAMPLES.join(', ')}`
export const BY_NAME_DIALOG = 'Go to'

/** What Enter does, in the line of keys under the list. */
export const ENTER_CONNECTS = 'Connect'
export const ENTER_GOES = 'Go'
/**
 * The last row of “Go to” where the list that adds a shape can be opened from it: the row hands what was typed
 * to that list, and adds nothing itself.
 */
export const ADD_INSTEAD = 'Add a shape instead…'
export const ADD_INSTEAD_HINT = 'Opens the list of shapes with what you typed'
/** What Enter does on that row, in the line of keys under the list. */
export const ENTER_ADDS_A_SHAPE = 'Add'
/** What Enter does where the very name typed is of a shape that cannot be chosen. */
export const CONNECTS_NOTHING = 'Enter connects nothing'
export const GOES_NOWHERE = 'Enter goes nowhere'

export function dialogTitle(name: string): string {
  return `Connect ${name} to…`
}

/**
 * Said under the search field where the very name typed is of a shape that cannot be chosen: nothing is
 * highlighted then, so that Enter does not take another shape whose name merely holds the word. It ends with
 * what a person can do: what brings the shape within reach, and the arrows only where they have a row to choose.
 * @param nothing what Enter does then, in this dialog's words (`CONNECTS_NOTHING`, `GOES_NOWHERE`)
 * @param others true where the list holds a row that can be chosen
 */
export function choosesNothing(barred: Barred, nothing: string, others: boolean): string {
  const next = others ? 'The arrows choose another shape.' : barred.cure ? '' : 'Type another name.'
  return [`${barred.why}, so ${nothing}.`, barred.cure, next].filter(Boolean).join(' ')
}

/** Said when the connector is drawn; `undo` is the key that takes it back, where there is one. */
export function connectedToast(from: string, to: string, undo: string | undefined): string {
  return `${from} now leads to ${to}.${undo ? ` ${undo} takes it back.` : ''}`
}
