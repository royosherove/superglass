import type { Does } from './arrivals'

/**
 * Every word a person reads about a breakpoint, once: the four commands' titles and what they say, and the
 * sentence of a run that stopped at one. Pure: the names of the shape and of the work are handed in.
 */

/** The word over the rows of a breakpoint where they are one small list: in the Run menu, and in "More" of the simple UI. */
export const BREAKPOINTS_MENU = 'Breakpoints'

/* -------------------------------------------------------------- the four commands */

/**
 * What the list of commands finds each of the three by, beside its title. "stop here" and "pause here" find
 * the first by "stop" and "pause" and by its second line, which says "here". The word is no keyword: as one
 * it tied with a shape whose own line says it, and "here" and Enter set a breakpoint where they armed that shape.
 * "leap" finds the third: a person's other word for a jump that plays nothing.
 */
export const BREAKPOINT_KEYWORDS = 'breakpoint break debug debugger stop pause set clear toggle remove'
export const CLEAR_ALL_KEYWORDS = 'breakpoints break debug debugger remove every'
export const NEXT_KEYWORDS = 'break debug debugger leap continue run to stop pause'
/** The words that ARE "Set a breakpoint" to whoever types one whole: the command leads the list then. */
export const BREAKPOINT_NAMES: readonly string[] = ['breakpoint', 'break']

/**
 * What "set or clear" is called for the selected shapes that can take a breakpoint: it clears only where every
 * one of them has one, and sets one on the rest otherwise. With none selected it is called what it does first.
 */
export function breakpointTitle(shapes: number, everyOneSet: boolean): string {
  if (shapes <= 1) return shapes === 1 && everyOneSet ? 'Clear the breakpoint' : 'Set a breakpoint'
  return everyOneSet ? `Clear the breakpoints of ${shapes} shapes` : `Set a breakpoint on ${shapes} shapes`
}

/**
 * What a press of "set or clear" will do, in the words of the interface it is pressed in: AI factory's run and its work, Basic's data flow and its packets. A
 * breakpoint that is set pauses what plays; where the press will clear (`clears`: its title then says "Clear"), it pauses no longer. Both sentences say "here":
 * each is true of the selected shape and of no other breakpoint.
 */
export function breakpointHint(factory: boolean, clears = false): string {
  const pauses = clears ? 'no longer pauses' : 'pauses'
  return factory ? `The run ${pauses} when work arrives here` : `The data flow ${pauses} when a packet arrives here`
}
/** Why "Set a breakpoint" is greyed: it acts on the selected shapes, and on nothing else. */
export const SELECT_A_SHAPE = 'Select a shape first, or right click one'
export const TAKES_NONE = 'A zone, a text and a note take no breakpoint'

/** What the one past the most a drawing takes is refused with. */
export function tooMany(most: number): string {
  return `${most} breakpoints are the most. Clear one first.`
}

export const CLEAR_ALL_TITLE = 'Clear all breakpoints'
export const NONE_SET = 'No breakpoint is set'

export function cleared(count: number): string {
  return count === 1 ? 'Cleared the breakpoint.' : `Cleared ${count} breakpoints.`
}

/** What is said as a recorded run is opened, where breakpoints that an agent set were cleared: how many, and whose breakpoints are from here on. */
export function clearedSetByAgent(count: number): string {
  return `${count === 1 ? '1 breakpoint that your agent set was' : `${count} breakpoints that your agent set were`} cleared: while a recorded run is open, breakpoints are yours alone.`
}

/**
 * What "Clear all breakpoints" is called while the breakpoints it cleared can be put back: the same command, key and menu row put them back, until a breakpoint
 * is next set or cleared. It is found by words of bringing back and by none of taking away ("remove" and "every" find the clear), and by the name a person knows
 * the thing by, "all breakpoints", which found the clear before it turned.
 */
export const PUT_BACK_TITLE = 'Put the cleared breakpoints back'
export const PUT_BACK_KEYWORDS = 'breakpoint breakpoints break restore undo bring return again all'

/**
 * What "Clear all breakpoints" says: how many it cleared, and how they come back: by its own key, as a key is written ("⌥⇧P"); with no key (`key` undefined)
 * by the name the command then has, so that the sentence never names a dead key.
 */
export function clearedAll(count: number, key: string | undefined): string {
  return `${cleared(count)} ${key ?? `“${PUT_BACK_TITLE}”`} puts ${count === 1 ? 'it' : 'them'} back.`
}

/** What is said when the cleared breakpoints are put back: how many stand again. */
export function putBack(count: number): string {
  return count === 1 ? 'The breakpoint is back.' : `${count} breakpoints are back.`
}

/**
 * What the stage's status line says of a breakpoint on what is selected, after the selection's sentence
 * ("Reconcile, agent, layer Agents, selected, breakpoint set": `breakpoints` of src/ui/chrome/announce.ts). A
 * set is no message on the page: a person who sees gets the mark on the shape, and the
 * mark is drawn in the canvas, which a screen reader does not read. Of one selected shape that it is set; of
 * several, on how many of them.
 */
export function setOn(set: number, selected: number): string {
  if (selected === 1) return 'breakpoint set'
  return set === 1 ? '1 breakpoint set' : `${set} breakpoints set`
}

export const NEXT_TITLE = 'Jump to the next breakpoint'
export const NEXT_HINT = 'The run stands at the next arrival, without playing'
export const SET_ONE_FIRST = 'Set a breakpoint first: right click a shape'
export const NONE_AHEAD = 'No work arrives at a breakpoint after this moment.'
/**
 * Why "Jump to the next breakpoint" is greyed in Basic: its data flow keeps no record to look ahead in, so it
 * is played to the next one. `key`: the key that plays it, as a key is written ("Space"); undefined while it has
 * none (single-key shortcuts are off), where a sentence that names a key would send a person to a dead one.
 */
export function inBasicPlay(key: string | undefined): string {
  if (key === undefined) return 'In Basic play the data flow: it pauses at the next breakpoint'
  return `In Basic press ${key}: the data flow pauses at the next breakpoint`
}

/**
 * The way back for a run that was stepped, dragged or looked away from the stop that a breakpoint last made in
 * it. It has no key: the list of commands finds it by its title, and by "return", "last stop" and "again".
 */
export const BACK_TITLE = 'Back to the breakpoint'
export const BACK_HINT = 'The run returns to where a breakpoint last paused it, without playing'
export const BACK_KEYWORDS = 'return last stop pause again'
/**
 * Why "Back to the breakpoint" is greyed, by what the clock answers (`whyNoBreakToGoBackTo` of
 * src/factory/breakStop.ts): no stop is remembered for the run on the stage; its breakpoint stops no run now; a
 * story whose steps were made anew since the stop, because a piece of work is followed that was not followed
 * then or the other way round, and its step no longer shows the work arriving; the run stands at the stop.
 */
export const NO_WAY_BACK = {
  none: 'The run has not stopped at a breakpoint',
  cleared: 'The breakpoint that the run stopped at is cleared',
  otherSteps: 'The steps changed since the stop: follow the piece of work, or stop following, as it was then',
  atIt: 'The run stands at the breakpoint',
} as const

/** What plays, as the sentence of a breakpoint that will stop nothing calls it, and why it stops nothing there. */
const WILL_NOT_STOP = {
  story: { name: 'this story', why: 'no step of it brings work there' },
  run: { name: 'this run', why: 'no work arrives there' },
} as const

/**
 * What is said once as a telling starts to play with a breakpoint that none of its steps stops at. `inside`:
 * the shape that holds the diagram the breakpoint is in, where it is in one; else the story's work never
 * arrives at the shape (it begins there, or does not come by). THE SAME SENTENCE FOR A RUN THAT GOES IN TIME
 * (`plays`: 'run'; Simulate, Observe), in the run's own words: no work arrives at the shape in its whole
 * record. A run goes into every diagram, so it names no shape that holds one.
 */
export function willNotStop(shape: string, inside: string | null, plays: keyof typeof WILL_NOT_STOP = 'story'): string {
  const { name, why } = WILL_NOT_STOP[plays]
  if (inside !== null && plays === 'story') return `A breakpoint inside ${inside} will not stop ${name}: it does not go in there.`
  return `A breakpoint on ${shape} will not stop ${name}: ${why}.`
}

/**
 * What "Jump to the next breakpoint" says, by what the clock answers (`JumpToBreak` of
 * src/factory/breakStop.ts): nothing where it landed on a stop ahead, since the stop says itself; that it
 * started over, where the run stood at its end and it landed on the first stop; that nothing is ahead. Where
 * work never arrives at any breakpoint that is set, the jump says of each that it will not stop what plays
 * (`willNotStop`), as at the setting: one fact has one sentence.
 */
export const JUMP_SAYS = {
  landed: null,
  startedOver: 'The run was at its end: the jump started over from the beginning.',
  noneAhead: NONE_AHEAD,
} as const

/**
 * What is said once as Basic's data flow starts to play with a breakpoint it never pauses at. `open`: true for
 * a shape of the diagram on the stage that no packet arrives at (the flow begins there, or no connector brings
 * one); false for a shape of a diagram that is not open, which this flow does not play.
 */
export function flowWillNotPause(shape: string, open: boolean): string {
  const why = open ? 'no packet arrives there' : 'it is in a diagram that is not open'
  return `A breakpoint on ${shape} will not pause the data flow: ${why}.`
}

/* ----------------------------------------------------------------- at a stop */

/**
 * A piece of work as a sentence calls it: by its label, as it was written; a name the list of all work made of
 * a kind and a number ("Pull request 12") the way the kind itself is written ("pull request 12").
 */
export function workInSentence(listed: string, number: number, labelled: boolean, kinds: Iterable<{ name: string }>): string {
  const tail = ` ${number}`
  if (labelled || !(number > 0) || !listed.endsWith(tail)) return listed
  const head = listed.slice(0, -tail.length)
  for (const kind of kinds) {
    const name = kind.name.trim()
    if (name.length === head.length && name.toLowerCase() === head.toLowerCase()) return `${name}${tail}`
  }
  return listed
}

export interface StopSaid {
  /** What the work does at the shape (`Does`). A run that goes in steps shows the work AT a shape it only passes: there it `stays` for the sentence. */
  does: Does
  /** The shape, with the shape it is inside of: "Planner, inside Chief of staff". */
  shape: string
  /** The piece of work, as a sentence calls it (`workInSentence`). */
  work: string
  /** True where what arrived is a call that the piece of work made. */
  call: boolean
}

const BEGINS: Record<Does, string> = {
  stays: 'Paused at',
  passes: 'Passed',
  ends: 'Ended at',
  enters: 'Work begins at',
}

/** What the app says while a run stands at a breakpoint: "Paused at Reviewer: pull request 12." */
export function stopSentence({ does, shape, work, call }: StopSaid): string {
  const said = `${BEGINS[does]} ${shape}: ${call ? `a call of ${work}` : work}`
  // A name that ends with a mark of its own ("Where are we on the Acme close?") keeps it, and gets no second one.
  return /[.?!…]$/.test(said) ? said : `${said}.`
}

/**
 * Which stop at a breakpoint a run stands at, and how many there are: "Breakpoint 2 of 18."; with no total
 * (the record of the run is still being worked out) "Breakpoint 2."
 */
export function stopCount(which: number, of: number | null): string {
  return of === null ? `Breakpoint ${which}.` : `Breakpoint ${which} of ${of}.`
}

/** A shape as a sentence names it by its own name alone: on one line; a shape with none is said so. */
export function shapeInSentence(label: string): string {
  return label.replace(/\s+/g, ' ').trim() || 'a shape with no name'
}

/**
 * What the app says while Basic's data flow stands at a breakpoint: "Paused at Analytics: a packet arrived."
 * The flow keeps no record of which packet it was.
 */
export function flowStopSentence(shape: string): string {
  return `Paused at ${shape}: a packet arrived.`
}
