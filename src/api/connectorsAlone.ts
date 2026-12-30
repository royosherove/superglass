import { isLoop } from '../model/loopLogic'
import { readSankeys } from '../model/sankey'
import type { ArchDocument, ID } from '../model/types'
import { drawnConnectors } from './connectorCrossings'
import { givenUp, planTidy, TIDY_WEIGHTS } from './connectorTidy'
import type { TidyPlan } from './connectorTidy'
import type { Count } from './layoutShapes'

/**
 * The connectors of a diagram tidied alone, for the operation `layout` with "connectorsOnly": the plan of "Tidy
 * the connectors" (./connectorTidy.ts) under a bound of work. With no connector named it is the careful way, asked
 * for every drawn connector of the diagram, as with nothing selected; the ones that "connectors" names are given
 * up whole, as a selection is, and every other one stands. Where the count of the drawn connectors alone reaches
 * the bound, no plan is made. Pure: the document is read and never written, and no shape is in a plan.
 */

/** What one tidy came to, in counts: what its sentence is made of. */
export interface TidyCounts {
  /** True where the operation named the connectors to tidy. */
  named?: boolean
  /** The connectors that were asked: the drawn ones, or those of them that were named. */
  asked: number
  /** Those that changed. */
  changed: number
  /** Those that lost bend points made by hand. */
  handMadeGone: number
  crossingsBefore: number
  crossings: number
  /** Those that run through a shape afterwards, and how many of them are straight and curved. */
  through: number
  straightThrough: number
  curvedThrough: number
  /** Those that loop over themselves afterwards. */
  round: number
  /** True for a diagram inside a shape: its "diagram" then goes with `fix` too. */
  inside?: boolean
  /** Those left out because a layer of theirs is hidden: of the named ones, where some were named. */
  hidden: number
  /** True where every connector asked goes from a shape to itself or is the band of a Sankey: a plan passes over them. */
  nothingToChoose: boolean
  /** True where the bound of work ended the plan. */
  endedEarly: boolean
  /** The connectors that were still due an asking when it ended. */
  due: number
}

export interface TidiedAlone {
  /** The plan, or null where none was made: the count of the connectors alone reached the bound, or none of the named ones has a way to choose. */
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

/** What a tidy leaves for the check to find in the connectors that it asked, and the operation that goes further. One that ended early says its own way out. */
function stillToFix({ through, straightThrough, curvedThrough, round, inside, endedEarly }: TidyCounts): string[] {
  const unbent = endedEarly ? 0 : straightThrough + curvedThrough
  const said: string[] = []
  if (round > 0 && !endedEarly) said.push(`${round} still ${round === 1 ? 'runs' : 'run'} round on ${round === 1 ? 'itself' : 'themselves'}.`)
  if (through > unbent) said.push(`${through - unbent} still ${through - unbent === 1 ? 'runs' : 'run'} through a shape.`)
  const fix = `{ "op": "fix" }${inside ? ' with the same "diagram"' : ''}`
  if (unbent > 0) {
    const kind = curvedThrough === 0 ? 'straight' : straightThrough === 0 ? 'curved' : 'straight or curved'
    said.push(`${unbent} ${unbent === 1 ? 'is' : 'are'} ${kind} and ${unbent === 1 ? 'runs' : 'run'} through a shape: ${fix} can bend ${unbent === 1 ? 'it' : 'them'}.`)
  } else if (said.length > 0 && !endedEarly) said.push(`${fix} tries more ways.`)
  return said
}

/** The sentence of a tidy: at most 400 letters at any counts, and never beginning with the word of an arrangement. */
export function tidiedAloneSays(counts: TidyCounts): string {
  const said: string[] = []
  if (counts.changed > 0) {
    said.push(`Tidied ${counts.changed} of ${of(counts.asked, 'connector', 'connectors')}; no shape moved.`)
    if (counts.handMadeGone > 0) said.push(`${counts.handMadeGone} lost ${counts.handMadeGone === 1 ? 'its ' : ''}hand-made bend points.`)
    if (counts.crossings !== counts.crossingsBefore) said.push(`${of(counts.crossings, 'crossing', 'crossings')} now, ${counts.crossingsBefore} before.`)
  } else if (counts.endedEarly) said.push('No connector changed.')
  else if (counts.asked === 0 && counts.named) said.push('None of the connectors named is drawn: nothing changed.')
  else if (counts.asked === 0) said.push('No connector is drawn here: nothing changed.')
  else if (counts.nothingToChoose) said.push('A connector from a shape to itself or the band of a Sankey stays as it is: nothing changed.')
  else said.push(counts.through + counts.round > 0 ? 'Nothing better was found: nothing changed.' : 'The connectors are tidy already: nothing changed.')
  said.push(...stillToFix(counts))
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
 *
 * `named`: ids of connectors of `doc`, each once: they alone are asked, and given up whole. Their least work is
 * that of all the drawn connectors, for a plan reads the whole drawing whatever it is asked for; and twice that
 * where one of them has something to give up, for the drawing is then read again without it before the first
 * connector is asked: a connector never loses its bend points where no new way could be asked for.
 *
 * `inside`: `doc` is a diagram inside a shape, opened.
 */
export function tidyConnectorsAlone(doc: ArchDocument, workAtMost: number, told?: Count, named?: readonly ID[], inside = false): TidiedAlone {
  const drawn = drawnConnectors(doc)
  const among = named && new Set(named)
  const asked = among ? drawn.filter((edge) => among.has(edge.id)) : drawn
  const { isBand } = readSankeys(doc)
  const choosable = asked.filter((edge) => !isLoop(edge) && !isBand(edge))
  const readings = among && choosable.some((edge) => givenUp(edge) !== edge) ? 2 : 1
  const least = leastWorkOf(drawn.length) * readings
  let heard = 0
  let due = 0
  const hears: Count = (units) => {
    heard += units
    told?.(units)
  }
  let plan: TidyPlan | null = null
  if (among && choosable.length === 0) {
    // Every connector named stays as it is: there is nothing to read the drawing for.
  } else if (least < workAtMost) {
    plan = planTidy(
      doc,
      asked.map((edge) => edge.id),
      !!among,
      TIDY_WEIGHTS,
      hears,
      workAtMost,
      (connectors) => void (due = connectors),
    )
  } else {
    hears(least)
    due = choosable.length
  }
  const changed = Object.keys(plan?.edges ?? {})
  const counts: TidyCounts = {
    ...(among && { named: true }),
    asked: asked.length,
    changed: changed.length,
    handMadeGone: plan?.handMadeGone ?? 0,
    crossingsBefore: plan?.before.crossings ?? 0,
    crossings: plan?.after.crossings ?? 0,
    through: plan?.through ?? 0,
    straightThrough: plan?.straightThrough ?? 0,
    curvedThrough: plan?.curvedThrough ?? 0,
    round: plan?.round ?? 0,
    ...(inside && { inside }),
    hidden: (among ? among.size : Object.keys(doc.edges).length) - asked.length,
    nothingToChoose: asked.length > 0 && choosable.length === 0,
    endedEarly: heard >= workAtMost,
    due,
  }
  return { plan, changed, counts, say: tidiedAloneSays(counts) }
}
