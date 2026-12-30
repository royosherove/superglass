import { describe, expect, it } from 'vitest'
import { ASCII_ADVANCES } from '../scene/nodes/fontMetrics'
import { legendOfId, legendRowIds, legendZoneId } from './legendIds'
import { LEGEND_ADVANCES, LEGEND_NAME_ROOM, legendPlaces, legendTextRoom } from './legendLaid'
import type { Footprint, LegendPlaces } from './legendLaid'

const SAMPLE: Footprint = { width: 64, depth: 16 }

interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const rectOf = (middle: { x: number; z: number }, size: Footprint): Rect => ({
  minX: middle.x - size.width / 2,
  maxX: middle.x + size.width / 2,
  minZ: middle.z - size.depth / 2,
  maxZ: middle.z + size.depth / 2,
})

const lieOnEachOther = (a: Rect, b: Rect): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ

/** Texts of `count` rows whose words grow from 9 letters to 67. */
const textsOf = (count: number): Footprint[] => Array.from({ length: count }, (_, row) => legendTextRoom(9 + 2 * row))

/** The places of texts beside samples of one size. */
const placesOf = (texts: readonly Footprint[]): LegendPlaces => legendPlaces(texts.map((text) => ({ sample: SAMPLE, text })))

/** The frame of every sample and of every text of a legend, a row after another. */
function framesOf(texts: readonly Footprint[]): { zone: Footprint; frames: Rect[] } {
  const { zone, rows } = placesOf(texts)
  return { zone, frames: rows.flatMap((row, at) => [rectOf(row.sample, SAMPLE), rectOf(row.text, texts[at])]) }
}

describe.each([1, 4, 30])('the places of a legend of %i rows', (count) => {
  const texts = textsOf(count)
  const { zone, frames } = framesOf(texts)

  it('has a sample and a text for each row', () => {
    expect(frames).toHaveLength(2 * count)
  })

  it('holds every sample and every text whole inside the zone', () => {
    const outside = frames.filter((frame) => frame.minX < 0 || frame.minZ < 0 || frame.maxX > zone.width || frame.maxZ > zone.depth)
    expect(outside).toEqual([])
  })

  it('lays no sample and no text on another', () => {
    const pairs = frames.flatMap((one, at) => frames.slice(at + 1).filter((other) => lieOnEachOther(one, other)))
    expect(pairs).toEqual([])
  })

  it('keeps the first row clear of the name of the zone', () => {
    expect(Math.min(...frames.map((frame) => frame.minZ))).toBeGreaterThanOrEqual(LEGEND_NAME_ROOM)
  })

  it('stands each text on the line of its sample, to its right, and all texts begin at one edge', () => {
    const { rows } = placesOf(texts)
    expect(rows.every((row) => row.text.z === row.sample.z)).toBe(true)
    const edges = new Set(rows.map((row, at) => row.text.x - texts[at].width / 2))
    expect(edges.size).toBe(1)
    expect([...edges][0]).toBeGreaterThan(rows[0].sample.x + SAMPLE.width / 2)
  })
})

describe('the ids of a legend', () => {
  it('say the zone of a legend and the zone that a sample or a text of a row stands in', () => {
    const zone = legendZoneId(7)
    expect(legendOfId(zone)).toEqual({ zone, number: 7 })
    expect(Object.values(legendRowIds(zone, 0)).map(legendOfId)).toEqual([{ zone, number: 7 }, { zone, number: 7 }])
    expect(legendRowIds(zone, 29)).toEqual({ sample: 'legend-7-sample-30', text: 'legend-7-text-30' })
  })

  it.each(['legend', 'legend-0', 'legend-07', 'legend-7-', 'legend-7-note-1', 'legend-7-text-0', 'my-legend-7', 'legend-7-text-1-copy', 'n7'])('say nothing of the id %s', (id) => {
    expect(legendOfId(id)).toBeNull()
  })
})

describe('the places of a legend', () => {
  it('make the zone as wide as its widest text asks, and no wider for a narrow one beside it', () => {
    const wide = placesOf([legendTextRoom(60), legendTextRoom(8)])
    const narrow = placesOf([legendTextRoom(8), legendTextRoom(8)])
    expect(wide.zone.width).toBeGreaterThan(narrow.zone.width)
    expect(wide.zone.depth).toBe(narrow.zone.depth)
  })

  it('grow the zone by one same step a row', () => {
    const depths = [1, 2, 3].map((count) => placesOf(textsOf(count)).zone.depth)
    expect(depths[2] - depths[1]).toBe(depths[1] - depths[0])
  })

  it('give a text more room for more letters, and room for one letter at the least', () => {
    expect(legendTextRoom(40).width).toBeGreaterThan(legendTextRoom(12).width)
    expect(legendTextRoom(0)).toEqual(legendTextRoom(1))
    expect(legendTextRoom(40).depth).toBe(legendTextRoom(12).depth)
  })
})

it('reckons the words of a row by the widths of the label font', () => {
  expect(LEGEND_ADVANCES).toEqual(ASCII_ADVANCES.regular)
})
