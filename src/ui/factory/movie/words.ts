import { clipLength } from '../../../export/dialog/settings'
import type { StopWords } from '../../../factory/words/stops'
import type { Movie } from '../../../model/movie'

/**
 * The sentences of the Movie view's card, each said by one function (the view's brief, rule 14: "movie",
 * "camera mark", "Add this view", "Play"; never "pin", "tab", "keyframe", "record" or "render" on the page).
 * What more than one place says of a movie is the pure half's (src/factory/movie/words.ts). The words of the
 * buttons and the names of a new movie are in ./buttons.ts and are handed on from here.
 */

export * from './buttons'

const counted = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/**
 * The card's sentence of the movie in hand: "A chat message becomes a release, movie: 16 steps, about 1 min 40 s,
 * 18 camera marks"; it ends ", without captions" for a movie that leaves them out. `stop`: what the playback bar
 * calls the stops of the scenario that plays (steps where it is told, stops where nobody told it).
 */
export function movieLine(movie: Pick<Movie, 'name' | 'marks' | 'captions'>, stops: number, seconds: number, stop: StopWords): string {
  const holds = `${movie.name}: ${counted(stops, stop.one, stop.many)}, about ${clipLength(seconds)}, ${counted(movie.marks.length, 'camera mark', 'camera marks')}`
  return movie.captions === false ? `${holds}, without captions` : holds
}

/** Where on the film a view was added: a stop by the number the playback bar gives it, or one of the film's two ends. */
export type FilmPlace = { step: number } | 'opening' | 'ending'

/** What "Add this view" did: a camera mark's view replaced, or one camera mark more. `stop`: the playback bar's word for a stop. */
export function viewAddedWords(place: FilmPlace, replaced: boolean, stop: StopWords): string {
  const where = typeof place === 'string' ? `the ${place}` : `${stop.one} ${place.step}`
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
