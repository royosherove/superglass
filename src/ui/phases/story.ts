import { checkScenario, readFactory } from '../../factory/engine/graph'
import type { FactoryGraph } from '../../factory/engine/types'
import { scenariosOf } from '../../model/factory'
import { docAsOf } from '../../model/phases'
import type { ArchDocument, ID, Phase, Scenario } from '../../model/types'
import { storyDoesNotFit } from './words'

/**
 * Whether the story in hand can be told as of the phase on the stage. A story belongs to no phase in the
 * document (no field of a story says so), and one story cannot fit three drawings: so
 * the bar says in one line when the story in hand has steps that cannot happen as of the phase shown, and names
 * the story that fits. What "cannot happen" means is the engine's own check, on the drawing as of the phase.
 */

function canBeTold(graph: FactoryGraph, story: Scenario): boolean {
  return !checkScenario(graph, story).some((problem) => problem.level === 'error')
}

function startsWith(name: string, head: string): boolean {
  return name.trim().toLowerCase().startsWith(head.trim().toLowerCase())
}

/** The story in hand cannot be told as of the phase on the stage: the line that says so, and the story that fits, to take in hand by one press. */
export interface StoryMisfit {
  says: string
  /** The story that can be told as of the phase; undefined where the drawing has none. */
  fits: ID | undefined
  /** No other story could be meant: it is named after the phase, or it is the only one that can be told as of it. */
  meant: boolean
}

/** What is said of the story in hand as of a phase; null when the story can be told (or has no steps to tell). */
export function storyMisfit(doc: ArchDocument, phase: Phase, storyId: ID): StoryMisfit | null {
  const stories = scenariosOf(doc)
  const story = stories.find((scenario) => scenario.id === storyId)
  if (!story || story.steps.length === 0) return null
  const graph = readFactory(docAsOf(doc, phase.id))
  if (canBeTold(graph, story)) return null
  const fitting = stories.filter((other) => other !== story && other.steps.length > 0 && canBeTold(graph, other))
  // A story named after the phase ("Pilot: …") is the one meant for it, when it can be told.
  const named = fitting.find((other) => startsWith(other.name, phase.name))
  const fits = named ?? fitting[0]
  return { says: storyDoesNotFit(story.name, phase.name, fits?.name), fits: fits?.id, meant: named !== undefined || fitting.length === 1 }
}
