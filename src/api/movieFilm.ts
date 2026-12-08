import type { Beat } from '../factory/engine/types'
import { secondsThatDo } from '../factory/movie/pace'
import { filmTimes } from '../factory/movie/times'
import type { FilmTimes } from '../factory/movie/times'
import type { HurriedWay } from '../factory/movie/words'
import { startCaption } from '../factory/story/captions'
import { scenariosOf } from '../model/factory'
import type { Movie } from '../model/movie'
import type { ArchDocument, ID, Scenario } from '../model/types'
import { planPath, seenByCameras, tooFast } from '../scene/movie/path'
import { pictureOf } from '../scene/movie/views'

/** A way in as the path plans it: `WayIn` of src/scene/movie/path.ts, read off the function this file imports from there. */
type WayIn = ReturnType<typeof planPath>['ways'][number]

/**
 * The film of a movie as a door reckons it, with no window: what it is told in, the path of its camera, and
 * what of that path is too fast for the eye. The path is the film's own (src/scene/movie, which draws nothing:
 * the two crossings of src/layering.test.ts), planned for the film's own picture, so that what an agent is told
 * is what the page's Play and the file show. It imports nothing of the files that answer a door: the stops of a
 * story are handed in.
 */

/** What the film of a movie is told in: its story, where it follows one that is there and has steps, the stops that story is played in, and the film's time line. */
export interface Telling {
  story?: Scenario
  beats: readonly Beat[]
  times: FilmTimes
}

/** `beatsOf`: the stops a story is played in, as the engine works them out. */
export function tellingOf(movie: Movie, doc: ArchDocument, beatsOf: (story: Scenario) => readonly Beat[]): Telling {
  const { plays } = movie
  const story = 'story' in plays ? scenariosOf(doc).find((one) => one.id === plays.story) : undefined
  if (!story || story.steps.length === 0) return { beats: [], times: filmTimes([], movie, '') }
  const beats = beatsOf(story)
  return { story, beats, times: filmTimes(beats, movie, startCaption(story, beats.length, true).text) }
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
  return { hurried, leftOut: plan.leftOut, ways: new Map(plan.ways.map((way) => [way.mark, way])), seen: seenByCameras(movie, beats, doc, facts) }
}
