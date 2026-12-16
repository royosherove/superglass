import { useMemo } from 'react'
import { inkFor, mix } from '../../model/colors'
import type { CardStay } from '../whatIs/staysFor'
import type { CardAppears } from './cardAppearsChoices'
import { CARD, CARD_SKETCH, cardPlayMs, cardSketch, cardStill } from './cardSketch'
import type { CardSketch } from './cardSketch'
import { usePlay } from './picturePlay'
import type { Play } from './picturePlay'
import { paintFaces, paintPointer, SCALE } from './sketchPaint'
import { SKETCH_CANVAS } from './zoneWallSketch'

const INK = inkFor(SKETCH_CANVAS)
/** The plate of the card and the grey lines that stand for its words: how far in they begin, how long each is and how far apart they lie. */
const PLATE = mix(SKETCH_CANVAS, INK, 0.14)
const WORDS = { colour: mix(SKETCH_CANVAS, INK, 0.6), in: 5, top: 6, apart: 5, long: [26, 34, 18] } as const

function paint(context: CanvasRenderingContext2D, { faces, pointer, card }: CardSketch): void {
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  context.clearRect(0, 0, CARD_SKETCH.width, CARD_SKETCH.height)
  paintFaces(context, faces)
  if (card) {
    const [left, top] = card
    context.fillStyle = PLATE
    context.strokeStyle = INK
    context.lineWidth = 1
    context.beginPath()
    context.roundRect(left, top, CARD.width, CARD.height, 3)
    context.fill()
    context.stroke()
    context.fillStyle = WORDS.colour
    WORDS.long.forEach((long, line) => context.fillRect(left + WORDS.in, top + WORDS.top + line * WORDS.apart - 1, long, 2))
  }
  paintPointer(context, pointer)
}

export interface CardPictureProps {
  /** How long the card stays and where it appears, as chosen now. */
  stay: CardStay
  appears: CardAppears
  /** Whether the pointer is on a row of the part: the picture then plays again and again. */
  pointed: boolean
  /** How often a person has come to a row: each coming plays. */
  comings: number
}

/**
 * A small drawing with a pointer and the card of the shape that it rests on: the card stands where a person
 * chose that it appears, and stays for the time that they chose once the pointer has left the shape, by the
 * clock. It plays as the pictures of Settings do (./picturePlay.ts) and stands still with the pointer just off
 * the shape and the card at its place. It says nothing to a screen reader: the two rows name the choices.
 */
export function CardPicture({ stay, appears, pointed, comings }: CardPictureProps) {
  const play = useMemo<Play>(() => ({ ms: cardPlayMs(stay), still: cardStill(stay), paints: (context) => (moment) => paint(context, cardSketch(appears, stay, moment)) }), [stay, appears])
  const canvas = usePlay(`${stay} ${appears} ${comings}`, pointed, play)
  return (
    <canvas ref={canvas} className="settings__card-sketch" width={CARD_SKETCH.width * SCALE} height={CARD_SKETCH.height * SCALE} style={{ width: CARD_SKETCH.width, height: CARD_SKETCH.height, background: SKETCH_CANVAS }} data-stays={stay} data-appears={appears} aria-hidden="true" />
  )
}
