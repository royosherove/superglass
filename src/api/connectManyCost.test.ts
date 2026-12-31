import { describe, expect, it, vi } from 'vitest'
import { createFromOps } from './ops'

/**
 * A batch reads its connectors as it draws them, and one more connector costs the same however many stand. The
 * work is held by a count and by no clock: every reading of a connector by its ends asks what the connector means.
 */

const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('../model/lineMeaning', async (original) => {
  const real = await original<typeof import('../model/lineMeaning')>()
  const meaningOf: typeof real.meaningOf = (edge) => {
    asked.times += 1
    return real.meaningOf(edge)
  }
  return { ...real, meaningOf }
})

/** How often the connectors are asked in a batch of so many, eight at each shape, with shapes added in between: between two shapes, or `round` one. */
function askedFor(connectors: number, round = false): number {
  const shapes = connectors / 4
  const tin = (place: number) => ({ op: 'addShape', id: `t${place}`, concept: place % 3 === 0 ? 'agent' : 'folder', label: `Tin ${place}`, position: { x: place * 200, z: 0 } })
  const line = (place: number) => ({ op: 'connect', from: `t${place % shapes}`, to: `t${(round ? place : place + 1 + (place % 3)) % shapes}` })
  const ops = [...Array.from({ length: shapes }, (_, place) => tin(place)), ...Array.from({ length: connectors }, (_, place) => (place % 10 === 9 ? [line(place), tin(shapes + place)] : [line(place)])).flat()]
  asked.times = 0
  expect(Object.keys(createFromOps('Tins', ops).doc.edges)).toHaveLength(connectors)
  return asked.times
}

/** How often a list of all the connectors of a diagram is made in such a batch. */
function listedFor(connectors: number, round = false): number {
  let times = 0
  const values = Object.values
  const isConnector = (item: unknown): boolean => typeof item === 'object' && item !== null && 'source' in item && 'target' in item
  const counting = vi.spyOn(Object, 'values')
  counting.mockImplementation((of: object) => {
    const items: unknown[] = values(of)
    if (items.length > 1 && isConnector(items[0])) times += 1
    return items
  })
  try {
    askedFor(connectors, round)
  } finally {
    counting.mockRestore()
  }
  return times
}

describe('a batch of four times as many connectors', () => {
  it('asks the connectors about four times as often', () => {
    expect(askedFor(800) / askedFor(200)).toBeLessThan(6)
  })

  it('lists all the connectors no more often', () => {
    expect(listedFor(400)).toBe(listedFor(100))
  })

  it('lists them no more often where each leads from a shape to itself', () => {
    expect(listedFor(400, true)).toBe(listedFor(100, true))
  })
})
