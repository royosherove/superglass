import { PLAY_KEY } from '../../../factory/words/playKey.ts'

/**
 * The words of the Movie card's buttons and lines, and the name it gives a new movie. They need nothing but the
 * key of Play, so a browser test reads them from this file.
 */

export const GO_TO_STORY = 'Go to Story'
export const NO_MOVIE = 'No movie yet.'
export const MAKE_MOVIE = 'Make a movie of this story'
export const MAKE_RUN_MOVIE = 'Make a movie of this run'
export const STORY_TO_FILM = 'The story to film'
export const PLAY = 'Play'
export const ADD_VIEW = 'Add this view'
export const EXPORT = 'Export'
export const BACK_TO_PATH = 'Back to the path'
export const NOT_NOW = 'Not now'
/** Under the buttons: what Play does to the page and the keys that hold while the interface is away. */
export const PLAY_SAYS = `Play hides everything but the film. ${PLAY_KEY} pauses, Esc ends.`
export const PAUSE_TO_MOVE = `Pause (${PLAY_KEY}) to move the camera.`
export const CAMERA_YOURS = 'The camera is yours. Add this view, or play to go back to the path.'

/** What a new movie is called: the name of what it plays, then what it is. */
const called = (name: string, unnamed: string, what: string): string => `${name.trim() || unnamed}, ${what}`

/** What a new movie of a story is called. */
export function movieName(story: string): string {
  return called(story, 'Story', 'movie')
}

/** What a new movie of a run is called, by the scenario that runs. */
export function runMovieName(scenario: string): string {
  return called(scenario, 'Scenario', 'run movie')
}
