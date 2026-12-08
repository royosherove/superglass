import { describe, expect, it } from 'vitest'
import { MARGIN } from './bar'
import { placeRoom } from './place'
import { BAR, barOf, emptyRoom, fixed, middleOf, middlesUnder, PHASES_BAR, seededRooms, selected, touched } from './testkit'
import type { RoomBox, RoomInput } from './types'

describe("where a fit is worked the tools are tried beside the drawing before they say there is no room", () => {
  /** The same room in a view that frames the drawing itself: the phases' bar declared. */
  const framed = (input: RoomInput): RoomInput => ({ ...input, things: [...input.things, PHASES_BAR] })

  /** Under the phases' band across the stage's top, a shape pressed, and to its left one shape over its row and one under: the tools' wish and its other side hide a middle at every size, and nothing they may never touch stands there to slide off. */
  const between = (): RoomInput => {
    const shape = { x: 480, y: 180, width: 40, height: 40 }
    const others = [{ x: 380, y: 110, width: 40, height: 40 }, { x: 380, y: 230, width: 40, height: 40 }]
    return { ...emptyRoom({ width: 1100, height: 400 }), fixed: [fixed('phases-bar', { x: 0, y: 0, width: 1100, height: 100 })], selection: { ...selected('a', shape), box: shape, pin: null }, drawing: { names: [], shapes: others, middles: others.map(middleOf) } }
  }

  it('no fit worked: the tools are sent whole under the two shapes, clear of both, where their wish lay on one', () => {
    const tools = barOf(between())
    expect(middlesUnder({ x: 23, y: 114, width: 954, height: 38 }, between())).toHaveLength(1)
    expect([tools.box.x, tools.box.y, tools.box.width, tools.gave, middlesUnder(tools.box, between()).length]).toEqual([23, 270, 954, 'sent', 0])
  })

  it('a fit worked: the tools stand short on their wished row, slid just right of the shape whose middle they hid, on nothing', () => {
    const input = framed(between())
    const tools = barOf(input)
    expect([tools.box.x, tools.box.y, tools.box.width, tools.gave]).toEqual([420, 114, 583, 'shrink'])
    expect(touched(tools.box, input)).toEqual([])
    expect(placeRoom({ ...input, before: placeRoom(input).places }).places.get('selection-bar')).toEqual(tools)
  })

  /** Every `step` px from the stage's margin, as far as a thing so long has room. */
  const every = (step: number, room: number, long: number): number[] => Array.from({ length: Math.max(0, Math.floor((room - long) / step) + 1) }, (_, at) => MARGIN + at * step)

  /** The places of the tools, at each size the stage's width takes, that keep what they may never touch and hide no middle: every px along the two rows beside the selection, every 8 px of the rest of the stage. */
  const clearPlaces = (input: RoomInput): RoomBox[] => {
    const { box } = input.selection!
    const wide = input.stage.width - 2 * MARGIN
    const tall = input.stage.height - 2 * MARGIN
    const sizes = BAR.sizes.filter((size, index) => size.width <= wide || index === BAR.sizes.length - 1)
    const places = sizes.flatMap((size) => {
      const beside = [box.y - BAR.gap - size.height, box.y + box.height + BAR.gap].filter((y) => y >= MARGIN && y + size.height <= input.stage.height - MARGIN)
      const along = beside.flatMap((y) => every(1, wide, size.width).map((x) => ({ x, y, ...size })))
      return [...along, ...every(8, tall, size.height).flatMap((y) => every(8, wide, size.width).map((x) => ({ x, y, ...size })))]
    })
    return places.filter((place) => touched(place, input).length === 0 && middlesUnder(place, input).length === 0)
  }

  it('in 400 seeded rooms with a fit worked: shown tools hide no middle but by the one leave; they are hidden only where no place of the stage is clear of every middle; fed its own answer, the same', () => {
    let hidden = 0
    for (const input of seededRooms(400).map(framed)) {
      const first = placeRoom(input)
      const tools = first.places.get('selection-bar')
      if (!tools) continue
      if (tools.hidden) {
        hidden++
        expect(clearPlaces(input)).toEqual([])
      } else if (tools.gave !== 'onShape') expect(middlesUnder(tools.box, input)).toEqual([])
      expect(placeRoom({ ...input, before: first.places })).toEqual(first)
    }
    expect(hidden).toBeGreaterThan(0)
  })
})
