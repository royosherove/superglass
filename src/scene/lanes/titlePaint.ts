import { beginPaint, plateFont } from '../factory/plate'
import type { Plate } from '../factory/plate'
import { SECOND_UNITS, TITLE_UNITS } from './laneRules'
import type { DrawnLane } from './laneRules'

/**
 * A lane's title painted on its plate: a slab of the stage's own darkness so that it reads over lines, a
 * square of the team's colour, the name, and under it the smaller line where the lane has one.
 */

const PAD = 12
const CHIP = 18
const GAP = 10
const NAME_SIZE = 30
const ALSO_SIZE = 17
/** Canvas pixels for one unit: a title is read sharp up to three times its own size. */
const RESOLUTION = 3

const INKS = {
  dark: { slab: 'rgba(10, 16, 28, 0.86)', name: '#ffffff', also: 'rgba(255, 255, 255, 0.78)' },
  light: { slab: 'rgba(255, 255, 255, 0.9)', name: '#0b1220', also: 'rgba(11, 18, 32, 0.74)' },
} as const

/** Paints the title, once for the same words on the same ground. Answers its height in the drawing's units. */
export function paintTitle(plate: Plate, lane: DrawnLane, onDark: boolean): number {
  const height = TITLE_UNITS + (lane.also === null ? 0 : SECOND_UNITS)
  const says = `${lane.title}\n${lane.also ?? ''}\n${lane.color}\n${onDark}`
  if (plate.painted === says) return height
  const probe = plate.canvas.getContext('2d')
  if (!probe) return height
  probe.font = plateFont(700, NAME_SIZE)
  const nameWide = probe.measureText(lane.title).width
  probe.font = plateFont(500, ALSO_SIZE)
  const alsoWide = lane.also === null ? 0 : probe.measureText(lane.also).width
  const width = PAD + CHIP + GAP + Math.max(nameWide, alsoWide) + PAD
  const context = beginPaint(plate, width, height, RESOLUTION)
  if (!context) return height
  const ink = onDark ? INKS.dark : INKS.light
  context.fillStyle = ink.slab
  context.beginPath()
  context.roundRect(0, 0, width, height, 8)
  context.fill()
  context.fillStyle = lane.color
  context.beginPath()
  context.roundRect(PAD, (TITLE_UNITS - CHIP) / 2, CHIP, CHIP, 4)
  context.fill()
  context.textBaseline = 'middle'
  context.fillStyle = ink.name
  context.font = plateFont(700, NAME_SIZE)
  context.fillText(lane.title, PAD + CHIP + GAP, TITLE_UNITS / 2 + 1)
  if (lane.also !== null) {
    context.fillStyle = ink.also
    context.font = plateFont(500, ALSO_SIZE)
    context.fillText(lane.also, PAD + CHIP + GAP, TITLE_UNITS + SECOND_UNITS / 2 - 3)
  }
  plate.painted = says
  return height
}
