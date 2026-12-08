import { saidName } from '../../drop/words'
import { factoryGraph, openScenario } from '../../factory'
import { linksOut, nodeOf, takesPart } from '../../factory/advice/read'
import { refOf } from '../../factory/advice/rules'
import { leadEnters } from '../../factory/engine'
import type { FactoryGraph, Station } from '../../factory/engine/types'
import { NOTHING_TO_PLAY, nothingToPlayFrom } from '../../factory/words/leanLines'
import { kindName } from '../../model/shapeWords'
import type { ArchDocument, Scenario } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/*
 * WHETHER A PIECE OF WORK CAN BE PLAYED: what the tool line's “Play” asks before it plays (./ToolLine.tsx).
 * Work travels along a hand-off, the connector of the role "flow": a call, a resource in use and a plain
 * relationship carry none. “Play” plays one piece of work, and the engine starts it at one shape: where the
 * scenario in hand says, else where the drawing says that work starts (`leadEnters`). So a drawing can play
 * once a hand-off leads on from THAT shape to another that takes part in a run. Before that the piece of work
 * would start and end at one shape: a run with no step to show, which would bring the run bar onto the drawing
 * for nothing. Where the engine starts no such piece (a scenario that only tells the drawing, a start at a shape
 * that is not there, a drawing with no way in), any hand-off between two shapes that take part will do.
 */

/** The role of a connector that work travels along. */
const HAND_OFF = 'flow'

/** What a press of “Play” would meet. */
export interface Playable {
  /** A piece of work would take a step. */
  can: boolean
  /** Where it would take none though a hand-off joins two shapes: the shape at which it would start, which leads nowhere. */
  stuckAt?: Station
}

/** True where a hand-off leads from this shape to another shape, and both take part. */
function handsOn(graph: FactoryGraph, from: Station): boolean {
  if (!takesPart(from)) return false
  for (const link of linksOut(graph, from, HAND_OFF)) {
    const to = graph.stations.get(link.to)
    if (to !== undefined && to !== from && takesPart(to)) return true
  }
  return false
}

/** True where a hand-off joins two shapes that take part, in any diagram of the drawing. */
function joinsTwo(graph: FactoryGraph): boolean {
  for (const from of graph.stations.values()) if (handsOn(graph, from)) return true
  return false
}

/** True where work that starts at this shape would take a step: a hand-off leads on from it or, as the engine sends work into a diagram inside a shape, from a shape at which the work goes in there. */
function leadsOn(graph: FactoryGraph, start: Station): boolean {
  if (handsOn(graph, start)) return true
  for (const id of start.inner?.entries ?? []) {
    const within = graph.stations.get(id)
    if (within !== undefined && leadsOn(graph, within)) return true
  }
  return false
}

/** Whether the one piece of work of this scenario would take a step on this drawing; and where not, at which shape it would start for nothing. */
export function playable(graph: FactoryGraph, scenario: Scenario): Playable {
  const start = leadEnters(graph, scenario)
  if (start === undefined) return { can: joinsTwo(graph) }
  if (leadsOn(graph, start)) return { can: true }
  return joinsTwo(graph) ? { can: false, stuckAt: start } : { can: false }
}

/**
 * What the grey button says of such an answer, null where a piece of work can be played. The shape at which the
 * work would start is named as a sentence names a thing: its name on one line, cut where it is long, between
 * quotation marks; and by the word of its kind where it has no name, or one that shows nothing.
 */
function whyNot({ can, stuckAt }: Playable, doc: ArchDocument): string | null {
  if (can) return null
  const shape = stuckAt && nodeOf(doc, refOf(stuckAt))
  return shape ? nothingToPlayFrom(saidName(shape.label, kindName(shape))) : NOTHING_TO_PLAY
}

/**
 * Why no piece of work can be played on the drawing on the stage under the scenario in hand, as the grey “Play”
 * says it; null where one can. Asked again whenever the drawing changes, and whenever another scenario is taken
 * in hand: which one is in hand is the window's choice, so that change draws the component anew.
 */
export function useNothingToPlay(): string | null {
  useUI((ui) => ui.scenarioId)
  return useDoc(({ doc }) => whyNot(playable(factoryGraph(), openScenario()), doc))
}
