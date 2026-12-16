import { useMemo, useState } from 'react'
import type { Marker } from '../../hereMarker/choice'
import { SIZE_PX } from '../../hereMarker/outline'
import { pictureOf } from '../../hereMarker/picture'
import { inkFor, mix, selectionColor } from '../../model/colors'
import type { Color } from '../../model/types'
import { MARKER_SKETCH, markerBox, markerPlayMs, markerSketch, markerStill, SHAPES } from './markerSketch'
import { usePlay } from './picturePlay'
import type { Play } from './picturePlay'
import { paintPointer, SCALE } from './sketchPaint'

/** A shape of the picture: how round its corners are, and how much of the ink of its canvas its plate and its edge take. */
const SHAPE = { round: 5, plate: 0.12, edge: 0.45, selected: 2 } as const

/** The two shapes, the selected one with the outline of the selection, in colours made from the canvas that they stand on. */
function paintShapes(context: CanvasRenderingContext2D, canvas: Color, selected: number | null): void {
  const ink = inkFor(canvas)
  SHAPES.forEach((shape, which) => {
    context.fillStyle = mix(canvas, ink, SHAPE.plate)
    context.strokeStyle = which === selected ? selectionColor(canvas) : mix(canvas, ink, SHAPE.edge)
    context.lineWidth = which === selected ? SHAPE.selected : 1
    context.beginPath()
    context.roundRect(shape.x, shape.y, shape.width, shape.height, SHAPE.round)
    context.fill()
    context.stroke()
  })
}

/** The marker as the stage paints it (src/hereMarker/picture.ts), layer over layer, its top left corner at a place of the picture. */
function paintMarker(context: CanvasRenderingContext2D, look: Marker, canvas: Color, left: number, top: number): void {
  context.lineJoin = 'round'
  for (const layer of pictureOf(look, SIZE_PX[look.size], canvas, 'down')) {
    context.beginPath()
    for (const line of layer.lines) {
      line.forEach(({ x, y }, k) => (k ? context.lineTo(left + x, top + y) : context.moveTo(left + x, top + y)))
      context.closePath()
    }
    if (layer.fill) {
      context.fillStyle = layer.fill
      context.fill('evenodd')
    }
    if (layer.stroke) {
      context.strokeStyle = layer.stroke.colour
      context.lineWidth = layer.stroke.width
      context.stroke()
    }
  }
}

function paint(context: CanvasRenderingContext2D, look: Marker, canvas: Color, moment: number): void {
  const { selected, pointer, marker } = markerSketch(look, moment)
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  context.clearRect(0, 0, MARKER_SKETCH.width, MARKER_SKETCH.height)
  paintShapes(context, canvas, selected)
  if (marker) {
    const { x, y } = markerBox(look.size, marker.over, marker.lift)
    paintMarker(context, look, canvas, x, y)
  }
  paintPointer(context, pointer)
}

export interface MarkerPlayPictureProps {
  /** The marker as chosen now. */
  marker: Marker
  /** The canvas colour of the drawing in hand: the picture stands on it, as the marker will. */
  canvas: Color
  /** Whether the pointer is on a row of the part: the picture then plays again and again. */
  pointed: boolean
  /** How often a person has come to a row: each coming plays. */
  comings: number
}

/**
 * Two plain shapes and a pointer that selects one of them, with the marker as it is set: in its form, its colour
 * and its size on the screen, it comes to a selected shape when the row "Appears" says and hops as the row
 * "Pulses" says. It plays as the pictures of Settings do (./picturePlay.ts), one play for all five rows, and
 * stands still with the marker standing over the selected shape. While the marker is not shown it shows the
 * selected shape alone and plays nothing. It says nothing to a screen reader: the rows name the choices.
 */
export function MarkerPlayPicture({ marker, canvas, pointed, comings }: MarkerPlayPictureProps) {
  const off = marker.shown === 'never'
  /** The comings that play: a coming to a greyed row, while the marker is not shown, is not counted. */
  const [counted, setCounted] = useState({ comings, plays: 0 })
  if (counted.comings !== comings) setCounted({ comings, plays: counted.plays + (off ? 0 : 1) })
  const play = useMemo<Play>(() => ({ ms: markerPlayMs(marker.appears), still: markerStill(marker.appears), paints: (context) => (moment) => paint(context, marker, canvas, moment) }), [marker, canvas])
  // The word names the five rows and not the switch: a turn of the switch shows the still moment anew and plays nothing.
  const picture = usePlay(`${marker.shape} ${marker.colour} ${marker.pulses} ${marker.size} ${marker.appears} ${counted.plays}`, pointed && !off, play)
  return (
    <canvas
      ref={picture}
      className="settings__marker-sketch"
      width={MARKER_SKETCH.width * SCALE}
      height={MARKER_SKETCH.height * SCALE}
      style={{ width: MARKER_SKETCH.width, height: MARKER_SKETCH.height, background: canvas }}
      data-pulses={marker.pulses}
      data-appears={marker.appears}
      data-shown={marker.shown}
      aria-hidden="true"
    />
  )
}
