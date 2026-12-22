import { addAfterEffect } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ID } from '../../../model/types'
import { stageIsAReaders } from '../../../scene/readersStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { HOVER_DELAY } from '../../../ui/kit/Tooltip'
import { hearTheFrame } from '../frameHearing'
import { PLATE } from '../plateLook'
import { CARD_WIDTH, cornerFor, FROM_EDGE, roomForACard, UNDER_THE_BAR } from './cardPlace'
import type { CardPlace, Size } from './cardPlace'
import { cardSays } from './cardSays'
import { shapeInFrame } from './shapeInFrame'

/**
 * The card of a shape of an embedded diagram: what the shape is, for a reader whose pointer rests on it. It
 * says what `cardSays` answers (./cardSays.ts) as text and nothing else: the name, the kind and its sentence,
 * the state, and a row for the diagram inside the shape. It stands in a corner of the frame (./cardPlace.ts).
 *
 * It comes for the shape that the stage lights under the pointer, once the pointer has rested there for as
 * long as a tooltip of the app waits. It goes when the pointer leaves the shape or the frame, at a press, at a
 * key and at a touch, and stays away until a mouse or a pen moves again with no button held: a finger brings no
 * card. At a turn of the wheel and at any move of the view it goes and the rest begins anew, as on the canvas.
 * It comes and goes at once, with no move. Nothing of it takes a pointer or the keyboard; a screen reader is
 * told what it says, without haste.
 */

/** The whole frame, over the stage: no press meets it or what stands in it. What comes to stand in it is told to a screen reader when it has nothing else to say. */
const OVER_THE_STAGE: CSSProperties = { position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }

const CARD: CSSProperties = {
  ...PLATE,
  position: 'absolute',
  boxSizing: 'border-box',
  width: `${CARD_WIDTH}px`,
  maxHeight: `calc(100% - ${UNDER_THE_BAR + FROM_EDGE}px)`,
  overflow: 'hidden',
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  lineHeight: 1.35,
  overflowWrap: 'anywhere',
}
/** Laid out to be measured, and not drawn until its corner is known. */
const NOT_PLACED: CSSProperties = { top: 0, left: 0, visibility: 'hidden' }
const NAME: CSSProperties = { fontSize: '15px', fontWeight: 600 }
const KIND: CSSProperties = { color: 'GrayText' }
const INSIDE: CSSProperties = { paddingTop: '4px', borderTop: '1px solid GrayText' }

/** What stands before the name of the diagram inside a shape. */
export const HOLDS = 'Diagram inside'

const frameNow = (): Size => ({ width: window.innerWidth, height: window.innerHeight })
/** A box of the frame as one word: two are the same where the shape has not moved. */
const placeWord = (shape: ID): string => JSON.stringify(shapeInFrame(shape))

function CardOf({ shape }: { shape: ID }) {
  const doc = useDoc((s) => s.doc)
  const says = useMemo(() => cardSays(doc, shape), [doc, shape])
  const card = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<CardPlace | null>(null)
  useLayoutEffect(() => {
    const box = shapeInFrame(shape)
    const laid = card.current
    setPlace(box && laid ? cornerFor(frameNow(), box, { width: laid.offsetWidth, height: laid.offsetHeight }) : null)
  }, [shape, says])
  if (!says) return null
  return (
    <div ref={card} data-card="shape" style={{ ...CARD, ...(place ?? NOT_PLACED) }}>
      <span style={NAME}>{says.name}</span>
      {says.kind && <span style={KIND}>{says.kind}</span>}
      {says.sentence && <span>{says.sentence}</span>}
      {says.state && <span>{says.state}</span>}
      {says.inside && (
        <span style={INSIDE}>
          {HOLDS}: {says.inside.name} · {says.inside.shapes}
        </span>
      )}
    </div>
  )
}

export function ShapeCard() {
  const pointed = useUI((ui) => ui.hoveredNodeId)
  /** No mouse and no pen points: none has moved yet, or one left, pressed or typed since, or a finger came. */
  const [away, setAway] = useState(true)
  /** The turns of the wheel and the moves of the view so far: at each the rest begins anew. */
  const [moves, setMoves] = useState(0)
  const [rested, setRested] = useState<ID | null>(null)
  useLayoutEffect(() => {
    const goes = (): void => setAway(true)
    const moved = (): void => setMoves((count) => count + 1)
    const over = (pointer: PointerEvent): void => {
      if (pointer.buttons === 0) setAway(false)
    }
    return hearTheFrame(window, { over, away: goes, touch: goes, press: goes, key: goes, wheel: moved })
  }, [])
  useEffect(() => {
    if (pointed === null || away) return
    const rest = window.setTimeout(() => setRested(pointed), HOVER_DELAY)
    return () => {
      window.clearTimeout(rest)
      setRested(null)
    }
  }, [pointed, away, moves])
  useEffect(() => {
    if (rested === null) return
    const stoodAt = placeWord(rested)
    return addAfterEffect(() => {
      if (placeWord(rested) !== stoodAt) setMoves((count) => count + 1)
    })
  }, [rested])
  if (!stageIsAReaders()) return null
  return (
    <div aria-live="polite" style={OVER_THE_STAGE}>
      {rested !== null && roomForACard(frameNow()) && <CardOf key={rested} shape={rested} />}
    </div>
  )
}
