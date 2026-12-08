import { factoryGraph, stageScope } from '../../factory'
import { runKind } from '../../factory/build/usual'
import { stationIdOf } from '../../factory/engine/stationId'
import type { ID, NodeItem, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { BASIC_PLACE } from '../chrome/leanPlace'
import type { Place } from '../chrome/leanPlace'
import { pressedOnLine } from '../chrome/leanStands'
import { PART } from '../inspector/partNames'
import { partsShown } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'

/*
 * WHICH WORDS THE TOOL LINE HOLDS FOR WHAT IS PRESSED in the simple UI (UI-v2), place by place: the rule alone;
 * ./PressedTools.tsx draws them. A word that is the button of a command stands for every kind of shape alike:
 * what it cannot do for the pressed one is its command's to say. A word that opens a part of what a shape has
 * stands where the pressed shape has that part to show.
 */

/** A word of what is pressed: the button of “Rename”, the word that opens what the shape does in a run, the word that opens its colours, the button of “Delete”, and the list “More”. */
export type PressedWord = 'rename' | 'does' | 'look' | 'delete' | 'more'

/** Where what a shape does in a run is set: Build. */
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

/** The words for `selection` in `place`, in the line's order: the last stands at the line's right end. None where the line does not hold the tools of what is pressed. */
export function pressedWords(place: Place, selection: Selection): readonly PressedWord[] {
  if (!pressedOnLine(selection)) return []
  if (!DRAWN_IN.includes(place)) return ['more']
  const words: PressedWord[] = ['rename']
  if (place === RUN_IS_SET_IN && hasRunRows(selection.nodeIds)) words.push('does')
  if (hasColours(place, selection.nodeIds)) words.push('look')
  return [...words, 'delete', 'more']
}
