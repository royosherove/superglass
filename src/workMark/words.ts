import type { MarkForm, WorkMark } from '../model/types'

/**
 * Every word a person reads about a mark, once: the row of the properties, the three commands, the legend's
 * line and what the commands answer. "Work" is AI factory's word for what travels in a run and "data" is
 * Basic's, so a sentence that names it is asked for by interface.
 */

/** What travels in a run of this interface. */
export type Travels = 'work' | 'data'

export const ROW_TITLE = 'What leaves here looks like'
export const AS_IT_COMES = 'As it comes'
export const ONE_COLOUR = 'One colour all the way'
/** What the first choice of the row is called in Basic: where data starts at two or more shapes, a starting point with no mark colours what leaves it by itself (./auto.ts). */
export const AUTO = 'Auto'
/** The line under the row where Auto colours what leaves the shapes in hand. */
export const AUTO_HINT = `Data starts at more than one shape of this diagram, so what starts here gets this colour and keeps it all the way, except on a connector that has a packet colour of its own. Choose ${ONE_COLOUR} to pick the colour yourself.`
/** Where something is that stands in a diagram above the open one: the block of Basic's flow, the row and the hint of a rim arrow say it in these words. */
export const OUTSIDE_THIS_DIAGRAM = 'outside this diagram'
/** The line under the row of a shape at which data comes into the diagram from outside (sim/comesIn.ts). */
export const COMES_IN_HINT = `Data comes in here from ${OUTSIDE_THIS_DIAGRAM} and keeps the colours that it has there. Choose ${ONE_COLOUR} to give it one colour from here on.`
/** What the dot beside "Auto" is called, for a person who cannot see it: `colour` is the colour's name. */
export function autoColourNamed(colour: string): string {
  return `Auto colour: ${colour}`
}
/** What the colour field of the row is called. */
export const COLOUR_LABEL = 'Colour of what leaves here'
/** What stands before the two lists under the colour. */
export const ICON_WORD = 'Icon'
export const FORM_WORD = 'Form'
/** What the two lists are called, for a person who cannot see them. */
export const ICON_LABEL = 'Icon of what leaves here'
export const FORM_LABEL = 'Form of what leaves here'
/** The entry that leaves a tile the icon of the kind of work it is, and the one that leaves it the tile every piece of work has. */
export const KIND_ICON = 'Icon of its kind'
export const USUAL_FORM = 'Usual tile'
/** What each form of a marked tile is called. */
export const FORM_NAMES: Readonly<Record<MarkForm, string>> = { dot: 'Round dot', diamond: 'Diamond', triangle: 'Triangle' }

/**
 * The line under the row: what the choice in force does. `marked` is null where the shapes in hand do not agree.
 * `others`: another shape of the drawing is marked too, so what reaches these shapes may wear its mark already,
 * and the first mark stays (src/workMark/firstMark.ts): the line says so.
 */
export function rowHint(marked: boolean | null, travels: Travels, others: boolean): string {
  if (marked === null) return 'These shapes are not marked alike. What you choose here is set on all of them.'
  if (!marked) return travels === 'work' ? 'Each piece of work has the colour of what it is, and that changes on the way.' : 'Each dot has the colour of the connector it is on, and that changes on the way.'
  if (travels === 'work') {
    const kept = 'Work that leaves this shape keeps this colour through every later shape, whatever it becomes, so you can see where it came from.'
    return others ? `${kept} Work that comes here with another shape’s mark keeps that mark: it shows where the work started.` : kept
  }
  const kept = 'Data that leaves this shape keeps this colour on every connector, so you can see where it came from.'
  return others ? `${kept} Data that comes here with another shape’s colour keeps that colour: it shows where the data started.` : kept
}

/** The three commands' titles: what each is called wherever it is a row (the list of commands, the Edit menu, a shape's right click). */
export const MARK_TITLE = 'Mark what leaves this shape…'
export const MARK_HINT = 'Give it one colour all the way, to see where it came from'
export const SOURCES_TITLE = 'Give every source its own colour'
export const SOURCES_HINT = 'What leaves a source keeps its colour all the way'
export const CLEAR_TITLE = 'Take every mark away'
/**
 * The words that ARE "Mark what leaves this shape…" to a person typing: one of them typed whole finds it as
 * its title would. One word each: the list of commands matches what is typed word by word. "colour" and
 * "color" are among them: a person who wants the colour of what travels types that
 * word first, and a score of other commands have it in their titles.
 */
export const MARK_NAMES: readonly string[] = ['mark', 'track', 'trace', 'dot', 'dots', 'colour', 'color']
/**
 * The owner's words for it, beside its title ("data colour", "flow colour", "where it came from", "a special
 * icon", "special shape and color"), what else a person calls what travels ("work", "item", "packet") and the
 * words of the row it leads to ("looks like"). They are
 * this command's alone: a command of the whole drawing that answered to them too would stand above it for the
 * word "colour" in its title, greyed or not.
 */
export const MARK_KEYWORDS = 'mark data work item packet colour color flow dot dots tile tiles icon form special looks like track trace follow where it came from origin consistent same'
/** What the list of commands finds "Give every source its own colour" by, beside its title. */
export const SOURCES_KEYWORDS = 'mark marks all sources start starts whole drawing'
/** What the list of commands finds "Take every mark away" by, beside its title. */
export const CLEAR_KEYWORDS = 'clear remove unmark marks all reset'

export const SELECT_A_SHAPE = 'Select a shape first'
/** Why it waits in Basic while a connector is selected beside the shapes: the properties show a shape's data flow, and the row with it, for shapes alone. */
export const SHAPES_ALONE = 'Select shapes alone first: with a connector selected too, the properties do not show their data flow'
/**
 * Why "Mark what leaves this shape…" waits in AI factory while work can leave none of the selected shapes. One
 * that takes no part in a run is told the way on: "Let it take part" is the button it has under "In a run" of
 * its properties. A budget (`budgets` of them are among the shapes) has no such way: it is what it is.
 */
export function nothingLeaves(shapes: number, budgets: number): string {
  if (budgets === 0) {
    return shapes === 1
      ? 'This shape takes no part in a run, so nothing leaves it. Let it take part first'
      : 'These shapes take no part in a run, so nothing leaves them. Let them take part first'
  }
  return shapes === 1 ? 'A budget watches what a run spends: no work passes through it, so nothing leaves it' : 'No work passes through these shapes, so nothing leaves them'
}
export const NO_MARKS = 'No shape of this drawing is marked'
export const NO_SOURCE = 'No shape of this diagram starts anything'
export const ALL_MARKED = 'Every source of this diagram has a mark already'

/** What the legend's list of marks is called, for a person who cannot see it. */
export const LEGEND_MARKS = 'Where marked work comes from'

/** A mark as a script or an agent reads it, in the outline and in the difference: its colour, then its icon and its form where it has them. */
export function markSaid(mark: WorkMark): string {
  return [mark.color, ...(mark.glyph === undefined ? [] : [`icon ${mark.glyph}`]), ...(mark.form === undefined ? [] : [`form ${mark.form}`])].join(', ')
}

/** What the legend says in place of the marks it has no row for, after those it shows: its tooltip lists them all. */
export function moreMarks(count: number): string {
  return `and ${count} more`
}

/** What the legend says on its title's line where it has no row for a mark at all: its tooltip lists them. */
export function marksCounted(count: number): string {
  return count === 1 ? '1 mark' : `${count} marks`
}

/** What the list of a lens's groups is called where the legend counts it, for a person who cannot see it. */
export const LEGEND_GROUPS = 'Groups of the lens'

/** What the legend says on its title's line where the marks' rows leave the lens's list no line: its tooltip lists the groups. */
export function groupsCounted(count: number): string {
  return count === 1 ? '1 group' : `${count} groups`
}

/** What the tile of a marked source says in a list of sources, after what the list says of it (`says`; undefined: it says nothing). */
export function sourceWearsMark(says: string | undefined): string {
  const mark = 'What leaves it wears this mark on the stage, all the way'
  return says === undefined ? mark : `${says}. ${mark}`
}

/** The same for Basic's block of marks, above the data flow's bar. */
export const FLOW_MARKS = 'Where marked data comes from'

/** The last line of Basic's block while some colours are shown alone: its press shows every colour again. */
export const SHOW_ALL = 'Show all'

/** The tip of the line that counts what flows past the lines of Basic's block: its press lists them all. */
export const SHOW_THEM_ALL = 'Show them all'

/** That line as a person who cannot see it hears it: how many more there are, and what its press does. */
export function moreToShow(count: number): string {
  return `${moreMarks(count)}: ${SHOW_THEM_ALL.toLowerCase()}`
}

/** What that line says once the list is whole: its press folds the list again. */
export const SHOW_FEWER = 'Show fewer'

/**
 * The tip of a line of Basic's block while data flows. `shift` and `mod`: the words of those two keys on this
 * computer, as the list of commands writes them.
 */
export function showOnlyTip(shift: string, mod: string): string {
  return `Show only this colour. ${otherPresses(shift, mod)}`
}

/** The line of Basic's block for the loops of the diagram, which are one line together: the arrowheads that go round them while data flows. */
export const LOOPS_LINE = 'Loops'

/** The tip of that line, with the same two keys. */
export function showOnlyLoopsTip(shift: string, mod: string): string {
  return `Show only the loops. ${otherPresses(shift, mod)}`
}

/** What a line of Basic's block does beside a click, in the words of both tips. */
function otherPresses(shift: string, mod: string): string {
  return `Hold to look. ${shift}+click or ${mod}+click for several.`
}

/** What a line of Basic's block says after the name of a shape, where data comes into the open diagram from it. */
export const FROM_OUTSIDE = `, ${OUTSIDE_THIS_DIAGRAM}`

/** What stands before the shape a mark comes from. */
export const FROM = 'from'

/** The shape a mark comes from, as a line names it: its name on one line. */
export function shapeNamed(name: string): string {
  return name.replace(/\s+/g, ' ').trim() || 'a shape with no name'
}

/** The legend's line for a mark: where work in this colour comes from. */
export function fromShape(name: string): string {
  return `${FROM} ${shapeNamed(name)}`
}

/** How the marked sources of a drawing are told from each other once "Give every source its own colour" has run. */
export interface SourcesTold {
  /** Two of them have one colour and are told by their forms (AI factory, with more sources than colours). */
  byForm: boolean
  /** How many of them look the same as another one: there were more sources than looks to give. */
  alike: number
  /** Those sources by name, as a sentence lists them ("A, B and C"). */
  named: string
}

/**
 * What "Give every source its own colour" answers: how many sources it marked, and of how many scenarios where
 * the drawing has more than one (it marks where each of them sends its work in, not the one in hand alone);
 * then how they are told apart, by colour or by colour and form, or, where there were more sources than looks
 * to give, which of them look the same and what a person does about it.
 */
export function sourcesMarked(count: number, scenarios: number, told: SourcesTold, travels: Travels): string {
  const whose = scenarios > 1 ? ` of ${scenarios} scenarios` : ''
  const marked = count === 1 ? `Marked 1 source${whose}` : `Marked ${count} sources${whose}`
  if (told.alike > 0) {
    const [looks, look] = travels === 'work' ? ['colours and forms', 'a colour and a form'] : ['colours', 'a colour']
    return `${marked}. There are more sources than ${looks}: ${told.alike} share ${look} (${told.named}). To tell them apart, select one and give it a colour of its own.`
  }
  if (count === 1) return `${marked}. What leaves it keeps its colour all the way.`
  return told.byForm ? `${marked}, each with its own colour or form. What leaves one keeps both all the way.` : `${marked}, each with its own colour. What leaves one keeps its colour all the way.`
}

/**
 * What the row answers once one choice marked several shapes: how many, and how many of the selected shapes it
 * left as they are because nothing leaves them (`apart` take no part in a run, `budgets` are budgets).
 */
export function shapesMarked(marked: number, apart: number, budgets: number): string {
  return [
    marked === 1 ? 'Marked 1 shape' : `Marked ${marked} shapes`,
    ...(apart === 0 ? [] : [apart === 1 ? '1 takes no part in a run' : `${apart} take no part in a run`]),
    ...(budgets === 0 ? [] : [budgets === 1 ? '1 is a budget, which no work passes through' : `${budgets} are budgets, which no work passes through`]),
  ].join('; ')
}

export function marksCleared(count: number): string {
  return count === 1 ? 'Took 1 mark away' : `Took ${count} marks away`
}
