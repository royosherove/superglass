import { revealNodes, selectFromKeyboard } from '../../commands/context'
import type { ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { restBeside } from '../../scene/stage/marked'
import { drawnAtRest } from '../../scene/stage/Rig'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../connectTo/reach'
import type { Obstacle } from '../connectTo/words'
import { shapeOnScreen, stageOnScreen } from '../whatIs/onStage'
import { openCard, useOpenCard } from '../whatIs/open'
import type { Corner } from '../whatIs/place'
import type { WhatIsAt } from '../whatIs/when'
import { offStage } from './map'
import { showShape } from './shows'
import { staysAt, wholeOn } from './stays'
import { arrivedBy, takeOwed, trailNow, wayBack } from './trail'

/**
 * What a press on a neighbour's tile does (a person travels round the graph by resting on a shape and
 * choosing one that is connected to it): TRAVELLING IS PRESS AFTER PRESS.
 * The neighbour is taken in hand and its card comes AT ONCE where the last card stood (./stays.ts), so that the
 * hand seldom leaves the card: five hops are five presses, and by keys five times Enter. The drawing never
 * steps back for a hop. There is a way back along the hops (./trail.ts).
 */

/** The press a hop begins with. */
export interface Pressed {
  /** The hand that pressed: it says where the keyboard starts in the card that opens. */
  by: WhatIsAt['by']
  /** Where the card the press was made in stands: its top left corner on the page; null where the page has none to say. */
  corner: Corner | null
}

/** What keeps a shape of the open diagram from the hand now: null for one within reach; undefined for one that is gone. */
function keptNow(id: ID): Obstacle | null | undefined {
  const { doc } = useDoc.getState()
  const node = doc.nodes[id]
  return node && keptFromHand(doc)(node)
}

/** True for a shape that is whole on the stage as the page stands, and where there is no stage to measure. */
function wholeOnStage(id: ID): boolean {
  const stage = stageOnScreen()
  if (!stage) return true
  const shape = shapeOnScreen(id)
  return shape !== null && wholeOn(shape, stage)
}

/**
 * Goes to a shape of the open diagram, in this order. (i) NOT ON THE STAGE: the door shows what one step shows
 * (./shows.ts), or says why not, and then nothing else happens; in front of a room no press changes the
 * drawing. (ii) It is taken in hand by THE ONE DOOR Tab and "Select a shape by its name…" have (selected alone,
 * its layer in hand, the camera's least move); what cannot be worked on (a locked, a dimmed or a faded layer)
 * and everything in front of a room is brought into view and NOT selected. (iii) Its card comes at once, where
 * the card that was pressed stood, and the way back is `left`. (iv) is `cardStands`, (v) `shapeRests`.
 */
function goTo(id: ID, { by, corner }: Pressed, left: readonly ID[]): void {
  const building = !useUI.getState().presenting
  const kept = keptNow(id)
  if (kept === undefined) return
  if (offStage(kept) && !(building && showShape(id))) return
  const whole = wholeOnStage(id)
  if (building && keptNow(id) === null) selectFromKeyboard([id])
  else revealNodes([id])
  openCard({ node: id }, by, corner ?? undefined)
  arrivedBy(left, whole ? null : id)
}

/**
 * A press on an end of a connector, in the connector's card: goes to the shape `to` as a press on a neighbour's
 * tile does, and THE WAY BACK BEGINS ANEW: it holds shapes (./trail.ts), so none leads back to the connector.
 */
export function goToEnd(to: ID, pressed: Pressed): void {
  goTo(to, pressed, [])
}

/** A press on the tile of the neighbour `to`, in the card of the shape `from`, which joins the way back. */
export function hop(from: ID, to: ID, pressed: Pressed): void {
  goTo(to, pressed, [...trailNow(), from])
}

/**
 * Where "Back" leads from `left`, the shapes left on the way to the open card, as the drawing and the interface
 * stand now: a shape that is gone or not on the stage is passed over. Null where it leads nowhere.
 */
export function backFrom(left: readonly ID[]): { to: ID; left: readonly ID[] } | null {
  return wayBack(left, (id) => {
    const kept = keptNow(id)
    return kept !== undefined && !offStage(kept)
  })
}

/** "Back": goes to the shape that was left last, as a press on its tile would, and takes it off the way back. */
export function hopBack(pressed: Pressed): void {
  const back = backFrom(trailNow())
  if (back) goTo(back.to, pressed, back.left)
}

/**
 * (iv) The card of arrival STANDS, at its size and its place: where the shape gone to was not whole on the
 * stage as the press was made (a view a person placed), the camera's least move brings it to rest beside that
 * `card`, once a hop. The card pressed would be the wrong measure: the card of arrival is higher.
 */
export function cardStands(card: Element): void {
  const owed = takeOwed()
  if (owed !== null) restBeside(owed, card)
}

/** True while no move of the camera is under way: the rig says where a move will leave the drawing, and says nothing at rest. */
export const cameraRests = (): boolean => drawnAtRest() === null

/**
 * (v) THE CAMERA RESTS: `card`, the card of arrival, is asked where it stands on the page, by the rule it was
 * placed by at the press (`staysAt` of ./stays.ts). Where it now lies on the shape gone to, it gives way to it:
 * it stands AT the shape, and the hand follows once. In a view a person placed the camera keeps no room beside
 * a card in the middle of the stage, and a slide of the rig's own can bring a shape under a card that stood
 * clear of it. Where it is no longer whole on the stage (the stage has another size: `onStageResized`), it is
 * moved back onto it by what it lacks. A card that stands whole and clear of its shape is left where it is,
 * and one that stands at its shape has nowhere else to go.
 */
export function shapeRests(card: Element): void {
  const { item, corner } = useOpenCard.getState()
  const stage = stageOnScreen()
  if (!item || !('node' in item) || corner === null || !stage) return
  const stands = card.getBoundingClientRect()
  const stays = staysAt(stands, stands, stage, shapeOnScreen(item.node))
  if (stays === null || !wholeOn(stands, stage)) useOpenCard.setState({ corner: stays })
}

/**
 * Tells `resized` whenever THE STAGE HAS ANOTHER SIZE (the window's; a panel that came or went), and once as
 * the watch begins. Answers how to end the watch. Nothing is watched on a page with no stage (a test's).
 */
export function onStageResized(resized: () => void): () => void {
  const stage = bridge.root?.gl.domElement
  if (!stage || typeof ResizeObserver === 'undefined') return () => {}
  const watch = new ResizeObserver(resized)
  watch.observe(stage)
  return () => watch.disconnect()
}
