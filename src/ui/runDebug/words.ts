import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import type { Move } from '../../runDebug/moves'

/**
 * Every word a person reads about stepping a piece of work, once: the commands' titles, what each says after
 * its title, what the list of commands finds it by, why a step cannot be made, and the card's one line with no
 * piece of work in hand. Pure: the names of the work and of the shape are handed in. What is said OF the piece
 * of work (where it stands, what is being done to it) is src/runDebug/workWords.ts.
 */

export const STEP_TITLES: Readonly<Record<Move, string>> = { over: 'Step over', into: 'Step into', out: 'Step out', back: 'Step back' }

export const STEP_HINTS: Readonly<Record<Move, string>> = {
  over: 'To where this piece of work arrives next; a diagram inside a shape runs unseen',
  into: 'The next thing that happens to it, in the diagram inside a shape too',
  out: 'To where it arrives after it leaves this diagram',
  back: 'To the shape it was at before',
}

/**
 * What the list of commands finds each step by, beside its title: the plain words for it ("go back", "previous
 * item"). The words of a debugger are no keywords here: "debug" and "debugger" lead with the breakpoints'
 * commands and the watch window (src/commands/palette/alsoSaid.ts), and the card's second line (`CARD_HINT`)
 * lists the card under them. Nor a word that leads with another command for a whole typing ("outside", "before").
 */
export const STEP_KEYWORDS: Readonly<Record<Move, string>> = {
  over: 'stepping next arrives piece of work',
  into: 'stepping inside diagram enter in piece of work',
  out: 'stepping leave diagram return piece of work',
  back: 'stepping go previous item backward piece of work',
}

export const CARD_TITLE = 'Step through a piece of work'
/** What the same command is called while the card is on the stage: what a press does then. */
export const CARD_AWAY_TITLE = 'Put the stepping card away'
/** Its second line says what it is like, in the word a person who debugs code types: “debug” lists the card, under the breakpoints' commands. */
export const CARD_HINT = 'A card above the playback bar names the piece of work and steps it from shape to shape, as a debugger steps through code'
export const CARD_KEYWORDS = 'stepping show hide'

export const POV_TITLE = 'Follow its point of view'
/** What the same command is called while the camera goes with the piece of work. */
export const POV_OFF_TITLE = 'Let the camera go'
export const POV_HINT = 'The camera goes with the piece of work in hand'
export const POV_KEYWORDS = 'pov point of view camera follow dot track piece of work'

/** The card's arrow, folded: what a press shows under its first line. */
export const OPEN_TITLE = 'Show what is being done to it'
/** The same arrow, with the two lines more in sight. */
export const FOLD_TITLE = 'Show less'

/** The card's one line while no piece of work is in hand. */
export const TAKE_ONE = `Click a piece of work, or press ${STEP_TITLES.over}, to step one`

/* ------------------------------------------------- why a step cannot be made (no full stop: a command's reason) */

/** No run is on the stage. `key`: the key that plays one, as the keys are set; none where no key does. */
export function playFirst(key: string | undefined): string {
  return key ? `Play a run first: press ${key}` : 'Play a run first'
}

export const NO_PIECE = 'No piece of work is on the stage yet'
/** The card's own command, while a tutorial's card is on the stage. */
export const LESSON_LEADS = 'The stepping card stays away while a tutorial is in hand'
export const NOTHING_TO_STEP_OUT_OF = 'The stage is on the main diagram: there is nothing to step out of'

export function beginsHere(work: string): string {
  return `This is where ${work} begins`
}

/** After the last stop of a piece of work that has ended. */
export function isDone(work: string): string {
  return `${work} is done: nothing more happens to it`
}

/** After the last stop of a piece of work that is still open where the record stops. */
export function runEndsHere(work: string, shape: string): string {
  return `The run ends here: ${work} is still at ${shape}`
}

/** Step into, in Story, at a shape whose diagram the telling does not go into. */
export function storyDoesNotTell(shape: string): string {
  return `This story does not tell what happens inside ${shape}. Step into goes in from Build or Simulate`
}

/* ------------------------------------------------- how the piece of work in hand is let go (the name's tooltip) */

export const LET_GO_IN_OBSERVE = `To let it go, choose “All work” in the ${PANEL_UNDER_DRAWING}.`

/** Where a control of the playback bar lets it go: its words as the bar says them, and its key where one works. */
export function letGoBy(control: string, key: string | undefined): string {
  return `To let it go: “${control}” on the playback bar${key ? ` (${key})` : ''}.`
}

/** Where a step into a shape took the scenario's own piece in hand: what gives the telling's own steps back. */
export function backToTheTelling(restart: string): string {
  return `“${restart}” gives the scenario’s own steps back.`
}

/** What is said when Step into took the scenario's own piece in hand to go into a shape the telling's steps pass. */
export function goesInByHops(work: string, shape: string, restart: string): string {
  return `Stepping ${work} through every hop now, inside ${shape} too. ${backToTheTelling(restart)}`
}
