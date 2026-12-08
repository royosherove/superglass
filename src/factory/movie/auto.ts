import { MOVIE_LIMITS } from '../../model/movie'
import type { CameraMark, Movie, MovieAngle, MovieMode } from '../../model/movie'
import type { ID, Scenario } from '../../model/types'
import type { Beat } from '../engine/types'
import { freeMarkId } from './edit'

/**
 * The one press, "Make a movie of this story", as a pure function (the movie's brief, rule 5). It writes no pose
 * and copies none: every camera mark says `'whole'` or `'step'`, and the path resolves them each time it is
 * planned, so a step's `shot` that is changed later is in the movie, and one movie frames well in any picture.
 */

/** Seconds a movie made in one press opens with (the whole, turning slowly) and ends with. */
const AUTO_MOVIE = { opening: 6, ending: 3 } as const

/** What the caller says of the movie to make: its id and its name, and how it is seen where that is not the usual way. */
export interface MovieGiven {
  id: ID
  name: string
  mode?: MovieMode
  angle?: MovieAngle
}

type Unmarked = Omit<CameraMark, 'id'>

const OPENS: Unmarked = { at: 'start', view: 'whole', then: 'orbit' }
const ENDS: Unmarked = { at: 'end', view: 'whole' }

/** The movie that plays `plays` with these camera marks, each given an id of its own. */
function made(given: MovieGiven, rest: Pick<Movie, 'plays' | 'opening' | 'ending'>, marks: readonly Unmarked[]): Movie {
  const movie: Movie = { id: given.id, name: given.name, ...rest, marks: [] }
  if (given.mode !== undefined) movie.mode = given.mode
  if (given.angle !== undefined) movie.angle = given.angle
  for (const mark of marks) movie.marks.push({ id: freeMarkId(movie.marks), ...mark })
  return movie
}

/**
 * A movie of a story: it opens on the whole diagram in a slow orbit, has ONE camera mark for each beat, on the
 * step the beat shows and at the moment the beat begins, and ends on the whole. `beats`: the stops the story is
 * played in. Past the most camera marks a movie holds, the later beats get none and the camera stays.
 */
export function movieOfStory(scenario: Scenario, beats: readonly Beat[], given: MovieGiven): Movie {
  const steps = beats.flatMap((beat) => (beat.step === undefined ? [] : [beat.step])).slice(0, MOVIE_LIMITS.marks - 2)
  const marks = [OPENS, ...steps.map((step): Unmarked => ({ at: { step }, view: 'step' })), ENDS]
  return made(given, { plays: { story: scenario.id }, opening: AUTO_MOVIE.opening, ending: AUTO_MOVIE.ending }, marks)
}

/** A movie of a run: the whole diagram in a slow orbit for as long as the run plays, then at rest on the whole. */
export function movieOfRun(scenario: Scenario, given: MovieGiven): Movie {
  return made(given, { plays: { run: scenario.id }, ending: AUTO_MOVIE.ending }, [OPENS, ENDS])
}
