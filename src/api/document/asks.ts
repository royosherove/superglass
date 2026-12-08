import { formatCount } from '../../factory/words'
import { flattenToRoot } from '../../model/diagrams'
import { hasLoad } from '../../model/factory'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, Scenario, Seconds } from '../../model/types'
import { factoryTold, scenariosFor } from './telling'

/**
 * What one design document asks of the engine, reckoned from the drawing before the maker is asked. Pure, and
 * no clock is read: a count of pieces of work, from what the drawing sends and tells. A door that makes the
 * document in its own process (server/render.ts) refuses a drawing whose count is over `DOCUMENT_WORK_AT_MOST`,
 * so that no document is begun that holds it for long. The app's own page makes the document in the person's
 * browser and is not bounded by this.
 *
 * The count follows the maker (telling.ts, runs.ts): each scenario that the document runs is worked out once
 * for every phase, and once on a drawing with none; each time its one piece of work travels and, where it has a
 * load, what the load sends. For a told story the check and the roadmap work the lead out again for the steps
 * before each step: a step is reckoned against a piece of work by `VISITS_A_PIECE`.
 *
 * What the work then does inside the shapes only the engine knows. So the door also hands the maker
 * `DOCUMENT_VISITS_AT_MOST`, the same bound in the engine's own count: the maker's runs take their visits off
 * it, and a run that ends there ends the making (`DocumentOutgrown` of runs.ts; `OUTGREW` is the sentence).
 */

/** The most pieces of work that one request of the design document works out: about two seconds of one core. */
export const DOCUMENT_WORK_AT_MOST = 20_000

/** The visits to shapes that one piece of work comes to on the app's costliest example: a told step that is asked again is one visit. */
const VISITS_A_PIECE = 13

/** The bound in the engine's own count: the most visits that the runs of one request's document may record together. */
export const DOCUMENT_VISITS_AT_MOST = DOCUMENT_WORK_AT_MOST * VISITS_A_PIECE

/** Where the document of a drawing is made whatever it takes: the last sentence of both refusals. */
const STILL_MADE = 'In the app, File > "Save the design document" makes it in the browser.'

/** What a door says where the runs of a document outgrew `DOCUMENT_VISITS_AT_MOST` while it was made. */
export const OUTGREW = `While the design document of this drawing was made, the work of its scenarios grew past what one request works out. ${STILL_MADE}`

/** A stream whose clock names no length lasts one working day, as the engine runs it. */
const WORKING_DAY: Seconds = 8 * 3600

/** What a scenario's load sends: the counts of its starts and, in a stream, one piece of work for each `every` of each source over the run's length. */
function sentBy(scenario: Scenario, everyOfSources: readonly Seconds[]): number {
  const listed = scenario.starts.reduce((sum, start) => sum + Math.max(1, Math.floor(start.count ?? 1)), 0)
  if (scenario.load !== 'stream') return listed
  const lasts = scenario.clock.lasts > 0 ? scenario.clock.lasts : WORKING_DAY
  return listed + everyOfSources.reduce((sum, every) => sum + Math.ceil(lasts / every), 0)
}

/** The pieces of work that the document of a drawing would have the engine work out; 0 for a drawing that it runs nothing of. */
export function documentAsks(document: ArchDocument): number {
  const doc = flattenToRoot(document)
  const graph = factoryTold(doc, false)
  if (graph === null) return 0
  const everyOfSources = graph.entries.flatMap((id) => {
    const station = graph.stations.get(id)
    return station && station.parent === null && station.role === 'source' && station.every > 0 && station.hours !== 'closed' ? [station.every] : []
  })
  const phases = phasesOf(document).length
  const runs = Math.max(1, phases)
  return scenariosFor(doc, undefined).run.reduce(
    (sum, scenario) => sum + runs * (1 + (hasLoad(scenario) ? sentBy(scenario, everyOfSources) : 0)) + Math.ceil((scenario.steps.length ** 2 * (phases + 1)) / VISITS_A_PIECE),
    0,
  )
}

/** Why a door makes no design document of a drawing, in one sentence; null for a drawing whose document one request works out. */
export function documentRefused(document: ArchDocument): string | null {
  const asked = documentAsks(document)
  if (asked <= DOCUMENT_WORK_AT_MOST) return null
  return `The design document of this drawing would take ${formatCount(asked)} pieces of work, counting what every scenario sends and the steps of its story each time the document runs it; one request works out ${formatCount(DOCUMENT_WORK_AT_MOST)} at the most. ${STILL_MADE}`
}
