import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../scene/stage/sheets/pulse'
import { SKETCH, SKETCH_CANVAS, wallSketch } from './zoneWallSketch'
import type { Face } from './zoneWallSketch'

/** The picture is painted this many pixels a pixel of the page: clear on a screen a room looks at. */
const SCALE = 2
/** Where the picture stands when it does not turn: the zone seen a little from its left. */
const STILL_TURN = -0.45
/** How fast the picture turns by itself, in radians a second: once round in about fifty seconds. */
const TURN_A_SECOND = 0.125

function paint(context: CanvasRenderingContext2D, faces: readonly Face[]): void {
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  context.clearRect(0, 0, SKETCH.width, SKETCH.height)
  for (const { corners, colour, strength } of faces) {
    context.globalAlpha = strength
    context.fillStyle = colour
    context.beginPath()
    corners.forEach(([x, y], k) => (k ? context.lineTo(x, y) : context.moveTo(x, y)))
    context.closePath()
    context.fill()
  }
  context.globalAlpha = 1
}

/**
 * A walled zone with two shapes, drawn with the walls a person has chosen (`walls`, as the geometry is told it):
 * the dialog covers the middle of the stage, so the part shows what a size does. It turns slowly by itself so
 * that the walls are seen from every side; where the system asks for less motion it stands still. It says
 * nothing to a screen reader: the rows' choices name the walls.
 */
export function ZoneWallPicture({ walls }: { walls: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  /** How far round the picture has turned: kept across a change of the walls, so a change does not jump it back. */
  const turn = useRef(STILL_TURN)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    let frame = 0
    let last = performance.now()
    let painted: number | null = null
    const draw = (now: number): void => {
      if (!prefersReducedMotion()) turn.current += ((now - last) / 1000) * TURN_A_SECOND
      last = now
      if (turn.current !== painted) paint(context, wallSketch(walls, turn.current))
      painted = turn.current
      frame = requestAnimationFrame(draw)
    }
    draw(last)
    return () => cancelAnimationFrame(frame)
  }, [walls])
  return (
    <canvas ref={canvas} className="settings__walls" width={SKETCH.width * SCALE} height={SKETCH.height * SCALE} style={{ width: SKETCH.width, height: SKETCH.height, background: SKETCH_CANVAS }} data-walls={walls} aria-hidden="true" />
  )
}
