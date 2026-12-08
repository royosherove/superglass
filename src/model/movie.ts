import type { CameraPose, ID, NodeRef } from './types'

/**
 * A movie: a story or a run of the factory filmed by a camera that a person, or the app in one press, set marks
 * for. The types and their bounds alone: `validate.ts` reads and writes a movie, `src/factory/movie` reckons its
 * time and `src/scene/movie` its camera. Nothing here is a time in seconds of the film: those are derived
 * (`filmTimes`), so that a caption that is edited moves no camera mark.
 */

/** What a document, a movie and a camera mark may hold; past a count the first are kept. */
export const MOVIE_LIMITS = {
  /** Movies in a document. */
  movies: 50,
  /** Camera marks in a movie. */
  marks: 200,
  /** Characters in a movie's name. */
  name: 80,
  /** Seconds before the first step and after the last rest (`opening`, `ending`). */
  pause: 30,
  /** Seconds a way in may take (`CameraMark.seconds`). */
  way: { least: 0.2, most: 60 },
  /** Degrees a second an orbit turns, either way. */
  turn: 30,
  /** Degrees of heading, either way round. */
  heading: 360,
  /** Degrees of tilt: 0 looks straight down, 90 from the side. The most is the rig's polar angle. */
  tilt: 120,
  /** Shapes a camera mark frames. */
  frame: 200,
} as const

/** What is built where a movie does not say: read by whoever plays, films or shows one. */
export const MOVIE_DEFAULTS = {
  mode: '3d',
  shape: '16:9',
  /** Degrees a second an orbit turns. */
  turn: 6,
} as const

export const MOVIE_MODES = ['3d', '2d'] as const
export type MovieMode = (typeof MOVIE_MODES)[number]

/** The film's picture: wide, square, or upright for a phone. */
export const MOVIE_SHAPES = ['16:9', '1:1', '9:16'] as const
export type MovieShape = (typeof MOVIE_SHAPES)[number]

/** How a camera mark is come to when it is not a glide, and what the camera does after it when it does not stand. */
export const MARK_WAYS = ['cut'] as const
export const MARK_THENS = ['orbit', 'follow'] as const

/** Where a frame of shapes is seen from, in the words of an agent's view (`src/api/view.ts`). */
export const MOVIE_VIEWPOINTS = ['iso', 'top', 'front', 'side'] as const
export type MovieViewpoint = (typeof MOVIE_VIEWPOINTS)[number]

/** The speeds a run plays at: the runtime's `RUN_SPEEDS`, which the model may not import (movie.test.ts holds the two equal). */
export const MOVIE_SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16] as const

/**
 * `name` as one more movie may be called beside those that have the names `taken`: trimmed, no longer than a
 * name may be, and with a number where another movie has it. Names differ in a document: the reader of a file
 * and every edit of a movie ask this.
 */
export function movieNameAmong(taken: readonly string[], name: string): string {
  const base = name.trim().slice(0, MOVIE_LIMITS.name)
  for (let n = 2; ; n++) {
    const tried = n === 2 && !taken.includes(base) ? base : `${base.slice(0, MOVIE_LIMITS.name - String(n).length - 1)} ${n}`
    if (!taken.includes(tried)) return tried
  }
}

/** A story told step by step: all of it, or the stops `steps` names, counted from 1 and both included. */
export interface PlaysStory {
  story: ID
  steps?: [first: number, last: number]
}

/** A run of a scenario, with everything that makes it the same run again: the what-if, the luck, the speed. */
export interface PlaysRun {
  run: ID
  whatIf?: ID
  luck?: number
  speed?: number
}

export type MoviePlays = PlaysStory | PlaysRun

/** Where `'whole'`, `'step'` and a frame of shapes are seen from, in degrees: `heading` is the rig's azimuth, `tilt` its polar angle. */
export interface MovieAngle {
  heading: number
  tilt: number
}

/**
 * The moment of a camera mark: the film's first frame, its last, a step (`part` 0, or absent: the moment the stop
 * that tells the step begins; 1: the moment its rest ends), or, in a movie of a run, a second of the film.
 */
export type MarkAt = 'start' | 'end' | { step: ID; part?: number } | { time: number }

/** A view said by shapes: framed anew for whatever picture the film has. */
export interface MarkFrame {
  frame: ID[]
  viewpoint?: MovieViewpoint
}

/**
 * What a camera mark shows: the whole diagram; its step as the story frames it (the step's own `shot` where it
 * has one), resolved when the path is planned and never copied; a pose, for the film's picture; or shapes.
 */
export type MarkView = 'whole' | 'step' | CameraPose | MarkFrame

/** What an orbit turns round (absent: the middle of what the view shows) and how fast (absent: `MOVIE_DEFAULTS.turn`). */
export interface MarkOrbit {
  about?: NodeRef
  degreesPerSecond?: number
}

export interface CameraMark {
  id: ID
  at: MarkAt
  view: MarkView
  /** The view before stays until this moment, then this one at once. Absent: a glide. */
  way?: (typeof MARK_WAYS)[number]
  /** How long the way in takes. Absent: as long as the picture's change asks for (`legSeconds`). */
  seconds?: number
  /** What the camera does from here until the next way in begins. Absent: it stands. */
  then?: (typeof MARK_THENS)[number]
  orbit?: MarkOrbit
}

export interface Movie {
  id: ID
  name: string
  plays: MoviePlays
  /** A movie is in one view mode. Absent: `MOVIE_DEFAULTS.mode`. */
  mode?: MovieMode
  /** Absent: the app's iso view. */
  angle?: MovieAngle
  /** Absent: `MOVIE_DEFAULTS.shape`. */
  shape?: MovieShape
  /** Seconds before the first step. Absent: 0. */
  opening?: number
  /** Seconds after the last step's rest. Absent: 0. */
  ending?: number
  /** `false` leaves the caption plate and the end plate out of the picture. Absent: shown. */
  captions?: false
  /** In the film's order. */
  marks: CameraMark[]
}
