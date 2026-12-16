import { MOVIE_LIMITS } from '../../model/movie'
import type { Movie } from '../../model/movie'
import type { StopWords } from '../words/stops'
import type { Homeless } from './edit'
import { PACE } from './pace'
import type { Fastest } from './pace'

/** The sentences of a movie that more than one place says (the movie's brief, rule 10: "movie", "camera mark", never "keyframe" or "pin"). */

/**
 * What is said of the camera marks, or of the whole movie, that are kept and not played; nothing where all of it
 * plays. `run`: the movie plays a run, whose scenario is no story.
 */
export function homelessWords({ story, marks }: Homeless, run = false): string {
  if (story) return `The ${run ? 'scenario' : 'story'} of this movie was removed: the movie is kept and is not played.`
  if (marks.length === 0) return ''
  return marks.length === 1 ? '1 camera mark was on a step that was removed: it is not played.' : `${marks.length} camera marks were on a step that was removed: they are not played.`
}

/** What is said where a camera mark was to be added to a movie that is full: by "Add this view" and by an agent's operation. */
export const MOVIE_FULL_WORDS = `This movie has ${MOVIE_LIMITS.marks} camera marks, the most a movie holds: the view was not added.`

/**
 * A film's length as it is said: "45 s", "1 min 24 s", "2 min". The words of a clip's length (`clipLength` of
 * src/export/dialog/settings.ts, which no pure folder may import).
 */
function filmLength(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds))
  const minutes = Math.floor(whole / 60)
  const rest = whole - minutes * 60
  return minutes === 0 ? `${rest} s` : rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}

function counted(count: number, one: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${one}s`
}

/** What a film is told in: its stops as they are counted and called (`filmStops`), and the film's seconds. */
export interface FilmTold {
  /** The stops that the film tells. */
  steps: number
  /** What they are called where they are no steps: the stops of a run that nobody told. */
  stop?: StopWords
  seconds: number
}

/**
 * What a movie holds, as the answer of an agent's operation says it: "16 steps, about 1 min 24 s, 14 camera
 * marks" of a story, "5 stops, about 35 s, 2 camera marks" of a run that nobody told. `told` is left out where
 * the film has no time line: its scenario is gone, its story has no step, or its run is too large to step
 * through: the camera marks alone.
 */
export function movieFacts(marks: number, told?: FilmTold): string {
  const held = counted(marks, 'camera mark')
  return told ? `${counted(told.steps, told.stop?.one ?? 'step')}, about ${filmLength(told.seconds)}, ${held}` : held
}

/** What a movie's one line says there is to look for, after what it holds: the ways in that are too fast and the camera marks that are not played, counted; nothing where there is neither. */
export function toLookForWords(tooFast: number, notPlayed: number): string {
  return `${tooFast > 0 ? `; ${counted(tooFast, 'way')} in too fast` : ''}${notPlayed > 0 ? `; ${counted(notPlayed, 'camera mark')} not played` : ''}`
}

/** What an agent is told where the scenario a movie plays was removed: the movie is kept, since undo brings its scenario home. */
export function movieOfGoneScenarioWords(movie: string): string {
  return `The movie ${movie} played this scenario: it is kept and is not played.`
}

/** What an agent is told where a movie that was there was made anew: the camera marks it had are gone; nothing where it had none. */
export function marksReplacedWords(marks: number): string {
  if (marks === 0) return ''
  return marks === 1 ? 'The 1 camera mark it had was replaced.' : `The ${marks} camera marks it had were replaced.`
}

/** A pause of a movie as an answer names it. */
const pauseWords = (seconds: number | undefined): string => (seconds === undefined ? 'none' : `${seconds} s`)

/**
 * What an agent is told where a movie that was there was made anew and its opening or its ending is no longer
 * what it was: the maker times the two with the camera marks it lays. `was`: the pauses that the movie had;
 * nothing where both are as they were.
 */
export function pausesMadeAnewWords(was: Pick<Movie, 'opening' | 'ending'>, now: Pick<Movie, 'opening' | 'ending'>): string {
  const turned = (['opening', 'ending'] as const).filter((pause) => was[pause] !== now[pause]).map((pause) => `its ${pause} is now ${pauseWords(now[pause])} (it was ${pauseWords(was[pause])})`)
  if (turned.length === 0) return ''
  const said = turned.join(' and ')
  return `${said[0].toUpperCase()}${said.slice(1)}: a movie that is made anew is timed anew with its camera marks.`
}

/** What a movie plays beside its scenario, as an answer names each: of a run, what makes it the same run again; of a story, the stops that it tells. */
const PLAYED_WITH = { whatIf: 'the what-if', luck: 'the luck', speed: 'the speed', steps: 'the stops' } as const

/** A thing that a movie plays beside its scenario. */
export type PlayedWith = keyof typeof PLAYED_WITH

/** Those of them that a movie plays with. */
export function playedWith(plays: Movie['plays']): PlayedWith[] {
  return (Object.keys(PLAYED_WITH) as PlayedWith[]).filter((one) => (plays as Partial<Record<PlayedWith, unknown>>)[one] !== undefined)
}

/**
 * What an agent is told where a movie that was there was made anew of another scenario, or of the same in the
 * other way, so that what it played with could not be kept; nothing where it played with nothing.
 */
export function playedWithWentWords(went: readonly PlayedWith[]): string {
  if (went.length === 0) return ''
  const named = went.map((one) => PLAYED_WITH[one])
  const all = named.length === 1 ? named[0] : `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`
  return `It no longer has ${all} that it played with before: what it played then is not what it plays now.`
}

/** What an agent is told where the camera mark it laid took the place of those that stood at its moment (their ids); nothing where none did. */
export function tookPlaceWords(marks: readonly string[]): string {
  if (marks.length === 0) return ''
  return marks.length === 1
    ? `It took the place of camera mark ${marks[0]}, which was at the same moment of the film.`
    : `It took the place of ${marks.length} camera marks (${marks.join(', ')}), which were at the same moment of the film.`
}

/** What an agent is told where an operation on a story left camera marks of a movie on steps that are gone. */
export function marksOnGoneStepsWords(movie: string, marks: number): string {
  return marks === 1 ? `The movie ${movie} has 1 camera mark on a step that is gone: it is not played.` : `The movie ${movie} has ${marks} camera marks on steps that are gone: they are not played.`
}

/** A way in that is too fast for the eye, as an answer names it: by the camera mark it leads to (its number in the film's order, from 1, and its id). */
export interface HurriedWay {
  number: number
  mark: string
  /** How long it takes; 0 where it was left no time at all: a jump. */
  seconds: number
  /** How long would do. */
  wants: number
  /** The number of the camera mark that follows it at once and is itself come to too fast: the two are one curve, so the cure is that one's and no length of this way's own would do. */
  hurriedBy?: number
  fastest: Fastest
}

/** Seconds as an answer says them, to the tenth: "3.2 s". */
export function tenths(seconds: number, round: (n: number) => number = Math.round): string {
  return `${round(seconds * 10) / 10} s`
}

/** What the eye meets on a way in that is too fast: the picture's move or the camera's turn, whichever is further past the eye's pace. */
function paceWords({ widths, degrees }: Fastest): string {
  return widths / PACE.widths >= degrees / PACE.degrees
    ? `the picture moves ${Math.round(widths * 100)} % of its width a second (the eye follows ${Math.round(PACE.widths * 100)} %)`
    : `the camera turns ${Math.round(degrees)} degrees a second (the eye follows ${PACE.degrees})`
}

function hurriedWords({ number, mark, seconds, wants, hurriedBy, fastest }: HurriedWay): string {
  const to = `camera mark ${number} (${mark})`
  if (seconds <= 0) return `The way in to ${to} is left no time, so the picture jumps there.`
  const cure = hurriedBy === undefined ? `${tenths(Math.min(wants, MOVIE_LIMITS.way.most), Math.ceil)} would do.` : `camera mark ${hurriedBy} follows at once and hurries it: give that one time first.`
  return `The way in to ${to} is too fast to follow: in its ${tenths(seconds)} ${paceWords(fastest)}; ${cure}`
}

/** How a way in that is too fast is cured, by an operation. */
const CURES = 'To cure one: give it time ({ "setMark": { "mark": <its number>, "seconds": <seconds> } }); where the next camera mark follows at once, give that one time or lay it later in its step ("at": { "step": <the step>, "part": 0.5 }); or say that a jump is meant ("way": "cut").'

/** What an agent is told of the ways in that are too fast for the eye, each in a sentence, and how one is cured; nothing where none is. */
export function tooFastWords(ways: readonly HurriedWay[]): string {
  return ways.length === 0 ? '' : [...ways.map(hurriedWords), CURES].join(' ')
}
