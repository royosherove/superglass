/**
 * What a person reads of a drawing that is marked as not meant to run as a factory (an architecture drawing;
 * src/model/notMeantToRun.ts has the mark, src/factory/picture.ts what rests). One place for every word of it
 * in the window: the strip's chip, the card in the views that run, the switch in the Design tab, what Play says.
 */

/** What the mark makes of the drawing, and where its stories play: the card and what Play says share both. */
const A_PICTURE = 'This drawing is a picture, not a factory'
const STORIES_PLAY = 'stories play in Story'

/** Where the stories of a picture play: the one sentence of Build's list of what to fix, which offers nothing to try there. */
export const STORIES_PLAY_IN_STORY = `Its ${STORIES_PLAY}.`

/** The switch in the Design tab, which is also the command's title in the list of commands. */
export const SWITCH = 'This drawing runs as a factory'

/** The strip's chip, while the mark stands. */
export const CHIP = 'A picture, not a factory'

/** Under the pointer on the chip: what the mark means and where it is turned. */
export const CHIP_TIP = `This drawing is marked as not meant to run as a factory: nothing is worked out about running it, and its stories still play. Turn it back with "${SWITCH}", in the Design tab or the list of commands.`

/** The card's heading and sentence, in the views that run. */
export const CARD_TITLE = `${A_PICTURE}.`
export const CARD_SAYS = `Nothing is worked out about running it: no load, no bottleneck, nothing to observe. The stage shows the scenario's first piece of work alone; its ${STORIES_PLAY}.`

/** What a command that waits for a run says where Play starts none, in place of its clause about Play. No key and no full stop: a command's reason. */
export const A_PICTURE_PLAYS_IN_STORY = `${A_PICTURE}: its ${STORIES_PLAY}`

/** What Play says where it starts no run and the picture shows no loop to move: why nothing runs, and where its stories play. */
export const PLAY_STARTS_NO_RUN = `${A_PICTURE}: Play starts no run. ${STORIES_PLAY_IN_STORY}`

/** The card's button: takes the mark off, one Undo step. */
export const RUN_IT = 'Run it as a factory'

/** The note under the switch in the Design tab, for each of its two states. */
export const SWITCH_ON = 'Findings about running it are listed, and Simulate, Bottleneck and Observe work out its load.'
export const SWITCH_OFF = 'Findings about running it rest and no load is worked out. Stories still play.'

/** The toasts of the two turns. */
export const NOW_A_PICTURE = 'This drawing is now a picture, not a factory: findings about running it rest.'
export const NOW_A_FACTORY = 'This drawing runs as a factory again.'

/** The one line Build's dock opens with while the mark stands, in the chip's words: how many findings about running the drawing rest. */
export function restWords(resting: number): string {
  return `${CHIP}: ${resting === 1 ? '1 finding about running it rests' : `${resting} findings about running it rest`}.`
}
