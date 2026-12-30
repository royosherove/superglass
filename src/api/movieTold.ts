import { homeless } from '../factory/movie/edit'
import { secondsOf } from '../factory/movie/times'
import { homelessWords, movieFacts, tenths, toLookForWords, tooFastWords } from '../factory/movie/words'
import { scenariosOf } from '../model/factory'
import { MOVIE_DEFAULTS } from '../model/movie'
import type { CameraMark, MarkAt, Movie, MovieMode, MovieShape, MovieViewpoint } from '../model/movie'
import type { ArchDocument, ID, Scenario } from '../model/types'
import { filmPath, tellingOf } from './movieFilm'
import type { FilmPath, Telling } from './movieFilm'
import { quotedWhole } from './labelSaid'

/**
 * A document's movies read back in words an agent can act on, so that an agent can author a movie
 * whole, without the document's JSON: what each movie plays, how long its film is, how it is
 * framed, and every camera mark by the number "setMark" and "removeMarks" take, with its moment, the film's
 * second of it, what it shows, how the camera comes to it and what it does there; then what is too fast for the
 * eye and what is not played. The same as data. It writes nothing.
 */

export interface MarkTold {
  /** Its number in the film's order, from 1: what "setMark" and "removeMarks" take. */
  number: number
  id: ID
  /** Its moment as "addMark" takes it, a step by its number in the story; a step that was removed by its id. */
  at: 'start' | 'end' | { step: number | ID; part?: number } | { time: number }
  /** The film's second of that moment; absent where it has none: its step is gone, or the film has no time line. */
  second?: number
  /** The film's second the camera is on its view: `second`, or later where its way in was left too little time and arrives late rather than jumps; absent where it has no second or is not played. */
  arrives?: number
  /** What it shows, how the camera comes to it and what the camera does there, in words. */
  says: string
  played: boolean
  tooFast: boolean
}

export interface MovieTold {
  id: ID
  name: string
  /** What it plays: a story step by step, or a run. */
  plays: 'story' | 'run'
  /** The name of the scenario it plays; absent where that scenario was removed. */
  scenario?: string
  mode: MovieMode
  shape: MovieShape
  opening: number
  ending: number
  captions: boolean
  /** The steps that the film of a story tells; absent for a run, and where the film has no time line. */
  steps?: number
  /** The stops that the film of a run plays: the steps of its scenario where it is told; absent for a story, and where the film has no time line. */
  stops?: number
  /** The film's seconds; absent where it has no time line: its scenario is gone, its story has no step, or it is too large to step through. */
  seconds?: number
  marks: MarkTold[]
}

/** The movies in words, and the same as data. */
export interface MoviesTold {
  text: string
  movies: MovieTold[]
}

/** How an agent makes a movie, said wherever a document has none: by the read-back, and by the server's refusal of a film (server/render.ts). */
export const MAKE_A_MOVIE = 'To make one: { "op": "setMovie", "movie": <a name>, "story": <the name of a story>, "make": "auto" }.'
const CHANGE_ONE = 'To change a camera mark: { "op": "setMovie", "movie": <the movie\'s name>, "setMark": { "mark": <its number>, … } }; "addMark" and "removeMarks" add and remove.'

/** What the head line of a movie says where its run is too large to step through: why no stop, no length and no second is told. */
const RUN_TOO_LARGE = 'the run is too large to step through, so its film has no time line here'

/** Where a camera mark that frames shapes looks from, after the shapes' names. */
const FROM: Record<MovieViewpoint, string> = { iso: '', top: ' from the top', front: ' from the front', side: ' from the side' }

/** How many names a line lists before it counts the rest. */
const NAMES_LISTED = 4

/** The names of the shapes that each camera mark speaks of, by their ids: those of the diagram that the mark is in. */
type NamesAt = (mark: CameraMark) => ReadonlyMap<ID, string>

/** `NamesAt` of a movie. A film of a run is told on the main diagram alone, and has no path to ask. */
function namesOfMarks(doc: ArchDocument, film: FilmPath | null): NamesAt {
  const read = new Map<ArchDocument | null, ReadonlyMap<ID, string>>()
  return ({ id }) => {
    const diagram = film ? (film.diagrams.get(id) ?? null) : doc
    const names = read.get(diagram) ?? new Map(Object.values(diagram?.nodes ?? {}).map((node) => [node.id, node.label.trim() || node.id]))
    read.set(diagram, names)
    return names
  }
}

/** `"A", "B" and "C"`; past `NAMES_LISTED` names the rest are counted. */
function listed(names: readonly string[]): string {
  const shown = names.slice(0, NAMES_LISTED).map(quotedWhole)
  const more = names.length - shown.length
  if (more > 0) return `${shown.join(', ')} and ${more} more`
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

/** A camera mark's moment as an operation takes it, and in words. `told`: the scenario that the movie plays, whose steps a moment is counted in. */
function momentOf(at: MarkAt, told: Scenario | undefined): { at: MarkTold['at']; words: string } {
  if (at === 'start' || at === 'end') return { at, words: `the ${at}` }
  if ('time' in at) return { at, words: `${at.time} s of the film` }
  const number = (told?.steps.findIndex((step) => step.id === at.step) ?? -1) + 1
  const part = at.part ? { part: at.part } : {}
  if (number === 0) return { at: { step: at.step, ...part }, words: 'a step that was removed' }
  return { at: { step: number, ...part }, words: `step ${number}${at.part ? `, ${Math.round(at.part * 100)} % through it` : ''}` }
}

/**
 * What a camera mark shows. Of a camera of its own, also what it has in the picture NOW: a camera keeps looking
 * where it looked, so after the shapes were moved or arranged it may show others, or none, and the reader says so.
 */
function viewWords({ id, view }: CameraMark, film: FilmPath | null, names: ReadonlyMap<ID, string>): string {
  if (view === 'whole') return 'the whole diagram'
  if (view === 'step') return "the step's own view"
  const named = (ids: readonly ID[]): string[] => ids.flatMap((shape) => names.get(shape) ?? [])
  if ('frame' in view) {
    const there = named(view.frame)
    const gone = view.frame.length - there.length
    if (there.length === 0) return 'shapes that are gone'
    return `${listed(there)}${FROM[view.viewpoint ?? 'iso']}${gone > 0 ? ` (${gone} more of its shapes ${gone === 1 ? 'is' : 'are'} gone)` : ''}`
  }
  const point = (at: readonly number[]): string => `(${at.map((n) => Math.round(n)).join(', ')})`
  const seen = film?.seen.get(id)
  const shows = seen === undefined ? '' : seen.length > 0 ? `, which shows ${listed(named(seen))} now` : ', which has no shape in its picture now (a camera keeps looking where it looked: say its view again if the shapes were moved)'
  return `a camera at ${point(view.position)} looking at ${point(view.target)}${shows}`
}

/** A film's second as the data gives it: to the tenth, as the words say it. */
const toTenth = (second: number): number => Math.round(second * 10) / 10

/** The film's second the camera is on a played camera mark's view: where its way in ends, which is the mark's own `second` but for a way that arrives late; a camera that does not travel there (the film's first view, a cut, a view it stands on already) is on it at `second`. */
function arrivalOf(mark: CameraMark, film: FilmPath | null, second: number): number {
  const way = film?.ways.get(mark.id)
  return toTenth(way ? Math.max(second, way.begins + way.seconds) : second)
}

/**
 * How the camera comes to a camera mark: by a cut, or over the seconds its way in takes as the film is planned,
 * with the second it is on the view where that is after the mark's own (`late`): a picture asked at the mark's
 * second would show the view before. Nothing where it does not travel.
 */
function wayWords(mark: CameraMark, film: FilmPath | null, late: number | undefined): string {
  if (mark.way === 'cut') return 'a cut'
  const way = film?.ways.get(mark.id)
  if (!way) return ''
  if (way.seconds <= 0) return 'the camera jumps in'
  return `the camera glides in over ${tenths(way.seconds)}${late === undefined ? '' : ` and is on this view at ${tenths(late)}`}`
}

/** What the camera does at a camera mark until the next way in begins; nothing where it stands. */
function thenWords({ then, orbit }: CameraMark, names: ReadonlyMap<ID, string>): string {
  if (then === 'follow') return 'then it follows the work'
  if (then !== 'orbit') return ''
  const about = orbit?.about ? names.get(orbit.about.node) : undefined
  return `then it turns round ${about === undefined ? 'what it shows' : quotedWhole(about)} at ${orbit?.degreesPerSecond ?? MOVIE_DEFAULTS.turn} degrees a second`
}

/** One movie as data, and its lines of the text. */
function movieTold(movie: Movie, doc: ArchDocument): { told: MovieTold; lines: string[] } {
  const { plays } = movie
  const run = !('story' in plays)
  const scenario = scenariosOf(doc).find((one) => one.id === ('story' in plays ? plays.story : plays.run))
  const telling = tellingOf(movie, doc)
  const { story, times } = telling
  // The path is planned for the film of a story.
  const film = story ? filmPath(movie, telling, doc) : null
  const namesAt = namesOfMarks(doc, film)
  const lost = new Set(homeless(movie, doc).marks)
  const fast = new Set(film?.hurried.map((way) => way.mark))
  const unplayed = new Set(film?.leftOut)

  const marks = movie.marks.map((mark, index): MarkTold & { line: string } => {
    const { at, words } = momentOf(mark.at, scenario)
    const second = telling.told ? secondsOf(times, mark.at) : null
    const played = !unplayed.has(mark.id)
    const arrives = second === null || !played ? null : arrivalOf(mark, film, second)
    const late = arrives !== null && second !== null && arrives > toTenth(second) ? arrives : undefined
    const says = [viewWords(mark, film, namesAt(mark)), wayWords(mark, film, late), thenWords(mark, namesAt(mark))].filter((part) => part !== '').join('; ')
    const flags = `${played ? '' : ` [not played: ${lost.has(mark.id) ? 'its step was removed' : 'nothing of its view is there'}]`}${fast.has(mark.id) ? ' [too fast]' : ''}`
    return {
      number: index + 1,
      id: mark.id,
      at,
      ...(second === null ? {} : { second: toTenth(second) }),
      ...(arrives === null ? {} : { arrives }),
      says,
      played,
      tooFast: fast.has(mark.id),
      line: `    ${index + 1}. ${mark.id}, at ${words}${second === null ? '' : ` (${tenths(second)})`}: ${says}${flags}`,
    }
  })

  const mode = movie.mode ?? MOVIE_DEFAULTS.mode
  const shape = movie.shape ?? MOVIE_DEFAULTS.shape
  const [opening, ending] = [movie.opening ?? 0, movie.ending ?? 0]
  const what = !scenario ? 'played a scenario that was removed' : run ? `plays a run of ${quotedWhole(scenario.name)}${telling.tooLarge ? ` (${RUN_TOO_LARGE})` : ''}` : `plays the story ${quotedWhole(scenario.name)}`
  const facts = movieFacts(movie.marks.length, telling.told)
  const head = `  ${quotedWhole(movie.name)} (${movie.id}) ${what}: ${facts}; ${mode === '3d' ? '3D' : 'flat'}, ${shape}, opening ${opening} s, ending ${ending} s, captions ${movie.captions === false ? 'off' : 'on'}`
  const after = [tooFastWords(film?.hurried ?? []), homelessWords(homeless(movie, doc), run)].filter((sentence) => sentence !== '').map((sentence) => `    ${sentence}`)
  const told: MovieTold = {
    id: movie.id,
    name: movie.name,
    plays: 'story' in plays ? 'story' : 'run',
    ...(scenario ? { scenario: scenario.name } : {}),
    mode,
    shape,
    opening,
    ending,
    captions: movie.captions !== false,
    ...(telling.told ? { [run ? 'stops' : 'steps']: telling.told.steps, seconds: toTenth(times.seconds) } : {}),
    marks: marks.map(({ line: _line, ...mark }) => mark),
  }
  return { told, lines: [head, ...marks.map((mark) => mark.line), ...after] }
}

/** The movies of a document, or those that play one `scenario`, each told whole. */
export function moviesTold(doc: ArchDocument, scenario?: Scenario): MoviesTold {
  const all = (doc.factory?.movies ?? []).filter((movie) => !scenario || ('story' in movie.plays ? movie.plays.story : movie.plays.run) === scenario.id)
  const told = all.map((movie) => movieTold(movie, doc))
  const title = scenario ? `Movies of ${quotedWhole(scenario.name)}` : 'Movies'
  const lines = told.length === 0 ? [title, `  none. ${MAKE_A_MOVIE}`] : [title, ...told.flatMap((one) => one.lines), `  ${CHANGE_ONE}`]
  return { text: `${lines.join('\n')}\n`, movies: told.map((one) => one.told) }
}

/** What a movie's one line says there is to look for in it told whole: its ways in that are too fast, its camera marks that are not played. */
function toLookFor(movie: Movie, telling: Telling, doc: ArchDocument): string {
  const film = telling.story ? filmPath(movie, telling, doc) : null
  const notPlayed = new Set([...homeless(movie, doc).marks, ...(film?.leftOut ?? [])])
  return toLookForWords(film?.hurried.length ?? 0, notPlayed.size)
}

/** What the whole answer says of the movies: one line each, and how each is read whole; nothing where the document has none. */
export function moviesNamed(doc: ArchDocument): string {
  const movies = doc.factory?.movies ?? []
  if (movies.length === 0) return ''
  const line = (movie: Movie): string => {
    const telling = tellingOf(movie, doc)
    return `  ${quotedWhole(movie.name)} (${movie.id}): ${movieFacts(movie.marks.length, telling.told)}${toLookFor(movie, telling, doc)}`
  }
  return `\nMovies\n${movies.map(line).join('\n')}\n  For each movie told whole (its camera marks, what is too fast, what is not played): "only": "movies".\n`
}
