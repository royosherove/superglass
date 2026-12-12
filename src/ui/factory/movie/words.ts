import { clipLength } from '../../../export/dialog/settings'
import { PLAY_KEY } from '../../../factory/words/playKey'
import type { Movie } from '../../../model/movie'

/**
 * The sentences of the Movie view's card, each said by one function (the view's brief, rule 14: "movie",
 * "camera mark", "Add this view", "Play"; never "pin", "tab", "keyframe", "record" or "render" on the page).
 * What more than one place says of a movie is the pure half's (src/factory/movie/words.ts).
 */

export const NO_STORY = 'Tell a story first: a movie films a story.'
export const GO_TO_STORY = 'Go to Story'
export const NO_MOVIE = 'No movie yet.'
export const MAKE_MOVIE = 'Make a movie of this story'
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

/** What a new movie of a story is called: the story's name, then what it is. */
export function movieName(story: string): string {
  return `${story.trim() || 'Story'}, movie`
}

const counted = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/**
 * The card's sentence of the movie in hand: "A chat message becomes a release, movie: 16 steps, about 1 min 40 s,
 * 18 camera marks"; it ends ", without captions" for a movie that leaves them out.
 */
export function movieLine(movie: Pick<Movie, 'name' | 'marks' | 'captions'>, steps: number, seconds: number): string {
  const holds = `${movie.name}: ${counted(steps, 'step', 'steps')}, about ${clipLength(seconds)}, ${counted(movie.marks.length, 'camera mark', 'camera marks')}`
  return movie.captions === false ? `${holds}, without captions` : holds
}

/** Where on the film a view was added: a step by the number the playback bar gives it, or one of the film's two ends. */
export type FilmPlace = { step: number } | 'opening' | 'ending'

/** What "Add this view" did: a camera mark's view replaced, or one camera mark more. */
export function viewAddedWords(place: FilmPlace, replaced: boolean): string {
  const where = typeof place === 'string' ? `the ${place}` : `step ${place.step}`
  return replaced ? `${where.charAt(0).toUpperCase()}${where.slice(1)} now has your view.` : `A camera mark was added at ${where}.`
}

/** The one question a person who asked their computer for less motion is put before a movie plays. */
export function lessMotionAsks(seconds: number): string {
  return `This movie moves the camera for about ${clipLength(seconds)}. Play it?`
}

/** Said after Play where the page drew fewer pictures than a film has. */
export function slowWords(picturesASecond: number): string {
  return `This page drew ${Math.round(picturesASecond)} pictures a second. The file is smooth: every frame of it is drawn.`
}
