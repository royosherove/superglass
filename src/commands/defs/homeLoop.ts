import { homeLoopByHand } from '../../geometry/homeLoopLayout'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { drawsHomeLoops } from '../../store/drawsHomeLoops'
import { shapesShownIn } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { currentDoc, keyHint, reachableNodes, toast } from '../context'
import type { CommandDef } from '../meta'
import { HINT_ONE, HINT_TWO, IN_2D, KEYWORDS, NO_END, NOT_A_ZONE, SELECT_FIRST, stopPresentingFirst, TITLE } from './homeLoopWords'

/**
 * "Add a loop": a loop made from the keyboard, where a loop is drawn and can be picked (the 2D view, while nobody
 * presents). With two shapes selected it runs from the first selected to the second; with one, to a shape chosen
 * by its name in the dialog that finds a shape (src/ui/connectTo). The loop that is made is picked: the status
 * line names it and Delete takes it back.
 */

export const ADD_HOME_LOOP = 'insert.homeLoop'

/**
 * Why a loop from this home cannot go to a shape, whatever its reach: the shape is a zone, or a loop from the
 * home runs to it already. The loops are read once, for every shape that is asked about.
 */
export function endBarredFrom(doc: ArchDocument, home: ID): (end: NodeItem) => 'zone' | 'taken' | null {
  const taken = new Set(homeLoopsOf(doc).flatMap((loop) => (loop.home === home ? [loop.end] : [])))
  return (end) => (end.kind === 'zone' ? 'zone' : taken.has(end.id) ? 'taken' : null)
}

/**
 * The one or two selected shapes, in the order they were selected, where nothing else is selected and the
 * keyboard reaches each: a loop of a shape out of reach could not be picked. Null otherwise.
 */
function shapesInHand(): NodeItem[] | null {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (edgeIds.length > 0 || nodeIds.length < 1 || nodeIds.length > 2) return null
  const reached = new Map(reachableNodes().map((node) => [node.id, node]))
  const shapes = nodeIds.flatMap((id) => reached.get(id) ?? [])
  return shapes.length === nodeIds.length ? shapes : null
}

/**
 * Whether exactly two shapes and nothing else are selected, and neither is a zone: where the right-click menu has
 * the command as a row. The keyboard's reach is not asked: the row stands there, and the command greys it.
 */
export function twoShapesAlone(): boolean {
  const { nodeIds, edgeIds } = useUI.getState().selection
  const { nodes } = currentDoc()
  return edgeIds.length === 0 && nodeIds.length === 2 && nodeIds.every((id) => nodes[id] !== undefined && nodes[id].kind !== 'zone')
}

/** Why the command cannot run now, as an instruction; null while it can. */
function whyNot(): string | null {
  const ui = useUI.getState()
  if (ui.presenting) return stopPresentingFirst(keyHint('factory.present.end'))
  if (!drawsHomeLoops(ui.viewMode)) return IN_2D
  const shapes = shapesInHand()
  if (!shapes) return SELECT_FIRST
  if (shapes.some((shape) => shape.kind === 'zone')) return NOT_A_ZONE
  if (shapes.length === 2) return null
  const [home] = shapes
  const barred = endBarredFrom(currentDoc(), home.id)
  return reachableNodes().some((node) => node.id !== home.id && barred(node) === null) ? null : NO_END
}

/**
 * Lays a loop from one shape to the other, in the next colour at its home, and picks it: the selection is let
 * go, the tool is Select, and the status line names the loop. One undo step. Where a hand may lay no loop there
 * (`homeLoopByHand`: the two have their loop, no more loops fit, or it would overlap another) nothing changes and
 * one sentence says why. A drag from a connection dot makes its loop here too.
 */
export function addHomeLoopBetween(homeId: ID, endId: ID): void {
  const doc = currentDoc()
  const ui = useUI.getState()
  const { why } = homeLoopByHand(doc, homeId, endId, shapesShownIn(doc, ui.shownNodeIds))
  if (why !== null) toast(homeLoopRefusalSays(why, doc.nodes[homeId].label, doc.nodes[endId].label))
  const id = why === null ? useDoc.getState().addHomeLoop({ home: homeId, end: endId }) : null
  if (id === null) return
  ui.pickHomeLoop(id)
  if (ui.tool !== 'select') ui.setTool('select')
}

function run(): void {
  const shapes = shapesInHand()
  if (shapes?.length === 2) addHomeLoopBetween(shapes[0].id, shapes[1].id)
  else if (shapes) useUI.getState().openDialog('loopTo')
}

/** The command, for the app's list (`commandDefs`). */
export function homeLoopCommands(): CommandDef[] {
  return [
    {
      id: ADD_HOME_LOOP,
      title: TITLE,
      group: 'Insert',
      keywords: KEYWORDS,
      keys: ['Alt+Shift+L'],
      enabled: () => whyNot() === null,
      run,
      meta: {
        hint: () => (useUI.getState().selection.nodeIds.length === 2 ? HINT_TWO : HINT_ONE),
        unavailable: () => whyNot() ?? undefined,
      },
    },
  ]
}
