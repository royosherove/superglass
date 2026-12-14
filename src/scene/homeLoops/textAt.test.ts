import { describe, expect, it } from 'vitest'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { drawingOf } from '../../geometry/testing/homeLoops'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, Vec3 } from '../../model/types'
import type { HitPlate } from '../edges/EdgeHit'
import type { PickPlate } from '../edges/hitTest'
import { EDGE_LABEL, estimateLabel } from '../edges/look'
import type { Ray3 } from '../interaction/pick'
import { homeLoopAt } from './homeLoopAt'
import { homeLoopLabelPlace, homeLoopTextSize } from './labelPlace'
import { loopForLabel } from './labelsDrawn'
import { createHomeLoopSheaves, loopsToDraw } from './sheaves'
import { homeLoopTextAt } from './textAt'
import type { HomeLoopTextDrawn } from './textAt'

/** The text of a loop under a press: the drawn text is a place of its trip, wherever it stands. */

const TRIPS: readonly HomeLoopTrip[] = ['out', 'back']
const WORDS = { out: 'asks', back: 'answers' } as const
const all = () => true

/** Two shapes so near each other that a text has no room on a half of their loop: it stands across the line. */
const shortEast = () => drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 190, z: 0 }], [['h', 'e']])
/** Two shapes with room for a text on each half of their loop. */
const longEast = () => drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 600, z: 0 }], [['h', 'e']])

/** The two texts of the loop `h>e` of a drawing as a view draws them: each plate where the place of a text puts it. */
function textsOf(doc: ArchDocument, arched: boolean): HomeLoopTextDrawn[] {
  const [drawn] = loopsToDraw(doc, layoutHomeLoops(doc), 12, arched)
  const asked = loopForLabel(drawn)
  return TRIPS.map((trip) => {
    const { width, height } = estimateLabel(WORDS[trip], homeLoopTextSize(doc.settings))
    const [halfWidth, halfHeight] = [width / 2 + EDGE_LABEL.padX, height / 2 + EDGE_LABEL.padY]
    return { id: 'h>e', trip, plate: { centre: homeLoopLabelPlace(asked, trip, { halfWidth, halfHeight }), halfWidth, halfHeight, flat: !arched } }
  })
}

function linesOf(doc: ArchDocument, arched: boolean) {
  const drawn = createHomeLoopSheaves()
  drawn.take(loopsToDraw(doc, layoutHomeLoops(doc), 12, arched))
  return drawn
}

/** A plate that lies flat is read from above with north up. */
const lyingFlat = (plate: HitPlate): PickPlate => ({ ...plate, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: -1 } })
/** The sight of the flat view: straight down on a place. */
const over = ({ x, z }: Vec3): Ray3 => ({ origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } })

/** A camera of the 3D view that looks north and down: its line of sight, and its own right and up, which a plate that faces it takes. */
const SLANT = { x: 0, y: -0.6, z: -0.8 }
const facing = (plate: HitPlate): PickPlate => ({ ...plate, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0.8, z: -0.6 } })
const through = (point: Vec3): Ray3 => ({ origin: { x: point.x - 3000 * SLANT.x, y: point.y - 3000 * SLANT.y, z: point.z - 3000 * SLANT.z }, direction: SLANT })

describe('the text of a loop under a press', () => {
  it('in the flat view a press at the middle of a text that stands across the line answers its loop and its trip, where the line is out of reach', () => {
    const doc = shortEast()
    const texts = textsOf(doc, false)
    const lines = linesOf(doc, false)
    for (const { trip, plate } of texts) {
      const ray = over(plate.centre)
      // The text left the line: the line of the loop is not under this press.
      expect(homeLoopAt(lines, { ray, reach: () => 7 }, all), trip).toBeNull()
      const found = homeLoopTextAt(texts, ray, lyingFlat, all)
      expect(found, trip).toMatchObject({ id: 'h>e', trip })
      // The piece under the press is the place of the plate, twice: what lies in front of it is asked there.
      expect(found?.piece[0]).toEqual(found?.piece[1])
      expect([found?.piece[0].x, found?.piece[0].z]).toEqual([expect.closeTo(plate.centre.x, 6), expect.closeTo(plate.centre.z, 6)])
    }
  })

  it('a press anywhere on the plate answers, and one just off it does not', () => {
    const texts = textsOf(shortEast(), false)
    for (const { trip, plate } of texts) {
      const { centre, halfWidth, halfHeight } = plate
      for (const [across, down] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const corner = (by: number): Vec3 => ({ x: centre.x + across * (halfWidth + by), y: 0, z: centre.z + down * (halfHeight + by) })
        expect(homeLoopTextAt(texts, over(corner(-0.5)), lyingFlat, all), trip).toMatchObject({ id: 'h>e', trip })
        expect(homeLoopTextAt(texts, over(corner(0.5)), lyingFlat, all), trip).toBeNull()
      }
    }
  })

  it('a text that lies on its line answers the trip that its line answers there', () => {
    const doc = longEast()
    const texts = textsOf(doc, false)
    const lines = linesOf(doc, false)
    for (const { trip, plate } of texts) {
      const ray = over(plate.centre)
      expect(homeLoopAt(lines, { ray, reach: () => 7 }, all), trip).toMatchObject({ id: 'h>e', trip })
      expect(homeLoopTextAt(texts, ray, lyingFlat, all), trip).toMatchObject({ id: 'h>e', trip })
    }
  })

  it('in the 3D view a press at the middle of a text answers its trip: at the arch of a short loop and at its dashed line', () => {
    const texts = textsOf(shortEast(), true)
    // The text of the trip that stands is off the floor, over its shapes.
    expect(texts[0].plate.centre.y).toBeGreaterThan(texts[1].plate.centre.y + 10)
    for (const { trip, plate } of texts) {
      expect(homeLoopTextAt(texts, through(plate.centre), facing, all), trip).toMatchObject({ id: 'h>e', trip })
      const beside = { ...plate.centre, x: plate.centre.x + plate.halfWidth + 1 }
      expect(homeLoopTextAt(texts, through(beside), facing, all), trip).toBeNull()
    }
  })

  it('of two plates under the pointer the nearer to the eye answers, and the text of a loop that takes no press is passed by', () => {
    const [out] = textsOf(shortEast(), false)
    const under: HomeLoopTextDrawn = { id: 'other', trip: 'back', plate: { ...out.plate, centre: { ...out.plate.centre, y: out.plate.centre.y - 3 } } }
    const ray = over(out.plate.centre)
    expect(homeLoopTextAt([under, out], ray, lyingFlat, all)).toMatchObject({ id: 'h>e', trip: 'out' })
    expect(homeLoopTextAt([out, under], ray, lyingFlat, all)).toMatchObject({ id: 'h>e', trip: 'out' })
    expect(homeLoopTextAt([out, under], ray, lyingFlat, (id) => id !== 'h>e')).toMatchObject({ id: 'other', trip: 'back' })
    expect(homeLoopTextAt([out, under], ray, lyingFlat, () => false)).toBeNull()
    expect(homeLoopTextAt([], ray, lyingFlat, all)).toBeNull()
  })
})
