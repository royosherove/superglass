import { useEffect } from 'react'
import { flushSync } from 'react-dom'
import { currentDoc, selectFromKeyboard, toast } from '../../commands/context'
import { releaseSelection } from '../../commands/hold'
import { isItemRow } from '../../commands/palette/onDrawing'
import type { DrawingRow, ListRow } from '../../commands/palette/onDrawing'
import { runWithName } from '../../commands/palette/typedName'
import type { Item } from '../../find/items'
import type { ID } from '../../model/types'
import { framingOnItsWay } from '../../scene/stage/Rig'
import { useUI } from '../../store/uiStore'
import { BY_NAME } from '../connectTo/commands'
import { keptFromHand } from '../connectTo/reach'
import { broughtIntoView, notSelected } from '../connectTo/words'
import type { Barred, Obstacle } from '../connectTo/words'
import { cameraRests } from '../neighbours/hop'
import { offStage } from '../neighbours/map'
import { shapeOnScreen, stageOnScreen } from '../whatIs/onStage'
import { openCard } from '../whatIs/open'
import { leftOutByThePhase, whyOutOfHand } from './drawingItems'
import { goElsewhere } from './goElsewhere'
import { surroundingsOf } from './surroundings'
import type { Going } from './surroundings'

/**
 * Going to an item of the open diagram: it is highlighted and brought into view. NOTHING IS WRITTEN TO THE
 * DRAWING and nothing can be undone; the places visited take it as a visit by themselves, as they take a click.
 */

const hover = (nodeId: ID | null): void => useUI.getState().setHovered({ nodeId })

let ringed: ID | null = null

/** The shape that wears the ring for the room now (`ringForTheRoom`), until the next key or press; null where none does. */
export const ringedForTheRoom = (): ID | null => ringed

/** Tells `over` once, at the next key or the next press, wherever it lands. */
function atTheNextKeyOrPress(over: () => void): void {
  const once = (): void => {
    window.removeEventListener('keydown', once, true)
    window.removeEventListener('pointerdown', once, true)
    over()
  }
  window.addEventListener('keydown', once, true)
  window.addEventListener('pointerdown', once, true)
}

/**
 * Marks a shape for the room where going there selects nothing: it wears the hover's ring until the next key or
 * the next press, or until the pointer's own hover takes the ring's place.
 */
function ringForTheRoom(id: ID): void {
  hover(id)
  ringed = id
  atTheNextKeyOrPress(() => {
    ringed = null
    if (useUI.getState().hoveredNodeId === id) hover(null)
  })
}

/**
 * True for a shape that is shown in the window as the page has it now: the middle of its box, with its name,
 * is on the stage (the rig's own hold lets an edge of it end a pixel past the stage's). And where there is no
 * stage to measure.
 */
function shownInTheWindow(id: ID): boolean {
  const stage = stageOnScreen()
  if (!stage) return true
  const shape = shapeOnScreen(id)
  if (!shape) return false
  const across = shape.left + shape.width / 2 - stage.left
  const down = shape.top + shape.height / 2 - stage.top
  return across > 0 && across < stage.width && down > 0 && down < stage.height
}

/**
 * True while the camera is not on its way to the shape gone to: AI factory's rig says so of every move
 * (`cameraRests`); in Basic, where it says nothing of that, the move a going asks for is a framing of the rig's.
 */
const cameraHasArrived = (): boolean => cameraRests() && !framingOnItsWay()

/**
 * Tells `rests` once the camera's move to the shape gone to is over, and at once for a shape the camera does
 * not move for. A key or a press that comes before it calls it off: the person has gone on.
 */
function whenTheCameraRests(rests: () => void): void {
  let frame = 0
  const asks = (): void => {
    if (cameraHasArrived()) rests()
    else frame = requestAnimationFrame(asks)
  }
  asks()
  atTheNextKeyOrPress(() => cancelAnimationFrame(frame))
}

/**
 * What keeps a hand from a shape in the view the going ENDS in. A layer the zoom has faded is solid again
 * wherever the camera is sent (the stage's own rule: a camera that is sent starts the fade clean, `cleanStart`
 * of ../../scene/stage/rig/dive.ts), so a going that moves the camera ends with the shape in hand; one whose
 * frame the view already holds moves nothing, and the layer stays faded. No move of the camera lifts a lock
 * or a dim.
 */
function keptAtTheEnd(now: Obstacle | null, going: Going | null): Obstacle | null {
  return now === 'faded' && going !== null && going.asks !== 'held' ? null : now
}

/**
 * Goes to a shape of the open diagram. IN HAND: selected alone (the keyboard's hold would ADD it, so it ends, as
 * at a click), its layer in hand. ON THE STAGE BUT OUT OF HAND (a locked, a dimmed or a faded layer), AND EVERY
 * SHAPE WHILE PRESENTING: brought into view and ringed, nothing selected. OUT OF HAND WHAT WAS SELECTED IS LET
 * GO: the frame may leave it out of the window, where Delete or an arrow would act on a shape nobody sees, and
 * the side panel would speak of it beside the ring. While presenting the selection stays as it was: no key
 * changes the drawing there, and it is found again when the presenting ends. EITHER WAY THE CAMERA FRAMES THE
 * SHAPE WITH ITS SURROUNDINGS, in both interfaces, flat and in 3D (`surroundingsOf`: reckoned once, before
 * anything is selected, and sent as one move of the rig's own fit after whatever the selection asked of the
 * camera, which it takes over). So a going ends with the shape in the window at every zoom. IN HAND AND OUT OF
 * HAND ARE OF THE VIEW THE GOING ENDS IN (`keptAtTheEnd`): the shape is selected, and nothing is said of a
 * fade, where the going's own move brings its layer back. NOT ON THE STAGE: nothing (its row says why).
 *
 * WHAT FOLLOWS A SHAPE THAT WAS NOT SELECTED WAITS FOR THE CAMERA'S REST (`whenTheCameraRests`). Out of hand
 * the app says why, once, and only of a shape that is then shown in the window (`shownInTheWindow`): "it is
 * shown" is said where it is true. IN FRONT OF A ROOM THE SHAPE GONE TO SAYS WHAT IT IS, in AI factory: its
 * card opens, at the audience's size (../whatIs/OpenCard.tsx), as after a press on a neighbour in the small map
 * (../neighbours/hop.ts): the back of a room does not see the hover's ring. The card stands WHERE THE SHAPE
 * RESTS: an open card is placed once, at its shape as the page has it then. Once open it goes as every open
 * card does in front of a room, with the next key or a press beside it. Basic has no card: there the ring is
 * all.
 *
 * WITH A SENTENCE OF THE CALLER'S (`said`: what the walk of the flags says of a decision that the shape is
 * about) THE GOING SAYS IT ITSELF, ONCE AND AS IT STARTS: alone where the shape is selected or is not on the
 * stage, and in ONE message with why where the shape was not selected (`notSelected`), after which nothing more
 * is said at the camera's rest. As it starts: what waits for the rest goes with the next key, and the sentence
 * of a person who walks on at once would go with it. The caller gives the sentence in two lengths, and the
 * going asks the short one where why follows it: one message holds both in the line of the simple interface.
 */
export function goToItem(id: ID, said?: (short: boolean) => string): void {
  const say = (why: Barred | null = null): void => {
    if (said) toast(why ? notSelected(said(true), why) : said(false))
  }
  const doc = currentDoc()
  const node = doc.nodes[id]
  if (!node) return say()
  const now = keptFromHand(doc)(node)
  if (offStage(now) && !leftOutByThePhase(now, id)) return say()
  const going = surroundingsOf(id)
  const kept = keptAtTheEnd(now, going)
  // What the phase in hand leaves out is gone to as a shape in hand: selected, so that the phases' hold moves the phase to where it comes in.
  const inHand = kept === null || leftOutByThePhase(kept, id)
  if (inHand && !useUI.getState().presenting) {
    releaseSelection()
    selectFromKeyboard([id])
    going?.send()
    return say()
  }
  const { presenting, appMode, clearSelection } = useUI.getState()
  if (!presenting) clearSelection()
  going?.send()
  ringForTheRoom(id)
  const why = whyOutOfHand(doc, id, kept)
  say(why)
  whenTheCameraRests(() => {
    if (presenting && appMode === 'factory') openCard({ node: id }, 'keys')
    if (!said && why && shownInTheWindow(id)) toast(broughtIntoView(why))
  })
}

/** Goes to a found item: one of the open diagram as `goToItem` goes, one of another drawing of the document into its drawing (./goElsewhere.ts). */
function goToFound({ id, where }: Item): void {
  if (where) goElsewhere(id, where)
  else goToItem(id)
}

/**
 * What Enter or a click on a row of the drawing does, from the list of commands: the list closes first, as for
 * a command, then the row is gone to: within the key press, or a timer's turn after a click (by then the kit
 * has let go of what the pointer focused and the stage has ended its press). The last row under the items
 * opens the dialog of every item found, with what was typed. It is no command: nothing is noted as used.
 */
export function goFromList(row: DrawingRow, chosenBy: 'key' | 'click'): void {
  if (isItemRow(row) && row.found.away) return
  flushSync(() => useUI.getState().openDialog(null))
  const go = (): void => (isItemRow(row) ? goToFound(row.found.item) : void runWithName(BY_NAME, row.typed))
  if (chosenBy === 'key') go()
  else window.setTimeout(go, 0)
}

/**
 * While a row of the drawing is in hand in the list of commands its shape wears the hover's ring on the stage,
 * as in the dialog: two rows that say the same words are told apart there. The camera does not move before
 * Enter. The ring goes when a command is in hand and when the list closes. A shape of another drawing is not
 * on the stage to wear one.
 */
export function useRingOf(row: ListRow | undefined): void {
  const marked = row?.type === 'drawing' && isItemRow(row) && !row.found.away && !row.found.item.where ? row.found.item.id : null
  useEffect(() => {
    if (marked === null) return undefined
    hover(marked)
    return () => {
      if (useUI.getState().hoveredNodeId === marked) hover(null)
    }
  }, [marked])
}
