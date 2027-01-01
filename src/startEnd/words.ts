import { nameInMarksWhole } from '../api/labelSaid'
import type { Which } from './points'

/**
 * Every word a person reads about a start point and an end point, once: the two commands' titles, what they
 * say when they are greyed, and the one message of a remove. Pure: counts and names are handed in.
 */

/** "start point", "end point": the words a person says for them; "start" alone is the start view's. */
const POINT: Record<Which, string> = { start: 'start point', end: 'end point' }

/** What a run does at each: "work starts there", "work ends there". */
const DOES: Record<Which, string> = { start: 'starts', end: 'ends' }

/**
 * What the list of commands finds each command by, beside its title. Only words that take no first row from a
 * command that led for them before these two came: "begin", "entry", "race", "goal" and "done" did, and are not here.
 */
export const KEYWORDS: Record<Which, string> = {
  start: 'start point flag go',
  end: 'end point finish chequered checkered flag',
}

/** What a press does not do, under each command in the list: a flag is a sign. */
export const HINT: Record<Which, string> = {
  start: 'A flag marks where a run starts. It changes no run',
  end: 'A flag marks where a run ends. It changes no run',
}

/** "Set start point", as the right click says it for one shape: also the words a message names the way back by. */
function setTitle(which: Which): string {
  return `Set ${POINT[which]}`
}

/**
 * What the command is called for the selected shapes that can wear a flag: what a press will do. It removes
 * only where every one of them is that point, and sets it on the rest otherwise. With none selected it is
 * called what it does first.
 */
export function pressTitle(which: Which, shapes: number, everyOneIs: boolean): string {
  const removes = shapes > 0 && everyOneIs
  if (shapes <= 1) return removes ? `Remove ${POINT[which]}` : setTitle(which)
  return removes ? `Remove ${POINT[which]} from ${shapes} shapes` : `${setTitle(which)} on ${shapes} shapes`
}

/** Why the command is greyed for texts and notes alone: `what` is "A text", "A note" or "A text or a note". */
export function isNoPlace(what: string): string {
  return `${what} is not a place in a run: mark a shape`
}

/**
 * The one message of a remove, said only where the drawing still reads a removed shape as that point: the
 * flag is gone by the person's word, and the app's own sentence about the drawing goes on naming the shape.
 * `name` is the one shape's name on one line, empty where it has none.
 */
export function removedThoughRead(which: Which, shapes: number, stillRead: number, name: string): string {
  const back = `“${setTitle(which)}” brings ${shapes === 1 ? 'it' : 'them'} back.`
  if (shapes === 1) return `${name ? nameInMarksWhole(name) : 'This shape'} is no longer ${which === 'start' ? 'a' : 'an'} ${POINT[which]}, though work ${DOES[which]} there. ${back}`
  const where = stillRead === shapes ? 'each of them' : `${stillRead} of them`
  return `${shapes} shapes are no longer ${POINT[which]}s, though work ${DOES[which]} at ${where}. ${back}`
}
