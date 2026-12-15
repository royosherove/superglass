import { dragOfShapes } from '../geometry/routing'
import { bridge, invalidate } from './bridge'

/**
 * After a drag of many shapes the router leaves the routes that moved to be worked out a part at a time
 * (`dragOfShapes.part`). This is the one place that asks for the frames: one part before each frame, so that
 * between two parts the page serves the pointer and the keys. Until its part a line stands where the last step
 * of the drag left it.
 */
let asked = false

function part(): void {
  asked = false
  // With the stage taken down there is nothing to draw the routes for.
  if (!bridge.root) return dragOfShapes.forget()
  if (dragOfShapes.part() > 0) beforeNextFrame()
  invalidate()
}

function beforeNextFrame(): void {
  if (asked) return
  asked = true
  requestAnimationFrame(part)
}

/** Says to the router that the drag of shapes is over; where it left routes to the parts, they are worked out from here. */
export function endInParts(): void {
  if (dragOfShapes.end() > 0) beforeNextFrame()
}
