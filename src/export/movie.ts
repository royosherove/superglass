import { show } from '../api/fields'
import { homeless } from '../factory/movie/edit'
import { filmOfDrawing, filmStops } from '../factory/movie/times'
import type { FilmTimes } from '../factory/movie/times'
import { homelessWords } from '../factory/movie/words'
import type { StopWords } from '../factory/words/stops'
import { MOVIE_DEFAULTS } from '../model/movie'
import type { Movie, MovieMode, MovieShape } from '../model/movie'
import type { ArchDocument, ID } from '../model/types'
import type { FilmParts } from './timeLeft'
import { framing } from '../scene/movie/views'
import type { PixelSize } from './capture'
import type { VideoFormat } from './video'

/**
 * A movie as a film (the film's brief, rules 3 and 9): from a movie of the document to what must be on the stage
 * for its film, the sizes it is offered in and what it will weigh, as data. Nothing here puts anything on the
 * stage, reads a store or reckons a second or a pose: the recorder asks the time line of `filmTimes` and the
 * path of `planPath`, the functions the Movie view's Play asks too, so the file is what Play showed.
 */

/** The movies of a document, in the order they were made. */
export function moviesOf(doc: ArchDocument): readonly Movie[] {
  return doc.factory?.movies ?? []
}

/** What a movie's film is of: what `recordVideo` puts on the stage before the first frame, and takes off after the last. */
export interface Film {
  movie: Movie
  /** True for a movie of a run: the film plays the run of the scenario stop by stop. Absent: it tells the scenario's story. */
  run?: true
  /** The scenario whose story the film tells, or whose run it plays, whichever scenario is in hand when it is asked for. */
  scenario: ID
  /** The view mode the film is in. */
  mode: MovieMode
  /** The stops it tells, counted from 1 and both included; absent: all of them. */
  steps?: [number, number]
}

/** Why a film cannot be made, in one sentence. */
export interface NoFilm {
  refused: string
}

function quoted(movies: readonly Movie[]): string {
  const names = movies.map((movie) => show(movie.name))
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * The film of the movie asked for by its id or its name; with nothing asked, of the document's first movie. A
 * movie that is not there is refused in a sentence that names the movies there are; one whose story was removed
 * in the sentence the Movie view says of it, and one whose run has no scenario any more in the like sentence of
 * a run. A movie of a run is filmed as a movie of a story is: the film is of the scenario that the movie names.
 */
export function filmOf(doc: ArchDocument, asked?: string): Film | NoFilm {
  const movies = moviesOf(doc)
  const movie = asked === undefined ? movies[0] : (movies.find((one) => one.id === asked) ?? movies.find((one) => one.name === asked))
  if (!movie) {
    if (movies.length === 0) return { refused: 'This diagram has no movie yet. Make one in the Movie view, then export it.' }
    const has = movies.length === 1 ? `Its movie is ${quoted(movies)}.` : `Its movies are ${quoted(movies)}.`
    return { refused: `There is no movie ${show(asked)} in this diagram. ${has}` }
  }
  const { plays } = movie
  const run = playsRun(movie)
  const lost = homeless(movie, doc)
  if (lost.story) return { refused: homelessWords(lost, run) }
  const mode = movie.mode ?? MOVIE_DEFAULTS.mode
  if (!('story' in plays)) return { movie, run: true, scenario: plays.run, mode }
  return { movie, scenario: plays.story, mode, ...(plays.steps ? { steps: plays.steps } : {}) }
}

/** Whether a movie plays the run of its scenario; else it tells the scenario's story. */
export function playsRun(movie: Pick<Movie, 'plays'>): boolean {
  return !('story' in movie.plays)
}

/**
 * The time line of a film before it is made, for whoever says its length then (`filmOfDrawing`). The recorder
 * asks `filmTimes` of the playback's own stops once the scenario is on the stage.
 */
export function filmTimesOf(doc: ArchDocument, film: Film): FilmTimes {
  return filmOfDrawing(doc, film.movie).times
}

/** The name of the movie a film would be of, as its file is named after it; null where there is no such film. */
export function filmName(doc: ArchDocument, asked?: string): string | null {
  const film = filmOf(doc, asked)
  return 'refused' in film ? null : film.movie.name
}

/**
 * The stops of a film that fit `limit` seconds with its opening and its ending counted, from 1 and both
 * included as a story's range is said; null when the whole film fits. The first stop is named whatever it takes.
 */
export function stopsThatFit(times: FilmTimes, limit: number): { first: number; last: number } | null {
  if (times.seconds <= limit + 1e-9 || times.beats.length === 0) return null
  const first = times.beats[0].index + 1
  let last = first
  for (const beat of times.beats) {
    if (beat.ends + times.ending <= limit + 1e-9) last = beat.index + 1
  }
  return { first, last }
}

/**
 * A story is told at its own pace and never sped up to fit (docs/design/ai-factory-spec.md, 9.9): as MP4 or WebM
 * it may run to ten minutes, which at 30 frames a second is 18,000 frames; as a GIF to one minute, within the
 * frames of every other clip. A story that is longer is recorded as a range of its stops.
 */
export const STORY_LIMITS = { seconds: 600, gifSeconds: 60, frames: 18_000 } as const

/** The longest a story may be as a clip of this format, in seconds: ten minutes, one for a GIF. */
export function storyLimit(format: VideoFormat): number {
  return format === 'gif' ? STORY_LIMITS.gifSeconds : STORY_LIMITS.seconds
}

/** A format as a sentence names it. */
export const FORMAT_NAME: Record<VideoFormat, string> = { mp4: 'MP4', webm: 'WebM', gif: 'GIF' }

/**
 * What to say of a story that does not fit one clip of this format (9.9: a story is never sped up and never cut
 * silently): how long such a clip may be, the stops that do fit when they are known, and what to do. Pure.
 */
export function storyTooLong(format: VideoFormat, fits?: { first: number; last: number }, said: TooLongWords = A_STORY_TOO_LONG): string {
  const limit = storyLimit(format) / 60
  const stop = said.stop ?? A_STORY_TOO_LONG.stop
  const range = !fits ? '' : fits.first === fits.last ? ` ${capital(stop.one)} ${fits.first} fits.` : ` ${capital(stop.many)} ${fits.first} to ${fits.last} fit.`
  const clip = format === 'mp4' ? 'an MP4' : `a ${FORMAT_NAME[format]}`
  return `${said.what} than ${clip} can be (${limit} ${limit === 1 ? 'minute' : 'minutes'}).${range} ${said.toDo}`
}

/** What is too long for a clip and what its person can do about it: a story's words, unless a movie says its own. */
interface TooLongWords {
  what: string
  toDo: string
  /** What the stops that fit are called; absent: steps, as a story's are. */
  stop?: StopWords
}
const A_STORY_TOO_LONG = { what: 'This story takes longer to tell', toDo: 'Choose a range of its steps.', stop: { one: 'step', many: 'steps' } } satisfies TooLongWords

const capital = (word: string): string => `${word.charAt(0).toUpperCase()}${word.slice(1)}`

/**
 * `storyTooLong` for a movie's film. The dialog offers no range of steps for a movie, so nobody is told to choose
 * one: a GIF, which holds a minute, names the formats that hold ten. A movie of a run plays every stop of its
 * run, so nobody is told to make it shorter. `stop`: what the film's stops are called (`filmStops`).
 */
export function filmTooLong(format: VideoFormat, fits: { first: number; last: number }, film: Pick<Film, 'run'> = {}, stop?: StopWords): string {
  const shorter = film.run ? 'A movie of a run plays every stop, so this one cannot be exported.' : 'Make a shorter movie.'
  const toDo = format !== 'gif' ? shorter : film.run ? 'Export it as MP4 or WebM.' : 'Export it as MP4 or WebM, or make a shorter movie.'
  return storyTooLong(format, fits, { what: 'This movie is longer', toDo, ...(stop ? { stop } : {}) })
}

/** What is said of a movie that has nothing to film: a run in a drawing in which nothing runs, a story with no step. */
export function nothingToFilm(film: Pick<Film, 'movie' | 'run'>): string {
  const name = show(film.movie.name)
  return film.run ? `Nothing of this drawing runs yet: there is nothing to film for the movie ${name}.` : `The story of the movie ${name} has no steps yet: there is nothing to film.`
}

/**
 * Why the film of a movie cannot be made in this format, in the one sentence that the export dialog, the server
 * and the recorder say of it; null where it can be made. It has nothing to film where its run has no stop or
 * its story tells no step, and it is too long where its time line is longer than the format holds. `times`: the
 * film's time line, of the document (`filmTimesOf`) or of the stops on the stage.
 */
export function filmRefusal(film: Film, times: FilmTimes, format: VideoFormat): string | null {
  const { stop } = filmStops(times)
  const told = film.run ? times.beats.length > 0 : times.beats.some((beat) => beat.steps.length > 0)
  if (!told) return nothingToFilm(film)
  const fits = stopsThatFit(times, storyLimit(format))
  return fits ? filmTooLong(format, fits, film, stop) : null
}

/** The smaller sizes a film of a shape is offered in beside its picture's own. */
const SMALLER: Partial<Record<MovieShape, readonly PixelSize[]>> = { '16:9': [{ width: 1280, height: 720 }] }

/**
 * The sizes a film of this shape is offered in, the first choice first: the picture the movie is planned for
 * (1920 × 1080, 1080 × 1080, 1080 × 1920) and what is smaller; a GIF half that picture, and no other.
 */
export function filmSizes(shape: MovieShape | undefined, format: VideoFormat): PixelSize[] {
  const { picture } = framing(shape, { width: 1, height: 1 })
  if (format === 'gif') return [{ width: picture.width / 2, height: picture.height / 2 }]
  return [{ width: picture.width, height: picture.height }, ...(SMALLER[shape ?? MOVIE_DEFAULTS.shape] ?? [])]
}

/** A size as the dialog says it: "1920 × 1080". */
export const sizeWords = (size: PixelSize): string => `${size.width} × ${size.height}`

/** The size a film is made at: the one chosen while the shape and the format offer it, else their first. */
export function filmSize(shape: MovieShape | undefined, format: VideoFormat, chosen: PixelSize | null | undefined): PixelSize {
  const sizes = filmSizes(shape, format)
  return sizes.find((size) => size.width === chosen?.width && size.height === chosen?.height) ?? sizes[0]
}

/**
 * Megabytes a second of film weighs as MP4 at 1920 × 1080: while the camera turns about the whole diagram (the
 * opening and the ending of the one press's movie) and while the story's steps are told (the camera glides to a
 * step and rests there). Measured on 26 November 2026 on two films of "AI software factory" (83.7 s: 28.2 MB;
 * 24.9 s: 13.7 MB): a bound to say before a film is made, not a promise.
 */
const MB_A_SECOND = { turning: 0.97, telling: 0.23 } as const
/** What a film weighs in another format beside the same film as MP4 (WebM at the same size; a GIF at its own size and rate). */
const FORMAT_WEIGHT: Record<VideoFormat, number> = { mp4: 1, webm: 0.9, gif: 2.7 }
/** A film of fewer pixels weighs a little more for each of them: 1280 × 720 weighed 0.48 of 1920 × 1080, not 0.44. */
const PIXELS_POWER = 0.9

/**
 * The most megabytes that the film of a movie of a run weighs at `size`: every second at the rate of a turning
 * camera, because the work of a run moves through the whole film wherever its camera stands. Four such films
 * weighed between a half and four fifths of it on 16 December 2026 (14.1 s: 7.0 MB; 34.6 s: 26.3 MB; 67.9 s:
 * 51.7 MB; 183.5 s: 139.7 MB, as MP4 at 1920 × 1080).
 */
export const filmWeighsAtMost = (times: Pick<FilmTimes, 'seconds'>, size: PixelSize, format: VideoFormat): number =>
  filmWeight({ before: times.seconds, ending: 0, seconds: times.seconds }, size, format)

/** About how many megabytes a film of this time line weighs at `size`, from the measured figures: one at the least. */
export function filmWeight(times: Pick<FilmTimes, 'before' | 'ending' | 'seconds'>, size: PixelSize, format: VideoFormat): number {
  const turning = Math.min(times.seconds, times.before + times.ending)
  const megabytes = MB_A_SECOND.turning * turning + MB_A_SECOND.telling * (times.seconds - turning)
  return Math.max(1, Math.round(megabytes * FORMAT_WEIGHT[format] * ((size.width * size.height) / (1920 * 1080)) ** PIXELS_POWER))
}

/**
 * How many times as long a frame of the opening took to make as a frame of the steps. In 3D the opening turns
 * about the whole diagram; a flat movie's pans over it. Measured on 26 November 2026 on films of the one press's
 * movie (measured: in 3D 47.4 against 12.8 ms a frame at 1280 × 720, 52.6 against 16.9 at
 * 1920 × 1080, 44.2 against 15.2 on "Agent platform 2027"; flat 24.8 against 13.0).
 */
const OPENING_BESIDE_STEPS: Record<MovieMode, number> = { '3d': 3.2, '2d': 1.9 }

/** The parts of a film that are made at a pace of their own, in frames, for whoever tells the time left (`filmPace`). */
export function filmParts(film: Film, times: Pick<FilmTimes, 'before' | 'ending'>, fps: number): FilmParts {
  return { opening: Math.round(times.before * fps), ending: Math.round(times.ending * fps), openingBesideSteps: OPENING_BESIDE_STEPS[film.mode] }
}
