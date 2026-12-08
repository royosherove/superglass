/**
 * The titles of two commands every view shares, and the names of the buttons that do the same, in their one
 * place (the pattern of ./whatIfWords.ts). The commands read the titles (src/commands/defs/factory.ts), and so
 * does a test that stands a command in for one of them: only the area's own test spells a title
 * (src/commands/oldTitles.test.ts holds that). Its one import is words: what the two parts of the window are
 * called, which every sentence here is put together from.
 */
import { PANEL_UNDER_DRAWING, SIGNS_FOR_WAITING } from '../../factory/words/shellNames'

/** The title of `factory.dock`. */
export const DOCK_TITLE = `Show or hide the ${PANEL_UNDER_DRAWING}`

/** The title of `factory.waits`. */
export const WAITS_TITLE = `Show or hide the ${SIGNS_FOR_WAITING}`

/**
 * The three titles of `scenario.fromHere`, which is titled by what a press would make (as `run.compare` is). With
 * nothing selected, where the press makes a scenario of the path (earlier "Make
 * a scenario from what is here").
 */
export const FROM_PATH_TITLE = 'New scenario from the path this piece of work took'
/** With shapes or connectors selected the press tells the scenario along them: the path's title would say what it does not do. */
export const FROM_SELECTION_TITLE = 'New scenario from what is selected'
/**
 * With nothing selected, where the press writes the path into the scenario in hand, which is the document's own and
 * has no steps: no scenario is made, so the title is what Story's three buttons for the same deed say (the tab's,
 * the card's and the last cell of the storyboard).
 */
export const KEEP_PATH_TITLE = 'Keep this path as a story'

/**
 * The title of `run.compare` while no what-if is shown (until 25 November 2026 "Compare with
 * the factory as drawn"), and what the bar's button says before the command is registered.
 */
export const COMPARE_AS_DRAWN_TITLE = 'Compare with the drawing without this scenario’s changes'

/**
 * The title of `run.again` (until 25 November 2026 it ended "with other luck"). One run of a
 * scenario is drawn with its own chances at every shape: a person reads "run" for one of them and "different
 * chances" for what sets two apart. The old word stays the code's (src/factory/lucks) and the API's.
 */
export const RUN_AGAIN_TITLE = 'Run it again with different chances'

/**
 * The button that does the same at the foot of Simulate's card and of Bottleneck's, where the line has room for
 * two words after the name of the run (the owner's row 64: the button was the run's name, for a press that runs
 * the scenario again).
 */
export const RUN_AGAIN_SHORT = 'Run again'

/** The same button at the foot of Simulate's tab and of Bottleneck's, where there is room to say with what (row 61). */
export const RUN_AGAIN = `${RUN_AGAIN_SHORT} with different chances`

/**
 * The title of `run.follow` where the key follows a piece of work: the title of the core's table (7.1). Where the
 * key only holds the camera the command says so in another title (src/commands/defs/factory.ts).
 */
export const FOLLOW_TITLE = 'Follow the piece of work under the pointer, or the first'

/**
 * What the two parts of a scenario are called in the window: the two choices under "Reading" in Observe's tab,
 * which do what "Show one piece of work" and "Show all the work" do; the first is the head of Story's card and a
 * field of Story's tab too. Their words stand below the interface (the owner's row 60).
 */
export { ALL_THE_WORK, ONE_PIECE } from '../../factory/words/shellNames'

/** The name of the button at the head of the panel under the drawing that closes it (`factory.dock`), in Build, Observe and Simulate. */
export const HIDE_DOCK = `Hide the ${PANEL_UNDER_DRAWING}`

/** The second line of a command of a view that opens it; a view may say more after it. */
export const OPENS_DOCK = `Opens the ${PANEL_UNDER_DRAWING}`

/** The two names of the eye at the end of the legend's signs, which turns them off and on (`factory.waits`). */
export const HIDE_WAIT_SIGNS = `Hide the ${SIGNS_FOR_WAITING}`
export const SHOW_WAIT_SIGNS = `Show the ${SIGNS_FOR_WAITING}`

/**
 * What the lens is called where a person reads it (the owner's row 54; until 25 November 2026 "Lens"): the name of
 * the Factory menu's list, and the stem of the thirteen titles of `factory.lens.*`, of what key 9 says and of the
 * legend's button. "Lens" stays the code's word, the API's (`describeView` of src/api/view.ts) and a word the list
 * of commands finds the thirteen by.
 */
export const SHAPES_SHOW = 'Shapes show'

/** "Shapes show: cost": the stem before what the shapes show. */
export const shapesShow = (what: string): string => `${SHAPES_SHOW}: ${what}`

/**
 * "Cost" for "Shapes show: cost": the row of a list that the stem heads already (the Factory menu's, the legend's).
 * Words that do not begin with the stem are said whole.
 */
export function underShapesShow(title: string): string {
  const rest = title.startsWith(`${SHAPES_SHOW}:`) ? title.slice(SHAPES_SHOW.length + 1).trim() : ''
  return rest ? rest[0].toUpperCase() + rest.slice(1) : title
}

/**
 * What a scenario whose load is a stream does, as a person reads it (the owner's rows 10, 50 and 52 took the word
 * "stream" out of what the window says): the stem of the two rows under "New" of the scenario picker, of the
 * picker's line beside such a scenario and of the line under the scenario's name on Simulate's and Bottleneck's
 * cards. "Stream" stays the model's word, and a script's (`loadWords` of src/model/factory.ts).
 */
export const WORK_KEEPS_ARRIVING = 'Work keeps arriving'

/** "Work keeps arriving for 5 days": the stem before for how long. */
export const keepsArrivingFor = (howLong: string): string => `${WORK_KEEPS_ARRIVING} for ${howLong}`

/** Words that begin a line, as they stand inside a sentence: "…, work keeps arriving for 5 days". */
export const inSentence = (words: string): string => `${words[0].toLowerCase()}${words.slice(1)}`

/**
 * The two rows under "New" of the scenario picker that make a scenario which keeps work arriving (until 25 November
 * 2026 "With a load: a working day" and "… week"): in the words of their commands, which the owner's row 10 titled.
 */
export const ARRIVING_FOR_A_DAY = keepsArrivingFor('a working day')
export const ARRIVING_FOR_A_WEEK = keepsArrivingFor('a working week')

/** What a scenario is, and how it relates to a story: the second sentence of the tooltip of the strip's picker (./ScenarioPicker.tsx). */
export const SCENARIO_IS = 'A scenario is a situation the factory runs in: what work arrives, and when. Told step by step, it is a story.'

/** "New scenario: work keeps arriving for a working day": the title of the command behind such a row. */
export const newScenarioTitle = (row: string): string => `New scenario: ${inSentence(row)}`

/**
 * What the play button says: what a press does, and to what. A run that goes from step to step is the story's
 * telling, one that goes in time is the run. Read by the playback bar and by the card that steps a piece of
 * work (src/ui/runDebug), so that the two buttons say one thing.
 */
export function playWords(playing: boolean, motion: 'beats' | 'time'): string {
  return `${playing ? 'Pause' : 'Play'} ${motion === 'beats' ? 'the story' : 'the run'}`
}
