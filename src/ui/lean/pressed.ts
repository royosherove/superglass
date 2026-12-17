import { factoryGraph, stageScope } from '../../factory'
import { runKind } from '../../factory/build/usual'
import { stationIdOf } from '../../factory/engine/stationId'
import { goesWithKind } from '../../model/goesWith'
import type { EdgeItem, ID, NodeItem, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { BASIC_PLACE, placeFacts } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import { pressedOnLine } from '../chrome/leanStands'
import { CONNECTOR_PART, connectorPartsShown } from '../inspector/connectorParts'
import type { ConnectorSelection } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import type { PartId } from '../inspector/partNames'
import { partsShown } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'

/*
 * WHICH WORDS THE TOOL LINE HOLDS FOR WHAT IS PRESSED in the simple UI (UI-v2), place by place: the rule alone;
 * ./PressedTools.tsx draws them. A word that is the button of a command stands for every kind of shape alike:
 * what it cannot do for the pressed one is its command's to say. A word that opens a part of what a shape has,
 * or of what a connector has, stands where the pressed thing has that part to show.
 */

/** A word of what is pressed: the button of “Put in…”, the button of “Rename”, the word that opens what shapes do in a run, the word that opens what slots need, the word that opens what a connector is in a run, the word that opens the look of either, the button of “Delete”, the button that sets or clears a breakpoint, and the list “More”. */
export type PressedWord = 'putIn' | 'rename' | 'does' | 'needs' | 'is' | 'look' | 'delete' | 'breakpoint' | 'more'

/** Where what a shape does in a run, and what a connector is in one, is set: Build. */
const RUN_IS_SET_IN: Place = 'build'
/** Whether a drawing is made in `place`: Build and a plain diagram. In every other place a run is read, and no word that changes the drawing stands in sight. */
const drawnIn = (place: Place): boolean => placeFacts(place).namesLead
/** A place of AI factory: every place but a plain diagram. */
const inFactory = (place: Place): boolean => place !== BASIC_PLACE

/**
 * One of these shapes of the diagram on the stage, at least, has rows of a run: a run takes it for something
 * (an agent, a system that is called, a start, a place where work waits, a budget), as the Build view reads the
 * shapes whose rows it draws. A text and a zone that take no part in a run have none.
 */
function hasRunRows(ids: readonly ID[]): boolean {
  const graph = factoryGraph()
  const scope = stageScope()
  return ids.some((id) => {
    const station = graph.stations.get(stationIdOf(id, scope))
    return station !== undefined && runKind(station, graph) !== 'none'
  })
}

/** The pressed shapes, as the page Properties hands what is selected to the list of what a shape has (../inspector/shapeParts.tsx): shapes alone, in the interface of `place`. */
export function pressedParts(place: Place, shapes: NodeItem[]): PartSelection {
  return { nodes: shapes, ids: shapes.map((one) => one.id), factory: inFactory(place), together: false }
}

/**
 * The parts that the list of what a shape has shows for these shapes of the diagram on the stage. The list is
 * asked as the page Properties asks it, so a word stands for the shapes that the page has its part for, and no
 * kind of shape is named here.
 */
function partsOfPressed(place: Place, ids: readonly ID[]): PartId[] {
  const doc = useDoc.getState().doc
  const shapes = ids.map((id) => doc.nodes[id]).filter(Boolean)
  return partsShown(pressedParts(place, shapes), doc)
}

/** The pressed connectors, as the page Properties hands what is selected to the list of what a connector has (../inspector/connectorParts.tsx): connectors alone, in the interface of `place`. */
export function pressedConnectors(place: Place, connectors: EdgeItem[]): ConnectorSelection {
  return { edges: connectors, ids: connectors.map((one) => one.id), factory: inFactory(place), together: false }
}

/**
 * The words of pressed shapes that open a part of what they have, where a drawing is made: what they do in a
 * run, in Build, where one of them at least has rows of a run; what they need, and their look (the part that the
 * page Properties titles “Look”: their colours), each where the list of what a shape has shows that part for them.
 */
function partsOfShapes(place: Place, ids: readonly ID[]): PressedWord[] {
  const shown = partsOfPressed(place, ids)
  const words: PressedWord[] = []
  if (place === RUN_IS_SET_IN && hasRunRows(ids)) words.push('does')
  if (shown.includes(PART.needs)) words.push('needs')
  if (shown.includes(PART.colours)) words.push('look')
  return words
}

/**
 * The words of pressed shapes that stand before “Delete”, where a drawing is made. One shape leads with
 * “Rename”: a name opens for one shape. Two shapes or more lead with “Put in…” in AI factory, where that command
 * is (../putIn/commands.ts: a plain diagram has none). With connectors beside the shapes no other word stands:
 * no name opens, and the list of what a shape has and the list of what a connector has each give a part to one
 * kind of thing.
 */
function wordsOfShapes(place: Place, ids: readonly ID[], withConnectors: boolean): PressedWord[] {
  const putIn: PressedWord[] = ids.length > 1 && inFactory(place) ? ['putIn'] : []
  if (withConnectors) return putIn
  const rename: PressedWord[] = ids.length === 1 ? ['rename'] : []
  return [...putIn, ...rename, ...partsOfShapes(place, ids)]
}

/**
 * The words of pressed connectors of the diagram on the stage that stand before “Delete”, where a drawing is
 * made. The list of what a connector has is asked as the page Properties asks it, and no kind of connector is
 * named here: what it is in a run stands where the list has that part, and its look where the list has the part
 * of its line. No “Rename” stands over a connector: its label opens by its key and by a double press.
 */
function wordsOfConnectors(place: Place, ids: readonly ID[]): PressedWord[] {
  const doc = useDoc.getState().doc
  const shown = connectorPartsShown(pressedConnectors(place, ids.map((id) => doc.edges[id]).filter(Boolean)), doc)
  const words: PressedWord[] = []
  if (place === RUN_IS_SET_IN && shown.includes(CONNECTOR_PART.run)) words.push('is')
  if (shown.includes(CONNECTOR_PART.line)) words.push('look')
  return words
}

/**
 * Whether the button that sets or clears a breakpoint stands on the line for `selection` in `place`: where a
 * run is read, over one shape at the least, with connectors beside the shapes too: its command acts on the
 * shapes. Where a drawing is made the same command is a row of “More” of the pressed shapes (./moreRows.ts),
 * which asks here: no sight holds both.
 */
export function breakpointOnLine(place: Place, selection: Pick<Selection, 'nodeIds'>): boolean {
  return !drawnIn(place) && selection.nodeIds.length > 0
}

/**
 * Whether “More” of what is pressed holds the row that adds what goes with a shape (./moreRows.ts): where a
 * drawing is made, for one shape with no connector beside it that the table of what goes with a shape has rows
 * for. The table is asked and no kind of shape is named here; the row’s command has rows to show exactly where
 * the table has, so the row is there only where it can run.
 */
export function goesWithInMore(place: Place, selection: Selection): boolean {
  const { nodeIds, edgeIds } = selection
  if (!drawnIn(place) || nodeIds.length !== 1 || edgeIds.length > 0) return false
  const shape = useDoc.getState().doc.nodes[nodeIds[0]]
  return Boolean(shape) && goesWithKind(shape).length > 0
}

/** The words for `selection` in `place`, in the line's order: the last stands at the line's right end; where a run is read, “More”, and before it the button of a breakpoint over shapes. None where the line does not hold the tools of what is pressed. */
export function pressedWords(place: Place, selection: Selection): readonly PressedWord[] {
  if (!pressedOnLine(selection)) return []
  if (!drawnIn(place)) return breakpointOnLine(place, selection) ? ['breakpoint', 'more'] : ['more']
  const { nodeIds, edgeIds } = selection
  const words = nodeIds.length > 0 ? wordsOfShapes(place, nodeIds, edgeIds.length > 0) : wordsOfConnectors(place, edgeIds)
  return [...words, 'delete', 'more']
}
