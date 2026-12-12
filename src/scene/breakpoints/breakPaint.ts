import { beginPaint } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { HAIRLINE, markSize, RIM } from './breakRules'

/**
 * The picture of a breakpoint's mark: a red eight-sided stop sign with two white upright bars (the sign of
 * "pause"), on a thin stem. A form no sign, tile, chip or mark of the app has: the signs of a wait are round,
 * the warning is a triangle, a tile and the chip are rounded squares. The mark of the breakpoint a run stands
 * at is the same sign, larger, with a white rim.
 *
 * ONE picture is painted for every mark of a drawing and one for the stop: the marks are stamps of it.
 */

export const RED = '#e5342b'
/** The edge of the sign, so that it stands off a red shape and a pale canvas alike. */
export const EDGE = '#8f1410'
const WHITE = '#ffffff'
const STEM = 2

/** The eight corners of a sign `across` wide round a middle, a flat side on top. */
function octagon(context: CanvasRenderingContext2D, x: number, y: number, across: number): void {
  // The corners lie on the circle round the sign; its flat sides are `across` apart.
  const radius = across / 2 / Math.cos(Math.PI / 8)
  context.beginPath()
  for (let corner = 0; corner < 8; corner++) {
    const angle = Math.PI / 8 + (corner * Math.PI) / 4
    const px = x + radius * Math.cos(angle)
    const py = y + radius * Math.sin(angle)
    if (corner === 0) context.moveTo(px, py)
    else context.lineTo(px, py)
  }
  context.closePath()
}

/** Shows a painted mark `grown` times as large about its foot, which is the middle of the plate's lower edge: the beat of a stop. */
export function showGrown(plate: Plate, stopped: boolean, grown: number): void {
  const { width, height } = markSize(stopped)
  plate.uniforms.size.value.set(width * grown, height * grown)
}

/**
 * Paints the mark on a plate, once for a look and a resolution: the plate's foot (the middle of its lower
 * edge) is the corner of the shape, and the middle of the sign stands `MARK_RISE` above it.
 */
export function paintBreakMark(plate: Plate, look: { stopped: boolean; resolution: number }): void {
  const key = `${look.stopped}|${look.resolution}`
  if (plate.painted === key) return
  const { width, height, across, margin } = markSize(look.stopped)
  const context = beginPaint(plate, width, height, look.resolution)
  plate.uniforms.align.value.set(0.5, 0)
  plate.painted = key
  if (!context) return
  const x = width / 2
  const y = margin + across / 2
  context.fillStyle = EDGE
  context.fillRect(x - STEM / 2, y, STEM, height - y)
  if (look.stopped) {
    octagon(context, x, y, across + 2 * (RIM + HAIRLINE))
    context.fillStyle = EDGE
    context.fill()
    octagon(context, x, y, across + 2 * RIM)
    context.fillStyle = WHITE
    context.fill()
  } else {
    octagon(context, x, y, across + 2 * HAIRLINE)
    context.fillStyle = EDGE
    context.fill()
  }
  octagon(context, x, y, across)
  context.fillStyle = RED
  context.fill()
  // Two upright bars: "pause".
  const bar = { wide: across * 0.15, high: across * 0.46, apart: across * 0.11 }
  context.fillStyle = WHITE
  context.fillRect(x - bar.apart - bar.wide, y - bar.high / 2, bar.wide, bar.high)
  context.fillRect(x + bar.apart, y - bar.high / 2, bar.wide, bar.high)
}
