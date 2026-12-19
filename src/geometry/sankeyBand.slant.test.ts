import { describe, expect, it } from 'vitest'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import type { Vec3 } from '../model/types'
import { bandBetween, bandCuts, bandOutline, bandPieces, bandPoint } from './sankeyBand'

const LEVEL = SANKEY_PICTURE.levelShare

const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z })

/** A band that runs level, slant, level. */
const slant = (from: Vec3, to: Vec3, width: number, bow = 0) => bandBetween(from, to, width, bow, 'slant')

/** How far a point stands from the straight line through two others, seen from above. */
function offLine(point: Vec3, a: Vec3, b: Vec3): number {
  const long = Math.hypot(b.x - a.x, b.z - a.z)
  return Math.abs((b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x)) / long
}

describe('a band that runs level, slant, level', () => {
  it('leaves its slot along the flow, runs straight on a slant and lands along the flow', () => {
    const { middle } = slant(at(0, 0), at(400, 100), 20)
    expect(middle.from).toEqual(at(0, 0))
    expect(middle.pointAt(0)).toEqual(at(0, 0))
    expect(middle.pointAt(1)).toEqual(at(400, 100))
    const [level, sloped] = [400 * LEVEL, Math.hypot(400 - 800 * LEVEL, 100)]
    expect(middle.length).toBeCloseTo(level * 2 + sloped, 9)
    expect(middle.headingAt(0.01)).toEqual({ x: 1, z: 0 })
    expect(middle.headingAt(0.99)).toEqual({ x: 1, z: 0 })
    expect(middle.pointAt(level / middle.length)).toEqual(at(level, 0))
    expect(middle.pointAt((level + sloped) / middle.length)).toEqual(at(400 - level, 100))
    const half = middle.headingAt(0.5)
    expect(half.z / half.x).toBeCloseTo(100 / (400 - 800 * LEVEL), 9)
    // Halfway it stands on the straight line between its two corners.
    expect(offLine(middle.pointAt(0.5), at(level, 0), at(400 - level, 100))).toBeCloseTo(0, 9)
  })

  it('has both long sides level at both ends and is as wide on the slant as at its ends', () => {
    const band = slant(at(0, 0), at(400, 100), 40)
    expect(band.simple).toBe(false)
    const { minus, plus } = bandOutline(band)
    const cuts = bandCuts(band)
    const corners = [400 * LEVEL, band.middle.length - 400 * LEVEL].map((way) => cuts.indexOf(way / band.middle.length))
    expect(corners.every((cut) => cut > 0)).toBe(true)
    for (const side of [minus, plus]) {
      const aside = side === minus ? -20 : 20
      for (let cut = 0; cut <= corners[0]; cut++) expect(side[cut].z).toBeCloseTo(aside, 9)
      for (let cut = corners[1]; cut < side.length; cut++) expect(side[cut].z).toBeCloseTo(100 + aside, 9)
      // Between its two corners a side is one straight line.
      for (let cut = corners[0]; cut <= corners[1]; cut++) expect(offLine(side[cut], side[corners[0]], side[corners[1]])).toBeCloseTo(0, 9)
    }
    // Square to the slant the two sides are the width apart.
    expect(offLine(minus[corners[0]], plus[corners[0]], plus[corners[1]])).toBeCloseTo(40, 9)
    expect(offLine(minus[corners[1]], plus[corners[0]], plus[corners[1]])).toBeCloseTo(40, 9)
  })

  it('a wide strip on a steep slant keeps its width: its level stretches grow until its inner corner has room', () => {
    // 100 along and 300 across, 80 wide: with a quarter of the run level the inner corner would take more than the stretch has.
    const band = slant(at(0, 0), at(100, 300), 80)
    expect(band.simple).toBe(false)
    const { minus, plus } = bandOutline(band)
    const cuts = bandCuts(band)
    const first = cuts.findIndex((cut) => band.middle.headingAt(cut + 1e-9).z > 0)
    const last = cuts.findLastIndex((cut) => band.middle.headingAt(cut - 1e-9).z > 0)
    expect(band.middle.pointAt(cuts[first]).x).toBeGreaterThan(100 * LEVEL)
    expect(offLine(minus[first], plus[first], plus[last])).toBeCloseTo(80, 6)
    expect(offLine(minus[last], plus[first], plus[last])).toBeCloseTo(80, 6)
    // No side turns back along the flow: the strip does not fold.
    for (const side of [minus, plus]) for (let cut = 1; cut < side.length; cut++) expect(side[cut].x).toBeGreaterThanOrEqual(side[cut - 1].x - 1e-9)
  })

  it('is drawn the simple way where its run is shorter than it is wide: no corner has room', () => {
    const band = slant(at(0, 0), at(60, 300), 80)
    expect(band.simple).toBe(true)
    expect(bandPoint(band, 0.5, 1).z - bandPoint(band, 0.5, -1).z).toBeCloseTo(80, 9)
    expect(slant(at(0, 0), at(80, 300), 80).simple).toBe(false)
  })

  it('keeps its sides against the flow, and is the mirror of the band along it', () => {
    const forth = bandOutline(slant(at(0, 0), at(400, 100), 40))
    const back = bandOutline(slant(at(400, 0), at(0, 100), 40))
    back.plus.forEach((point, cut) => {
      expect(point.x).toBeCloseTo(400 - forth.plus[cut].x, 9)
      expect(point.z).toBeCloseTo(forth.plus[cut].z, 9)
    })
    expect(back.minus[0].z).toBeCloseTo(-20, 9)
  })

  it('takes no bend', () => {
    const band = slant(at(0, 0), at(400, 100), 40, 60)
    expect(band.bow).toBe(0)
    expect(bandOutline(band)).toEqual(bandOutline(slant(at(0, 0), at(400, 100), 40)))
  })

  it('goes from the height of one end to the other by the S of every band, by where it stands along the flow', () => {
    const band = slant(at(0, 0, 90), at(400, 100, 30), 20)
    const curve = bandBetween(at(0, 0, 90), at(400, 0, 30), 20)
    expect(band.middle.pointAt(0).y).toBe(90)
    expect(band.middle.pointAt(1).y).toBe(30)
    for (const share of [0.1, 0.3, 0.5, 0.8]) {
      const here = band.middle.pointAt(share)
      expect(here.y).toBeCloseTo(curve.middle.pointAt(here.x / 400).y, 9)
    }
    expect(band.middle.tangentAt(0.5).y).toBeLessThan(0)
    expect(Math.hypot(...Object.values(band.middle.tangentAt(0.5)))).toBeCloseTo(1, 9)
    expect(band.middle.tangentAt(0)).toEqual({ x: 1, y: 0, z: 0 })
  })

  it('a straight one, between two slots at one place across, is a rectangle', () => {
    const band = slant(at(0, 50), at(300, 50), 30)
    expect(band.middle.turn).toBe(0)
    expect(band.middle.length).toBe(300)
    for (const point of bandOutline(band).plus) expect(point.z).toBe(65)
  })
})

describe('the cuts of the mesh of a band', () => {
  it('are even steps on a band that is one S, as its pieces say', () => {
    const band = bandBetween(at(0, 0), at(400, 100), 20)
    const pieces = bandPieces(band.middle.length)
    expect(bandCuts(band)).toEqual(Array.from({ length: pieces + 1 }, (_, piece) => piece / pieces))
    expect(bandCuts(band, 0.25, 0.75)).toHaveLength(bandPieces(band.middle.length / 2) + 1)
  })

  it('on a band with two corners stand on each corner of the part, and rise from its start to its end', () => {
    const band = slant(at(0, 0), at(400, 100), 20)
    const corner = (400 * LEVEL) / band.middle.length
    expect(bandCuts(band)).toContain(corner)
    expect(bandCuts(band)).toContain(1 - corner)
    const part = bandCuts(band, 0, 0.5)
    expect(part).toContain(corner)
    expect(part).not.toContain(1 - corner)
    expect(part[0]).toBe(0)
    expect(part[part.length - 1]).toBe(0.5)
    for (const cuts of [bandCuts(band), part]) for (let cut = 1; cut < cuts.length; cut++) expect(cuts[cut]).toBeGreaterThan(cuts[cut - 1])
  })
})
