import { flattenToRoot } from '../../model/diagrams'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, Scenario } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat } from '../engine/types'
import { startCaption } from '../story/captions'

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
