import type { DiagramContent, ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { isBoundary } from '../../threats/boundaries'
import { readOrNot } from '../../threats/bound'
import { readingOf } from '../../threats/crossings'
import type { Flow } from '../../threats/crossings'
import { levelSkips, levelsShown } from '../../threats/levels'
import { isBoundaryLine } from '../../threats/lines'
import { currentDoc, toast } from '../context'
import type { CommandDef } from '../meta'
import { sayWhileItStandsOut } from './standsOutSaid'
import { ADD_A_BOUNDARY_FIRST, CROSSINGS, crossingsSay, TITLE } from './threatsWords'
import type { Crossings } from './threatsWords'

/**
 * "Show the flows that cross a boundary": every connector that crosses a trust boundary stands out with the
 * shapes at its two ends, the rest of the drawing goes faint, and one sentence counts them. Which flows
 * cross, which fall, climb and skip a level is the answer of the one reading of trust boundaries
 * (src/threats), so the set is the same flat and with each boundary on a layer of its own. Whether the
 * layers are levels of trust, and which flows skip one, is asked where the list of the threat model asks it,
 * so the sentence counts the moves of the drawings on which the list says them and names the flows that the
 * list says skip a level. Nothing of the drawing is written, and Escape ends it.
 */

type Diagram = Pick<DiagramContent, 'nodes' | 'edges' | 'layers'>

/** The connectors that cross a trust boundary and the shapes at their ends, each once, in the order of the file, with what the sentence counts. */
export function crossingsOf(content: Diagram): { edgeIds: ID[]; nodeIds: ID[]; counts: Crossings } {
  const reading = readingOf(content)
  const { flows } = reading
  const crossing = flows.filter((flow) => flow.crosses.length > 0)
  const endsOf = ({ connector }: Flow) => [content.edges[connector].source.nodeId, content.edges[connector].target.nodeId] as const
  const moves: Crossings['moves'] = { falls: 0, climbs: 0, stays: 0 }
  for (const flow of crossing) moves[flow.move]++
  return {
    edgeIds: crossing.map((flow) => flow.connector),
    nodeIds: [...new Set(crossing.flatMap(endsOf))],
    counts: {
      all: flows.length,
      crossing: crossing.length,
      ...(levelsShown({ content, reading }).length > 0 ? { moves } : {}),
      skips: levelSkips({ content, reading }).map(endsOf).map(([from, to]) => [content.nodes[from].label, content.nodes[to].label]),
    },
  }
}

/**
 * Whether a list of shapes holds a trust boundary, a zone or a line, kept by the list itself: the question is asked on every
 * change of the interface, an edit of a shape leaves a new list, and nothing is held of a drawing that is closed.
 */
const holdsBoundary = new WeakMap<Diagram['nodes'], boolean>()

function hasBoundary(): boolean {
  const { nodes } = currentDoc()
  const known = holdsBoundary.get(nodes) ?? Object.values(nodes).some((shape) => isBoundary(shape) || isBoundaryLine(shape))
  holdsBoundary.set(nodes, known)
  return known
}

/** The selection is let go with the view, so that one press of Escape ends it: Escape lets go of a selection first. */
function showCrossings(): void {
  const crossings = readOrNot(() => crossingsOf(currentDoc()))
  const ui = useUI.getState()
  // A drawing that was not read has nothing to show, as one that no flow crosses.
  if ('notRead' in crossings || crossings.read.edgeIds.length === 0) {
    ui.setStandOut(null)
    toast('notRead' in crossings ? crossings.notRead : crossingsSay(crossings.read.counts))
    return
  }
  const { edgeIds, nodeIds, counts } = crossings.read
  ui.clearSelection()
  ui.setStandOut({ nodeIds, edgeIds })
  sayWhileItStandsOut(crossingsSay(counts))
}

export function threatCommands(): CommandDef[] {
  return [
    {
      id: CROSSINGS,
      title: TITLE,
      group: 'View',
      keywords: 'crossings crossing trust levels zone security faint highlight stand out fall climb skip connectors arrows lines',
      run: showCrossings,
      enabled: hasBoundary,
      meta: { unavailable: ADD_A_BOUNDARY_FIRST },
    },
  ]
}
