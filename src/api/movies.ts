import type { Beat } from '../factory/engine/types'
import { movieOfRun, movieOfStory } from '../factory/movie/auto'
import type { MovieGiven } from '../factory/movie/auto'
import { freeMarkId, homeless, renamed, withMark, withMarkAlone, withMovie, withoutMarks, withoutMovie } from '../factory/movie/edit'
import { stopsOf } from '../factory/movie/times'
import { marksOnGoneStepsWords, marksReplacedWords, MOVIE_FULL_WORDS, movieFacts, movieOfGoneScenarioWords, pausesMadeAnewWords, playedWith, playedWithWentWords, tooFastWords, tookPlaceWords } from '../factory/movie/words'
import { scenariosOf } from '../model/factory'
import { MOVIE_LIMITS, MOVIE_MODES, MOVIE_SHAPES, MOVIE_VIEWPOINTS } from '../model/movie'
import type { CameraMark, MarkAt, MarkOrbit, MarkView, Movie } from '../model/movie'
import type { ArchDocument, CameraPose, FactoryDoc, ID, Scenario } from '../model/types'
import { beatsOfScenario } from './factory'
import { didYouMean, isRecord, show } from './fields'
import type { Fail, Fields } from './fields'
import { filmPath, tellingOf } from './movieFilm'
import type { Telling } from './movieFilm'

/**
 * An agent's operations on a movie (the movie's brief, item 7): "setMovie" makes a movie of a story or of a run
 * as the one press does (`"make": "auto"`), renames one and sets its opening, its ending, its picture's shape,
 * its captions and its view mode, and adds, changes or removes its camera marks ("addMark", "setMark",
 * "removeMarks"); "removeMovie" takes one away. Each answers in one sentence. Every change is a pure function of
 * src/factory/movie; no story, run or shape is written.
 */

/** What these operations are handed by the file that carries operations out: this file imports nothing of it. */
export interface MovieDoor {
  /** The working copy of the document. */
  doc: ArchDocument
  /** Its AI factory part, made where the document has none. */
  factory: () => FactoryDoc
  fail: Fail
  /** A fresh id for a movie. */
  newId: () => ID
  /** The scenario that an id or a name means, as "setScenario" finds it; a name that several have is refused there. */
  scenario: (reference: string) => Scenario | undefined
  /** The camera under `key` of `f`, read as a step's "shot" is: "whole" or a pose, by the one reader and the one refusal of a pose. `field`: how the refusal names where it stands. */
  pose: (f: Fields, field: string, key: string) => CameraPose | 'whole' | undefined
  /**
   * The shape that a name or an id means in the diagram that a camera mark is in, else in the main diagram, as every
   * operation finds one. `inside`: that diagram, where it is not the main one. `field`: how a refusal names it.
   */
  shape: (reference: unknown, field: string, inside: ID | undefined) => ID
}

/** What an operation on a movie did: the movie, and the one sentence of the answer. */
export interface MovieDone {
  id: ID
  say: string
}

/** The ways a movie is made in one operation. */
const MAKES = ['auto'] as const

const NAME = { max: MOVIE_LIMITS.name } as const

/** The movie that an id or a name means: names differ in a document, so a name read without its capitals fits one at the most. */
function movieMeant(reference: string, movies: readonly Movie[]): Movie | undefined {
  const plain = (text: string): string => text.trim().toLowerCase()
  return movies.find((movie) => movie.id === reference) ?? movies.find((movie) => movie.name === reference) ?? movies.find((movie) => plain(movie.name) === plain(reference))
}

/** The refusal of a reference that is no movie: what was sent, the movies there are, and how one is made. */
function noSuchMovie(reference: string, movies: readonly Movie[]): string {
  const there = movies.length > 0 ? `Movies: ${movies.map((movie) => `${show(movie.name)} (${movie.id})`).join(', ')}.` : 'The document has no movie.'
  return `"movie" ${show(reference)} is not the name or the id of a movie of this document.${didYouMean(reference, movies.map((movie) => movie.name))} ${there} To make one: { "op": "setMovie", "movie": ${show(reference)}, "story": <the name of a story>, "make": "auto" }.`
}

/** The stops a story is played in, as the engine works them out. */
function beatsOf(scenario: Scenario, door: MovieDoor): readonly Beat[] {
  return beatsOfScenario(door.doc, scenario) ?? door.fail(`the story ${show(scenario.name)} is too large to step through, so no movie can follow it.`)
}

/** How a person chose a film to be seen and framed. The one press does not set these: a movie that is made anew keeps each where the operation does not say it. */
const FORM = ['mode', 'angle', 'shape', 'captions'] as const

/** The form of the movie that is there, for the movie that is made in its place: nothing where no movie is there. */
function formOf(there: Movie | undefined): Partial<Pick<Movie, (typeof FORM)[number]>> {
  return there === undefined ? {} : Object.fromEntries(FORM.filter((key) => there[key] !== undefined).map((key) => [key, there[key]]))
}

/** Whether a movie plays this scenario in this way: as a story, or as a run. */
function playsThis(plays: Movie['plays'], scenario: ID, asStory: boolean): boolean {
  return 'story' in plays ? asStory && plays.story === scenario : !asStory && plays.run === scenario
}

/**
 * The movie of a scenario as the one press makes it: of a story, one camera mark for each stop that `plays`
 * tells; of a run, the whole in a slow orbit. `plays`: what the movie that is there plays, where it plays this
 * scenario in this way: the movie that is made in its place plays the same.
 */
function madeOf(scenario: Scenario, asStory: boolean, given: MovieGiven, door: MovieDoor, plays?: Movie['plays']): Movie {
  if (!asStory) return { ...movieOfRun(scenario, given), ...(plays ? { plays } : {}) }
  if (scenario.steps.length === 0) return door.fail(`"story" ${show(scenario.name)} has no steps for a movie to follow. To film it as a run, send "run" in the place of "story".`)
  const beats = beatsOf(scenario, door)
  const [first, last] = stopsOf(plays ?? { story: scenario.id }, beats.length)
  return { ...movieOfStory(scenario, beats.slice(first - 1, last), given), ...(plays ? { plays } : {}) }
}

/** What the film of a movie is told in, as an operation reckons it. */
function toldBy(movie: Movie, door: MovieDoor): Telling {
  return tellingOf(movie, door.doc)
}

/**
 * What the answer of an operation ends with where it made a way in too fast for the eye: the ways in of the
 * movie as it is `now` that were not too fast in the movie as it `was` (absent: every one of a movie made now).
 * Reckoned where the film has a time line: a story's.
 */
function madeTooFast(was: Movie | undefined, now: Movie, door: MovieDoor): string {
  const hurried = (movie: Movie) => {
    const told = toldBy(movie, door)
    return told.story ? filmPath(movie, told, door.doc).hurried : []
  }
  const before = new Set(was ? hurried(was).map((way) => way.mark) : [])
  return tooFastWords(hurried(now).filter((way) => !before.has(way.mark)))
}

/** The scenario that an operation says the movie plays, as a story or as a run. */
function scenarioPlayed(reference: string, asStory: boolean, door: MovieDoor): Scenario {
  return door.scenario(reference) ?? door.fail(`${asStory ? '"story"' : '"run"'} ${show(reference)} is not the id or the name of a scenario of this document.${didYouMean(reference, scenariosOf(door.doc).map((one) => one.name))}`)
}

/** What a movie holds, in the words of an answer: with its steps and its length where it follows a story. */
function factsOf(movie: Movie, door: MovieDoor): string {
  return movieFacts(movie.marks.length, toldBy(movie, door).told)
}

/** How a camera mark is come to and what the camera does after it, as an operation says them: "glide" and "stand" take the word back. */
const WAYS_SAID = ['cut', 'glide'] as const
const THENS_SAID = ['orbit', 'follow', 'stand'] as const

/** What a camera mark's moment and its view may be, as every refusal of one names them. */
const AT_FORMS = '"start", "end", { "step": <a step\'s number or id>, "part": <0 to 1> } or { "time": <seconds of the film> }'
const VIEW_FORMS = '"whole", "step", a camera { "position", "target" }, { "frame": [<shapes>], "viewpoint" } or { "saved": <a saved view> }'

/** The moment of a camera mark as an operation says it; undefined where it says none. A step is said by its number in the story, from 1, or by its id. */
function readAt(f: Fields, where: string, telling: Telling, door: MovieDoor): MarkAt | undefined {
  const written = f.peek('at')
  if (written === undefined) return undefined
  if (written === 'start' || written === 'end') return written
  const form = `"${where}.at" must be ${AT_FORMS}`
  const at = isRecord(written) ? f.object('at') : undefined
  if (!at) return door.fail(`${form}, not ${show(written)}.`)
  const time = at.number('time', 0, 86_400)
  const step = at.peek('step')
  const part = at.number('part', 0, 1)
  at.finish()
  if ((time === undefined) === (step === undefined)) return door.fail(`${form}: one of "step" and "time".`)
  const { story, times } = telling
  if (time !== undefined) {
    // A second past the film's end would be read as its end: the agent is told, where the film's length is known (a story's).
    const length = Math.floor(times.seconds * 10) / 10
    if (story && time > times.seconds) return door.fail(`"${where}.at.time" ${time} is past the film's end: the film is ${length} s long. Say a second from 0 to ${length}, or "end".`)
    return { time }
  }
  if (!story) return door.fail(`"${where}.at.step": this movie follows no story with steps. Say the moment by "start", "end" or { "time": <seconds of the film> }.`)
  const found = typeof step === 'number' ? story.steps[step - 1] : story.steps.find((one) => one.id === step)
  if (!found) return door.fail(`"${where}.at.step" ${show(step)} is not a step of the story ${show(story.name)}: it has ${story.steps.length} steps, numbered from 1.`)
  return part === undefined ? { step: found.id } : { step: found.id, part }
}

/**
 * What a camera mark shows as an operation says it; undefined where it says nothing: "whole", "step", a camera
 * (read as a step's "shot" is), shapes by their names with a viewpoint, or a saved view by its name, which is
 * kept as the camera it is now.
 */
function readView(f: Fields, where: string, inside: ID | undefined, door: MovieDoor): MarkView | undefined {
  const written = f.peek('view')
  if (written === undefined) return undefined
  if (written === 'step') return 'step'
  if (isRecord(written) && 'frame' in written) {
    const view = f.object('view')
    const frame = view?.peek('frame')
    const viewpoint = view?.oneOf('viewpoint', MOVIE_VIEWPOINTS)
    view?.finish()
    if (!Array.isArray(frame) || frame.length === 0 || frame.length > MOVIE_LIMITS.frame) return door.fail(`"${where}.view.frame" must be a list of 1 to ${MOVIE_LIMITS.frame} shapes, each by its name or id, not ${show(frame)}.`)
    const shapes = frame.map((shape, index) => door.shape(shape, `${where}.view.frame[${index}]`, inside))
    return viewpoint === undefined ? { frame: shapes } : { frame: shapes, viewpoint }
  }
  if (isRecord(written) && 'saved' in written) {
    const view = f.object('view')
    const name = view?.requiredText('saved', 'the name or the id of a saved view') ?? ''
    view?.finish()
    const saved = door.doc.views.find((one) => one.id === name) ?? door.doc.views.find((one) => one.name === name)
    if (!saved) return door.fail(`"${where}.view.saved" ${show(name)} is not the name or the id of a saved view of this diagram.${didYouMean(name, door.doc.views.map((one) => one.name))}`)
    return structuredClone(saved.pose)
  }
  if (isRecord(written) && ('position' in written || 'target' in written)) {
    // The camera's own refusal (a step's "shot" has it too) names a camera alone: one that lacks a point is told here, with every form a view takes.
    const lacks = (['position', 'target'] as const).find((point) => !(point in written))
    if (lacks) return door.fail(`"${where}.view" is a camera with no "${lacks}": a view must be ${VIEW_FORMS}.`)
    return door.pose(f, where, 'view')
  }
  if (written === 'whole') return door.pose(f, where, 'view')
  return door.fail(`"${where}.view" must be ${VIEW_FORMS}, not ${show(written)}.`)
}

/** What an orbit turns round and how fast, as an operation says it; undefined where it says nothing. */
function readOrbit(f: Fields, where: string, inside: ID | undefined, door: MovieDoor): MarkOrbit | undefined {
  const orbit = f.object('orbit')
  if (!orbit) return undefined
  const about = orbit.peek('about')
  const degreesPerSecond = orbit.number('degreesPerSecond', -MOVIE_LIMITS.turn, MOVIE_LIMITS.turn)
  orbit.finish()
  return { ...(about === undefined ? {} : { about: { node: door.shape(about, `${where}.orbit.about`, inside) } }), ...(degreesPerSecond === undefined ? {} : { degreesPerSecond }) }
}

/** The diagram inside a shape that a camera mark at this moment is in: its step's. None for the main diagram, and for a moment that names no step. */
function insideAt(at: MarkAt, { story }: Telling): ID | undefined {
  const step = typeof at === 'object' && 'step' in at ? story?.steps.find((one) => one.id === at.step) : undefined
  return (step?.hops[0] ?? step?.at)?.diagram
}

/** A camera mark as "addMark" or "setMark" says it: what `was` there stays where the operation says nothing. */
function readMark(f: Fields, where: string, was: CameraMark | undefined, id: ID, telling: Telling, door: MovieDoor): CameraMark {
  const at = readAt(f, where, telling, door) ?? was?.at ?? door.fail(`"${where}.at" is required: ${AT_FORMS}.`)
  const inside = insideAt(at, telling)
  const view = readView(f, where, inside, door) ?? was?.view ?? door.fail(`"${where}.view" is required: ${VIEW_FORMS}.`)
  // The path plays "step" on a step alone: such a camera mark would be kept and never shown.
  if (view === 'step' && (at === 'start' || at === 'end')) door.fail(`"${where}.view" "step" is the view of a step, and "${where}.at" ${show(at)} is no step: say the moment by { "step": <a step's number or id> }, or the view by "whole", a camera, shapes or a saved view.`)
  const way = f.oneOf('way', WAYS_SAID)
  const seconds = f.number('seconds', MOVIE_LIMITS.way.least, MOVIE_LIMITS.way.most)
  const then = f.oneOf('then', THENS_SAID)
  const orbit = readOrbit(f, where, inside, door)
  f.finish()
  const mark: CameraMark = { ...was, id, at, view }
  if (way === 'cut') mark.way = way
  else if (way === 'glide') delete mark.way
  if (seconds !== undefined) mark.seconds = seconds
  if (then === 'stand') {
    delete mark.then
    delete mark.orbit
  } else if (then !== undefined) mark.then = then
  if (orbit) mark.orbit = orbit
  return mark
}

/** The camera mark of a movie that a number (its place in the film's order, from 1) or an id means. */
function markMeant(written: unknown, where: string, movie: Movie, door: MovieDoor): CameraMark {
  const found = typeof written === 'number' ? movie.marks[written - 1] : movie.marks.find((mark) => mark.id === written)
  return found ?? door.fail(`"${where}" ${show(written)} is not a camera mark of the movie ${named(movie)}: it has ${movie.marks.length}, numbered from 1 in the film's order (${movie.marks.map((mark) => mark.id).join(', ')}).`)
}

/** What an operation asks of a movie's camera marks: one of the three. */
interface MarksAsked {
  add?: Fields
  set?: Fields
  remove?: unknown
}

/**
 * The movie with a camera mark an operation laid: alone at its moment where the film's time line is known (a
 * story's), so that the camera glides to it and cuts only where "way": "cut" says so; `also` says whose place
 * it took.
 */
function withMarkLaid(movie: Movie, mark: CameraMark, { story, times }: Telling): { movie: Movie; also: string } {
  if (!story) return { movie: withMark(movie, mark, times), also: '' }
  const { movie: changed, gave } = withMarkAlone(movie, mark, times)
  return { movie: changed, also: tookPlaceWords(gave) }
}

/** The movie with its camera marks as asked, what was done in the answer's words (`did`) and the sentence after it (`also`); the movie alone where nothing was asked. */
function withMarksAsked(movie: Movie, { add, set, remove }: MarksAsked, door: MovieDoor): { movie: Movie; did?: string; also?: string } {
  const asked = [add, set, remove].filter((one) => one !== undefined).length
  if (asked === 0) return { movie }
  if (asked > 1) return door.fail('send one of "addMark", "setMark" and "removeMarks" in an operation.')
  const telling = toldBy(movie, door)
  const placeOf = (changed: Movie, id: ID): number => changed.marks.findIndex((mark) => mark.id === id) + 1
  if (add) {
    if (movie.marks.length >= MOVIE_LIMITS.marks) return door.fail(MOVIE_FULL_WORDS)
    const mark = readMark(add, 'addMark', undefined, freeMarkId(movie.marks), telling, door)
    const { movie: changed, also } = withMarkLaid(movie, mark, telling)
    return { movie: changed, did: `Added camera mark ${placeOf(changed, mark.id)} (${mark.id}) to`, also }
  }
  if (set) {
    const was = markMeant(set.peek('mark'), 'setMark.mark', movie, door)
    const { movie: changed, also } = withMarkLaid(movie, readMark(set, 'setMark', was, was.id, telling, door), telling)
    return { movie: changed, did: `Changed camera mark ${placeOf(changed, was.id)} (${was.id}) of`, also }
  }
  if (!Array.isArray(remove) || remove.length === 0) return door.fail(`"removeMarks" must be a list of camera marks, each by its number in the film's order or its id, not ${show(remove)}.`)
  const gone = remove.map((one, index) => markMeant(one, `removeMarks[${index}]`, movie, door).id)
  return { movie: withoutMarks(movie, gone), did: `Removed ${movieFacts(new Set(gone).size)} of` }
}

/** A movie's name in the answer of an operation: as a message says any text, between its quotation marks. */
const named = (movie: Movie): string => show(movie.name)

/** Makes or changes a movie. */
export function setMovie(f: Fields, door: MovieDoor): MovieDone {
  const reference = f.requiredText('movie', 'the name of the movie to make, or the name or the id of the movie to change', { ...NAME, kept: 'name' })
  const story = f.text('story', { empty: false })
  const run = f.text('run', { empty: false })
  const make = f.oneOf('make', MAKES)
  const name = f.text('name', { ...NAME, empty: false, kept: 'name' })
  const mode = f.oneOf('mode', MOVIE_MODES)
  const shape = f.oneOf('shape', MOVIE_SHAPES)
  const opening = f.number('opening', 0, MOVIE_LIMITS.pause)
  const ending = f.number('ending', 0, MOVIE_LIMITS.pause)
  const captions = f.boolean('captions')
  const marks: MarksAsked = { add: f.object('addMark'), set: f.object('setMark'), remove: f.peek('removeMarks') }
  f.finish()

  const movies = door.doc.factory?.movies ?? []
  const there = movieMeant(reference, movies)
  const played = story ?? run
  if (story !== undefined && run !== undefined) door.fail('give "story" or "run", not both: a movie plays one of them.')
  if ((played === undefined) !== (make === undefined)) door.fail('"make": "auto" goes with what the movie plays: "story": <the name of a story>, or "run": <the name of a scenario>.')
  const scenario = played === undefined ? undefined : scenarioPlayed(played, story !== undefined, door)
  // What a movie plays beside its scenario is kept where the movie is made anew of the same scenario in the same way.
  const same = scenario !== undefined && there !== undefined && playsThis(there.plays, scenario.id, story !== undefined)
  const movie =
    scenario === undefined
      ? there ?? door.fail(noSuchMovie(reference, movies))
      : { ...formOf(there), ...madeOf(scenario, story !== undefined, { id: there?.id ?? door.newId(), name: there?.name ?? reference, ...(mode === undefined ? {} : { mode }) }, door, same ? there.plays : undefined) }
  if (played === undefined && [name, mode, shape, opening, ending, captions, marks.add, marks.set, marks.remove].every((said) => said === undefined)) {
    door.fail('nothing to change: send "name", "opening", "ending", "shape", "captions" or "mode"; "addMark", "setMark" or "removeMarks"; or "story" or "run" with "make": "auto" to make the movie anew.')
  }
  const set: Movie = { ...movie }
  if (mode !== undefined) set.mode = mode
  if (shape !== undefined) set.shape = shape
  if (opening !== undefined) set.opening = opening
  if (ending !== undefined) set.ending = ending
  if (captions === false) set.captions = false
  else if (captions === true) delete set.captions

  const marked = withMarksAsked(set, marks, door)
  const laid = withMovie(movies, marked.movie)
  const kept = name === undefined ? laid : renamed(laid, set.id, name)
  const now = kept.find((one) => one.id === set.id)
  if (!now) return door.fail(`a document keeps ${MOVIE_LIMITS.movies} movies at the most: remove one first, with { "op": "removeMovie", "movie": <its name> }.`)
  door.factory().movies = kept
  const facts = factsOf(now, door)
  // A movie made anew has every way in new: each that is too fast is named, whatever the movie before it had.
  const fast = madeTooFast(played === undefined ? there : undefined, now, door)
  const said = (...sentences: string[]): MovieDone => ({ id: now.id, say: [...sentences, fast].filter((sentence) => sentence).join(' ') })
  if (marked.did) return said(`${marked.did} the movie ${named(now)}: ${facts}.`, marked.also ?? '')
  if (played === undefined) return said(`Changed the movie ${named(now)}${there && there.name !== now.name ? ` (it was called ${named(there)})` : ''}: ${facts}.`)
  if (!there) return said(`Made the movie ${named(now)}: ${facts}.`)
  // The pauses that the operation names are as it says them: of those the answer says nothing.
  const had = { opening: opening === undefined ? there.opening : now.opening, ending: ending === undefined ? there.ending : now.ending }
  return said(`Made the movie ${named(now)} anew: ${facts}.`, marksReplacedWords(there.marks.length), pausesMadeAnewWords(had, now), playedWithWentWords(same ? [] : playedWith(there.plays)))
}

/** Takes a movie away. A document with no movie left says nothing of movies. */
export function removeMovie(f: Fields, door: MovieDoor): MovieDone {
  const reference = f.requiredText('movie', 'the name or the id of the movie to remove', NAME)
  f.finish()
  const factory = door.doc.factory
  const movies = factory?.movies ?? []
  const there = movieMeant(reference, movies)
  if (!factory || !there) return door.fail(noSuchMovie(reference, movies))
  const left = withoutMovie(movies, there.id)
  if (left.length > 0) factory.movies = left
  else delete factory.movies
  return { id: there.id, say: `Removed the movie ${named(there)}.` }
}

/** What the answer of the operation that removed a scenario ends with: one sentence for each movie that played it (kept, and not played); '' where none did. */
export function moviesOfGoneScenario(doc: ArchDocument, scenario: ID): string {
  return (doc.factory?.movies ?? [])
    .filter((movie) => ('story' in movie.plays ? movie.plays.story : movie.plays.run) === scenario)
    .map((movie) => movieOfGoneScenarioWords(named(movie)))
    .join(' ')
}

/**
 * What the answer of an operation that wrote the steps of a story ends with: one sentence for each movie of
 * that story that has camera marks on steps that are gone (they are kept, and not played); '' where none has.
 */
export function marksOnGoneSteps(doc: ArchDocument, story: ID): string {
  return (doc.factory?.movies ?? [])
    .filter((movie) => 'story' in movie.plays && movie.plays.story === story)
    .flatMap((movie) => {
      const lost = homeless(movie, doc).marks.length
      return lost > 0 ? [marksOnGoneStepsWords(named(movie), lost)] : []
    })
    .join(' ')
}
