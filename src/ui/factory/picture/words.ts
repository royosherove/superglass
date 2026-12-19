/**
 * What a person reads of a drawing that is marked as not meant to run as a factory (an architecture drawing;
 * src/model/notMeantToRun.ts has the mark, src/factory/picture.ts what rests). One place for every word of it
 * in the window: the command that turns the mark, the line of Build's dock, what Play says.
 */

/** What the mark makes of the drawing, and where its stories play: what Play says shares both. */
const A_PICTURE = 'This drawing is a picture, not a factory'
const STORIES_PLAY = 'stories play in Story'

/** Where the stories of a picture play, as a sentence. */
const STORIES_PLAY_IN_STORY = `Its ${STORIES_PLAY}.`

/** The title of the command that turns the mark, in the list of commands. */
export const SWITCH = 'This drawing runs as a factory'

/** What a command that waits for a run says where Play starts none, in place of its clause about Play. No key and no full stop: a command's reason. */
export const A_PICTURE_PLAYS_IN_STORY = `${A_PICTURE}: its ${STORIES_PLAY}`

/** What Play says where it starts no run and the picture shows no loop to move: why nothing runs, and where its stories play. */
export const PLAY_STARTS_NO_RUN = `${A_PICTURE}: Play starts no run. ${STORIES_PLAY_IN_STORY}`

/** The command's hint, for each of the two states of the mark. */
export const SWITCH_ON = 'Findings about running it are listed, and Simulate, Bottleneck and Observe work out its load.'
export const SWITCH_OFF = 'Findings about running it are not listed and no load is worked out.'

/** The toasts of the two turns. */
export const NOW_NOT_LISTED = 'Findings about running this drawing are no longer listed, and no load is worked out.'
export const NOW_A_FACTORY = 'This drawing runs as a factory again.'

/** The one line Build's dock opens with while the mark stands: how many findings about running the drawing are not listed. */
export function restWords(resting: number): string {
  return `${resting === 1 ? '1 finding' : `${resting} findings`} about running this drawing ${resting === 1 ? 'is' : 'are'} not listed.`
}
