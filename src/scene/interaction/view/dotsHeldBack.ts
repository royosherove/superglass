import { useEffect, useState, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import type { ID } from '../../../model/types'
import { DRAG_A_DOT, ZOOM_FOR_DOTS } from '../../../pointer/words'
import { useUI } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../../ui/kit/Tooltip'
import { DOT_SIDES } from '../dots'
import type { DotSide } from '../dots'
import { useVisuals } from '../visuals'
import { dotsAreLearned, onDotsLearned } from './dotsLearned'

/**
 * Which connection dots are held back at rest, as each dot said when it was last placed, and what the shape's
 * card and the stage's status line say of the dots (the card first, where a person
 * looks; the bar once the pointer has rested, for the shape that has no card up).
 *
 * A dot is held back where it would be drawn on the middle of a connector's text (dotText.ts) or on the face of
 * another shape (`dotOnAnotherShape` of dotTake.ts). Both rules give the dot back to a nearer view, and a
 * person who sees one dot, or none, round a shape has no other way to learn it. The dot's drawing decides it in
 * every frame and says here what it decided (ConnectionDots.tsx): nothing here reckons a second time which dots
 * are offered. A store of its own, because `useVisuals` is written by the controller alone.
 *
 * A dot whose middle lies on the plate that a name is read on is not drawn either, and a nearer view brings it too.
 * A shape says so only where it offers no dot at all: names stand at the side of many shapes, and beside a dot that is
 * offered the word would be on the stage at every rest.
 *
 * Where none is held back the same line says how a connector is pulled out of a dot (otherwise
 * the dots come round a shape the moment the pointer is on it, and nothing said so), of a shape that is not
 * selected and until the person has learned it (dotsLearned.ts).
 */

const dotOf = (nodeId: ID, side: DotSide): string => `${nodeId} ${side}`

/** Whether a dot is not offered: held back by one of the two rules, or under the name that is read there. */
type Held = boolean | 'under a name'

const useHeldBack = create<{ dots: ReadonlyMap<string, Held> }>()(() => ({ dots: new Map() }))

/** A dot says whether it is held back: each time it is placed, and that it is not when it leaves the stage. */
export function sayHeldBack(nodeId: ID, side: DotSide, held: Held): void {
  const { dots } = useHeldBack.getState()
  const dot = dotOf(nodeId, side)
  if ((dots.get(dot) ?? false) === held) return
  const next = new Map(dots)
  if (held) next.set(dot, held)
  else next.delete(dot)
  useHeldBack.setState({ dots: next })
}

/**
 * What the dots of a shape said last: that zooming in brings the other sides, or the shape's dots where it
 * offers none. Null where every dot of it is offered, and where its dots are not on the stage.
 */
function saidOf(nodeId: ID): string | null {
  const { dots } = useHeldBack.getState()
  const held = DOT_SIDES.map((side) => dots.get(dotOf(nodeId, side)) ?? false)
  if (!held.includes(false)) return ZOOM_FOR_DOTS.all
  return held.includes(true) ? ZOOM_FOR_DOTS.some : null
}

/**
 * The shape whose dots are up for the pointer. None while a connector's end is carried: the dots that are up
 * then say where the end lands.
 */
function hostNow(): ID | null {
  const { dotHostId, carriedTo } = useVisuals.getState()
  return carriedTo === null ? dotHostId : null
}

/** True while the pointer is on the shape's face or on one of its dots: not on the way between them, where its dots still stand. */
function pointerOn(nodeId: ID): boolean {
  return useUI.getState().hoveredNodeId === nodeId || useVisuals.getState().hotDot?.nodeId === nodeId
}

/**
 * How a connector is pulled out of the shape's dots, for a shape that offers them all: said of one that is not
 * selected (the dots of a selected shape came with the press), until the person has learned it. Null otherwise.
 */
function pullFrom(nodeId: ID): string | null {
  return dotsAreLearned() || useUI.getState().selection.nodeIds.includes(nodeId) ? null : DRAG_A_DOT
}

/** What the dots of a shape say in its card: which are held back, else how a connector is pulled out of one. */
function wordsOf(nodeId: ID): string | null {
  return saidOf(nodeId) ?? pullFrom(nodeId)
}

/** The shape the pointer is on while its dots are up for the pointer; null where it is on no such shape. */
function pointedHost(): ID | null {
  const host = hostNow()
  return host !== null && pointerOn(host) ? host : null
}

/**
 * The sentence for the shape the pointer is on. Null where every dot of that shape is offered, where the
 * pointer is on no shape that shows dots, and while a connector's end is carried.
 */
export function zoomForDotsNow(): string | null {
  const host = pointedHost()
  return host === null ? null : saidOf(host)
}

/** What a bar says of the shape the pointer is on: `zoomForDotsNow`, and one that `teaches` what the shape's card says. */
function dotsWordsNow(teaches: boolean): string | null {
  if (!teaches) return zoomForDotsNow()
  const host = pointedHost()
  return host === null ? null : wordsOf(host)
}

function onDotsChanged(listener: () => void): () => void {
  const stops = [useVisuals.subscribe(listener), useHeldBack.subscribe(listener), useUI.subscribe(listener), onDotsLearned(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/**
 * The shape whose dots have been up for as long as its card waits (`HOVER_DELAY`: the card's rest and the
 * bar's are one number). A pointer that crosses a shape has not rested on it.
 */
function useRestedHost(): ID | null {
  const host = useSyncExternalStore(onDotsChanged, hostNow)
  const [rested, setRested] = useState<ID | null>(null)
  useEffect(() => {
    if (host === null) return
    const timer = window.setTimeout(() => setRested(host), HOVER_DELAY)
    return () => {
      window.clearTimeout(timer)
      setRested(null)
    }
  }, [host])
  return rested === host ? rested : null
}

/**
 * What the dots say in the status line, once the pointer has rested on the shape: the bar's sentence does not
 * change as the pointer crosses shapes, and it draws again only when the sentence differs. A bar that `teaches`
 * says how a connector is pulled out of a dot where none is held back; one that does not says only which are.
 */
export function useDotsWords(teaches: boolean): string | null {
  const rested = useRestedHost()
  const sentence = useSyncExternalStore(onDotsChanged, () => dotsWordsNow(teaches))
  return rested === null ? null : sentence
}

/**
 * What the dots say in the card of a shape, which has its own rest. While the shape's dots are up for the
 * pointer it is what they say; while they are not (the hand has gone into the card, and the dots have left the
 * stage) it is what they said last, so that the card does not change its height under the hand. Null for a
 * shape whose dots were never up while its card stood: a card that keys brought says nothing of dots.
 */
export function useDotsWordsOf(nodeId: ID): string | null {
  const now = useSyncExternalStore(onDotsChanged, () => (hostNow() === nodeId ? wordsOf(nodeId) : undefined))
  const [last, setLast] = useState<string | null>(null)
  if (now !== undefined && now !== last) setLast(now)
  return now === undefined ? last : now
}
