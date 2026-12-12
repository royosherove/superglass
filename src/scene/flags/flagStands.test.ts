import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { nodeStandingTopY } from '../../model/geometry'
import type { ArchDocument } from '../../model/types'
import { BEAT_GROWS, MARK_ORDER, STOP_BEAT_MS } from '../breakpoints/breakRules'
import { CHANGE_FLAG_ORDER, FLAG_PLACES, FLAG_SIZE, flagBeat, flagFeet, flagFoot, flagGrown, flagRoom, flagTakes, MOST_FLAGS, PENNANT, POLE_FOOT } from './flagStands'

/** The flag on a shape that somebody else changed: its place, its size, its room on the page and its one beat. */

/** A box of 160 by 80 at the middle of the drawing, turned by `rotation` degrees. */
function drawing(rotation = 0): ArchDocument {
  const doc = createDocument('flags')
  const node = createNode({ id: 'a', kind: 'box', x: 100, z: 50, layerId: doc.layers[0].id })
  node.size.width = 160
  node.size.depth = 80
  node.rotation = rotation
  doc.nodes.a = node
  return doc
}

describe('the place of a flag', () => {
  it('is on the north edge of its shape, a quarter of the way from the west corner, at the height of the top of the shape', () => {
    const doc = drawing()
    const foot = flagFoot(doc, doc.nodes.a)
    expect([foot.x, foot.z]).toEqual([100 - 80 + 40, 50 - 40])
    expect(foot.y).toBe(nodeStandingTopY(doc, doc.nodes.a))
  })

  it('turns with a shape that a person turned', () => {
    const doc = drawing(180)
    const foot = flagFoot(doc, doc.nodes.a)
    expect(foot.x).toBeCloseTo(100 + 80 - 40, 6)
    expect(foot.z).toBeCloseTo(50 + 40, 6)
  })

  it('moves with its shape and with nothing else', () => {
    const doc = drawing()
    const stood = flagFoot(doc, doc.nodes.a)
    doc.nodes.a.position = { x: 400, z: -200 }
    const moved = flagFoot(doc, doc.nodes.a)
    expect([moved.x - stood.x, moved.z - stood.z]).toEqual([300, -250])
  })
})

describe('the places of a flag', () => {
  it('are, in the order it tries them, the quarter of the north edge, the south-east corner and the south-west corner of its shape', () => {
    const doc = drawing()
    const top = nodeStandingTopY(doc, doc.nodes.a)
    expect(FLAG_PLACES).toEqual(['north', 'south-east', 'south-west'])
    expect(flagFeet(doc, doc.nodes.a).map((foot) => foot.toArray())).toEqual([flagFoot(doc, doc.nodes.a).toArray(), [180, top, 90], [20, top, 90]])
  })
})

describe('the place a flag takes', () => {
  const STAGE = { width: 800, height: 600 }
  /** Where the three places of a flag are seen, on a shape of 100 by 60 pixels whose north-west corner is seen at this point: three rooms that do not meet. */
  const seen = (x = 300, y = 300) => [{ x: x + 25, y }, { x: x + 100, y: y + 60 }, { x, y: y + 60 }]
  /** A box of this size in the upper left corner of the room of a place. */
  const onPlace = (place: number, side: number) => ({ ...flagRoom(seen()[place]), width: side, height: side })

  it('is its first place where nothing is in the way', () => {
    expect(flagTakes(seen(), [], STAGE, null)).toBe(0)
    expect(flagTakes(seen(), [onPlace(1, 10), onPlace(2, 10)], STAGE, null)).toBe(0)
  })

  it('is the next free one, in their order, where something stands on the first', () => {
    expect(flagTakes(seen(), [onPlace(0, 10)], STAGE, null)).toBe(1)
    expect(flagTakes(seen(), [onPlace(0, 10), onPlace(1, 10)], STAGE, null)).toBe(2)
  })

  it('is the one that covers least where every place is taken: a flag is never left out', () => {
    expect(flagTakes(seen(), [onPlace(0, 20), onPlace(1, 10), onPlace(2, 5)], STAGE, null)).toBe(2)
    expect(flagTakes(seen(), [onPlace(0, 5), onPlace(1, 10), onPlace(2, 20)], STAGE, null)).toBe(0)
  })

  it('is a place that is whole where the edge of the stage cuts the first', () => {
    expect(flagTakes(seen(300, 20), [], STAGE, null)).toBe(1)
  })

  it('is no place whose point is behind the eye', () => {
    const [, southEast, southWest] = seen()
    expect(flagTakes([null, southEast, southWest], [], STAGE, null)).toBe(1)
  })

  it('is the place it holds while the view moves, whatever has come to stand there, until the edge of the stage cuts it', () => {
    expect(flagTakes(seen(), [onPlace(1, 10)], STAGE, 1)).toBe(1)
    expect(flagTakes(seen(300, 20), [], STAGE, 0)).toBe(1)
  })
})

describe('the size and the form of a flag', () => {
  it('is 40 by 48 pixels of the stage: twice the pennant of the page', () => {
    expect(FLAG_SIZE).toEqual({ width: 40, height: 48 })
    expect(FLAG_SIZE.width / PENNANT.width).toBe(FLAG_SIZE.height / PENNANT.height)
  })

  it('has the box, the pole and the cloth of the pennant that the page draws', () => {
    const page = readFileSync('src/ui/flags/Pennant.tsx', 'utf8')
    const { pole, cloth } = PENNANT
    expect(page).toContain(`viewBox="0 0 ${PENNANT.width} ${PENNANT.height}"`)
    expect(page).toContain(`d="M${pole.x} ${pole.top}v${pole.foot - pole.top}"`)
    expect(page).toContain(`d="M${cloth[0].x} ${cloth[0].y}l${cloth[1].x - cloth[0].x} ${cloth[1].y - cloth[0].y}${cloth[2].x - cloth[1].x} ${cloth[2].y - cloth[1].y}z"`)
  })

  it('takes a room on the page whose pole stands on the point it is given, the cloth to the right of it', () => {
    const room = flagRoom({ x: 300, y: 200 })
    expect(room).toEqual({ x: 300 - POLE_FOOT.x, y: 200 - POLE_FOOT.y, width: 40, height: 48 })
    expect(POLE_FOOT).toEqual({ x: 8, y: 46 })
    expect(room.x + room.width - 300).toBeGreaterThan(300 - room.x)
  })

  it('is drawn over the start and end flags and under the cards of a run', () => {
    expect(CHANGE_FLAG_ORDER).toBeGreaterThan(MARK_ORDER + 2)
    expect(CHANGE_FLAG_ORDER).toBeLessThan(95)
  })

  it('is drawn sixty times at the most', () => {
    expect(MOST_FLAGS).toBe(60)
  })
})

describe('the beat of a flag as it comes', () => {
  it('grows once about the foot and comes back, in the time of one beat of a stop', () => {
    expect(flagBeat(0, false)).toBe(0)
    expect(flagBeat(STOP_BEAT_MS / 2, false)).toBeCloseTo(1, 6)
    expect(flagBeat(STOP_BEAT_MS - 1, false)).toBeLessThan(0.01)
    expect(flagBeat(STOP_BEAT_MS, false)).toBeNull()
    expect(flagBeat(STOP_BEAT_MS * 2.5, false)).toBeNull()
  })

  it('is none where less motion is asked, and none before the flag is drawn', () => {
    expect(flagBeat(STOP_BEAT_MS / 2, true)).toBeNull()
    expect(flagBeat(-1, false)).toBeNull()
  })

  it('draws the flag larger by the growth of a stop at its top, and at its own size once it stands', () => {
    expect(flagGrown(1)).toBe(1 + BEAT_GROWS)
    expect(flagGrown(null)).toBe(1)
  })
})
