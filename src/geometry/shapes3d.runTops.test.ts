import { createHash } from 'node:crypto'
import { Color as LinearColor } from 'three'
import type { BufferGeometry } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { paintedArtwork, parseArtwork, shapeThemes, themeArtId } from '../art'
import type { Artwork } from '../art'
import { lookArtwork } from '../art/registry'
import type { ReliefLayer } from '../art/relief'
import { RUN_LIMITS, colourAt } from '../art/run'
import { pictureInOneColour } from '../export/flat/runsOff'
import { CONCEPTS, createNode } from '../model/defaults'
import type { Color, Size3 } from '../model/types'
import { runBands } from './runBands'
import { artworkGeometry, artworkParts } from './shapes3d'
import type { ArtworkParts } from './shapes3d'

vi.mock('./runBands', async (original) => {
  const actual = await original<typeof import('./runBands')>()
  return { ...actual, runBands: vi.fn(actual.runBands) }
})

/**
 * A pennant 120 by 60: a body, a frame with a hole, a see-through disc and a line. `fills` are what the body, the
 * frame and the disc say as their fill; `head` is what stands before them (the gradients).
 */
function pennant(fills: readonly [string, string, string], head = ''): string {
  return [
    `<svg viewBox="0 0 120 60">${head}`,
    `<rect x="6" y="4" width="108" height="52" data-role="body" fill="${fills[0]}"/>`,
    `<path d="M40 15 H80 V45 H40 Z M50 22 V38 H70 V22 Z" fill-rule="evenodd" fill="${fills[1]}"/>`,
    `<circle cx="95" cy="15" r="6" opacity="0.5" fill="${fills[2]}"/>`,
    '<path d="M12 50 L30 50" fill="none" stroke="#111111" stroke-width="2"/></svg>',
  ].join('')
}

const gradient = (id: string, ends: string, stops: Array<[number, string]>): string =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" ${ends}>${stops.map(([offset, colour]) => `<stop offset="${offset}" stop-color="${colour}"/>`).join('')}</linearGradient>`

const HEAD = [
  '<defs>',
  gradient('p', 'x1="20" y1="10" x2="100" y2="50"', [[0, '#23395d'], [0.3, '#f2a65a'], [0.8, '#5fad56'], [1, '#f7f3e3']]),
  gradient('q', 'x1="40" y1="30" x2="80" y2="30"', [[0, '#ffffff'], [1, '#8e24aa']]),
  gradient('r', 'x1="89" y1="15" x2="101" y2="15"', [[0, '#ff7043'], [1, '#26c6da']]),
  '</defs>',
].join('')

function art(svg: string): Artwork {
  const { artwork } = parseArtwork(svg)
  if (!artwork) throw new Error('not artwork')
  return artwork
}

/** The pennant whose three fills run, and the same pennant in the middle colours of the three runs. */
const RUNNING = art(pennant(['url(#p)', 'url(#q)', 'url(#r)'], HEAD))
const [BODY, FRAME, DISC] = RUNNING.elements.map((element) => element.fill ?? '')
const PLAIN = art(pennant([BODY, FRAME, DISC]))

const TWICE: Size3 = { width: 240, depth: 120, height: 16 }
/** Room is left at the left and the right: the picture stands at its own size in the middle. */
const ROOMY: Size3 = { width: 300, depth: 60, height: 16 }

function linear(hex: string): number[] {
  const c = new LinearColor(hex)
  // As a geometry keeps it: in single precision.
  return [c.r, c.g, c.b].map(Math.fround)
}

interface Corner {
  at: number[]
  normal: number[]
  color: number[]
}

function corners(geometry: BufferGeometry | null): Corner[] {
  if (!geometry) return []
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const color = geometry.getAttribute('color')
  return Array.from({ length: position.count }, (_, k) => ({
    at: [position.getX(k), position.getY(k), position.getZ(k)],
    normal: [normal.getX(k), normal.getY(k), normal.getZ(k)],
    color: [color.getX(k), color.getY(k), color.getZ(k)],
  }))
}

/** The corners of the top of a layer's slab in the geometry that draws it; no two layers of the pennant are as tall. */
function topCorners(parts: ArtworkParts, layer: ReliefLayer): Corner[] {
  return corners(layer.opacity >= 1 ? parts.solid : parts.glass).filter((corner) => corner.normal[1] === 1 && Math.abs(corner.at[1] - layer.top) < 1e-4)
}

/** The colours that the corners facing one way bear, each once. */
function coloursFacing(geometry: BufferGeometry | null, up: -1 | 0): string[] {
  return [...new Set(corners(geometry).filter((corner) => corner.normal[1] === up).map((corner) => corner.color.join()))].sort()
}

/** The triangles of a geometry. */
const triangles = (geometry: BufferGeometry | null): number => (geometry?.getIndex()?.count ?? 0) / 3

/** Everything a geometry draws with, to the bit and in its order. */
function digest(parts: ArtworkParts): string {
  const hash = createHash('sha256')
  for (const geometry of [parts.solid, parts.ink, parts.glass]) {
    if (!geometry) {
      hash.update('none')
      continue
    }
    for (const name of ['position', 'normal', 'color']) hash.update(new Uint8Array(new Float32Array(geometry.getAttribute(name).array).buffer))
    hash.update(new Uint8Array(new Uint32Array(geometry.getIndex()?.array ?? []).buffer))
  }
  return hash.digest('hex').slice(0, 16)
}

/** The digests of the plain pennant twice as large, with room at two sides and in another fill, made before a top could run. */
const AS_IT_WAS = ['a16e8a31c79f0d5d', '3c9fa559263a77a0', '4f83d41c10446dd5']

const asIfNear = (color: number[], wanted: number[]): boolean => color.every((channel, k) => Math.abs(channel - wanted[k]) < 0.012)

describe('the top of a picture whose fill runs, on the stage', () => {
  it.each([
    ['in a shape twice as large', TWICE],
    ['in a shape that leaves room at two sides', ROOMY],
  ])('bears at each corner the colour of the run at its place, %s', (_, size) => {
    const parts = artworkParts(RUNNING, size)
    const layers = parts.relief.layers
    expect(layers.map((layer) => layer.run?.kind)).toEqual(['linear', 'linear', 'linear'])
    for (const layer of layers) {
      const run = layer.run
      if (!run) throw new Error('the layer does not run')
      const top = topCorners(parts, layer)
      expect(top.length).toBeGreaterThan(8)
      for (const corner of top) expect(asIfNear(corner.color, linear(colourAt(run, corner.at[0], corner.at[2])))).toBe(true)
      expect(new Set(top.map((corner) => corner.color.join())).size).toBeGreaterThanOrEqual(RUN_LIMITS.bands)
    }
    // The body's run reaches from 20 to 100 of 120: its top is cut at both ends, so both end colours stand on it.
    const bodyTop = topCorners(parts, layers[0]).map((corner) => corner.color.join())
    expect(bodyTop).toContain(linear('#23395d').join())
    expect(bodyTop).toContain(linear('#f7f3e3').join())
  })

  it('keeps the walls in the middle colour of the run and every underside in the colour of the body', () => {
    const parts = artworkParts(RUNNING, TWICE)
    // The walls of the body and of the frame, then those of the see-through disc.
    expect(coloursFacing(parts.solid, 0)).toEqual([linear(BODY).join(), linear(FRAME).join()].sort())
    expect(coloursFacing(parts.glass, 0)).toEqual([linear(DISC).join()])
    expect(coloursFacing(parts.solid, -1)).toEqual([linear(BODY).join()])
    // A see-through slab has no underside, as before.
    expect(coloursFacing(parts.glass, -1)).toEqual([])
  })

  it('differs from the same picture with no gradient in its tops alone', () => {
    const running = artworkParts(RUNNING, TWICE)
    const plain = artworkParts(PLAIN, TWICE)
    const notUp = (corner: Corner): boolean => corner.normal[1] !== 1
    expect(corners(running.solid).filter(notUp)).toEqual(corners(plain.solid).filter(notUp))
    expect(corners(running.ink)).toEqual(corners(plain.ink))
    expect(triangles(running.solid)).toBeGreaterThan(triangles(plain.solid))
    expect(running.height).toBe(plain.height)
  })

  it('is in the one geometry of the whole shape too', () => {
    const node = createNode({ layerId: 'l', artSvg: pennant(['url(#p)', 'url(#q)', 'url(#r)'], HEAD), size: TWICE })
    const colours = new Set(corners(artworkGeometry(node)).map((corner) => corner.color.join()))
    expect(colours.has(linear('#23395d').join())).toBe(true)
    expect(colours.has(linear('#f7f3e3').join())).toBe(true)
  })
})

describe('a picture with no gradient, on the stage', () => {
  it('has the triangles that it had, in their order: positions, normals, colours and indices of the solid, the ink and the glass', () => {
    const made = [artworkParts(PLAIN, TWICE), artworkParts(PLAIN, ROOMY), artworkParts(PLAIN, TWICE, '#c2185b')].map(digest)
    expect(made).toEqual(AS_IT_WAS)
  })

  it('never asks for a cut: not one picture of a shipped set', () => {
    vi.mocked(runBands).mockClear()
    let pictures = 0
    for (const theme of shapeThemes()) {
      for (const concept of CONCEPTS) {
        const picture = lookArtwork(themeArtId(theme.id, concept.id))
        if (!picture) continue
        pictures++
        expect(artworkParts(picture, { width: 96, depth: 96, height: 24 }).relief.layers.some((layer) => 'run' in layer)).toBe(false)
      }
    }
    expect(pictures).toBeGreaterThan(CONCEPTS.length)
    expect(runBands).not.toHaveBeenCalled()
    artworkParts(PLAIN, { width: 121, depth: 61, height: 16 })
    expect(runBands).not.toHaveBeenCalled()
    artworkParts(RUNNING, { width: 121, depth: 61, height: 16 })
    expect(runBands).toHaveBeenCalled()
  })
})

describe('a body in another colour than its picture’s', () => {
  const oneColourTop = (parts: ArtworkParts, layer: ReliefLayer, colour: Color): void => {
    const top = topCorners(parts, layer)
    expect(top.length).toBeGreaterThan(0)
    for (const corner of top) expect(corner.color).toEqual(linear(colour))
  }

  it('has a top of one colour in a fill of the person’s, with the triangles of the picture with no gradient', () => {
    const parts = artworkParts(RUNNING, TWICE, '#c2185b')
    const [body, frame] = parts.relief.layers
    expect('run' in body).toBe(false)
    oneColourTop(parts, body, '#c2185b')
    // The frame is no body: it runs on.
    expect(frame.run).toBeDefined()
    const plain = artworkParts(PLAIN, TWICE, '#c2185b')
    expect(topCorners(parts, body)).toEqual(topCorners(plain, plain.relief.layers[0]))
  })

  it('runs again once the middle colour of the run is its fill again, however it is written', () => {
    const parts = artworkParts(RUNNING, TWICE, BODY.toUpperCase())
    expect(parts.relief.layers[0].run).toBeDefined()
    expect(new Set(topCorners(parts, parts.relief.layers[0]).map((corner) => corner.color.join())).size).toBeGreaterThan(RUN_LIMITS.bands)
  })

  it.each([
    ['icons in one colour', { iconMode: 'mono' }],
    ['icons as outlines', { iconMode: 'outline' }],
  ] as const)('is one colour a layer with %s', (_, style) => {
    const node = createNode({ layerId: 'l', artSvg: pennant(['url(#p)', 'url(#q)', 'url(#r)'], HEAD), size: TWICE, style })
    const painted = paintedArtwork(node, '#ffffff')
    if (!painted) throw new Error('no picture')
    const parts = artworkParts(painted, TWICE, node.style.fill)
    for (const layer of parts.relief.layers) expect('run' in layer).toBe(false)
  })
})

describe('a mark in a mark colour', () => {
  /** The pennant with its frame as the mark that is drawn on the body. */
  const signed = pennant(['url(#p)', 'url(#q)', 'url(#r)'], HEAD).replace('fill-rule="evenodd"', 'fill-rule="evenodd" data-role="mark"')
  const frameOf = (style: { markColor?: Color }): { parts: ArtworkParts; frame: ReliefLayer } => {
    const node = createNode({ layerId: 'l', artSvg: signed, size: TWICE, style })
    const painted = paintedArtwork(node, '#ffffff')
    if (!painted) throw new Error('no picture')
    const parts = artworkParts(painted, TWICE, node.style.fill)
    return { parts, frame: parts.relief.layers[1] }
  }

  it('has a top of that one colour, and runs where the mark wears the colour it was drawn in', () => {
    const drawn = frameOf({})
    expect(drawn.frame.role).toBe('mark')
    expect(drawn.frame.run).toBeDefined()
    const { parts, frame } = frameOf({ markColor: '#101820' })
    expect('run' in frame).toBe(false)
    const top = topCorners(parts, frame)
    expect(top.length).toBeGreaterThan(0)
    for (const corner of top) expect(corner.color).toEqual(linear('#101820'))
  })
})

describe('the geometry kept for a picture', () => {
  it('is never that of a picture that runs for one that does not, nor the other way round', () => {
    const size: Size3 = { width: 132, depth: 66, height: 16 }
    const running = artworkParts(RUNNING, size)
    // The same picture object in a colour of the person's, and its copy without runs for a writer of one colour.
    const recoloured = artworkParts(RUNNING, size, '#c2185b')
    const told: string[] = []
    const flat = pictureInOneColour(RUNNING, BODY, 'n1', (why) => void told.push(why))
    const oneColour = artworkParts(flat, size, BODY)
    expect(told).toEqual(['run-one-colour'])
    expect(artworkParts(RUNNING, size)).toBe(running)
    expect(artworkParts(RUNNING, size, BODY)).not.toBe(oneColour)
    expect(recoloured).not.toBe(running)
    expect(oneColour).not.toBe(running)
    expect(digest(oneColour)).toBe(digest(artworkParts(PLAIN, size)))
    expect(digest(running)).not.toBe(digest(oneColour))
    expect(triangles(recoloured.solid)).toBeLessThan(triangles(running.solid))
  })
})

/** The triangles of a geometry that face up: the tops of its slabs. */
function topTriangles(geometry: BufferGeometry | null): number {
  const index = geometry?.getIndex()
  const normal = geometry?.getAttribute('normal')
  let count = 0
  for (let k = 0; index && normal && k < index.count; k += 3) if (normal.getY(index.getX(k)) === 1) count++
  return count
}

const EIGHT_STOPS: Array<[number, string]> = [0.04, 0.17, 0.26, 0.39, 0.48, 0.63, 0.77, 0.94].map((offset, k) => [offset, k % 2 ? '#1b998b' : '#f46036'])

/** One element of a made picture: its gradient, and the element in a fill. */
interface Piece {
  head: string
  drawn: (fill: string) => string
}

/** A picture of pieces whose fills run, and the same picture in the middle colours of the runs. */
function withAndWithout(box: string, pieces: Piece[]): { running: Artwork; plain: Artwork } {
  const running = art(`<svg viewBox="${box}"><defs>${pieces.map((piece) => piece.head).join('')}</defs>${pieces.map((piece, k) => piece.drawn(`url(#g${k})`)).join('')}</svg>`)
  expect(running.elements.filter((element) => element.run)).toHaveLength(pieces.length)
  return { running, plain: art(`<svg viewBox="${box}">${pieces.map((piece, k) => piece.drawn(running.elements[k].fill ?? '')).join('')}</svg>`) }
}

/** The `k`th of bands that zigzag, one under another: every triangle of its top reaches across its whole run of eight stops. */
function zigzag(k: number, pairs: number): Piece {
  const y = 1 + k * 12
  const d = `M1 ${y}${'l1 9l1-9'.repeat(pairs)}v1${'l-1 9l-1-9'.repeat(pairs)}Z`
  return { head: gradient(`g${k}`, `x1="0" y1="${y + 2}" x2="0" y2="${y + 8}"`, EIGHT_STOPS), drawn: (fill) => `<path d="${d}" fill="${fill}"/>` }
}
const ZIGZAG_PAIRS = 990
const zigzagBox = (bands: number): string => `0 0 ${2 * ZIGZAG_PAIRS + 3} ${2 + bands * 12}`

/** The `k`th of combs, one under another, each of as many teeth as the data of one path holds; its run is `ends` long, up its teeth. */
function comb(k: number, ends: (y: number) => string): Piece {
  const y = 1 + k * 11
  const d = `M1 ${y}v9${'h.2v-8h.2v8'.repeat(COMB_TEETH)}h.2v-9Z`
  return { head: gradient(`g${k}`, ends(y), EIGHT_STOPS), drawn: (fill) => `<path d="${d}" fill="${fill}"/>` }
}
const COMB_TEETH = 1815
const combBox = (combs: number): string => `0 0 ${Math.ceil(2 + COMB_TEETH * 0.4)} ${2 + combs * 11}`
const upTheTeeth = (y: number): string => `x1="1" y1="${y}" x2="1" y2="${y + 9}"`

const HEAVY_SIZE: Size3 = { width: 400, depth: 200, height: 12 }

describe('the tops of one picture that run', () => {
  it.each([
    ['sixteen bands that zigzag', () => withAndWithout(zigzagBox(16), Array.from({ length: 16 }, (_, k) => zigzag(k, ZIGZAG_PAIRS)))],
    ['fourteen combs', () => withAndWithout(combBox(14), Array.from({ length: 14 }, (_, k) => comb(k, upTheTeeth)))],
    ['one comb', () => withAndWithout(combBox(1), [comb(0, upTheTeeth)])],
  ])('add no more triangles than one picture may have of them, and no more than a fifth to a heavy body: %s', (_, made) => {
    const { running, plain } = made()
    const without = triangles(artworkParts(plain, HEAVY_SIZE).solid)
    const withRuns = triangles(artworkParts(running, HEAVY_SIZE).solid)
    expect(without).toBeGreaterThan(20_000)
    expect(withRuns - without).toBeLessThanOrEqual(RUN_LIMITS.topTriangles)
    expect(withRuns).toBeLessThanOrEqual(1.2 * without)
  })

  it('are taken in their order: each may have what the tops before it left', () => {
    const { running } = withAndWithout('0 0 208 128', sixtyRings())
    vi.mocked(runBands).mockClear()
    artworkParts(running, { width: 208, depth: 128, height: 12 })
    const calls = vi.mocked(runBands).mock
    expect(calls.calls).toHaveLength(60)
    let left: number = RUN_LIMITS.topTriangles
    calls.calls.forEach(([, , , most], k) => {
      expect(most).toBe(left)
      left -= (calls.results[k].value as ReturnType<typeof runBands>)?.faces.length ?? 0
    })
    expect(left).toBeLessThan(RUN_LIMITS.topTriangles)
  })

  it('leave a top that does not fit in its middle colour, whole, and a smaller top after it still runs', () => {
    const small: Piece = { head: gradient('g1', 'x1="4" y1="14" x2="40" y2="20"', EIGHT_STOPS), drawn: (fill) => `<rect x="4" y="14" width="36" height="8" fill="${fill}"/>` }
    const { running, plain } = withAndWithout(zigzagBox(2), [zigzag(0, ZIGZAG_PAIRS), small])
    vi.mocked(runBands).mockClear()
    const parts = artworkParts(running, HEAVY_SIZE)
    const cut = vi.mocked(runBands).mock.results.map((result) => (result.value as ReturnType<typeof runBands>)?.faces.length ?? 0)
    expect(cut[0]).toBe(0)
    expect(cut[1]).toBeGreaterThan(2)
    expect(topTriangles(parts.solid)).toBe(topTriangles(artworkParts(plain, HEAVY_SIZE).solid) - 2 + cut[1])
    // The band is one colour, the middle of its run; the small top bears the colours of its own.
    const tops = corners(parts.solid).filter((corner) => corner.normal[1] === 1)
    const middle = linear(running.elements[0].fill ?? '').join()
    expect(tops.filter((corner) => corner.color.join() === middle).length).toBeGreaterThanOrEqual(4 * ZIGZAG_PAIRS)
    expect(new Set(tops.map((corner) => corner.color.join())).size).toBeGreaterThanOrEqual(RUN_LIMITS.bands)
  })

  it('all run in a picture of three tops', () => {
    vi.mocked(runBands).mockClear()
    artworkParts(RUNNING, { width: 180, depth: 90, height: 16 })
    const cut = vi.mocked(runBands).mock.results.map((result) => (result.value as ReturnType<typeof runBands>)?.faces.length ?? 0)
    expect(cut).toHaveLength(3)
    for (const triangles of cut) expect(triangles).toBeGreaterThan(0)
    expect(cut[0] + cut[1] + cut[2]).toBeLessThan(RUN_LIMITS.topTriangles / 10)
  })
})

/** As many elements as a picture may hold, each a ring with a hole whose fill runs through eight stops. */
function sixtyRings(): Piece[] {
  return Array.from({ length: 60 }, (_, k) => {
    const x = 4 + (k % 10) * 20
    const y = 4 + Math.floor(k / 10) * 20
    return {
      head: gradient(`g${k}`, `x1="${x}" y1="${y}" x2="${x + 16}" y2="${y + 12}"`, EIGHT_STOPS),
      drawn: (fill: string) => `<path d="M${x} ${y} h16 v16 h-16 Z M${x + 5} ${y + 5} v6 h6 v-6 Z" fill-rule="evenodd" fill="${fill}"/>`,
    }
  })
}

describe('what a picture at the bound costs', () => {
  it('is at most twice the cuts and one for each triangle of its tops, and all its tops run', () => {
    const { running, plain } = withAndWithout('0 0 208 128', sixtyRings())
    expect(running.elements.filter((element) => element.run?.stops.length === 8)).toHaveLength(60)
    const size: Size3 = { width: 208, depth: 128, height: 14 }
    const without = topTriangles(artworkParts(plain, size).solid)
    vi.mocked(runBands).mockClear()
    const withRuns = topTriangles(artworkParts(running, size).solid)
    expect(without).toBe(60 * 8)
    expect(vi.mocked(runBands).mock.results.every((result) => result.value !== null)).toBe(true)
    expect(withRuns).toBeGreaterThan(without)
    expect(withRuns).toBeLessThanOrEqual((2 * RUN_LIMITS.cuts + 1) * without)
    expect(withRuns).toBeLessThanOrEqual(RUN_LIMITS.topTriangles)
  })

  it('is at most five triangles for one where the run is a thousandth as long as the teeth of a comb', () => {
    const { running, plain } = withAndWithout(combBox(1), [comb(0, (y) => `x1="0" y1="${y + 4}" x2="0" y2="${y + 4.001}"`)])
    const without = topTriangles(artworkParts(plain, HEAVY_SIZE).solid)
    const withRuns = topTriangles(artworkParts(running, HEAVY_SIZE).solid)
    expect(without).toBeGreaterThan(7_000)
    expect(withRuns).toBeGreaterThan(without)
    expect(withRuns).toBeLessThanOrEqual(5 * without)
  })
})
