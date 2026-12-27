import { isLoop } from '../model/loopLogic'
import { readSankeys } from '../model/sankey'
import type { ArchDocument, ID } from '../model/types'
import { drawnConnectors } from './connectorCrossings'
import { planTidy, TIDY_WEIGHTS } from './connectorTidy'
import type { TidyPlan } from './connectorTidy'
import type { Count } from './layoutShapes'

/**
 * The connectors of a diagram tidied alone, for the operation `layout` with "connectorsOnly": the plan of "Tidy
 * the connectors" with nothing selected (./connectorTidy.ts, the careful way), asked for every drawn connector
 * of the diagram, under a bound of work. Where the count of those connectors alone reaches the bound, no plan
 * is made. Pure: the document is read and never written, and no shape is in a plan.
 */

/** What one tidy came to, in counts: what its sentence is made of. */
export interface TidyCounts {
  /** The connectors that were asked: the drawn ones. */
  asked: number
  /** Those that changed. */
  changed: number
  /** Those that lost bend points made by hand. */
  handMadeGone: number
  crossingsBefore: number
  crossings: number
  /** Those that run through a shape afterwards. */
  through: number
  /** Those left out because a layer of theirs is hidden. */
  hidden: number
  /** True where every connector asked goes from a shape to itself or is the band of a Sankey: a plan passes over them. */
  nothingToChoose: boolean
  /** True where the bound of work ended the plan. */
  endedEarly: boolean
  /** The connectors that were still due an asking when it ended. */
  due: number
}

export interface TidiedAlone {
  /** The plan, or null where none was made: the count of the connectors alone reached the bound. */
  plan: TidyPlan | null
  /** The connectors that changed, by id: those of `plan.edges`. */
  changed: ID[]
  counts: TidyCounts
  /** One line of counts alone: no word of the drawing and no id. */
  say: string
}

const of = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

/** The one connector that always has a way: said where a tidy ended at its bound. */
const ONE_BY_ONE = 'For one connector use updateConnector fromSide / toSide / waypoints.'

/** The sentence of a tidy: at most 400 letters at any counts, and never beginning with the word of an arrangement. */
export function tidiedAloneSays(counts: TidyCounts): string {
  const said: string[] = []
  if (counts.changed > 0) {
    said.push(`Tidied ${counts.changed} of ${of(counts.asked, 'connector', 'connectors')}; no shape moved.`)
    if (counts.handMadeGone > 0) said.push(`${counts.handMadeGone} lost ${counts.handMadeGone === 1 ? 'its ' : ''}hand-made bend points.`)
    if (counts.crossings !== counts.crossingsBefore) said.push(`${of(counts.crossings, 'crossing', 'crossings')} now, ${counts.crossingsBefore} before.`)
  } else if (counts.endedEarly) said.push('No connector changed.')
  else if (counts.asked === 0) said.push('No connector is drawn here: nothing changed.')
  else if (counts.nothingToChoose) said.push('A connector from a shape to itself or the band of a Sankey stays as it is: nothing changed.')
  else said.push('The connectors are tidy already: nothing changed.')
  if (counts.through > 0) said.push(`${counts.through} still ${counts.through === 1 ? 'runs' : 'run'} through a shape.`)
  if (counts.hidden > 0) said.push(`${counts.hidden} on a hidden layer ${counts.hidden === 1 ? 'was' : 'were'} left out.`)
  if (counts.endedEarly) {
    const rest = counts.due > 0 ? ` with ${of(counts.due, 'connector', 'connectors')} still due: the same operation again is not sure to reach ${counts.due === 1 ? 'it' : 'them'}` : ': the same operation again is not sure to go further'
    said.push(`It ended early at its bound of work${rest}. ${ONE_BY_ONE}`)
  }
  return said.join(' ')
}

/**
 * The least work that a plan of so many connectors tells: its first reading of the drawing holds each pair of
 * them against each other (`read` of ./connectorTidy.ts), before any connector is asked.
 */
function leastWorkOf(connectors: number): number {
  return (connectors * (connectors - 1)) / 2
}

/**
 * Plans the tidy of every drawn connector of `doc`, the careful way, and ends at `workAtMost` (in the unit of a
 * layout's budget). `told` hears the work as it is done. The bound ended the plan where the work heard reached it.
 *
 * Where the least work of so many connectors reaches the bound already, a plan would read the whole drawing and
 * then ask no connector: none is made. That work is told, every connector that a plan asks is due (one from a
 * shape to itself and the band of a Sankey are not), and nothing is said of what only a reading knows.
 */
export function tidyConnectorsAlone(doc: ArchDocument, workAtMost: number, told?: Count): TidiedAlone {
  const asked = drawnConnectors(doc)
  const { isBand } = readSankeys(doc)
  const choosable = asked.filter((edge) => !isLoop(edge) && !isBand(edge)).length
  const least = leastWorkOf(asked.length)
  let heard = 0
  let due = 0
  const hears: Count = (units) => {
    heard += units
    told?.(units)
  }
  let plan: TidyPlan | null = null
  if (least < workAtMost) {
    plan = planTidy(
      doc,
      asked.map((edge) => edge.id),
      false,
      TIDY_WEIGHTS,
      hears,
      workAtMost,
      (connectors) => void (due = connectors),
    )
  } else {
    hears(least)
    due = choosable
  }
  const changed = Object.keys(plan?.edges ?? {})
  const counts: TidyCounts = {
    asked: asked.length,
    changed: changed.length,
    handMadeGone: plan?.handMadeGone ?? 0,
    crossingsBefore: plan?.before.crossings ?? 0,
    crossings: plan?.after.crossings ?? 0,
    through: plan?.through ?? 0,
    hidden: Object.keys(doc.edges).length - asked.length,
    nothingToChoose: asked.length > 0 && choosable === 0,
    endedEarly: heard >= workAtMost,
    due,
  }
  return { plan, changed, counts, say: tidiedAloneSays(counts) }
}
