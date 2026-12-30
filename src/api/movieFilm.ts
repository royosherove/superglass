import type { Beat } from '../factory/engine/types'
import { secondsThatDo } from '../factory/movie/pace'
import { filmOfDrawing, filmStops, filmTimes } from '../factory/movie/times'
import type { FilmTimes } from '../factory/movie/times'
import type { FilmTold, HurriedWay } from '../factory/movie/words'
import type { Movie } from '../model/movie'
import type { ArchDocument, ID, Scenario } from '../model/types'
import { diagramsOfMarks, planPath, seenByCameras, tooFast } from '../scene/movie/path'
import { pictureOf } from '../scene/movie/views'

/** A way in as the path plans it: `WayIn` of src/scene/movie/path.ts, read off the function this file imports from there. */
type WayIn = ReturnType<typeof planPath>['ways'][number]

/**
 * The film of a movie as a door reckons it, with no window: what it is told in, the path of its camera, and
 * what of that path is too fast for the eye. The path is the film's own (src/scene/movie, which draws nothing:
 * the two crossings of src/layering.test.ts), planned for the film's own picture, so that what an agent is told
 * is what the page's Play and the file show. It imports nothing of the files that answer a door.
 */

/** What the film of a movie is told in. */
export interface Telling {
  /** The story that the movie follows, where it is there and has steps; absent for a movie of a run. */
  story?: Scenario
  /** The stops that the film is told in, each with the words the stage shows at it; none where it has no time line. */
  beats: readonly Beat[]
  times: FilmTimes
  /** Its stops and its length as they are said; absent where the film has no time line: its scenario is gone, its story has no step, or it is too large to step through. */
  told?: FilmTold
  /** The scenario is too large to step through. */
  tooLarge: boolean
}

/** What the film of a movie on this drawing is told in: the time line that the Movie card and the export say (`filmOfDrawing`). */
export function tellingOf(movie: Movie, doc: ArchDocument): Telling {
  const { scenario, beats, times, tooLarge } = filmOfDrawing(doc, movie)
  const run = !('story' in movie.plays)
  if (!scenario || tooLarge || (!run && scenario.steps.length === 0)) return { beats: [], times: filmTimes([], movie, ''), tooLarge }
  const { count, stop } = filmStops(times)
  return { ...(run ? {} : { story: scenario }), beats, times, told: { steps: count, stop, seconds: times.seconds }, tooLarge }
}

/** The path of a film's camera and what it is planned on. */
export interface FilmPath {
  /** Every way in of the film that is too fast for the eye, in the film's order. */
  hurried: HurriedWay[]
  /** The camera marks that are not played. */
  leftOut: readonly ID[]
  /** Each way in as it is planned (when it begins, how long it takes: 0 for a jump), by the id of its camera mark. */
  ways: ReadonlyMap<ID, WayIn>
  /** What each camera mark that is a camera has in the film's picture now: the shapes of its diagram, by id. */
  seen: ReadonlyMap<ID, readonly ID[]>
  /** The diagram that each camera mark is in: the shapes that it names are that diagram's. Null where it is there no longer. */
  diagrams: ReadonlyMap<ID, ArchDocument | null>
}

/** The way in that follows a way at once (the two are one curve) and is itself too fast for the eye: what hurries the first, whatever time it has. */
function hurriedBy(way: WayIn, ways: readonly WayIn[], named: readonly WayIn[]): WayIn | undefined {
  const next = ways[ways.indexOf(way) + 1]
  return way.seconds > 0 && next && next.seconds > 0 && next.begins <= way.begins + way.seconds && named.includes(next) ? next : undefined
}

/** The path of a movie's camera, planned for the film's own picture. */
export function filmPath(movie: Movie, { beats, times }: Telling, doc: ArchDocument): FilmPath {
  const facts = { picture: pictureOf(movie.shape), times }
  const plan = planPath(movie, beats, doc, facts)
  const numberOf = (mark: ID): number => movie.marks.findIndex((one) => one.id === mark) + 1
  const named = tooFast(plan)
  const hurried = named.map((way) => {
    const { mark, seconds, needs, fastest } = way
    const by = hurriedBy(way, plan.ways, named)
    return { number: numberOf(mark), mark, seconds, wants: seconds > 0 ? secondsThatDo(seconds, fastest) : needs, ...(by ? { hurriedBy: numberOf(by.mark) } : {}), fastest }
  })
  return { hurried, leftOut: plan.leftOut, ways: new Map(plan.ways.map((way) => [way.mark, way])), seen: seenByCameras(movie, beats, doc, facts), diagrams: diagramsOfMarks(movie, beats, doc, facts) }
}
