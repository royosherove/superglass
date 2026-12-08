import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem } from '../model/types'
import { startDiagram } from '../samples/builder'
import { handOff, on, PITCH } from '../samples/factory/kit'
import { startStreet } from './street'
import type { Band, Street } from './street'

/** The street alone: where stops stand and how connectors run, whatever a part lays on it. */

const BANDS: readonly Band[] = [
  { key: 'north', name: 'North', color: '#f6a23c' },
  { key: 'middle', name: 'Middle', color: '#2fc5a0' },
  { key: 'south', name: 'South', color: '#9a7df2' },
]

const stop = (street: Street, band: string, key: string): void => street.stop(band, key, { label: key })

function drawn(lay: (street: Street) => void): ArchDocument {
  const d = startDiagram('A street')
  const street = startStreet(BANDS)
  lay(street)
  street.draw(d)
  return d.build()
}

const xOf = (doc: ArchDocument, key: string): number => doc.nodes[`n_${key}`].position.x
const zOf = (doc: ArchDocument, key: string): number => doc.nodes[`n_${key}`].position.z
const edge = (doc: ArchDocument, from: string, to: string): EdgeItem => doc.edges[`e_${from}_to_${to}`]

describe('a row of stops', () => {
  it.each([3, 4, 5, 6, 7, 8, 9])('of %i on three bands stands a pitch apart, centred, each band a layer', (count) => {
    const keys = Array.from({ length: count }, (_, index) => `s${index}`)
    const doc = drawn((street) => keys.forEach((key, index) => stop(street, BANDS[index % 3].key, key)))
    const xs = keys.map((key) => xOf(doc, key))
    expect(xs.slice(1).map((x, index) => x - xs[index])).toEqual(Array(count - 1).fill(PITCH))
    expect(xs[0] + xs[count - 1]).toBe(0)
    expect(keys.slice(0, 3).map((key) => zOf(doc, key))).toEqual([-PITCH, 0, PITCH])
    // The southmost band is the bottom of the stack.
    expect(doc.layers.map((layer) => layer.name)).toEqual(['South', 'Middle', 'North'])
  })

  it('lays a band only where a stop stands on it, and centres the bands that are left', () => {
    const doc = drawn((street) => {
      stop(street, 'middle', 'a')
      stop(street, 'south', 'b')
    })
    expect(doc.layers.map((layer) => layer.name)).toEqual(['South', 'Middle'])
    expect([zOf(doc, 'a'), zOf(doc, 'b')]).toEqual([-PITCH / 2, PITCH / 2])
  })

  it('gives a word on a way on between two neighbours of one band half a pitch of room, and stays centred', () => {
    const doc = drawn((street) => {
      stop(street, 'middle', 'a')
      stop(street, 'middle', 'b')
      stop(street, 'middle', 'c')
      street.join('a', 'b', handOff)
      street.join('b', 'c', on('passed'))
    })
    expect([xOf(doc, 'b') - xOf(doc, 'a'), xOf(doc, 'c') - xOf(doc, 'b')]).toEqual([PITCH, PITCH * 1.5])
    expect(xOf(doc, 'a') + xOf(doc, 'c')).toBe(0)
  })
})

describe('a way on', () => {
  const doc = drawn((street) => {
    stop(street, 'middle', 'a')
    stop(street, 'middle', 'b')
    stop(street, 'south', 'c')
    stop(street, 'north', 'd')
    street.join('a', 'b', handOff)
    street.join('b', 'c', handOff)
    street.join('c', 'd', handOff)
  })

  it('runs straight along its band, east to west side', () => {
    expect([edge(doc, 'a', 'b').source.side, edge(doc, 'a', 'b').target.side, edge(doc, 'a', 'b').waypoints ?? []]).toEqual(['e', 'w', []])
  })

  it('goes down to a band south of it by one corner, into the west half of the north side', () => {
    const down = edge(doc, 'b', 'c')
    expect([down.source.side, down.target.side, down.target.offset]).toEqual(['e', 'n', -0.5])
  })

  it('goes up to a band north of it by one corner, from the east half of the north side', () => {
    const up = edge(doc, 'c', 'd')
    expect([up.source.side, up.source.offset, up.target.side]).toEqual(['n', 0.5, 'w'])
  })

  it('is refused where it would run through a stop, or does not go on', () => {
    const through = (): ArchDocument =>
      drawn((street) => {
        for (const key of ['a', 'b', 'c']) stop(street, 'middle', key)
        street.join('a', 'c', handOff)
      })
    expect(through).toThrow('The street: "a" to "c" would run through "b"')
    const backwards = (): ArchDocument =>
      drawn((street) => {
        for (const key of ['a', 'b']) stop(street, 'middle', key)
        street.join('b', 'a', handOff)
      })
    expect(backwards).toThrow('does not go on')
    expect(() => drawn((street) => stop(street, 'nowhere', 'a'))).toThrow('unknown band "nowhere"')
  })
})

describe('three ways back', () => {
  const doc = drawn((street) => {
    stop(street, 'middle', 'start')
    stop(street, 'middle', 'target')
    stop(street, 'south', 'one')
    stop(street, 'middle', 'two')
    stop(street, 'north', 'three')
    for (const from of ['three', 'one', 'two']) street.back(from, 'target', on('failed', 'warn'))
  })
  const backs = ['one', 'two', 'three'].map((from) => edge(doc, from, 'target'))
  const lanes = backs.map((back) => (back.waypoints ?? [])[0].z)

  it('each run on a lane of their own, north of every band, the one that starts furthest west nearest the row', () => {
    expect(new Set(lanes).size).toBe(3)
    for (const lane of lanes) expect(lane).toBeLessThan(zOf(doc, 'three') - 100)
    expect(lanes).toEqual([...lanes].sort((a, b) => b - a))
  })

  it('leave by the middle of the north side and enter by the west side, down the street west of the stop they return to', () => {
    for (const back of backs) {
      expect([back.source.side, back.source.offset ?? 0, back.target.side]).toEqual(['n', 0, 'w'])
      const bends = back.waypoints ?? []
      expect(bends.map((bend) => bend.x).slice(1)).toEqual([xOf(doc, 'target') - PITCH / 2, xOf(doc, 'target') - PITCH / 2])
      expect(bends.at(-1)?.z).toBe(zOf(doc, 'target'))
    }
  })

  it('touch no south side, like every connector of a street', () => {
    for (const one of Object.values(doc.edges)) expect([one.source.side, one.target.side]).not.toContain('s')
  })
})
