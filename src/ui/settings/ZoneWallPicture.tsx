import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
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
 * Whether a picture is in sight, as the browser says it: not while its part's rows are closed or another tab of
 * Settings shows, nor while it is scrolled out of the tab's rows. Where the browser cannot say, it counts as seen.
 */
function useInSight(picture: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (!picture.current || typeof IntersectionObserver === 'undefined') return
    const sight = new IntersectionObserver((told) => setSeen(told[told.length - 1].isIntersecting))
    sight.observe(picture.current)
    return () => sight.disconnect()
  }, [picture])
  return seen
}

/**
 * A walled zone with two shapes, drawn with the walls a person has chosen (`walls`, as the geometry is told it):
 * the dialog covers the middle of the stage, so the part shows what a size does. It turns slowly by itself so
 * that the walls are seen from every side; where the system asks for less motion it stands still. While nobody
 * sees it, it rests: nothing is painted, and it is painted with the walls in use when it comes into sight. It
 * says nothing to a screen reader: the rows' choices name the walls.
 */
export function ZoneWallPicture({ walls }: { walls: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  /** How far round the picture has turned: kept across a change of the walls and a rest, so neither jumps it back. */
  const turn = useRef(STILL_TURN)
  const seen = useInSight(canvas)
  useEffect(() => {
    const context = seen ? canvas.current?.getContext('2d') : null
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
  }, [walls, seen])
  return (
    <canvas ref={canvas} className="settings__walls" width={SKETCH.width * SCALE} height={SKETCH.height * SCALE} style={{ width: SKETCH.width, height: SKETCH.height, background: SKETCH_CANVAS }} data-walls={walls} aria-hidden="true" />
  )
}
