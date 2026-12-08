import { currentDoc } from '../../commands/context'
import type { Where } from '../../find/drawings'
import { canEnter } from '../../model/diagrams'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { openWay } from '../../visited/standing'
import { goToItems } from '../visited/go'
import { useVisited } from '../visited/store'
import { surroundingsOf } from './surroundings'

/**
 * Going to a shape of ANOTHER drawing of the document (a diagram inside a shape; from inside one, the drawings
 * above and beside it). Its diagram is put on the stage as the app's own door for a search does it (`goToItems`
 * of ../visited/go.ts: in through the shapes of the way as "Open the diagram inside" goes, the shape lit alone,
 * and one "Go back" returns to where the person was); the shape is then framed with its surroundings, as a going
 * on the open drawing frames it (./surroundings.ts). NOTHING IS WRITTEN TO THE DRAWING and nothing can be
 * undone. That door does not go in front of a room, where nothing is highlighted: the list offers no such row
 * there (./useItemsFound.ts).
 */

/**
 * The shapes to go in through: the selected shape where it opens the drawing asked for (of the several shapes
 * that hold one diagram, a person enters through the one in hand), else the way the finder reckoned.
 */
function wayTo({ diagram, way }: Where): readonly ID[] {
  const doc = currentDoc()
  const { nodeIds, edgeIds } = useUI.getState().selection
  const held = nodeIds.length === 1 && edgeIds.length === 0 ? nodeIds[0] : undefined
  return held !== undefined && diagram !== null && doc.nodes[held]?.explodesTo === diagram && canEnter(doc, held) ? [...openWay(doc), held] : way
}

/** Tells `over` once the travel of the places visited has ended: at once, where none is under way. */
function whenTheTravelEnds(over: () => void): void {
  if (!useVisited.getState().going) {
    over()
    return
  }
  const stop = useVisited.subscribe(({ going }) => {
    if (going) return
    stop()
    over()
  })
}

/** Goes to a shape of another drawing of the document. */
export function goElsewhere(id: ID, where: Where): void {
  if (!goToItems({ way: wayTo(where), nodeIds: [id], edgeIds: [] })) return
  whenTheTravelEnds(() => {
    // Framed where the arrival lit it: of a shape that is out of hand there the app has said so, and the view stays as it came.
    const { nodeIds } = useUI.getState().selection
    if (nodeIds.length === 1 && nodeIds[0] === id) surroundingsOf(id)?.send()
  })
}
