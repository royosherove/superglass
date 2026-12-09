import { factoryGraph, stageScope } from '../../factory'
import { runKind } from '../../factory/build/usual'
import { stationIdOf } from '../../factory/engine/stationId'
import type { EdgeItem, ID, NodeItem, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { BASIC_PLACE } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import { pressedOnLine } from '../chrome/leanStands'
import { CONNECTOR_PART, connectorPartsShown } from '../inspector/connectorParts'
import type { ConnectorSelection } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import { partsShown } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'

/*
 * WHICH WORDS THE TOOL LINE HOLDS FOR WHAT IS PRESSED in the simple UI (UI-v2), place by place: the rule alone;
 * ./PressedTools.tsx draws them. A word that is the button of a command stands for every kind of shape alike:
 * what it cannot do for the pressed one is its command's to say. A word that opens a part of what a shape has,
 * or of what a connector has, stands where the pressed thing has that part to show.
 */

/** A word of what is pressed: the button of “Rename”, the word that opens what a shape does in a run, the word that opens what a connector is in a run, the word that opens the look of either, the button of “Delete”, and the list “More”. */
export type PressedWord = 'rename' | 'does' | 'is' | 'look' | 'delete' | 'more'

/** Where what a shape does in a run, and what a connector is in one, is set: Build. */
const RUN_IS_SET_IN: Place = 'build'
/** Where a drawing is made: Build and a plain diagram. In every other place a run is read, and no word that changes the drawing stands in sight. */
const DRAWN_IN: readonly Place[] = [RUN_IS_SET_IN, BASIC_PLACE]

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
  return { nodes: shapes, ids: shapes.map((one) => one.id), factory: place !== BASIC_PLACE, together: false }
}

/**
 * The list of what a shape has shows the colours of these shapes of the diagram on the stage: the part that the
 * page Properties titles “Look”. The list is asked as that page asks it, so the word stands for the shapes that
 * the page has the part for, and no kind of shape is named here.
 */
function hasColours(place: Place, ids: readonly ID[]): boolean {
  const doc = useDoc.getState().doc
  const shapes = ids.map((id) => doc.nodes[id]).filter(Boolean)
  return partsShown(pressedParts(place, shapes), doc).includes(PART.colours)
}

/** The pressed connectors, as the page Properties hands what is selected to the list of what a connector has (../inspector/connectorParts.tsx): connectors alone, in the interface of `place`. */
export function pressedConnectors(place: Place, connectors: EdgeItem[]): ConnectorSelection {
  return { edges: connectors, ids: connectors.map((one) => one.id), factory: place !== BASIC_PLACE, together: false }
}

/** The words of one pressed shape that stand before “Delete”, where a drawing is made. */
function wordsOfShape(place: Place, ids: readonly ID[]): PressedWord[] {
  const words: PressedWord[] = ['rename']
  if (place === RUN_IS_SET_IN && hasRunRows(ids)) words.push('does')
  if (hasColours(place, ids)) words.push('look')
  return words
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

/** The words for `selection` in `place`, in the line's order: the last stands at the line's right end. None where the line does not hold the tools of what is pressed. */
export function pressedWords(place: Place, selection: Selection): readonly PressedWord[] {
  if (!pressedOnLine(selection)) return []
  if (!DRAWN_IN.includes(place)) return ['more']
  const words = selection.nodeIds.length > 0 ? wordsOfShape(place, selection.nodeIds) : wordsOfConnectors(place, selection.edgeIds)
  return [...words, 'delete', 'more']
}
