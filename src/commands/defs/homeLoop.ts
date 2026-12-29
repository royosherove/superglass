import { homeLoopByHand } from '../../geometry/homeLoopLayout'
import type { HomeLoopRoom } from '../../geometry/homeLoopRoom'
import { homeLoopsOf, homeLoopTripShown } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, ID, NodeItem } from '../../model/types'
import { archedTrip } from '../../scene/homeLoops/arched'
import { useDoc } from '../../store/docStore'
import { shapesShownIn } from '../../store/selectors'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { currentDoc, keyHint, reachableNodes, toast } from '../context'
import type { CommandDef } from '../meta'
import { shortcutLabel } from '../registry'
import { HIDE_KEYWORDS, HIDE_TITLE, HINT_ONE, HINT_TWO, KEYWORDS, loopRoomRefusalSays, movedAsideSays, NO_END, OTHER_IS_HIDDEN, PICK_LOOP_FIRST, SELECT_FIRST, stopPresentingFirst, TEXT_KEYWORDS, TEXT_TITLE, TITLE } from './homeLoopWords'
import type { LoopPart } from './homeLoopWords'

/**
 * "Add a loop": a loop made from the keyboard, in the 2D view and in the 3D view, while nobody presents. With two
 * shapes selected it runs from the first selected to the second; with one, to a shape chosen by its name in the
 * dialog that finds a shape (src/ui/connectTo). A zone is a shape here: a loop runs to one and from one. The loop
 * that is made is picked: the status line names it and Delete takes it back.
 */

export const ADD_HOME_LOOP = 'insert.homeLoop'

/**
 * Whether a loop from this home runs to a shape already, so that none can go there, whatever its reach. The loops
 * are read once, for every shape that is asked about.
 */
export function endTakenFrom(doc: ArchDocument, home: ID): (end: NodeItem) => boolean {
  const taken = new Set(homeLoopsOf(doc).flatMap((loop) => (loop.home === home ? [loop.end] : [])))
  return (end) => taken.has(end.id)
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
 * Whether exactly two shapes and nothing else are selected, zones among them or not: where the right-click menu
 * has the command as a row. The keyboard's reach is not asked: the row stands there, and the command greys it.
 */
export function twoShapesAlone(): boolean {
  const { nodeIds, edgeIds } = useUI.getState().selection
  const { nodes } = currentDoc()
  return edgeIds.length === 0 && nodeIds.length === 2 && nodeIds.every((id) => nodes[id] !== undefined)
}

/** Why the command cannot run now, as an instruction; null while it can. */
function whyNot(): string | null {
  const ui = useUI.getState()
  if (ui.presenting) return stopPresentingFirst(keyHint('factory.present.end'))
  const shapes = shapesInHand()
  if (!shapes) return SELECT_FIRST
  if (shapes.length === 2) return null
  const [home] = shapes
  const taken = endTakenFrom(currentDoc(), home.id)
  return reachableNodes().some((node) => node.id !== home.id && !taken(node)) ? null : NO_END
}

/**
 * Lays a loop from one shape to the other, in the next colour at its home, and picks it: the selection is let
 * go, the tool is Select, and the status line names the loop. One undo step. Where a hand may lay no loop there
 * (`homeLoopByHand`: the two have their loop, no more loops fit, one is a zone that the other stands in, or it
 * would overlap another) nothing changes and
 * one sentence says why, by the names that the stage draws. A drag from a connection dot makes its loop here too.
 * @returns whether the loop was made
 */
export function addHomeLoopBetween(homeId: ID, endId: ID): boolean {
  const doc = currentDoc()
  const ui = useUI.getState()
  const { why } = homeLoopByHand(doc, homeId, endId, shapesShownIn(doc, ui.shownNodeIds))
  if (why !== null) {
    const { nodes } = withShapesOnStage(doc)
    toast(homeLoopRefusalSays(why, nodes[homeId].label, nodes[endId].label))
  }
  const id = why === null ? useDoc.getState().addHomeLoop({ home: homeId, end: endId }) : null
  if (id === null) return false
  ui.pickHomeLoop(id)
  if (ui.tool !== 'select') ui.setTool('select')
  return true
}

/**
 * What a drag says once its loop is laid where shapes stood under the new line: how many stepped aside, with
 * the key of Undo, which takes the loop and the moves back together; or why none did, by the name of the shape as the stage draws it.
 */
export function sayLoopRoom(room: { moved: number } | NonNullable<HomeLoopRoom['refused']>): void {
  if ('moved' in room) toast(movedAsideSays(room.moved, shortcutLabel('edit.undo')), 'success')
  else toast(loopRoomRefusalSays(room.why, withShapesOnStage(currentDoc()).nodes[room.shape]?.label ?? ''))
}

function run(): void {
  const shapes = shapesInHand()
  if (shapes?.length === 2) addHomeLoopBetween(shapes[0].id, shapes[1].id)
  else if (shapes) useUI.getState().openDialog('loopTo')
}

/** The two commands that hide a part of the picked loop: its arch, or its shadow. The menu of a loop has them as its rows. */
export const HIDE_LOOP_PART: Record<LoopPart, string> = { arch: 'edit.homeLoop.hideArch', shadow: 'edit.homeLoop.hideShadow' }

/**
 * The trip of a loop that a person calls this part. The arch is the trip that stands up in the 3D view by their
 * own choice (`archedTrip`), the shadow is the other, and so they are in the flat view too. The one place that
 * turns the two words of a person into a trip.
 */
function tripOf(part: LoopPart): HomeLoopTrip {
  return (archedTrip() === 'wayOut') === (part === 'arch') ? 'out' : 'back'
}

/** The loop that is picked, where the open diagram still has it. */
export function pickedLoop(): HomeLoop | undefined {
  const id = useUI.getState().pickedHomeLoopId
  return id === null ? undefined : homeLoopsOf(currentDoc()).find((loop) => loop.id === id)
}

/** Why this part of the picked loop cannot be hidden or shown now, as a person reads it; null while it can. */
function whyNotHide(part: LoopPart): string | null {
  if (useUI.getState().presenting) return stopPresentingFirst(keyHint('factory.present.end'))
  const loop = pickedLoop()
  if (!loop) return PICK_LOOP_FIRST
  return homeLoopTripShown(loop, tripOf(part === 'arch' ? 'shadow' : 'arch')) ? null : OTHER_IS_HIDDEN[part]
}

/** Whether this part of the picked loop is hidden. */
function partHidden(part: LoopPart): boolean {
  const loop = pickedLoop()
  return loop !== undefined && !homeLoopTripShown(loop, tripOf(part))
}

/** Hides this part of the picked loop, or shows it again where it is hidden: one undo step, and the loop stays picked. */
function hidePart(part: LoopPart): void {
  const loop = pickedLoop()
  if (loop) useDoc.getState().updateHomeLoop(loop.id, { hidden: partHidden(part) ? 'none' : tripOf(part) })
}

const hideCommand = (part: LoopPart): CommandDef => ({
  id: HIDE_LOOP_PART[part],
  title: HIDE_TITLE[part],
  group: 'Edit',
  keywords: HIDE_KEYWORDS,
  enabled: () => whyNotHide(part) === null,
  checked: () => partHidden(part),
  run: () => hidePart(part),
  meta: { unavailable: () => whyNotHide(part) ?? undefined },
})

/** The two commands that open the text of a trip of the picked loop, by the trip. */
export const LOOP_TEXT: Record<HomeLoopTrip, string> = { out: 'edit.homeLoop.textOut', back: 'edit.homeLoop.textBack' }

/** Why the text of a trip of the picked loop cannot be typed now, as a person reads it; null while it can. */
export function whyNotText(): string | null {
  if (useUI.getState().presenting) return stopPresentingFirst(keyHint('factory.present.end'))
  return pickedLoop() ? null : PICK_LOOP_FIRST
}

/** Opens the field that types the text of this trip of the picked loop, at the place of that text; false with no loop picked. */
export function editLoopText(trip: HomeLoopTrip): boolean {
  const loop = pickedLoop()
  if (loop) useUI.getState().setEditing({ type: 'loop', id: loop.id, trip })
  return loop !== undefined
}

const textCommand = (trip: HomeLoopTrip): CommandDef => ({
  id: LOOP_TEXT[trip],
  title: TEXT_TITLE[trip],
  group: 'Edit',
  keywords: TEXT_KEYWORDS,
  enabled: () => whyNotText() === null,
  run: () => void editLoopText(trip),
  meta: { unavailable: () => whyNotText() ?? undefined },
})

/** The commands of a loop, for the app's list (`commandDefs`). */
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
    hideCommand('arch'),
    hideCommand('shadow'),
    textCommand('out'),
    textCommand('back'),
  ]
}
