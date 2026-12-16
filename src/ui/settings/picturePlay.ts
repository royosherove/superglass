import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, RefObject } from 'react'
import { useInSight } from './inSight'
import { useLessMotionAsked } from './lessMotion'

/**
 * When a small picture of Settings plays, for every picture that plays what its rows change
 * (./GesturePicture.tsx, ./CardPicture.tsx): which row a person has in hand, and how the picture answers.
 */

/** The rest between two plays, as a part of a play. */
const REST = 0.2

/** What a picture plays. */
export interface Play {
  /** How long one play takes, in milliseconds. */
  ms: number
  /** The moment of a play, from 0 to 1, at which the picture stands when it does not play. */
  still: number
  /** Makes ready to paint on the picture, and answers how a moment of the play is painted. */
  paints: (context: CanvasRenderingContext2D, picture: HTMLCanvasElement) => (moment: number) => void
}

/**
 * Plays on a picture, only as an answer: again and again while the pointer is on a row of the picture
 * (`pointed`), once whenever what it shows changes (`shows`: the row, its choice and how often a person has come
 * to a row, as one word); never as it is first drawn. A play begins at its beginning; after the last one the
 * picture plays on to the still moment and stands there, asking the browser for no frame. Where the system asks
 * for less motion it shows the still moment and never moves. While nobody sees it, it rests: nothing is painted.
 * The picture says whether a play runs (`data-plays`). The answer is laid on the picture's canvas.
 */
export function usePlay(shows: string, pointed: boolean, { ms, still, paints }: Play): RefObject<HTMLCanvasElement | null> {
  const picture = useRef<HTMLCanvasElement>(null)
  const seen = useInSight(picture)
  const lessMotion = useLessMotionAsked()
  /** Read at the end of each play: whether another follows. */
  const again = useRef(pointed)
  useEffect(() => {
    again.current = pointed
  }, [pointed])
  /** What was shown last: a play is an answer to a change of it. */
  const shown = useRef(shows)
  useEffect(() => {
    const canvas = picture.current
    if (!canvas) return
    const answers = shown.current !== shows
    shown.current = shows
    canvas.dataset.plays = 'no'
    const context = seen ? canvas.getContext('2d') : null
    if (!context) return
    const paintAt = paints(context, canvas)
    if (!answers || lessMotion) return paintAt(still)

    let frame = 0
    let began: number | null = null
    /** Whether the last play is over and the picture is on its way to the still moment. */
    let ending = false
    const draw = (now: number): void => {
      began ??= now
      let moment = (now - began) / ms
      if (!ending && moment >= (again.current ? 1 + REST : 1)) {
        began = now
        moment = 0
        ending = !again.current
      }
      if (ending && moment >= still) {
        paintAt(still)
        canvas.dataset.plays = 'no'
        return
      }
      paintAt(Math.min(moment, 1))
      frame = requestAnimationFrame(draw)
    }
    canvas.dataset.plays = 'yes'
    paintAt(0)
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [shows, ms, still, paints, seen, lessMotion])
  return picture
}

/**
 * The row that a picture shows: `first` as its part is drawn, then the row that a person last pointed at or let
 * the key Tab go on (`rowOf` says which row something on the page lies in). The first focus of the dialog lets
 * no key go, so it is no coming. `hears` is laid on what holds the rows.
 */
export function useRowInHand<Row>(first: Row, rowOf: (on: EventTarget | null) => Row | undefined) {
  const [inHand, setInHand] = useState({ row: first, pointed: false, comings: 0 })
  /** A person comes to a row; a pointer that moves on within the row it is on is no new coming. */
  const comeTo = (row: Row | undefined, pointed: boolean): void => {
    if (row !== undefined) setInHand((was) => (pointed && was.pointed && was.row === row ? was : { row, pointed, comings: was.comings + 1 }))
  }
  const hears = {
    onPointerOver: (e: PointerEvent) => comeTo(rowOf(e.target), true),
    onPointerOut: (e: PointerEvent) => void (rowOf(e.target) !== rowOf(e.relatedTarget) && setInHand((was) => ({ ...was, pointed: false }))),
    onKeyUp: (e: KeyboardEvent) => void (e.key === 'Tab' && comeTo(rowOf(e.target), false)),
  }
  return { inHand, hears }
}
