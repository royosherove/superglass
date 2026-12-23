import { nameInMarks, nameInMarksWhole, nameOnOneLine, textSaid } from '../../api/labelSaid'
import { changedTo, changesInOrder, phaseBrings, RENAMED, RESIZED, thingsSaid } from '../../api/roadmapText'
import { lettersOf } from '../../model/letters'
import type { PhaseNews, PhaseNewsList, PhaseRemoval } from '../../model/phases'
import type { Phase } from '../../model/types'

/**
 * Every sentence of the phases' bar, its commands and its messages: one place for each, so that the bar, the
 * list of commands and a message never say one thing in two ways. The two words on the screen are the model
 * brief's: "Comes in with" and "Gone from" ("it stays" where a thing is gone from no phase).
 *
 * A name of the drawing in a sentence is a person's text: each sentence says it by `nameInMarks` where it stands
 * between curly marks and by `nameOnOneLine` where it has none, so that no name reads as words of the app.
 */

export const BAR_NAME = 'Phases'
export const COMES_IN_WITH = 'Comes in with'
export const GONE_FROM = 'Gone from'
export const IT_STAYS = 'it stays'
export const SEVERAL = 'several'

/** The accessible names of the picker of phases and of the bar's menu (the menu's is also the word on its button). */
export const PICKER_NAME = 'Phase'
export const MENU_NAME = 'Change phases'

export function nameOfPhase(name: string): string {
  return `Name of the phase ${nameInMarks(name)}`
}

export const ALL_AT_ONCE_TIP =
  'The drawing as the file has it. Once anything is gone from a phase, that is the factory of no single phase: the old way and the new way are both drawn.'

/** The names the first press gives the two phases it makes. */
export const FIRST_NAMES = ['Today', 'Next'] as const

export const TITLES = {
  start: 'Add phases to this drawing',
  /** `phase.start`'s title on a drawing that has phases: “Phases” is the view's name alone (src/commands/oldTitles.ts keeps the old title findable). */
  open: 'Choose a phase with the arrow keys',
  next: 'Next phase',
  back: 'Previous phase',
  everything: 'Show all phases at once',
  add: 'Add a phase',
  comesIn: 'Selected shapes come in with a phase…',
  leaves: 'Selected shapes are gone from a phase…',
  always: 'Selected shapes are there in every phase',
  takeBack: 'Take back what changes in this phase',
  same: 'Draw the selected shapes the same in every phase',
  rename: 'Rename this phase',
  earlier: 'Move this phase earlier',
  later: 'Move this phase later',
  remove: 'Remove this phase…',
} as const

export const HINTS = {
  start: 'Makes “Today” and “Next”; a window shows the drawing as of each',
  open: 'Puts the keyboard on the phases’ window or its chip; from a view that shows every phase it opens Phases first',
  next: 'Shows the drawing as of the phase after. The arrow keys go on from there',
  back: 'Shows the drawing as of the phase before. The arrow keys go on from there',
  everything: 'Shows every shape of every phase, as the file has it',
  add: 'Adds a phase after the last one and asks for its name',
  comesIn: 'They are not drawn before the phase you choose',
  leaves: 'They are not drawn from the phase you choose on',
  always: 'From the first phase on, and gone from none',
  takeBack: 'Selected shapes are then drawn as in the phase before',
  same: 'Every phase draws them as shown now',
  rename: 'Types a new name for the phase in hand',
  earlier: 'Moves the phase in hand one place towards the first',
  later: 'Moves the phase in hand one place towards the last',
  remove: 'Asks first and says where its shapes go. Nothing is deleted',
} as const

export const KEYWORDS = 'phase phases slider roadmap as-is as is to-be to be today timeline before after target future current'

/** Under a phase that "Gone from" cannot take, greyed in the field's list: why. */
export const NOT_GONE_FROM = 'What is selected comes in with this phase or a later one'

/**
 * The window's two commands, `phase.windowHide` and `phase.window`, each with why it cannot run where the other
 * can. The window's x is named by the first title, the chip's button by the second. Each has its own verbs
 * among its keywords and they share the nouns alone: a person who types "show" is never
 * led to the command that hides, nor the other way round. The list reads a hint too, so the hint of the one that
 * hides names the chip without a verb of showing.
 *
 * And the two of a window that moves, `phase.windowMove` and `phase.windowHome`, with verbs of their own (none of
 * showing or hiding). The first says what a press does (the keyboard goes to the window's grip and the arrows
 * move it); it is longer than "Put the window back as it opens", which the word "window" led to before it. No key
 * of a move is a function key: a Mac reaches each.
 * The second says "Return", not "Put … back": "put in" and "back as before" lead to other commands in the list.
 *
 * And the one of the chip, `phase.chipCorner`: it names the chip by the words on it and has ONE word of its own,
 * "corner": until that is typed it stands behind every other row of the list (its family in
 * src/commands/palette/stepsAside.ts), so what is typed for the window leads where it led.
 */
const WINDOW_NOUNS = 'window bar'
/** The words IN SIGHT on the chip's button: a verb, so a person who never saw the x pressed knows what a press does. */
export const SHOW_PHASES = 'Show phases'
/** The grip's name in the window's head: what a pull at the head does (the kit says how after it). */
export const MOVE_WINDOW = 'Move the phases’ window'
export const WINDOW = {
  hide: { title: 'Hide the phases’ window', hint: 'Leaves a small chip in a corner of the drawing', cannot: 'The phases’ window is not in sight: show it first', keywords: `hide close put away x ${WINDOW_NOUNS}` },
  show: { title: 'Show the phases’ window', hint: 'Shows it again; where every phase is drawn it opens Phases first', cannot: 'The phases’ window is in sight already', keywords: `show open bring back chip ${WINDOW_NOUNS}` },
  move: { title: `${MOVE_WINDOW} with the arrow keys`, hint: 'Or drag the window by its top', keywords: `move drag carry grip arrows ${WINDOW_NOUNS}` },
  corner: { title: `Put “${SHOW_PHASES}” in the next corner`, hint: 'Each run takes it one corner on, clockwise', cannot: 'The phases’ window is in sight: hide it first', elsewhere: `“${SHOW_PHASES}” is not in this view: open Phases first`, keywords: 'corner chip' },
  home: { title: 'Return the phases’ window to its place', hint: 'At the top of the drawing, where it first stood', cannot: 'The phases’ window is in its place already', keywords: `home reset first top place ${WINDOW_NOUNS}` },
} as const

/** Why a command cannot run now, each an instruction. */
export const NO_PHASES = 'This drawing has no phases yet'
export const NO_PHASE_IN_HAND = 'Choose a phase first'
export const NOTHING_SELECTED = 'Select shapes or connectors first'
export const NO_SHAPES_SELECTED = 'Select shapes first'
export const NO_LATER_PHASE_SHOWN = 'Show a later phase first'
export const SAME_ALREADY = 'The selected shapes are the same in every phase already'
/** The view of phases as a sentence names it: by its tab. */
const THE_TAB = 'the tab “Phases”'
export const OPEN_PHASES_FIRST = `Open ${THE_TAB} first`
export const AT_THE_FIRST = 'This is the first phase'
export const AT_THE_LAST = 'This is the last phase'

/**
 * What "Next phase" (1) and "Previous phase" (-1) say where there is none, the phase in hand by its name: at the
 * last phase also what makes the next one, by that command's own title.
 */
export function atTheEnd(name: string, by: 1 | -1): string {
  return by === 1 ? `${nameInMarks(name)} is the last phase. “${TITLES.add}” makes the next one.` : `${nameInMarks(name)} is the first phase.`
}

/**
 * The room of a name where it stands with its place (“Pilot, 2 of 6”) and in a message that holds two names:
 * sixteen letters as a person sees them. Side by side on the bar a name has the room of its row (./barMath.ts).
 */
export const NAME_ROOM = 16
/** The room of a name in a message of the page that says one name: forty letters. */
export const NAME_ROOM_ALONE = 40
/**
 * The longest letter that a name is said with, in UTF-16 units: an emoji of four people with their skin tones
 * takes nineteen. A longer one is a letter with a column of marks laid on it, which would be drawn over the page.
 */
const LETTER_MOST = 32

/**
 * A name where a line has room for `room` letters: the name as it is where it has no more, else its first
 * letters and the app's one ellipsis in that room (the whole name stands in a tooltip where there is one). The
 * letters are those a person sees (`lettersOf`): an emoji of several parts, a flag of two letters and a letter
 * with an accent laid on it stay whole or go whole. A letter longer than `LETTER_MOST` ends the name before it.
 */
export function shortName(name: string, room = NAME_ROOM): string {
  // A letter is a unit at the least: a name of no more units than the room has no more letters, and the segmenter is not asked.
  if (name.length <= room) return name
  const kept: string[] = []
  for (const letter of lettersOf(name)) {
    if (kept.length === room || letter.length > LETTER_MOST) return `${kept.slice(0, room - 1).join('').trimEnd()}…`
    kept.push(letter)
  }
  return name
}

/** The room of a phase's name in a sentence of the app that says another thing beside it and is 120 letters at the most. */
const NAME_ROOM_IN_SENTENCE = 32
/** The room of the shape's name in the sentence of a move from a phase on, beside the phase's: the two in 120 letters. */
const MOVED_NAME_ROOM = 31

/**
 * A name between its marks, in a room of `most` letters as it is said: a mark that is written out by its number takes six
 * letters, so a name that those make longer than the room is said by fewer of its letters. The cut is of the
 * name as typed: no written-out mark is cut in half, and a name with no such mark is cut as it always was.
 */
export function nameInRoom(name: string, most = NAME_ROOM_IN_SENTENCE): string {
  for (let room = most; ; room -= 1) {
    const cut = shortName(name, room)
    const said = nameInMarks(cut)
    if (room === 1 || said.length - '“”'.length <= Math.max(most, cut.length)) return said
  }
}

/** A phase's place among the phases, counted from 1: "2 of 6". */
export function placeOf(at: number, count: number): string {
  return `${at + 1} of ${count}`
}

/** The picker where the names do not fit: "Pilot, 2 of 6". */
export function placeLine(name: string | undefined, at: number, count: number): string {
  return name === undefined ? `All ${count} phases` : `${nameOnOneLine(shortName(name))}, ${placeOf(at, count)}`
}

/**
 * Every line the picker of one name can say of these phases, one a line: each phase with its place, and all of
 * them at once. The widest of them is the room the name keeps, so nothing beside it moves as the phases are stepped.
 */
export function placeLines(names: readonly string[]): string {
  return [...names.map((name, at) => placeLine(name, at, names.length)), placeLine(undefined, -1, names.length)].join('\n')
}

export function everythingOf(name: string): string {
  return `Showing everything of ${nameInMarks(name)}.`
}

function nothingThere(name: string): string {
  return `Nothing is there yet in ${nameInMarks(name)}`
}

/** Why "Show everything" has nothing to bring back while a phase holds the stage alone: an empty stage is nothing, not everything. */
export function allOfPhaseShows(name: string, emptyStage: boolean): string {
  return emptyStage ? nothingThere(name) : `Everything of ${nameInMarks(name)} is showing`
}

function listCount(list: PhaseNewsList): number {
  return list.shapes.length + list.connectors.length
}

/**
 * What the phase in hand brings, in words: "Pilot: 4 new, 1 taken away, 2 changed"; the first phase, where the
 * drawing starts, says what it holds. The words after the name are the roadmap's and the design document's too:
 * ONE reader, `phaseBrings` of src/api/roadmapText.ts. A phase with nothing of the open diagram on the stage
 * says so.
 */
export function newsLine(name: string, news: PhaseNews, first: boolean, emptyStage: boolean): string {
  return emptyStage ? `${nothingThere(name)}.` : `${nameOnOneLine(name)}: ${phaseBrings(news, first)}`
}

export const ALL_AT_ONCE_LINE = 'Every phase is drawn and checked together. Press a phase to see it.'

/** What the line while presenting says on the slide after the last phase, by the name its seat registered (./barParts.ts: "Roadmap"). */
export function afterLastPhase(slide: string): string {
  return `${slide}, after the last phase.`
}

/** The first card, under the bar, after the first press: it names the phase in hand, the second until a person takes another. */
export function firstCard(first: string, inHand: string): string {
  return `Everything drawn so far is in ${nameInMarks(first)}. What you draw now comes in with ${nameInMarks(inHand)}. Select shapes and choose “${COMES_IN_WITH}” to move them.`
}
/** The first card where what is drawn is there from the first: the first phase is in hand (a drawing that had no shape at the first press) or none is. */
export function firstCardFromTheFirst(first: string, second: string): string {
  return `What you draw now is in ${nameInMarks(first)}. When today’s factory is drawn, press ${nameInMarks(second)}: what you draw then comes in with ${nameInMarks(second)}.`
}
export const GOT_IT = 'Got it'

/** The one bridge from the marks to the phases, by a person's press: the marks themselves do not change. */
export function plannedOffer(count: number, second: string): string {
  return `${count} ${count === 1 ? 'shape is' : 'shapes are'} marked planned: have ${count === 1 ? 'it' : 'them'} come in with ${nameInMarks(second)}`
}

/**
 * What a run is of, on a drawing that is the factory of no single phase: said by the status line of AI factory
 * while a run of the whole drawing is on the stage, so not where a phase holds the stage and the run is of that
 * phase (./statusVoice.ts). Never over the drawing.
 */
export const RUN_OF_ALL = 'This run is of all phases at once.'

/**
 * Said in the status line when shapes are drawn where the stage shows every phase: which phase they are of, where
 * that is set, and where a person draws into a later phase.
 */
export function fromTheFirstSays(count: number): string {
  const ofTheFirst = count === 1 ? `This shape is there from the first phase. Its options say “${COMES_IN_WITH}”.` : `These shapes are there from the first phase. Their options say “${COMES_IN_WITH}”.`
  return `${ofTheFirst} To draw into a later phase, open ${THE_TAB}.`
}

/**
 * Said in the status line after shapes that were there in an earlier phase are moved in the file itself while a
 * later phase is in hand (a move, Align or Space evenly that takes a zone along, Arrange, a zone set by the
 * fields of a place): the one shape's name (none: it is counted), or how many. Such a move is not the phase's.
 */
export function movedInEveryPhaseSays(name: string | undefined, shapes: number): string {
  return `${shapes === 1 && name ? `“${name}”` : thingsSaid(shapes, 0)} moved in every phase.`
}

/**
 * Said in the status line after shapes that were there in an earlier phase are resized or turned while a later
 * phase is in hand, where the act is of every phase (a zone, a bar of a Sankey, a shape whose size follows what
 * it holds, every turn): the one shape's name (none: it is counted), or how many. Such an act is not the phase's.
 */
function didInEveryPhaseSays(name: string | undefined, shapes: number, did: 'resized' | 'turned'): string {
  return `${shapes === 1 && name ? nameInRoom(name) : thingsSaid(shapes, 0)} ${did} in every phase.`
}

export const resizedInEveryPhaseSays = (name: string | undefined, shapes: number): string => didInEveryPhaseSays(name, shapes, 'resized')
export const turnedInEveryPhaseSays = (name: string | undefined, shapes: number): string => didInEveryPhaseSays(name, shapes, 'turned')

/**
 * Said in the status line after shapes that were there in an earlier phase are moved from the phase in hand on:
 * the one shape's name (none: it is counted), or how many, and the phase. 120 letters at the most whatever the
 * two names.
 */
export function movedFromPhaseOnSays(name: string | undefined, shapes: number, phase: string): string {
  const one = shapes === 1
  return `${one && name ? nameInRoom(name, MOVED_NAME_ROOM) : thingsSaid(shapes, 0)} moved from ${nameInRoom(phase)} on. Earlier phases keep ${one ? 'it where it was' : 'them where they were'}.`
}

/**
 * The half of a message that says a change counts from the phase in hand on, after what changed: the phase in
 * its marks, and what earlier phases keep of the one thing or of the several.
 */
export function fromPhaseOnSays(phase: string, one: boolean): string {
  return `from ${nameInRoom(phase)} on. Earlier phases keep ${one ? 'it as it was' : 'them as they were'}.`
}

/** The room of a shape's name in the sentence of a size or of a name from a phase on (the two words are as long): with a phase's name in its own room the sentence keeps to 120 letters. */
const RESIZED_NAME_ROOM = 32

/** The one shape's name (none: it is counted), or how many, then what was done to them from the phase on. */
function didFromPhaseOnSays(did: 'resized' | 'renamed', name: string | undefined, shapes: number, phase: string): string {
  const one = shapes === 1
  return `${one && name ? nameInRoom(name, RESIZED_NAME_ROOM) : thingsSaid(shapes, 0)} ${did} ${fromPhaseOnSays(phase, one)}`
}

/**
 * Said in the status line after shapes that were there in an earlier phase are resized from the phase in hand
 * on: the one shape's name (none: it is counted), or how many, and the phase. 120 letters at the most whatever
 * the two names.
 */
export function resizedFromPhaseOnSays(name: string | undefined, shapes: number, phase: string): string {
  return didFromPhaseOnSays('resized', name, shapes, phase)
}

/**
 * Said in the status line after shapes that were there in an earlier phase are renamed from the phase in hand
 * on: the one shape by the name that the phase in hand now draws (none: it is counted), or how many, and the
 * phase. 120 letters at the most whatever the two names.
 */
export function renamedFromPhaseOnSays(name: string | undefined, shapes: number, phase: string): string {
  return didFromPhaseOnSays('renamed', name, shapes, phase)
}

/** The half of a message that says a change was taken away, after the one thing or the several: nothing of a later phase is left. */
export function sameAgainSays(one: boolean): string {
  return `${one ? 'is' : 'are'} the same in every phase again.`
}

/**
 * A line of the options of a shape that changes from a later phase on: the phase between its marks, then what
 * changes there, in one order: the sort of shape that it is from then on (`to`: the one word that the model has
 * for it), that it stands elsewhere, that it has another size, and that it bears another name.
 */
export function changesFromSays(phase: string, to: string | undefined, moved: boolean, resized = false, renamed = false): string {
  const what = [...(to === undefined ? [] : [changedTo(to)]), ...(moved ? ['moved'] : []), ...(resized ? [RESIZED] : []), ...(renamed ? [RENAMED] : [])]
  return `From ${nameInRoom(phase, NAME_ROOM_ALONE)} on: ${changesInOrder(what)}.`
}

/** The button beside such a line: a press takes away what the shape says from that phase on. */
export const TAKE_IT_BACK = 'Take it back'

/** The most letters of the message after that press, with its key written out. */
const TAKEN_BACK_MOST = 120

/**
 * A message about shapes that Undo turns back: one shape by its name with no marks round it, several by their
 * count; then what became of them (`what`, said of one or of several, with the room that a phase's name has
 * in it); then the key that turns it back (`undoKey`: Undo's key as the page prints it; where it prints none
 * the command is named). 120 letters at the most whatever the names: the name of the shape gives its letters
 * first, then the name of the phase.
 */
function shapesSay(names: readonly string[], what: (one: boolean, phaseRoom: number) => string, undoKey: string | undefined): string {
  const one = names.length === 1
  const say = (who: string, phaseRoom: number): string => `${who} ${what(one, phaseRoom)} ${undoKey ?? 'Undo'} turns it back.`
  const who = (room: number): string => (one ? nameOnOneLine(shortName(names[0], room)) : thingsSaid(names.length, 0))
  for (let phaseRoom = NAME_ROOM_IN_SENTENCE; ; phaseRoom -= 1) {
    for (let room = one ? Math.max(1, TAKEN_BACK_MOST - say('', phaseRoom).length) : 1; room >= 1; room -= 1) {
      const said = say(who(room), phaseRoom)
      if (said.length <= TAKEN_BACK_MOST || (room === 1 && phaseRoom === 1)) return said
    }
  }
}

/**
 * Said after "Take it back" and after the command that takes back what the selected shapes change in the phase
 * shown: the one shape by its name, or how many, then that it no longer changes from the phase on or, where
 * nothing of a later phase is left in any (`phase` undefined), that it is the same in every phase again.
 */
export function takenBackSays(shapes: string | readonly string[], phase: string | undefined, undoKey: string | undefined): string {
  const what = (one: boolean, room: number): string => (phase === undefined ? sameAgainSays(one) : `no longer ${one ? 'changes' : 'change'} from ${nameInRoom(phase, room)} on.`)
  return shapesSay(typeof shapes === 'string' ? [shapes] : shapes, what, undoKey)
}

/**
 * Said after the command that draws the selected shapes the same in every phase: with a later phase on the
 * stage, that every phase now draws them as that phase shows them (no shape moves on the stage, so the message
 * names the phase); with none (`phase` undefined), that they are the same in every phase again.
 */
export function sameInEverySays(names: readonly string[], phase: string | undefined, undoKey: string | undefined): string {
  const what = (one: boolean, room: number): string =>
    phase === undefined ? sameAgainSays(one) : `${one ? 'is' : 'are'} now drawn in every phase as ${nameInRoom(phase, room)} shows ${one ? 'it' : 'them'}.`
  return shapesSay(names, what, undoKey)
}

/** Why the command that takes back what changes in the phase shown cannot run on this selection: the phase between its marks. */
export function noneChangesIn(phase: string): string {
  return `No selected shape changes in ${nameInRoom(phase)}`
}

/** A sentence of a message about a thing that was changed for every phase: the later phase that still draws it as something else, and as what. */
export function stillFromSays(phase: string, what: string): string {
  return `From ${nameInRoom(phase)} on it is still ${what}.`
}

/**
 * Said in the status line after shapes that the phase in hand drew as a ready-made shape are made a plain outline
 * there: the outline has the colours of the shape itself, not those of the ready-made shape, because a shape has
 * its colours in every phase. The one shape's name (none: it is counted), or how many.
 */
export function ownColoursSays(name: string | undefined, shapes: number): string {
  const one = shapes === 1
  return `${one && name ? nameInRoom(name) : thingsSaid(shapes, 0)} ${one ? 'keeps its' : 'keep their'} own colours: a shape has one look in every phase.`
}

/** The most letters of a sentence of the status line. */
const SENTENCE_MOST = 120

/**
 * Said in the status line after things that were there in an earlier phase change, while a later phase is in
 * hand, in what is the same in every phase: the look of a shape, a zone, the text of a sticky note; the name,
 * the look and the ends of a connector. The one thing's name (none: it is counted), or how many, then what does
 * not change by phase: of shapes, or of a connector where connectors alone changed. A shape's name is not among
 * them: it counts from the phase on (`renamedFromPhaseOnSays`). 120 letters at the most whatever the name.
 */
export function changedInEveryPhaseSays(name: string | undefined, shapes: number, connectors: number): string {
  const says = (things: string): string => `${things} changed in every phase: ${shapes > 0 ? 'looks, zones and the text of a sticky note do not change by phase' : 'a connector has one name, look and pair of ends'}.`
  return says(shapes + connectors === 1 && name ? nameInRoom(name, SENTENCE_MOST - says('“”').length) : thingsSaid(shapes, connectors))
}

/**
 * Why the model refuses a change of the phases, as the page says it: the model's own sentence, which sets a name
 * between curly marks that it cannot close, with each mark that is not seen written out by its number, as the
 * answer to an operation says it.
 */
export const refusalSays = (why: string): string => textSaid(why)

/* ------------------------------------------------------------- giving a phase */

export interface MarksSaid {
  shapes: number
  connectors: number
  /** The phase chosen, by name; null: the first phase ("comes in") or none ("gone from"). */
  phase: string | null
  /** The phase to press to see them, when they left the stage. */
  press?: string
}

function verb(said: MarksSaid, one: string, many: string): string {
  return said.shapes + said.connectors === 1 ? one : many
}

export function nowComeInWith(said: MarksSaid, first: string): string {
  const things = thingsSaid(said.shapes, said.connectors)
  const where = said.phase === null ? `${things} ${verb(said, 'is', 'are')} now there from ${nameInMarks(first)} on.` : `${things} now ${verb(said, 'comes', 'come')} in with ${nameInMarks(said.phase)}.`
  return said.press ? `${where} Press ${nameOnOneLine(said.press)} to see ${verb(said, 'it', 'them')}.` : where
}

export function nowGoneFrom(said: MarksSaid): string {
  const things = thingsSaid(said.shapes, said.connectors)
  const where = said.phase === null ? `${things} now ${verb(said, 'stays', 'stay')}: gone from no phase.` : `${things} ${verb(said, 'is', 'are')} now gone from ${nameInMarks(said.phase)}.`
  return said.press ? `${where} Press ${nameOnOneLine(said.press)} to see ${verb(said, 'it', 'them')}.` : where
}

export function nowAlways(said: MarksSaid): string {
  return `${thingsSaid(said.shapes, said.connectors)} ${verb(said, 'is', 'are')} now there in every phase.`
}

export const AS_IT_WAS = 'Nothing changed: that is how it was already.'

/** After a choice that part of a selection could not take (the model refuses it for them): what was left, and where it is now. */
export function leftAsItWas(shapes: number, connectors: number): string {
  const one = shapes + connectors === 1
  return `${thingsSaid(shapes, connectors)} ${one ? 'is' : 'are'} left as ${one ? 'it was' : 'they were'} and ${one ? 'is' : 'are'} selected now: “${GONE_FROM}” takes a later phase than “${COMES_IN_WITH}”.`
}

/* ------------------------------------------------- Delete with a later phase in hand */

/** What Delete left in the phases before: the one shape's name (none: it is counted), and how many shapes and connectors. */
export interface StayedBefore {
  name?: string
  shapes: number
  connectors: number
}

/**
 * What Delete says of the things it leaves in the phases before, while a later phase is in hand: "“Ticket” is
 * gone from “Scale”. It stays in earlier phases." · "2 shapes and 1 connector are gone from “Scale”. They stay
 * in earlier phases."
 */
export function staysBeforeSays({ name, shapes, connectors }: StayedBefore, phase: string): string {
  const one = shapes + connectors === 1
  const things = one && shapes === 1 && name ? nameInMarks(name) : thingsSaid(shapes, connectors)
  return `${things} ${one ? 'is' : 'are'} gone from ${nameInMarks(phase)}. ${one ? 'It stays' : 'They stay'} in earlier phases.`
}

/**
 * Where Delete took a thing from, said after what went, when every phase is drawn and the thing was in more than
 * one: "Deleted Ticket and 1 connector from every phase."
 */
export const FROM_EVERY_PHASE = 'from every phase'

/** The way back after that sentence, where nothing was deleted beside: "⌘Z puts it back." `undoKey`: Undo's key as the page prints it; where it prints none the command is named. */
export function undoPutsBack({ shapes, connectors }: StayedBefore, undoKey: string | undefined): string {
  return `${undoKey ?? 'Undo'} puts ${shapes + connectors === 1 ? 'it' : 'them'} back.`
}

/* --------------------------------------------------------------- a pick moves the phase */

/** A row of a list for a thing that is not there as of the phase on the stage: where it is. A pick of it moves the phase there. */
export function comesInWith(phase: string): string {
  return `${COMES_IN_WITH} ${nameInMarks(phase)}`
}

export function goneFrom(phase: string): string {
  return `${GONE_FROM} ${nameInMarks(phase)}`
}

export function showingWhereComes(phase: string, thing: string): string {
  return `Showing ${nameInMarks(phase)}, where ${nameOnOneLine(thing)} comes in.`
}

export function showingWhereStill(phase: string, thing: string): string {
  return `Showing ${nameInMarks(phase)}, the last phase with ${nameOnOneLine(thing)}.`
}

/* ------------------------------------------------------------------- the list */

export function nextName(taken: readonly string[]): string {
  const names = new Set(taken.map((name) => name.trim().toLowerCase()))
  let n = taken.length + 1
  while (names.has(`phase ${n}`)) n += 1
  return `Phase ${n}`
}

function counted(n: number): string {
  return n === 1 ? '1 shape or connector' : `${n} shapes and connectors`
}

/** Things as a sentence counts them; `one`: a single thing. */
interface Things {
  things: string
  one: boolean
}

/** Things said shapes apart from connectors where the model's news lists them, else by the plan's one count. */
function listed(list: PhaseNewsList, planned: number): Things {
  const n = listCount(list)
  return n > 0 ? { things: thingsSaid(list.shapes.length, list.connectors.length), one: n === 1 } : { things: counted(planned), one: planned === 1 }
}

/** What the removed phase took away goes with its changes: it is gone from the phase that takes them. */
function goneFromHeir(name: string, { things, one }: Things, heir: string): string {
  return `${things} ${one ? 'is' : 'are'} gone from ${nameInMarks(name)}. ${one ? 'It' : 'They'} will be gone from ${nameInMarks(heir)}.`
}

/** A list without the things a removal deletes. */
function notDeleted(list: PhaseNewsList, deleted: PhaseNewsList): PhaseNewsList {
  const stays = (gone: PhaseNewsList['shapes']) => (thing: PhaseNewsList['shapes'][number]) => !gone.some((other) => other.id === thing.id && other.diagram === thing.diagram)
  return { shapes: list.shapes.filter(stays(deleted.shapes)), connectors: list.connectors.filter(stays(deleted.connectors)) }
}

/** How many things a sentence still names one by one. */
const NAMED_AT_MOST = 3

/**
 * What a way of removing a phase deletes, said before the press: counted, and by name where they are few. "1
 * connector is in no other phase and will be deleted: “Build to Review”." Nothing where the way deletes nothing.
 */
export function willBeDeleted(deleted: PhaseNewsList): string | undefined {
  const count = listCount(deleted)
  if (count === 0) return undefined
  return `${thingsSaid(deleted.shapes.length, deleted.connectors.length)} ${count === 1 ? 'is' : 'are'} in no other phase and will be deleted${byName([...deleted.shapes, ...deleted.connectors])}.`
}

/**
 * The end of a sentence that names things one by one: ": “A”, “B”" where they are few, nothing where they are more.
 * Each name is said as every name of this file that stands between curly marks (`nameInMarks`): on one line, by
 * its first 48 characters where it is longer, with a mark that is not seen written out by its number, and a curly
 * mark in it as the single one, so that it cannot close its place.
 */
function byName(things: PhaseNewsList['shapes']): string {
  return things.length > NAMED_AT_MOST ? '' : `: ${things.map((thing) => nameInMarks(thing.name)).join(', ')}`
}

/**
 * The changes of shape that are lost with a removed phase, said before the press: counted, with the shapes they
 * are of by name where those are few. "1 change of shape will be lost: “Review”." Nothing where none is lost.
 */
export function shapeChangesGo({ changes, shapes }: PhaseRemoval['shapeChangesGone']): string | undefined {
  if (changes === 0) return undefined
  return `${changes} ${changes === 1 ? 'change' : 'changes'} of shape will be lost${byName(shapes)}.`
}

/**
 * The places of a later phase that are lost with a removed phase, said as the changes of shape are.
 * "1 move from a phase on will be lost: “Build”." Nothing where none is lost.
 */
export function placesGo({ places, shapes }: PhaseRemoval['placesGone']): string | undefined {
  if (places === 0) return undefined
  return `${places} ${places === 1 ? 'move' : 'moves'} from a phase on will be lost${byName(shapes)}.`
}

/**
 * The sizes of a later phase that are lost with a removed phase, a shape counted once, said as the moves are.
 * "1 resize from a phase on will be lost: “Build”." Nothing where none is lost.
 */
export function sizesGo(shapes: PhaseRemoval['sizesGone']): string | undefined {
  if (shapes.length === 0) return undefined
  return `${shapes.length} ${shapes.length === 1 ? 'resize' : 'resizes'} from a phase on will be lost${byName(shapes)}.`
}

/**
 * The shapes that are resized from the removed phase on and keep that size from the phase that takes its changes.
 * "1 shape resized from “Pilot” on will be resized from “Scale” on: “Build”." Nothing where there is none.
 */
export function sizesFollowSay(shapes: PhaseRemoval['sizesFollow'], name: string, heir: string): string | undefined {
  if (shapes.length === 0) return undefined
  return `${thingsSaid(shapes.length, 0)} ${RESIZED} from ${nameInMarks(name)} on will be ${RESIZED} from ${nameInMarks(heir)} on${byName(shapes)}.`
}

/** What is gone from no phase any more: gone from the removed LAST phase, or only in the removed one (it would be in no phase). */
function noLongerGone(name: string, plan: PhaseRemoval, news: PhaseNews, after: string | undefined, before: string | undefined): string {
  if (after === undefined) return `${listed(news.leaves, plan.noLongerLeave).things} gone from ${nameInMarks(name)} will be gone from no phase.`
  return `${counted(plan.noLongerLeave)} that ${plan.noLongerLeave === 1 ? 'was' : 'were'} only in ${nameInMarks(name)} will be there ${before === undefined ? 'in every phase' : `from ${nameInMarks(after)} on`}.`
}

/**
 * The question before a phase is removed, for one way of merging its changes. WHETHER a sentence is said is the model's plan (`planRemovePhase`, counts
 * of the things that name the phase); HOW MANY it says is the model's news of the phase, shapes apart from
 * connectors, which is the count the bar says beside it ("Pilot: 6 new"): a connector that comes in with its end
 * is among them. What the way deletes is said apart, and is counted in no other sentence. `after` is the phase
 * after the removed one, `before` the one before it, `taker` the one of the two that the way merges into (none
 * where no way is given): a size that counts from the removed phase on is said to count from that one on.
 */
export function removalSays(name: string, plan: PhaseRemoval, news: PhaseNews, after: string | undefined, before: string | undefined, taker?: string): string[] {
  const says: string[] = []
  const heir = plan.comeSooner > 0 ? before : after
  const coming = plan.comeLater + plan.comeSooner
  if (coming > 0 && heir) {
    const holds = listed(news.comes, coming)
    const moves = listed(notDeleted(news.comes, plan.deleted), coming)
    says.push(`${nameInMarks(name)} holds ${holds.things}. ${moves.things === holds.things ? (holds.one ? 'It' : 'They') : `${moves.things} of them`} will come in with ${nameInMarks(heir)}.`)
  }
  if (plan.leaveLater > 0 && after) says.push(goneFromHeir(name, listed(news.leaves, plan.leaveLater), after))
  if (plan.leaveSooner > 0 && before) says.push(goneFromHeir(name, listed(notDeleted(news.leaves, plan.deleted), plan.leaveSooner), before))
  if (plan.noLongerLeave > 0) says.push(noLongerGone(name, plan, news, after, before))
  const deleted = willBeDeleted(plan.deleted)
  if (deleted) says.push(deleted)
  if (plan.changesGone > 0) says.push(`${plan.changesGone} changed ${plan.changesGone === 1 ? 'number' : 'numbers'} of ${nameInMarks(name)} will be lost.`)
  const shapeChanges = shapeChangesGo(plan.shapeChangesGone)
  if (shapeChanges) says.push(shapeChanges)
  const places = placesGo(plan.placesGone)
  if (places) says.push(places)
  const sizes = sizesGo(plan.sizesGone)
  if (sizes) says.push(sizes)
  const follow = taker === undefined ? undefined : sizesFollowSay(plan.sizesFollow, name, taker)
  if (follow) says.push(follow)
  if (says.length === 0) says.push(`Nothing comes in with ${nameInMarks(name)} and nothing is gone from it.`)
  return says
}

export function removeTitle(name: string): string {
  return `Remove the phase ${nameInMarks(name)}?`
}
const NOTHING_DELETED = 'No shape and no connector is deleted.'
/** The question's last line. `undoKey` is the key of Undo as the app says it, in brackets, or nothing; `deletes`: a way of the question deletes something. */
export function undoBringsBack(undoKey: string, deletes: boolean): string {
  return deletes ? `Undo${undoKey} brings the phase back, and everything that was deleted with it.` : `${NOTHING_DELETED} Undo${undoKey} brings the phase back.`
}
export const REMOVE_IT = 'Remove the phase'
export const KEEP_IT = 'Keep it'

/** A way of the question, on its button and over its counts: the phase that takes the removed phase's changes. */
export function mergeInto(phase: string): string {
  return `Merge into ${nameInMarks(phase)}`
}

/** After the removal. `into`: the phase the changes were merged into, none where the only phase was removed; `deleted`: what went with the phase, in the question's own counts. */
export function removedSays(name: string, into: string | undefined, deleted: PhaseNewsList): string {
  const one = listCount(deleted) === 1
  const went = listCount(deleted) === 0 ? NOTHING_DELETED : `${thingsSaid(deleted.shapes.length, deleted.connectors.length)} that ${one ? 'was' : 'were'} in no other phase ${one ? 'was' : 'were'} deleted.`
  return [`Removed the phase ${nameInMarks(name)}.`, into === undefined ? '' : `Its changes are merged into ${nameInMarks(into)}.`, went].filter((part) => part !== '').join(' ')
}

/* --------------------------------------------------------------- the story in hand */

/** The button beside that line, where a story fits: one press takes it in hand, and the check and "Play" are of it. */
export const SWITCH_STORY = 'Switch to that story'

/** The one line when the story in hand has steps that cannot happen as of the phase shown. */
export function storyDoesNotFit(story: string, phase: string, fits: string | undefined): string {
  const cannot = `The story ${nameInMarksWhole(story)} has steps that cannot happen in ${nameInMarks(phase)}.`
  return fits === undefined ? cannot : `${cannot} ${nameInMarksWhole(fits)} fits.`
}

/**
 * A sentence of a run with the phase that the run is of at its end, ", as of “Pilot”", in `most` letters at the
 * most: the sentence is cut to make room and the clause stands whole. A full stop that ends the sentence ends it
 * still. The sentence as it is where there is none, where the run is of no phase, and where the name would leave
 * the sentence less than half of the room.
 */
export function saidAsOfPhase(sentence: string, phase: Pick<Phase, 'name'> | null, most: number): string {
  if (sentence === '' || phase === null) return sentence
  const stop = sentence.endsWith('.') ? '.' : ''
  const clause = `, as of ${nameInMarks(phase.name)}${stop}`
  const room = most - clause.length
  if (room < most / 2) return sentence
  const before = sentence.slice(0, sentence.length - stop.length)
  return `${before.length > room ? `${before.slice(0, room - 1).trimEnd()}…` : before}${clause}`
}
