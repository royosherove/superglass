import { scenariosOf } from '../../model/factory'
import { MOVIE_LIMITS, movieNameAmong } from '../../model/movie'
import type { CameraMark, MarkAt, Movie } from '../../model/movie'
import type { ArchDocument, CameraPose, ID } from '../../model/types'
import { beatAt, MIN_LEG, secondsOf } from './times'
import type { FilmTimes } from './times'

/**
 * Every change of a movie, as a pure function (the movie's brief, rule 6): a list of movies or a movie goes in,
 * a new one comes out, and the store's one action (`setMovies`) lays it. Nothing here reads or writes a
 * scenario, a step or a shape: a movie reads a story, it never changes one.
 */

/** An id no camera mark of the list has: "mark-3" for the third, or the next that is free. */
export function freeMarkId(marks: readonly CameraMark[]): ID {
  const taken = new Set(marks.map((mark) => mark.id))
  let n = marks.length + 1
  while (taken.has(`mark-${n}`)) n++
  return `mark-${n}`
}

/** `name` as the movie `own` of this list may be called: a name another movie of the list has gets a number. */
function nameAmong(movies: readonly Movie[], name: string, own: ID): string {
  return movieNameAmong(movies.filter((movie) => movie.id !== own).map((movie) => movie.name), name)
}

/**
 * The list with `movie` in it: in the place of the movie that has its id, or at the end. Names differ in a
 * document, so a name another movie has gets a number. A list that is full takes no new movie, and no list
 * takes a movie whose name is blank.
 */
export function withMovie(movies: readonly Movie[], movie: Movie): Movie[] {
  if (movie.name.trim() === '') return [...movies]
  const named = { ...movie, name: nameAmong(movies, movie.name, movie.id) }
  if (movies.some((one) => one.id === movie.id)) return movies.map((one) => (one.id === movie.id ? named : one))
  return movies.length < MOVIE_LIMITS.movies ? [...movies, named] : [...movies]
}

/** The scenario a movie plays, as its story or as its run. */
function played(movie: Movie): ID {
  return 'story' in movie.plays ? movie.plays.story : movie.plays.run
}

/**
 * The list with every movie of the scenario `was` playing `now` instead, its story or its run, and nothing else
 * of a movie changed; the same list where no movie plays `was`.
 */
export function playingInstead(movies: Movie[], was: ID, now: ID): Movie[] {
  if (!movies.some((movie) => played(movie) === was)) return movies
  return movies.map((movie) => (played(movie) === was ? { ...movie, plays: 'story' in movie.plays ? { ...movie.plays, story: now } : { ...movie.plays, run: now } } : movie))
}

/** The list with the movie `id` called `name`; as it was where the name is blank. */
export function renamed(movies: readonly Movie[], id: ID, name: string): Movie[] {
  if (name.trim() === '') return [...movies]
  return movies.map((movie) => (movie.id === id ? { ...movie, name: nameAmong(movies, name, id) } : movie))
}

export function withoutMovie(movies: readonly Movie[], id: ID): Movie[] {
  return movies.filter((movie) => movie.id !== id)
}

/** The marks in the film's order; those the film has no moment for keep their order, after the others. */
function inFilmOrder(marks: readonly CameraMark[], times: FilmTimes): CameraMark[] {
  const second = (mark: CameraMark): number => secondsOf(times, mark.at) ?? Number.POSITIVE_INFINITY
  return [...marks].sort((a, b) => (second(a) === second(b) ? 0 : second(a) - second(b)))
}

/**
 * The movie with `mark` in it, in the film's order, after the marks that are at its moment already: in the place
 * of the mark that has its id, or as one more (a movie that is full takes none).
 */
export function withMark(movie: Movie, mark: CameraMark, times: FilmTimes): Movie {
  const others = movie.marks.filter((one) => one.id !== mark.id)
  if (others.length >= MOVIE_LIMITS.marks) return movie
  return { ...movie, marks: inFilmOrder([...others, mark], times) }
}

/** Two camera marks under this many seconds apart are at one moment of the film: no frame lies between them. */
const ONE_MOMENT = 0.001

/**
 * The movie with `mark` in it ALONE AT ITS MOMENT: the camera marks that stood at that moment give it their place
 * (`gave`: their ids), as "Add this view" takes the place of a step's own mark. Two camera marks at one moment
 * leave the camera no time between their views: the film would cut to the later one, though nobody said "cut".
 */
export function withMarkAlone(movie: Movie, mark: CameraMark, times: FilmTimes): { movie: Movie; gave: ID[] } {
  const second = secondsOf(times, mark.at)
  const there = second === null ? [] : movie.marks.filter((one) => one.id !== mark.id && Math.abs((secondsOf(times, one.at) ?? Number.NaN) - second) < ONE_MOMENT)
  const gave = there.map((one) => one.id)
  return { movie: withMark(withoutMarks(movie, gave), mark, times), gave }
}

/** The movie with the camera mark `id` at another moment, in the film's order: after the marks that are at that moment already, so the camera ends on it. */
export function movedMark(movie: Movie, id: ID, at: MarkAt, times: FilmTimes): Movie {
  const mark = movie.marks.find((one) => one.id === id)
  return mark ? withMark(movie, { ...mark, at }, times) : movie
}

export function withoutMarks(movie: Movie, ids: readonly ID[]): Movie {
  return { ...movie, marks: movie.marks.filter((mark) => !ids.includes(mark.id)) }
}

/** The first camera mark on a step, if the step has one. */
export function markOnStep(movie: Movie, step: ID): CameraMark | undefined {
  return movie.marks.find((mark) => typeof mark.at === 'object' && 'step' in mark.at && mark.at.step === step)
}

/** What of a movie has no home in the document: its story (or the scenario of its run), or the camera marks whose step was removed. */
export interface Homeless {
  /** The scenario the movie plays is not in the document: none of the movie is played. */
  story: boolean
  /** The camera marks on steps that are not in the story: kept, and left out of the path. */
  marks: ID[]
}

export function homeless(movie: Movie, doc: ArchDocument): Homeless {
  const scenario = scenariosOf(doc).find((one) => one.id === played(movie))
  if (!scenario) return { story: true, marks: [] }
  const steps = new Set(scenario.steps.map((step) => step.id))
  const lost = movie.marks.filter((mark) => typeof mark.at === 'object' && 'step' in mark.at && !steps.has(mark.at.step))
  return { story: false, marks: lost.map((mark) => mark.id) }
}

/** A second, or a part of a beat, as a camera mark keeps it: to the thousandth. */
function rounded(value: number): number {
  return Math.round(value * 1000) / 1000
}

/**
 * The moment of the film at a second, as a camera mark says it: a beat's first step and the part of it; in the
 * opening the second itself (no step is told yet, so nothing can move it but the opening); in the ending the
 * film's end, the one moment after the last rest that follows the story when a caption is edited.
 */
function momentAt(times: FilmTimes, second: number): MarkAt {
  const beat = beatAt(times, second)
  if (!beat) return second > 0 ? { time: rounded(second) } : 'start'
  if (second > beat.ends) return 'end'
  const step = beat.steps[0]
  if (step === undefined) return { time: rounded(second) }
  const part = rounded((second - beat.begins) / (beat.ends - beat.begins))
  return part > 0 ? { step, part } : { step }
}

/** The opening among the stretches of a film: before its first beat. */
const OPENING = -1

/** The stretch of the film a moment is in: its opening, a beat (its place among the film's), or past them all its ending; null where the film has no such moment. */
function stretchOf(times: FilmTimes, at: MarkAt): number | null {
  if (at === 'start') return OPENING
  if (at === 'end') return times.beats.length
  if ('step' in at) {
    const told = times.beats.findIndex((beat) => beat.steps.includes(at.step))
    return told < 0 ? null : told
  }
  const last = times.beats[times.beats.length - 1]
  if (last && at.time > last.ends) return times.beats.length
  const beat = beatAt(times, at.time)
  return beat ? times.beats.indexOf(beat) : OPENING
}

/** The last camera mark of a movie that is at `second` or before it, with its second. */
function markBefore(movie: Movie, times: FilmTimes, second: number): { mark: CameraMark; at: number } | undefined {
  let found: { mark: CameraMark; at: number } | undefined
  for (const mark of movie.marks) {
    const at = secondsOf(times, mark.at)
    if (at !== null && at <= second && (!found || at >= found.at)) found = { mark, at }
  }
  return found
}

/**
 * "Add this view": the movie with `pose` as the camera's view at a second of the film. Where the stretch of the
 * film at that second (the opening, a beat, the ending) has ONE camera mark and it says `'step'` or `'whole'`
 * (the one press's), that mark's view is replaced: it keeps its moment and its way in and no longer turns (the
 * one press's orbit was round the whole), so the view a person set is the view at that second. Where the nearest
 * camera mark before the new mark's moment is less than `MIN_LEG` away, that mark's view is replaced: a mark
 * laid on its moment would hide it. So in the ending, whose one moment is the film's end, a second view takes
 * the place of the first. Otherwise one camera mark is added at that second's moment. A movie that is full
 * takes none: neither `replaced` nor `added` is said (`MOVIE_FULL_WORDS`).
 */
export function withViewAt(movie: Movie, times: FilmTimes, second: number, pose: CameraPose): { movie: Movie; replaced?: ID; added?: ID } {
  const at = momentAt(times, second)
  const stretch = stretchOf(times, at)
  const here = movie.marks.filter((mark) => stretchOf(times, mark.at) === stretch)
  const own = here.length === 1 && (here[0].view === 'step' || here[0].view === 'whole') ? here[0] : undefined
  const moment = secondsOf(times, at) ?? second
  const before = markBefore(movie, times, moment)
  const taken = own ?? (before && moment - before.at < MIN_LEG ? before.mark : undefined)
  if (taken) {
    const viewed: CameraMark = { ...taken, view: pose }
    if (taken === own) {
      delete viewed.then
      delete viewed.orbit
    }
    return { movie: { ...movie, marks: movie.marks.map((mark) => (mark === taken ? viewed : mark)) }, replaced: taken.id }
  }
  const added: CameraMark = { id: freeMarkId(movie.marks), at, view: pose }
  const next = withMark(movie, added, times)
  return next === movie ? { movie } : { movie: next, added: added.id }
}
