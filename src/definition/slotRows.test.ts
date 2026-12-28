import { describe, expect, it } from 'vitest'
import { APART, ONE_ROW, columnsFor, slotsInRows } from './slotRows'

const named = (word: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${word}${at}`)
const lineOf = (count: number) => named('s', count).map((id, at) => ({ id, x: APART * at }))

describe('how many slots stand in a row', () => {
  it('is never fewer than the line has shapes, nor than six', () => {
    expect(columnsFor({ line: 1, south: 0, checks: 0, blocks: [{ slots: 7, users: 1, connectors: 7 }] })).toBeGreaterThanOrEqual(ONE_ROW)
    expect(columnsFor({ line: 20, south: 0, checks: 0, blocks: [{ slots: 300, users: 20, connectors: 300 }] })).toBeGreaterThanOrEqual(20)
  })

  it('grows with the number of slots, and one row stays where it shows the drawing largest', () => {
    const columns = [10, 40, 160, 640].map((slots) => columnsFor({ line: 5, south: 0, checks: 0, blocks: [{ slots, users: 5, connectors: 2 * slots }] }))
    expect(columns).toEqual([...columns].sort((a, b) => a - b))
    expect(new Set(columns).size).toBe(4)
    expect(columnsFor({ line: 5, south: 1200, checks: 0, blocks: [{ slots: 9, users: 1, connectors: 9 }] })).toBe(9)
  })
})

describe('the slots in rows', () => {
  it('stand half a step east of the stations, row by row in their order, a new block in a new row', () => {
    const { places, columns } = slotsInRows({ line: lineOf(5), south: 0, checks: 0, blocks: [named('p', 24), named('q', 3)], uses: [] })
    const all = places.flat()
    expect([...all].sort((a, b) => a.z - b.z || a.x - b.x)).toEqual(all)
    expect(places.map((block) => block.length)).toEqual([24, 3])
    expect([places[0][0].x, places[0][columns].x, places[1][0].x]).toEqual([APART / 2, APART / 2, APART / 2])
    expect(places[1][0].z).toBeGreaterThan(places[0][23].z)
  })

  it('leave more room before a row the more shapes turn there, and never less than a step', () => {
    const slots = named('p', 24)
    const firstRow = (users: number): number => {
      const { places } = slotsInRows({ line: lineOf(5), south: 0, checks: 0, blocks: [slots], uses: named('s', users).flatMap((id): Array<[string, string]> => slots.map((slot) => [id, slot])) })
      return places[0][0].z
    }
    expect([firstRow(0), firstRow(1), firstRow(2)]).toEqual([APART, APART, APART])
    expect([firstRow(4), firstRow(5)]).toEqual([360, 390])
  })
})

describe('the way to a slot', () => {
  const { wayOf, places } = slotsInRows({ line: lineOf(5), south: 0, checks: 0, blocks: [named('p', 24)], uses: [['s1', 'p0'], ['s1', 'p23'], ['s2', 'p23'], ['p0', 'p1'], ['p23', 'p0']] })

  it('runs straight south from a station, turns once before the row of the slot and comes down on it', () => {
    for (const at of [0, 23]) {
      const [end, way] = [places[0][at], wayOf('s1', `p${at}`)]
      expect(way).toMatchObject({ fromSide: 's', toSide: 'n', waypoints: [{ x: end.x }] })
      expect(way?.waypoints[0].z).toBeLessThan(end.z)
    }
    expect(wayOf('s1', 'p23')?.waypoints[0].z).not.toBe(wayOf('s2', 'p23')?.waypoints[0].z)
  })

  it('goes from a slot round it, between two columns, and comes down on the other from the north', () => {
    const way = wayOf('p23', 'p0')
    expect(way?.waypoints).toHaveLength(3)
    expect(way?.waypoints[0].z).toBeGreaterThan(places[0][23].z)
    expect(way?.waypoints[2]).toMatchObject({ x: places[0][0].x })
    expect(way?.waypoints[2].z).toBeLessThan(places[0][0].z)
  })

  it('is none where nothing is used or the end is no slot', () => {
    expect([wayOf('s4', 'p0'), wayOf('s1', 's2')]).toEqual([undefined, undefined])
  })
})
