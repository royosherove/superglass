import { createDocument } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { factoryOf, scenariosOf } from '../../model/factory'
import type { Movie } from '../../model/movie'
import type { ArchDocument, Scenario } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat } from '../engine/types'
import { startCaption } from '../story/captions'
import { movieOfRun } from './auto'

/** A story of a document as a movie's functions are handed it, for the tests of this folder and of `src/scene/movie`. */
export interface ToldStory {
  doc: ArchDocument
  scenario: Scenario
  /** The stops the playback tells it in: the lead's, as Story steps through them. */
  beats: readonly Beat[]
  /** The words on the stage before its first step, as a capture shows them. */
  title: string
}

/** The story of `doc` that goes by `name`, worked out by the engine as the API works a story out. */
export function toldStory(doc: ArchDocument, name: string): ToldStory {
  const scenario = scenariosOf(doc).find((one) => one.name === name)
  if (!scenario) throw new Error(`No story "${name}": ${scenariosOf(doc).map((one) => one.name).join(', ')}`)
  const graph = readFactory(flattenToRoot(doc))
  const beats = readRun(simulate(graph, scenario, { part: 'lead' }), graph).beats()
  return { doc, scenario, beats, title: startCaption(scenario, beats.length, true).text }
}

/** A drawing in which nothing runs, with one movie of the run of the scenario that every drawing has. */
export function nothingRuns(name: string): { doc: ArchDocument; movie: Movie } {
  const doc = createDocument()
  const movie = movieOfRun(scenariosOf(doc)[0], { id: 'mv_run', name })
  doc.factory = { ...factoryOf(doc), movies: [movie] }
  return { doc, movie }
}

/** A drawing with one movie of a story that has no step. */
export function storyOfNoStep(doc: ArchDocument, name: string): { doc: ArchDocument; movie: Movie } {
  const held = structuredClone(doc)
  const [story] = held.factory?.scenarios ?? []
  if (!story) throw new Error('The drawing has no story.')
  story.steps = []
  const movie: Movie = { id: 'mv_story', name, plays: { story: story.id }, marks: [] }
  if (held.factory) held.factory.movies = [movie]
  return { doc: held, movie }
}
