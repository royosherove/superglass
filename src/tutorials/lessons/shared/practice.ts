import { newId } from '../../../model/ids'
import type { ArchDocument } from '../../../model/types'

/**
 * An example as a practice drawing: what every lesson's `drawing` does to the document an example's own builder
 * has just made. This folder is the one place for it; it holds no lesson (a lesson is a file of ../ named by
 * its id).
 */

/** Named "Practice: <the example's name>", with an id of its own, new each time: the stage frames it anew, and nothing this browser remembers by a diagram's id applies to it. */
export function asPractice(example: ArchDocument): ArchDocument {
  example.id = newId('d')
  example.name = `Practice: ${example.name}`
  return example
}

/**
 * A practice drawing whose scenarios have ids of their own too, new each time. A view keeps what a person did
 * BY SCENARIO for the life of the page (the what-if on the stage, the thing to try in hand, what was put aside):
 * under the example's own ids a drawing put back by "Do it for me" or "Back" would begin with what the time
 * before left. A scenario is then named in `opens.scenario` by its name.
 */
export function asPracticeWithOwnScenarios(example: ArchDocument): ArchDocument {
  const doc = asPractice(example)
  for (const scenario of doc.factory?.scenarios ?? []) {
    const was = scenario.id
    scenario.id = newId('s')
    for (const kept of doc.factory?.kept ?? []) if (kept.scenarioId === was) kept.scenarioId = scenario.id
  }
  return doc
}
