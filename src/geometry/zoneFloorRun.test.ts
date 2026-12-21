import { createHash } from 'node:crypto'
import { Color as LinearColor } from 'three'
import type { BufferGeometry } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RUN_LIMITS, colourAt, middleOf } from '../art/run'
import { createNode } from '../model/defaults'
import { FILL_DIRECTIONS, shapeFillRun, withFillRun } from '../model/fillRun'
import type { FillDirection, RunInSeat } from '../model/fillRun'
import type { Color, ShapeDash, Size3 } from '../model/types'
import type { BodyRun } from './bodyRun'
import { runBands } from './runBands'
import { nodeParts } from './shapes3d'
import type { NodeParts } from './shapes3d'
import { NO_ZONE_WALLS, ZONE_WALLS_USUAL } from './zoneWall'

vi.mock('./runBands', async (original) => {
  const actual = await original<typeof import('./runBands')>()
  return { ...actual, runBands: vi.fn(actual.runBands) }
})

/** A floor from a pale mist into a deep moss green. */
const MIST: Color = '#eef7f1'
const MOSS: Color = '#2f5d3a'

/** A zone at the height a new zone has: too low for a rounded edge. */
const YARD: Size3 = { width: 360, depth: 240, height: 2 }
/** A zone tall enough for a rounded edge, which begins 2.4 under its top. */
const TERRACE: Size3 = { width: 360, depth: 240, height: 30 }
const EDGE_FOOT = 30 - 2.4

/** The three ways a zone is built, and its dashes on a zone whose walls are not shown. */
interface Way {
  name: string
  line: number
  walls: number
  dash?: ShapeDash
  /** The part that is its wall, its line or its dashes. */
  frame: 'rim' | 'trim'
}
const WAYS: Way[] = [
  { name: 'walled', line: 2, walls: ZONE_WALLS_USUAL, frame: 'trim' },
  { name: 'with a dash', line: 2, walls: ZONE_WALLS_USUAL, dash: 'dashed', frame: 'trim' },
  { name: 'with walls not shown', line: 2, walls: NO_ZONE_WALLS, frame: 'rim' },
  { name: 'with a dash and walls not shown', line: 2, walls: NO_ZONE_WALLS, dash: 'dashed', frame: 'rim' },
]
const SIZES: Array<[string, Size3]> = [['at the stock height', YARD], ['with a rounded edge', TERRACE]]
const EVERY_WAY = WAYS.flatMap((way) => SIZES.map(([tall, size]) => ({ way, size, name: `${way.name}, ${tall}` })))

/** The run that a zone draws when a hand lays these two colours in a direction. */
function laid(direction: FillDirection, from: Color = MIST, to: Color = MOSS): RunInSeat {
  const run = shapeFillRun({ kind: 'zone', style: withFillRun(createNode({ id: 'yard', kind: 'zone', layerId: 'ground' }).style, { from, to, direction }) })
  if (!run) throw new Error('a zone draws no run')
  return run
}

const zone = (way: Way, size: Size3, run?: RunInSeat): NodeParts => nodeParts('zone', size, way.line, way.walls, way.dash, run)

/** The same run in the units of the body: downward starts at the far side, the least z. */
function onFloor(direction: FillDirection, { width, depth }: Size3): BodyRun {
  const ends: Record<FillDirection, [number, number, number, number]> = {
    down: [0, -depth / 2, 0, depth / 2],
    right: [-width / 2, 0, width / 2, 0],
    up: [0, depth / 2, 0, -depth / 2],
    left: [width / 2, 0, -width / 2, 0],
  }
  const [x1, y1, x2, y2] = ends[direction]
  return { kind: 'linear', x1, y1, x2, y2, stops: [{ offset: 0, color: MIST }, { offset: 1, color: MOSS }] }
}

/** A colour as a geometry keeps it: linear, in single precision. */
function linear(hex: Color): number[] {
  const c = new LinearColor(hex)
  return [c.r, c.g, c.b].map(Math.fround)
}

interface Corner {
  at: number[]
  /** How far its normal points upward: 1 on a cap, -1 on the underside, 0 on a short side. */
  up: number
  color: number[]
}

function corners(geometry: BufferGeometry): Corner[] {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const color = geometry.getAttribute('color')
  return Array.from({ length: position.count }, (_, k) => ({
    at: [position.getX(k), position.getY(k), position.getZ(k)],
    up: normal.getY(k),
    color: [color.getX(k), color.getY(k), color.getZ(k)],
  }))
}

const near = (color: number[], wanted: number[], within = 0.012): boolean => color.every((channel, k) => Math.abs(channel - wanted[k]) < within)
const triangles = (geometry: BufferGeometry): number => geometry.getIndex()!.count / 3

/** The triangles of the upper cap: those whose three corners lie at the top and face straight up. */
function capTriangles(geometry: BufferGeometry, top: number): Array<[number, number, number]> {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const index = geometry.getIndex()!
  const onCap = (k: number) => Math.abs(position.getY(k) - top) < 1e-6 && normal.getY(k) > 0.999
  const found: Array<[number, number, number]> = []
  for (let k = 0; k < index.count; k += 3) {
    const corner: [number, number, number] = [index.getX(k), index.getX(k + 1), index.getX(k + 2)]
    if (corner.every(onCap)) found.push(corner)
  }
  return found
}

/** The colour that the floor shows at a place: the colours of the three corners of the triangle that holds it, blended. */
function colourOnFloor(geometry: BufferGeometry, x: number, z: number, top: number): number[] {
  const all = corners(geometry)
  for (const triangle of capTriangles(geometry, top)) {
    const [a, b, c] = triangle.map((corner) => all[corner])
    const area = (b.at[0] - a.at[0]) * (c.at[2] - a.at[2]) - (b.at[2] - a.at[2]) * (c.at[0] - a.at[0])
    const wb = ((x - a.at[0]) * (c.at[2] - a.at[2]) - (z - a.at[2]) * (c.at[0] - a.at[0])) / area
    const wc = ((b.at[0] - a.at[0]) * (z - a.at[2]) - (b.at[2] - a.at[2]) * (x - a.at[0])) / area
    if (wb < -1e-9 || wc < -1e-9 || wb + wc > 1 + 1e-9) continue
    return a.color.map((channel, n) => channel * (1 - wb - wc) + b.color[n] * wb + c.color[n] * wc)
  }
  throw new Error(`no triangle of the floor holds ${x}, ${z}`)
}

/** Everything the parts of a body draw with, to the bit and in its order. */
function digest(parts: NodeParts): string {
  const hash = createHash('sha256')
  for (const geometry of [parts.fill, parts.rim, parts.trim]) {
    if (!geometry) {
      hash.update('none')
      continue
    }
    for (const name of ['position', 'normal', 'uv']) hash.update(new Uint8Array(new Float32Array(geometry.getAttribute(name).array).buffer))
    hash.update(new Uint8Array(new Uint32Array(geometry.getIndex()?.array ?? []).buffer))
  }
  return hash.digest('hex').slice(0, 16)
}

/** The digests of the zones of EVERY_WAY, in its order, made before a floor could run. */
const AS_IT_WAS = ['e1c52ba24baa5199', 'c37a6e814040d679', '14f3b7bd2e2c5ebd', 'd0825d2c6dd27fc1', '98c688dca1a745c5', 'b334ffcb113d5f2a', 'a96e000caa49fe51', '5db92738bfa9cfea']

const numbers = (geometry: BufferGeometry | null, name: string): number[] => Array.from(geometry?.getAttribute(name).array ?? [])
const indexOf = (geometry: BufferGeometry | null): number[] => Array.from(geometry?.getIndex()?.array ?? [])

beforeEach(() => {
  vi.mocked(runBands).mockClear()
})

describe('the floor of a zone whose fill runs', () => {
  describe.each(EVERY_WAY)('$name', ({ way, size }) => {
    it.each(FILL_DIRECTIONS)('bears at nine points the colour of the run at that place, the first colour where the run starts: %s', (direction) => {
      const { fill } = zone(way, size, laid(direction))
      const run = onFloor(direction, size)
      for (const across of [1 / 6, 1 / 2, 5 / 6]) {
        for (const down of [1 / 6, 1 / 2, 5 / 6]) {
          const x = (across - 0.5) * size.width
          const z = (down - 0.5) * size.depth
          expect(near(colourOnFloor(fill, x, z, size.height), linear(colourAt(run, x, z)))).toBe(true)
        }
      }
      expect(near(colourOnFloor(fill, 0, 0, size.height), linear(middleOf(run)))).toBe(true)
      // A sixth of the way in from where the run starts the floor is nearer the first colour than the second.
      const start = colourOnFloor(fill, (run.x1 * 2) / 3, (run.y1 * 2) / 3, size.height)
      const far = (wanted: number[]) => Math.hypot(...start.map((channel, k) => channel - wanted[k]))
      expect(far(linear(MIST))).toBeLessThan(far(linear(MOSS)))
    })

    it.each(FILL_DIRECTIONS)('bears the middle on its short sides and its underside, and the colour at its own place on each corner of its rounded edge: %s', (direction) => {
      const run = onFloor(direction, size)
      const middle = linear(middleOf(run))
      const all = corners(zone(way, size, laid(direction)).fill)
      const rounded = size === TERRACE
      const foot = rounded ? EDGE_FOOT : size.height
      const under = all.filter((corner) => corner.up < -0.999)
      const sides = all.filter((corner) => corner.up >= -0.999 && corner.at[1] < foot - 1e-3)
      expect(under.length).toBeGreaterThan(4)
      expect(sides.length).toBeGreaterThan(4)
      for (const corner of [...under, ...sides]) expect(corner.color).toEqual(middle)
      const above = all.filter((corner) => corner.at[1] > foot + 1e-3)
      for (const corner of above) expect(near(corner.color, linear(colourAt(run, corner.at[0], corner.at[2])))).toBe(true)
      const atFoot = all.filter((corner) => Math.abs(corner.at[1] - foot) <= 1e-3 && corner.up < 0.999)
      const ofSide = atFoot.filter((corner) => corner.color.join() === middle.join())
      if (!rounded) {
        // No rounded edge at this height: the fill is short sides, underside and cap alone.
        expect(above.length).toBe(0)
        expect(new Set(all.map((corner) => corner.at[1]))).toEqual(new Set([0, size.height]))
        expect(ofSide.length).toBe(atFoot.length)
        return
      }
      expect(above.length).toBeGreaterThan(16)
      // Where the short side ends the edge begins. Under a line the edge of the fill begins further in.
      const lineOnEdge = way.walls === NO_ZONE_WALLS && !way.dash
      expect(ofSide.length).toBe(lineOnEdge ? atFoot.length : atFoot.length / 2)
      for (const corner of atFoot) {
        if (!ofSide.includes(corner)) expect(near(corner.color, linear(colourAt(run, corner.at[0], corner.at[2])))).toBe(true)
      }
    })

    it('keeps its wall, its line and its dashes number for number, with no colour at a corner, and its fill has no point more under its top', () => {
      const plain = zone(way, size)
      for (const direction of FILL_DIRECTIONS) {
        const runs = zone(way, size, laid(direction))
        expect(runs.fill).not.toBe(plain.fill)
        expect(runs.fill.hasAttribute('color')).toBe(true)
        for (const part of ['rim', 'trim'] as const) {
          expect(runs[part] === null).toBe(plain[part] === null)
          expect(runs[part]?.hasAttribute('color') ?? false).toBe(false)
          for (const name of ['position', 'normal']) expect(numbers(runs[part], name)).toEqual(numbers(plain[part], name))
          expect(indexOf(runs[part])).toEqual(indexOf(plain[part]))
        }
        expect(positionsBelow(runs.fill, size.height)).toEqual(positionsBelow(plain.fill, size.height))
      }
      // The wall, the line or the dashes are there to be counted.
      expect(triangles(plain[way.frame]!)).toBeGreaterThan(way.dash ? 100 : 8)
    })
  })
})

function positionsBelow(geometry: BufferGeometry, top: number): string[] {
  const position = geometry.getAttribute('position')
  const places: string[] = []
  for (let k = 0; k < position.count; k++) if (position.getY(k) < top) places.push([position.getX(k), position.getY(k), position.getZ(k)].join(' '))
  return places
}

describe('a zone that does not run', () => {
  it('is the object of before for whoever hands no run, bears no colour and is built to the bit as before', () => {
    for (const { way, size } of EVERY_WAY) {
      const parts = zone(way, size)
      expect(nodeParts('zone', size, way.line, way.walls, way.dash, undefined)).toBe(parts)
      expect([parts.fill, parts.rim, parts.trim].some((geometry) => geometry?.hasAttribute('color'))).toBe(false)
    }
    expect(EVERY_WAY.map(({ way, size }) => digest(zone(way, size)))).toEqual(AS_IT_WAS)
    expect(runBands).not.toHaveBeenCalled()
  })

  it.each(WAYS)('is the plain body where both colours of the run are the same: $name', (way) => {
    expect(zone(way, TERRACE, laid('up', MOSS, MOSS))).toBe(zone(way, TERRACE))
    expect(runBands).not.toHaveBeenCalled()
  })

  it.each(WAYS)('is the plain body where a side is longer than a run may reach, and nothing is cut for it: $name', (way) => {
    const long: Size3 = { width: 2 * RUN_LIMITS.reach + 0.2, depth: 300, height: 2 }
    expect(zone(way, long, laid('right'))).toBe(zone(way, long))
    expect(runBands).not.toHaveBeenCalled()
    // Across its short side the same zone runs.
    expect(zone(way, long, laid('down')).fill.hasAttribute('color')).toBe(true)
  })
})

describe('what the floors that run cost', () => {
  it.each(WAYS)('builds one body for 2,000 zones of one size and one run, and a second for a second run: $name', (way) => {
    const size: Size3 = { width: 431, depth: 277, height: 2 }
    const first = zone(way, size, laid('right'))
    for (let k = 1; k < 2000; k++) expect(zone(way, { ...size }, laid('right'))).toBe(first)
    expect(runBands).toHaveBeenCalledTimes(1)
    const second = zone(way, size, laid('up'))
    expect(second).not.toBe(first)
    for (let k = 1; k < 2000; k++) expect(zone(way, { ...size }, laid('up'))).toBe(second)
    expect(runBands).toHaveBeenCalledTimes(2)
  })

  it.each([
    [300, 200],
    [2000, 1400],
    [2 * RUN_LIMITS.reach, 2 * RUN_LIMITS.reach],
  ])('cuts a floor of %s by %s into 236 triangles, whichever way it runs', (width, depth) => {
    const size: Size3 = { width, depth, height: 2 }
    const counted = FILL_DIRECTIONS.map((direction) => capTriangles(zone(WAYS[0], size, laid(direction)).fill, size.height).length)
    expect(counted).toEqual([236, 236, 236, 236])
    expect(capTriangles(zone(WAYS[0], size).fill, size.height).length).toBeLessThan(236)
  })
})
