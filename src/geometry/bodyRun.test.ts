import { createHash } from 'node:crypto'
import { Color as LinearColor } from 'three'
import type { BufferGeometry } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RUN_LIMITS, colourAt, middleOf } from '../art/run'
import type { Run } from '../art/run'
import { createNode } from '../model/defaults'
import { FILL_DIRECTIONS, shapeFillRun, withFillRun } from '../model/fillRun'
import type { FillDirection, RunInSeat } from '../model/fillRun'
import type { Color, ShapeKind, Size3 } from '../model/types'
import { bodyRun } from './bodyRun'
import { runBands } from './runBands'
import { nodeGeometry, nodeParts, releaseNodeParts, retainNodeParts } from './shapes3d'
import type { NodeParts } from './shapes3d'

vi.mock('./runBands', async (original) => {
  const actual = await original<typeof import('./runBands')>()
  return { ...actual, runBands: vi.fn(actual.runBands) }
})

/** A fill from a pale sand into a deep harbour blue. */
const SAND: Color = '#fff4d6'
const HARBOUR: Color = '#243b6b'
const PLAIN_KINDS: ShapeKind[] = ['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram']
const OTHER_KINDS: ShapeKind[] = ['cylinder', 'note', 'cloud', 'person', 'image', 'zone']

const SLAB: Size3 = { width: 200, depth: 100, height: 24 }
/** Where the rounded edge of the slab begins: its height less the radius of the edge. */
const WALL_TOP = 24 - 2.4

/** The run that a shape of a kind draws when a hand lays these two colours in a direction. */
function laid(kind: ShapeKind, direction: FillDirection, from: Color = SAND, to: Color = HARBOUR): RunInSeat {
  const run = shapeFillRun({ kind, style: withFillRun(createNode({ id: 'slab', kind, layerId: 'deck' }).style, { from, to, direction }) })
  if (!run) throw new Error(`a ${kind} draws no run`)
  return run
}

/** Where each direction starts and ends on the slab, in the body's own (x, z): downward starts at the far side, the least z. */
const ENDS: Record<FillDirection, [number, number, number, number]> = {
  down: [0, -50, 0, 50],
  right: [-100, 0, 100, 0],
  up: [0, 50, 0, -50],
  left: [100, 0, -100, 0],
}

function onSlab(direction: FillDirection): Run {
  const [x1, y1, x2, y2] = ENDS[direction]
  return { kind: 'linear', x1, y1, x2, y2, stops: [{ offset: 0, color: SAND }, { offset: 1, color: HARBOUR }] }
}

/** A colour as a geometry keeps it: linear, in single precision. */
function linear(hex: Color): number[] {
  const c = new LinearColor(hex)
  return [c.r, c.g, c.b].map(Math.fround)
}

interface Corner {
  at: number[]
  color: number[]
}

function corners(geometry: BufferGeometry): Corner[] {
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  return Array.from({ length: position.count }, (_, k) => ({
    at: [position.getX(k), position.getY(k), position.getZ(k)],
    color: [color.getX(k), color.getY(k), color.getZ(k)],
  }))
}

const near = (color: number[], wanted: number[], within = 0.012): boolean => color.every((channel, k) => Math.abs(channel - wanted[k]) < within)
const triangles = (geometry: BufferGeometry): number => geometry.getIndex()!.count / 3
const cornerCount = (geometry: BufferGeometry): number => geometry.getAttribute('position').count
const bearsColours = (parts: NodeParts): boolean => [parts.fill, parts.rim, parts.trim].some((geometry) => geometry?.hasAttribute('color'))

/** The colour that a top shows at a place: the colours of the three corners of the triangle that holds it, blended. */
function colourOnTop(geometry: BufferGeometry, x: number, z: number, top: number): number[] {
  const all = corners(geometry)
  const index = geometry.getIndex()!
  for (let k = 0; k < index.count; k += 3) {
    const [a, b, c] = [index.getX(k), index.getX(k + 1), index.getX(k + 2)].map((corner) => all[corner])
    if (![a, b, c].every((corner) => Math.abs(corner.at[1] - top) < 1e-6)) continue
    const area = (b.at[0] - a.at[0]) * (c.at[2] - a.at[2]) - (b.at[2] - a.at[2]) * (c.at[0] - a.at[0])
    const wb = ((x - a.at[0]) * (c.at[2] - a.at[2]) - (z - a.at[2]) * (c.at[0] - a.at[0])) / area
    const wc = ((b.at[0] - a.at[0]) * (z - a.at[2]) - (b.at[2] - a.at[2]) * (x - a.at[0])) / area
    if (wb < -1e-9 || wc < -1e-9 || wb + wc > 1 + 1e-9) continue
    return a.color.map((channel, n) => channel * (1 - wb - wc) + b.color[n] * wb + c.color[n] * wc)
  }
  throw new Error(`no triangle of the top holds ${x}, ${z}`)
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

/** The digests of the six plain kinds on the slab with a line 2 wide, made before a fill could run. */
const AS_IT_WAS = ['197b2d72b5965fe4', '96228b99c44bd8fa', '5bc19e9e3d3a109f', '82b6fd2f916036eb', 'a59b362efabc179b', '2ffd4d93daaa0659']

beforeEach(() => {
  vi.mocked(runBands).mockClear()
})

describe('the run of a shape in the units of its body', () => {
  it.each(FILL_DIRECTIONS)('starts and ends where the flat view shows it: %s', (direction) => {
    const { x1, y1, x2, y2 } = bodyRun(laid('box', direction), SLAB)!
    expect([x1, y1, x2, y2]).toEqual(ENDS[direction])
  })

  it('is none where both colours are the same and where a side is longer than a run may reach', () => {
    expect(bodyRun(laid('box', 'right', SAND, SAND.toUpperCase()), SLAB)).toBeNull()
    expect(bodyRun(laid('box', 'right'), { width: 2 * RUN_LIMITS.reach + 1, depth: 100 })).toBeNull()
    expect(bodyRun(laid('box', 'right'), { width: 2 * RUN_LIMITS.reach, depth: 100 })).not.toBeNull()
  })
})

describe('the body of a plain shape whose fill runs', () => {
  it.each(FILL_DIRECTIONS)('bears at nine points of its top the colour of the run at that place: %s', (direction) => {
    const { fill } = nodeParts('box', SLAB, 0, undefined, undefined, laid('box', direction))
    const run = onSlab(direction)
    for (const across of [1 / 6, 1 / 2, 5 / 6]) {
      for (const down of [1 / 6, 1 / 2, 5 / 6]) {
        const x = (across - 0.5) * SLAB.width
        const z = (down - 0.5) * SLAB.depth
        expect(near(colourOnTop(fill, x, z, SLAB.height), linear(colourAt(run, x, z)))).toBe(true)
      }
    }
    // The middle of the top is the middle of the run: the one colour of the shape.
    expect(near(colourOnTop(fill, 0, 0, SLAB.height), linear(middleOf(run)))).toBe(true)
  })

  it.each([0, 1.5])('bears on its rounded edge the colour of the run at each place, and the middle on its walls and its underside: a line %s wide', (line) => {
    const run = onSlab('right')
    const all = corners(nodeParts('box', SLAB, line, undefined, undefined, laid('box', 'right')).fill)
    const middle = linear(middleOf(run))
    const above = all.filter((corner) => corner.at[1] > WALL_TOP + 1e-3)
    expect(above.length).toBeGreaterThan(16)
    for (const corner of above) expect(near(corner.color, linear(colourAt(run, corner.at[0], corner.at[2])))).toBe(true)
    const below = all.filter((corner) => corner.at[1] < WALL_TOP - 1e-3)
    expect(below.some((corner) => corner.at[1] === 0)).toBe(true)
    for (const corner of below) expect(corner.color).toEqual(middle)
    // Where the wall ends the edge begins: with no line each place has a corner of the wall and one of the edge.
    const foot = all.filter((corner) => Math.abs(corner.at[1] - WALL_TOP) <= 1e-3)
    const ofWall = foot.filter((corner) => corner.color.join() === middle.join())
    expect(ofWall.length).toBe(line > 0 ? foot.length : foot.length / 2)
    for (const corner of foot) {
      if (!ofWall.includes(corner)) expect(near(corner.color, linear(colourAt(run, corner.at[0], corner.at[2])))).toBe(true)
    }
    // With no line the edge reaches the two ends of the run and bears the two colours themselves there.
    const edge = [...foot, ...above].map((corner) => corner.color.join())
    expect(edge.includes(linear(SAND).join())).toBe(line === 0)
    expect(edge.includes(linear(HARBOUR).join())).toBe(line === 0)
  })

  it.each(PLAIN_KINDS)('runs on a %s', (kind) => {
    const run = onSlab('down')
    const parts = nodeParts(kind, SLAB, 2, undefined, undefined, laid(kind, 'down'))
    expect(parts.fill.hasAttribute('color')).toBe(true)
    expect(parts.rim?.hasAttribute('color')).toBe(false)
    const top = corners(parts.fill).filter((corner) => corner.at[1] === SLAB.height)
    for (const corner of top) expect(near(corner.color, linear(colourAt(run, corner.at[0], corner.at[2])))).toBe(true)
    expect(new Set(top.map((corner) => corner.color.join())).size).toBeGreaterThanOrEqual(RUN_LIMITS.bands)
  })

  it('has not one point more on its outline: its walls, its edge, its line and its details are those of the plain body', () => {
    for (const kind of PLAIN_KINDS) {
      for (const line of [0, 1.5, 4]) {
        const plain = nodeParts(kind, SLAB, line)
        const runs = nodeParts(kind, SLAB, line, undefined, undefined, laid(kind, 'right'))
        const under = (geometry: BufferGeometry) => {
          const position = geometry.getAttribute('position')
          const places: string[] = []
          for (let k = 0; k < position.count; k++) if (position.getY(k) < SLAB.height) places.push(`${position.getX(k)} ${position.getY(k)} ${position.getZ(k)}`)
          return places
        }
        expect(under(runs.fill)).toEqual(under(plain.fill))
        expect(runs.rim?.getAttribute('position').array).toEqual(plain.rim?.getAttribute('position').array)
        expect(runs.trim).toBe(plain.trim)
        // What it has more are corners of its top alone, where the cuts cross it.
        expect(cornerCount(runs.fill)).toBeGreaterThan(cornerCount(plain.fill))
      }
    }
  })
})

describe('a body that does not run', () => {
  it('is the object of before for whoever hands no run, bears no colour and is built to the bit as before', () => {
    for (const kind of [...PLAIN_KINDS, ...OTHER_KINDS]) {
      const parts = nodeParts(kind, SLAB, 2)
      expect(nodeParts(kind, SLAB, 2, undefined, undefined, undefined)).toBe(parts)
      expect(bearsColours(parts)).toBe(false)
    }
    expect(PLAIN_KINDS.map((kind) => digest(nodeParts(kind, SLAB, 2)))).toEqual(AS_IT_WAS)
  })

  it('stays what it was beside a body of the same size that runs: the whole body that asks with no line and no run', () => {
    const whole = nodeGeometry('box', SLAB)
    const runs = nodeParts('box', SLAB, 0, undefined, undefined, laid('box', 'left'))
    expect(runs.fill).not.toBe(whole)
    expect(nodeGeometry('box', SLAB)).toBe(whole)
    expect(whole.hasAttribute('color')).toBe(false)
  })

  it.each(OTHER_KINDS)('is the plain body of a %s that is handed a run', (kind) => {
    expect(nodeParts(kind, SLAB, 2, undefined, undefined, laid('box', 'right'))).toBe(nodeParts(kind, SLAB, 2))
    expect(runBands).not.toHaveBeenCalled()
  })

  it('is the plain body where both colours of the run are the same', () => {
    expect(nodeParts('box', SLAB, 2, undefined, undefined, laid('box', 'up', HARBOUR, HARBOUR))).toBe(nodeParts('box', SLAB, 2))
    expect(runBands).not.toHaveBeenCalled()
  })

  it('is the plain body where a side is longer than a run may reach, and nothing is cut for it', () => {
    const long: Size3 = { width: 2 * RUN_LIMITS.reach + 0.2, depth: 80, height: 24 }
    expect(nodeParts('box', long, 2, undefined, undefined, laid('box', 'right'))).toBe(nodeParts('box', long, 2))
    expect(runBands).not.toHaveBeenCalled()
    // Across its short side the same shape runs.
    expect(nodeParts('box', long, 2, undefined, undefined, laid('box', 'down')).fill.hasAttribute('color')).toBe(true)
  })
})

describe('what the bodies that run cost', () => {
  it('builds one body for 2,000 boxes of one size and one run', () => {
    const size: Size3 = { width: 333, depth: 77, height: 24 }
    const first = nodeParts('box', size, 2, undefined, undefined, laid('box', 'right'))
    for (let k = 1; k < 2000; k++) expect(nodeParts('box', { ...size }, 2, undefined, undefined, laid('box', 'right'))).toBe(first)
    expect(runBands).toHaveBeenCalledTimes(1)
  })

  it('builds a body for each pair of colours, each of 80 triangles beside 36, and drops those that nobody holds past the bound of the store', () => {
    const size: Size3 = { width: 311, depth: 99, height: 24 }
    const plain = nodeParts('box', size, 0).fill
    expect([triangles(plain), cornerCount(plain)]).toEqual([36, 56])
    let dropped = 0
    const built: NodeParts[] = []
    for (let k = 0; k < 2000; k++) {
      const parts = nodeParts('box', size, 0, undefined, undefined, laid('box', 'right', `#${(0x100000 + k).toString(16)}`, '#ffffff'))
      parts.fill.addEventListener('dispose', () => dropped++)
      // The first five are on a stage: held.
      if (k < 5) retainNodeParts(parts)
      built.push(parts)
    }
    expect(new Set(built).size).toBe(2000)
    expect(runBands).toHaveBeenCalledTimes(2000)
    for (const parts of built) expect([triangles(parts.fill), cornerCount(parts.fill)]).toEqual([80, 89])
    // The store keeps 240 bodies that nobody holds, and the five that are held beside them.
    expect(dropped).toBeGreaterThanOrEqual(2000 - 240 - 5)
    expect(dropped).toBeLessThanOrEqual(2000 - 5)
    for (const parts of built.slice(0, 5)) {
      expect(nodeParts('box', size, 0, undefined, undefined, laid('box', 'right', `#${(0x100000 + built.indexOf(parts)).toString(16)}`, '#ffffff'))).toBe(parts)
      releaseNodeParts(parts)
    }
  })
})
