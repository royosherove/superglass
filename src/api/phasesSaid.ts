import { phasesOf } from '../model/phases'
import type { ArchDocument } from '../model/types'
import type { OpName } from './ops'
import { NO_PHASES_YET } from './roadmapText'
import type { UiFactoryView } from './view'

/**
 * What phases, scenarios, stories and movies are, and how a drawing gets its first phase: said once, for the
 * standing instructions of the chat's agent and for the two doors by which an agent opens the view Phases
 * (the MCP tool show_scenario and `view <diagram> scenario <name> --view phases`). Every name is the app's own:
 * an operation is held to the table of operations and a view to the views there are. No word of a drawing
 * enters these lines.
 */

/** The two operations of phases, held to the table of operations by their type: the one that makes a phase, and the one that removes a phase. */
const MAKES_A_PHASE: OpName = 'setPhase'
const REMOVES_A_PHASE: OpName = 'removePhase'
/** The fields of a shape and of a connector: the phase it comes in with, and the phase it is gone from. */
const COMES_IN_WITH = 'phase'
const GONE_FROM = 'until'
const MAKES_A_MOVIE: OpName = 'setMovie'

const view = (id: UiFactoryView): string => `the view ${id}`

/** What makes a phase and what removes one, and the two fields that say the phases of a shape or a connector. */
const PHASES_MADE = `${MAKES_A_PHASE} makes one, ${REMOVES_A_PHASE} removes one (apply_ops), with "${COMES_IN_WITH}" and "${GONE_FROM}" on a shape or a connector.`

/** One line for each of the four things, with what makes it and the view that shows it, then the one order. */
export const FACTORY_THINGS_SAID: readonly string[] = [
  `Phases: the drawing as it is today and as it will be. It names its phases in order; a shape or a connector comes in with one and may be gone from a later one. ${PHASES_MADE} show_scenario shows them in ${view('phases')}.`,
  'A scenario: a named run of the factory: the path of one piece of work (its lead) and everything it sends (its load). set_scenario makes it, run_scenario runs it.',
  `A story: the steps of a scenario, each with its caption: one continuous path of one piece of work along existing connectors. set_scenario makes it; ${view('story')} shows it.`,
  `A movie: a film of a story along its camera marks. ${MAKES_A_MOVIE} makes it, through apply_ops; ${view('movie')} shows it.`,
  'Asked for phases, make phases, never a story with a step for each phase. Where the drawing cannot yet say what is asked, say so.',
]

/** How a first phase is added, for whoever opened the view Phases of a drawing with none. */
const HOW_A_PHASE_IS_ADDED = `To add one, apply the operation ${MAKES_A_PHASE} with a "name"; "${COMES_IN_WITH}" on a shape or a connector then says the phase it comes in with.`

/**
 * What an agent that opens the view Phases is told of a drawing with no phases: what a phase is and how one is
 * added, in two lines. Nothing for a drawing that has phases.
 */
export function noPhasesSaid(document: Pick<ArchDocument, 'phases'>): string[] {
  if (phasesOf(document).length > 0) return []
  return [`${NO_PHASES_YET}. A phase is the drawing as of one moment: today's factory, the pilot, the target.`, HOW_A_PHASE_IS_ADDED]
}
