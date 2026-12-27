/**
 * The words of Story's tab that are no command's, in their one place (the pattern of ../whatIfWords.ts). The
 * tab reads them here; src/commands/oldTitles.test.ts holds that the app spells each of them once. No import:
 * the file is words.
 */

/** The heading of the fold at the foot of the tab, over the switches of how a story is told (until 24 November 2026 "Telling"). */
export const HOW_IT_IS_TOLD = 'How it is told'

/** The line of the step in hand that names the shapes `story.shows` makes appear with it (until 25 November 2026 "Brings onto the stage"). */
export const APPEAR_AT_STEP = 'Shapes that appear at this step'

/** The line of the step in hand that names the shapes that wear another name, state or fill colour there (`ScenarioStep.looks`), whichever step gave it. */
export const LOOKS_AT_STEP = 'Shapes that look different at this step'

/** The three fields of that line's hand, for the one selected shape. */
export const LOOK_NAME = 'Name from this step on'
export const LOOK_STATE = 'State from this step on'
export const LOOK_FILL = 'Fill from this step on'

/** The same three while the look that the step gives the shape holds at this step alone. */
export const LOOK_NAME_ONCE = 'Name at this step'
export const LOOK_STATE_ONCE = 'State at this step'
export const LOOK_FILL_ONCE = 'Fill at this step'

/** The tick of that hand, there once the step itself gives the selected shape a look: on, the look holds at this step alone and the shape is as before from the next step on. */
export const LOOK_ONCE = 'This step only'

/** Under the names of that line, only where a shape wears a look that stays at the step: how long it stays, in the words of the button of the hand that ends it. */
export const LOOK_STAYS = 'A look stays until a later step says As drawn.'

/** The line of the step in hand that names the shapes and connectors that the step lights beside the work (`ScenarioStep.lights`). */
export const LIT_AT_STEP = 'Also lit at this step'

/** The button of that line that takes every light off the step. */
export const LIGHTS_OFF = 'Take the lights off'

/** Said once where the step in hand or the selected shape changes while a name or a state is still being typed there. */
export const LOOK_NOT_KEPT = 'What you were typing was not kept: the step or the shape changed.'

/** What a story is and what a scenario is, in the one sentence the window says: under the scenario's name in the tab, where nothing is drawn yet, and in the storyboard's empty line. */
export const STORY_IS = 'A story is a scenario told step by step. The scenario says what work arrives; each step is one move of it, or words alone, with a caption.'

/** What a scenario with no steps plays: the fold under the tab's doors, and the stage card's line. */
export const OWN_PATH = 'The path the work takes by itself'

/** Over the rows under "Add a step" that a plain press does not take. */
export const ALSO_CHOOSE = 'You can also choose:'

/** What the empty box of a scenario's opening words asks for: in the head's fold, and at the start of the step part. */
export const ABOUT_ASKS = 'One or two sentences: what the story shows and why it matters'
