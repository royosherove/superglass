import { flattenToRoot } from '../../model/diagrams'
import { scenariosOf } from '../../model/factory'
import type { MarkAt, Movie } from '../../model/movie'
import { clamp } from '../../model/geometry'
import type { ArchDocument, FactoryRun, ID, Scenario } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat, FactoryGraph, RunReader } from '../engine/types'
import { captionFor, startCaption } from '../story/captions'
import { restOn, STORY_PACE } from '../story/storyboard'
import { stopWords } from '../words/stops'
import type { StopWords } from '../words/stops'

/**
 * The time line of a movie (the movie's brief, rule 2): derived, never stored, and counted in BEATS, the stops a
 * story is played in. `filmTimes` lays the beats out in the film's seconds, `secondsOf` finds a camera mark's
 * moment on it, and `filmSecond` is the one function that says which second of the film a playhead is at: the
 * page's Play and the film's frames both ask it and reckon nothing else. Pure: the beats are handed in.
 */

/** The least a way in lasts where nobody set its length, and how near a moment a camera mark counts as being at it. */
export const MIN_LEG = 1.5

/** How near its planned end a rest counts as ended: a playhead that rests exactly as long as planned may sum to a digit less. */
const REST_ENDS = 1e-6

/** One beat on the film's time line, in seconds of the film. */
export interface BeatTimes {
  /** Its place among the beats handed in (`Beat.index`). */
  index: number
  /** The steps told in it: its own, and those folded into it. */
  steps: readonly ID[]
  begins: number
  /** Its glide has ended: the work is there. */
  arrives: number
  /** Its rest has ended: the next beat begins, or the ending. */
  ends: number
}

export interface FilmTimes {
  /** Seconds the film stands before its first beat: the opening, and no less than the title takes to read. */
  before: number
  /** The beats the film tells, in order. */
  beats: readonly BeatTimes[]
  /** Seconds after the last rest. */
  ending: number
  /** The film's whole length. */
  seconds: number
}

/** Where a playhead is: `beat`, `progress` and `rested` are the playback's own; `stood` is the caller's. */
export interface FilmPlayhead {
  /** -1 before the first step. */
  beat: number
  /** How much of the beat's glide is done, 0 to 1. */
  progress: number
  /** Seconds rested on the beat since its glide ended. */
  rested: number
  /**
   * Seconds the caller has stood still at this place. It counts only where the playhead does not move: before
   * the first beat, and on the last one once its glide is done and its rest has lasted as long as planned.
   */
  stood: number
  /**
   * The telling has played its last step out and stopped by itself. The playback's own rest ends up to a frame
   * short of the planned one, so a caller that hands its `rested` says here that the last rest is over.
   */
  ended?: boolean
}

/** Seconds, or nothing where what was given is no time. */
function span(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0
}

/** The stops that a movie tells, counted from 1 and both included, as a clip of a story counts them (`planStory`). */
export function stopsOf(plays: Movie['plays'], count: number): [first: number, last: number] {
  const asked = 'story' in plays ? plays.steps : undefined
  const first = clamp(Math.floor(span(asked?.[0])) || 1, 1, Math.max(1, count))
  return [first, clamp(Math.floor(span(asked?.[1])) || count, first, Math.max(first, count))]
}

/** A run as the words of its stops are read from it: the drawing, its factory, the run with its reader, and the scenario it is of. */
export interface RunShown {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
  scenario: Scenario
}

/**
 * The stops of a run, each with the words that the stage shows at it (`captionFor`). The playback rests on a
 * stop for as long as those words take to read, so a film's time line is made of these stops wherever its
 * length is said, played or filmed. Where nobody told the scenario the words are the sentence a story writes of
 * the stop, which is not the one the record keeps (`Beat.say`); a told step has its own words in both.
 */
export function stopsAsShown(shown: RunShown, beats: readonly Beat[]): Beat[] {
  return beats.map((beat) => ({ ...beat, say: captionFor(shown.doc, shown.graph, shown.run, shown.scenario, beat, { reader: shown.reader, beats }).text }))
}

/**
 * The film's time line. `beats`: the stops of the story with the words the stage shows at each (`stopsAsShown`
 * of `runBeats()` in the page, of the reader's beats elsewhere). `title`: the words that stand on the stage before the first step, which the
 * film holds INSIDE its opening: it stands for the longer of the two. A film that begins past the first stop
 * begins at rest on the stop before and holds no title, as a clip of a story does. Each beat glides for
 * `STORY_PACE.glide` and rests for as long as its caption takes to read; then come `ending` seconds. With no
 * opening and no ending the length is to the second the length of the story's film (`planStory`).
 */
export function filmTimes(beats: readonly Beat[], movie: Pick<Movie, 'plays' | 'opening' | 'ending'>, title: string): FilmTimes {
  const [first, last] = stopsOf(movie.plays, beats.length)
  const opening = span(movie.opening)
  const before = first === 1 ? Math.max(opening, restOn(title)) : opening
  const told: BeatTimes[] = []
  let at = before
  for (const beat of beats.slice(first - 1, last)) {
    // Summed as a clip of the story sums it (a stop's glide and rest together), so the two lengths are one number.
    const ends = at + (STORY_PACE.glide + restOn(beat.say))
    told.push({ index: beat.index, steps: beat.steps, begins: at, arrives: at + STORY_PACE.glide, ends })
    at = ends
  }
  const ending = span(movie.ending)
  return { before, beats: told, ending, seconds: at + ending }
}

/** The film of a movie as a drawing gives it, before anything is on a stage. */
export interface FilmOfDrawing {
  /** The scenario that the movie plays; absent where it was removed. */
  scenario?: Scenario
  /** The stops of that scenario, each with the words the stage shows at it. */
  beats: readonly Beat[]
  times: FilmTimes
  /** The run outgrew the engine's limits: it is worked out in less detail, and these stops are not all of it. */
  tooLarge: boolean
}

/**
 * The time line of the film of a movie on a drawing, reckoned from the document: the one place that says it
 * before a film is made, to the export dialog, to the server and to an agent. The scenario of the movie (its
 * story, or its run) is worked out as the stage works it out, and its stops are laid out with the words that
 * the stage shows before the first stop and at every stop. The page lays the same stops out from its own stage.
 */
export function filmOfDrawing(doc: ArchDocument, movie: Pick<Movie, 'plays' | 'opening' | 'ending'>): FilmOfDrawing {
  const { plays } = movie
  const played = 'story' in plays ? plays.story : plays.run
  const scenario = scenariosOf(doc).find((one) => one.id === played)
  if (!scenario) return { beats: [], times: filmTimes([], movie, ''), tooLarge: false }
  const graph = readFactory(flattenToRoot(doc))
  const run = simulate(graph, scenario, { part: 'lead' })
  const reader = readRun(run, graph)
  const beats = stopsAsShown({ doc, graph, run, reader, scenario }, reader.beats())
  return { scenario, beats, times: filmTimes(beats, movie, startCaption(scenario, beats.length, true).text), tooLarge: run.stopped === 'tooBig' }
}

/**
 * The stops of a film as they are counted and called, wherever its length is said: the steps that the film
 * tells where its scenario is told, else the stops of the run.
 */
export function filmStops(times: Pick<FilmTimes, 'beats'>): { count: number; stop: StopWords } {
  const steps = times.beats.flatMap((beat) => beat.steps)
  return { count: steps.length || times.beats.length, stop: stopWords({ steps }) }
}

/**
 * The film's second of a camera mark's moment, or null when the film has no such moment: the step is not told
 * in it (it was removed, or lies outside the stops the movie plays). A step folded into a beat is at that beat's
 * moments. `part` 0 is the moment the beat begins, 1 the moment its rest ends: glide and rest counted together.
 */
export function secondsOf(times: FilmTimes, at: MarkAt): number | null {
  if (at === 'start') return 0
  if (at === 'end') return times.seconds
  if ('time' in at) return clamp(span(at.time), 0, times.seconds)
  const beat = times.beats.find((one) => one.steps.includes(at.step))
  return beat ? beat.begins + clamp(span(at.part), 0, 1) * (beat.ends - beat.begins) : null
}

/**
 * WHICH SECOND OF THE FILM IT IS. Before the first beat the film stands for `stood` seconds, the opening's
 * length at the most. Inside a beat the second follows the glide and then the rest; a rest that lasts longer
 * than planned (a diagram inside opens, a caption is read longer) HOLDS the second at the rest's end. Past the
 * last beat's rest the second goes on for `stood` seconds, the ending's length at the most: a caller that
 * counts `stood` while it is paused earlier in that beat moves nothing. A playhead on a beat the film does not
 * tell is at the film's nearer end.
 */
export function filmSecond(times: FilmTimes, head: FilmPlayhead): number {
  const stood = span(head.stood)
  const first = times.beats[0]
  if (!first || head.beat < first.index) return Math.min(stood, times.before)
  const last = times.beats[times.beats.length - 1]
  if (head.beat > last.index) return times.seconds
  const beat = times.beats[head.beat - first.index]
  const progress = clamp(Number.isFinite(head.progress) ? head.progress : 0, 0, 1)
  if (progress < 1) return beat.begins + progress * (beat.arrives - beat.begins)
  const rested = beat.arrives + span(head.rested)
  const over = beat === last && head.ended === true
  if (!over && rested + REST_ENDS < beat.ends) return rested
  return beat === last ? beat.ends + Math.min(stood, times.ending) : beat.ends
}

/** The beat the film is in at a second: null in the opening; the last beat through the ending. */
export function beatAt(times: FilmTimes, second: number): BeatTimes | null {
  let found: BeatTimes | null = null
  for (const beat of times.beats) {
    if (beat.begins > second) break
    found = beat
  }
  return found
}
