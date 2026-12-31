import { nameInMarks, nameInMarksWhole } from '../../api/labelSaid'
import type { Slides } from '../../commands/slides'
import { PLAY_KEY } from '../../factory/words/playKey'
import { NAME } from '../../name.mjs'
import { RECORD, RECORDINGS } from '../record/recordWords'

/**
 * The words of the modes a person can put the window in (the factory on the whole screen, presenting, and
 * building without distractions, which hides most of the windows): ONE table
 * of what each is called, and each sentence that says how to leave it. The commands
 * (src/commands/defs/modes.ts), the top bar's buttons (./ModeButtons.tsx), the line while presenting
 * (./ModeNote.tsx) and the two corners while building without distractions (./ModeStatus.tsx, ./ModeStage.tsx)
 * read their words here and write none of their own.
 */

/** A mode: the command that turns it on and, run again, off; and its name, which is also the word on its button. */
export interface ModeWords {
  command: string
  title: string
}

/** The modes, in the order of their buttons in the top bar. */
export const MODES = {
  fullScreen: { command: 'view.fullScreen', title: 'Full screen' },
  // The command is the AI factory's own (src/commands/defs/factory.ts): its title there is this word.
  present: { command: 'factory.present', title: 'Present' },
  buildOnly: { command: 'view.buildOnly', title: 'Distraction-free build' },
  // Basic's: it has no button in the top bar. Its tab stands after "Basic" in the simple interface (src/ui/lean/TopLine.tsx).
  record: { command: 'view.record', title: RECORD },
} as const satisfies Record<string, ModeWords>

/** The name, for a screen reader, of the bar at the bottom right of the stage that holds the two a room is shown with. */
export const STAGE_MODES = 'Full screen and presenting'

/* ------------------------------------------------------------------ full screen */

/** What the palette finds "Full screen" by, beside its title: the words a person types, and those on its lit button. */
export const FULL_SCREEN_KEYWORDS = 'fullscreen whole screen maximise maximize f11 big projector leave exit'
export const FULL_SCREEN_HINT = 'The app on the whole screen, with everything where it is'
/** On its button and in its tooltip while the page has the whole screen: what a press does then. */
export const LEAVE_FULL_SCREEN = 'Leave full screen'
/** Why it is greyed while presenting, which has the whole screen itself. */
export const FULL_SCREEN_WHILE_PRESENTING = 'Presenting has the whole screen: Esc ends it'
/** Said when the browser refuses: it gives the whole screen only in answer to a click or a key. */
export const FULL_SCREEN_REFUSED = 'The browser did not give the whole screen: press the button or the key.'

/**
 * Said as full screen starts: how to leave it. `key` is the command's key as the keyboard prints it. Where the
 * browser keeps Escape for the page (`escapeKept`), a press of Esc is the app's key and holding it leaves; where
 * it does not, Esc leaves at once, as in every app.
 */
export function fullScreenStarted(key: string, escapeKept: boolean): string {
  return escapeKept ? `Full screen. ${key} leaves it. Hold Esc to leave too.` : `Full screen. ${key} or Esc leaves it.`
}

/* ------------------------------------------------------------------- presenting */

/** The tooltip of "Present" in AI factory: what a press will present, by the name the strip shows for the scenario in hand. */
export function presentTip(scenario: string): string {
  return `Present ${nameInMarksWhole(scenario)}`
}

/** The tooltip of "Present" in Basic, which has no scenario: the drawing is what is presented. */
export const PRESENT_DRAWING_TIP = 'Present this drawing'

/** What a slide is called: a step of the run in AI factory, a saved view of the drawing in Basic. */
type SlideWord = Slides['word']

/**
 * What the key of Play is said to do while presenting, by the slides that are walked: it plays a run by itself
 * where a slide is a step, and plays and pauses the data flow where a slide is a saved view. No button of Play
 * stands on the bare stage, so the sentence of the keys is where a person learns it. The sentence of the phases
 * names no key of Play.
 */
const KEY_OF_PLAY: Partial<Record<SlideWord, string>> = { step: 'plays by itself', view: 'plays and pauses' }

/**
 * What is said for three seconds when presenting starts: the right button and the keys, for the slides of the
 * interface that is presented. The chrome tells this message by its first word (`saysPresentingKeys` in
 * src/ui/chrome/toastList.ts): it must go on beginning "Presenting. ". Where presenting starts inside the
 * diagram of a shape (`inside`), Esc leaves that diagram before it ends presenting, and the sentence says so.
 *
 * The sentence of a view has 95 letters, 121 inside a diagram: counted against the pop-up card that says it
 * (at most 520 px wide, src/ui/chrome/chrome.css), where it takes no more lines than the sentence of a step
 * at any size of the text. A longer sentence of a view is counted against that card again.
 */
export function presentingKeys(slide: SlideWord, inside = false): string {
  const does = KEY_OF_PLAY[slide]
  const plays = does === undefined ? '' : ` ${PLAY_KEY} ${does},`
  const esc = inside ? 'Esc leaves this diagram, then ends' : 'Esc ends'
  return `Presenting. Right click or → for the next ${slide}, ← to go back,${plays} ${esc}.`
}

/** What the line while presenting says of the slides: read from the slides' one rule (src/commands/slides.ts). */
type SlidesSaid = Pick<Slides, 'word' | 'count' | 'at' | 'name' | 'fact' | 'inside' | 'empty'>

/** Said in the line where the diagram on the stage has no saved view: how a slide is made, with the button's own words. */
function noViewYet(saveView: string): string {
  return ` No saved view yet: place the view and press “${saveView}”. Each one is a slide.`
}

/** Said in the line where the run on the stage has no step: why "Next" does nothing there, and what makes a step. */
const NO_STEP_YET = ' No step to tell yet: add shapes and connect them. Each step the work takes is a slide.'

/**
 * The line that stands while presenting: what is presented (`what`: the scenario, or the drawing), how far it
 * is and where. No count is said before the first slide nor where nothing is counted; the last slide says that
 * it is the last, since "next" goes nowhere there, and which key goes back to the start, where there is more
 * than that one slide (presenting from a story that was told to its end begins on the last step, and a person
 * before a room is told the way on); and where there is no slide at all it says how one is made.
 * `saveView` is the title of the command that saves a view; `firstKey` the key of the command that goes to the
 * first slide, as the keyboard prints it, or '' where it has none. `asOf` is the name of the phase that holds
 * the stage while a story is told: the story is told as of it, and the line says so after the story's name.
 */
export function presentingLine(what: string, slides: SlidesSaid, saveView: string, firstKey: string, asOf?: string): string {
  const { word, count, at, name, fact, inside, empty } = slides
  const counted = at >= 1 && count >= at
  const last = counted && at === count
  const place = counted ? `, ${word} ${at} of ${count}${last ? ', the last' : ''}${name ? `: ${word === 'phase' ? nameInMarks(name) : nameInMarksWhole(name)}` : ''}` : ''
  const where = inside ? `, inside ${nameInMarksWhole(inside)}` : ''
  const toTheStart = last && count > 1 && firstKey !== '' ? ` ${firstKey} goes back to the start.` : ''
  const howOneIsMade = word === 'view' ? noViewYet(saveView) : NO_STEP_YET
  // The slide's one fact is a sentence of its own after the place: "… phase 2 of 3: “Pilot”. Done 42 a day."
  const told = fact ? ` ${fact}${/[.…!?]$/.test(fact) ? '' : '.'}` : ''
  const ofPhase = asOf === undefined ? '' : ` as of ${nameInMarks(asOf)}`
  return `Presenting ${nameInMarksWhole(what)}${ofPhase}${place}${where}.${told}${toTheStart}${empty ? howOneIsMade : ''}`
}

/** The name, for a screen reader, of the line while presenting: what its sentence and its controls are about. */
export const PRESENTING_CONTROLS = 'Presenting'

/** The line's buttons that turn the slides. Their key caps are the keys of the commands they run (src/commands/present.ts). */
export const SLIDE_BACK = 'Back'
export const SLIDE_NEXT = 'Next'
/** The line's checkbox: the look of what the slide in hand is about, live (`factory.present.spotlight`). */
export const SPOTLIGHT = 'Spotlight'
/** The line's last button. Its key cap is the key of the command it runs. */
export const END_PRESENTING = 'End presenting'
/** Why "Open the right-click menu" is greyed while presenting: the right button turns the slides there. */
export const MENU_WHILE_PRESENTING = 'Presenting makes a right click the next slide: Esc ends it'

/* ------------------------------------------------------- distraction-free build */

/** On its button in the top bar, where "build" would be a word too many beside "Full screen" and "Present". */
export const BUILD_ONLY_WORD = 'Distraction-free'
/**
 * What the palette finds it by, beside its title: the words a person types for a window with less in it. "focus"
 * stands first (the mode is for focusing on building): the word that begins the list counts for most.
 */
export const BUILD_ONLY_KEYWORDS = 'focus zen mode hide windows panels bars brainstorm think calm quiet clean only stage shapes bring back leave exit'
/** Under its title in the list of commands: what is left on the screen, in what a row there has room for. */
export const BUILD_ONLY_HINT = 'Only the stage, the shapes on the left and the status bar stay'
/** The one button that stands in the status bar for as long as the mode lasts: what a press does. */
export const BRING_WINDOWS_BACK = 'Bring the windows back'
/** Why it is greyed while presenting, which shows the stage alone. */
export const BUILD_ONLY_WHILE_PRESENTING = 'Presenting shows the stage alone: Esc ends it'
/**
 * Said when another hand than the mode's own way out has ended it (a view a person opened, Basic, a name asked
 * for in the top bar): the windows came back unasked, and nothing else on the screen says that the mode is over.
 */
export const BUILD_ONLY_ENDED = `${MODES.buildOnly.title} has ended: the windows are back.`
/**
 * The name, for a screen reader, of the bar on the stage that holds what the mode keeps of the top bar: by what
 * it holds, as the view bar's two are named, and not by a bar that is away.
 */
export const KEPT_FROM_TOP_BAR = 'View and saving'

/**
 * Why a command cannot run whose control stands in a part of the window the mode has taken away. `key` is the
 * mode's key as the keyboard prints it; a sentence for a row of the list of commands, so it ends without a stop.
 */
export function leaveBuildOnlyFirst(key: string): string {
  return `${key} leaves the distraction-free build first`
}

/* ---------------------------------------------------------------------- record */

/** What the palette finds "Record" by, beside its title. */
export const RECORD_KEYWORDS = 'take film'
/** Why it is greyed in AI factory. */
export const RECORD_IN_BASIC = 'Record belongs to the Basic interface'

/**
 * The command that starts a take and, run again, stops it: the press of Record's one button, from the list of
 * commands. What the palette finds it by beside its title, and why it is greyed where Record is on in Basic: the
 * tab is off, a take rests in hand, or the take is played or its video is made.
 */
export const RECORD_TAKE = { command: 'view.record.take', title: 'Start or stop recording' } as const
export const RECORD_TAKE_KEYWORDS = 'begin end'
export const RECORD_TAKE_WITH_RECORD = 'Turn Record on to start a recording'
export const RECORD_TAKE_IN_HAND = 'Discard or close the recording you have first'
export const RECORD_TAKE_SHOWN = 'The recording is playing or being saved: end that first'

/** The command that opens the list of the kept recordings, what the palette finds it by beside its title, and why it is greyed. */
export const RECORDINGS_COMMAND = { command: 'view.recordings', title: RECORDINGS } as const
export const RECORDINGS_KEYWORDS = 'takes kept'
export const RECORDINGS_WITH_RECORD = 'Turn Record on to see its recordings'
export const RECORDINGS_NEED_SERVER = `Recordings are kept when ${NAME.display} runs from its own server on this computer`
