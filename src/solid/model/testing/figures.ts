/**
 * FOR TESTS ALONE: model files and models that a case makes for itself (a cube, a ball of so many triangles, a
 * heap of triangles that belong to nothing), so that no case reads a file from anywhere.
 */
import { standOf } from '../stand'
import type { Triple, Up } from '../stand'
import type { StoodModel } from '../stored'

const HEAD = 84
const TRIANGLE = 50

/** A binary STL of these triangles (nine numbers each: x, y and z of three corners), as a program writes one. */
export function binaryStl(corners: ArrayLike<number>): Blob {
  const count = corners.length / 9
  const bytes = new Uint8Array(HEAD + TRIANGLE * count)
  const view = new DataView(bytes.buffer)
  view.setUint32(80, count, true)
  for (let at = 0; at < corners.length; at++) view.setFloat32(HEAD + TRIANGLE * Math.floor(at / 9) + 12 + 4 * (at % 9), corners[at], true)
  return new Blob([bytes])
}

/** A cube from the origin to (side, side, side): twelve triangles, wound outwards. */
export function cube(side = 1): number[] {
  const corner = (n: number): number[] => [n & 1 ? side : 0, n & 2 ? side : 0, n & 4 ? side : 0]
  const faces = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ]
  return faces.flatMap(([a, b, c, d]) => [...corner(a), ...corner(b), ...corner(c), ...corner(a), ...corner(c), ...corner(d)])
}

/** A ball about the origin, of `2 * around * (bands - 1)` triangles, none of them without an area. */
export function ball(around: number, bands: number, radius = 1): Float32Array {
  const corners = new Float32Array(9 * 2 * around * (bands - 1))
  const point = (band: number, step: number): Triple => {
    const [down, round] = [(Math.PI * band) / bands, (2 * Math.PI * step) / around]
    return [radius * Math.sin(down) * Math.cos(round), radius * Math.sin(down) * Math.sin(round), radius * Math.cos(down)]
  }
  let at = 0
  for (let band = 0; band < bands; band++) {
    for (let step = 0; step < around; step++) {
      const [a, b, c, d] = [point(band, step), point(band + 1, step), point(band + 1, step + 1), point(band, step + 1)]
      // At a pole two corners of the band are one point: the band is a row of single triangles there.
      if (band > 0) corners.set([...a, ...b, ...d], (at += 9) - 9)
      if (band < bands - 1) corners.set([...b, ...c, ...d], (at += 9) - 9)
    }
  }
  return corners
}

/** Triangles that belong to nothing: every corner anywhere in a cube of side 1, the same at every run. */
export function heap(triangles: number): Float32Array {
  const corners = new Float32Array(9 * triangles)
  let seed = 11
  for (let at = 0; at < corners.length; at++) corners[at] = (seed = (seed * 48271) % 2147483647) / 2147483647
  return corners
}

/** Corners held whole, standing on the lattice: what a reader hands on. */
export function standing(corners: ArrayLike<number>, up: Up): StoodModel {
  const low: Triple = [Infinity, Infinity, Infinity]
  const high: Triple = [-Infinity, -Infinity, -Infinity]
  for (let at = 0; at < corners.length; at++) {
    low[at % 3] = Math.min(low[at % 3], corners[at])
    high[at % 3] = Math.max(high[at % 3], corners[at])
  }
  const stand = standOf(low, high, up)
  if (!stand) throw new Error('These corners are all one point.')
  const laid = new Uint16Array(corners.length)
  for (let at = 0; at < corners.length; at += 3) stand.lay(corners[at], corners[at + 1], corners[at + 2], laid, at)
  return { corners: laid, box: stand.box, had: corners.length / 9 }
}

/** How a text STL is written: the name after `solid`, whether it ends with `endsolid`, and its line ends. */
export interface TextStlWays {
  name?: string
  ends?: boolean
  lineEnd?: string
}

/** A text STL of these triangles, as a program writes one: every number as short as reads back to the same number. */
export function textStl(corners: ArrayLike<number>, { name = 'model', ends = true, lineEnd = '\n' }: TextStlWays = {}): string {
  const lines = [`solid ${name}`]
  for (let at = 0; at < corners.length; at += 9) {
    lines.push('  facet normal 0 0 0', '    outer loop')
    for (let corner = at; corner < at + 9; corner += 3) lines.push(`      vertex ${corners[corner]} ${corners[corner + 1]} ${corners[corner + 2]}`)
    lines.push('    endloop', '  endfacet')
  }
  if (ends) lines.push(`endsolid ${name}`)
  return lines.join(lineEnd) + lineEnd
}

/** A file of `size` bytes that begins with `first` and is `line` over and over after it; no more of it is ever made than the stretch asked. */
export function endless(first: string, line: string, size: number): { file: Blob; asked: Array<[number, number]> } {
  const [head, once] = [new TextEncoder().encode(first), new TextEncoder().encode(line)]
  const asked: Array<[number, number]> = []
  const slice = (from: number, to: number): Blob => {
    asked.push([from, to])
    const bytes = new Uint8Array(Math.min(to, size) - from)
    for (let at = 0; at < bytes.length; at++) bytes[at] = from + at < head.length ? head[from + at] : once[(from + at - head.length) % once.length]
    return new Blob([bytes])
  }
  return { file: { size, slice } as unknown as Blob, asked }
}

/** An OBJ of these triangles, as a program writes one: a vertex for every corner, then a face for every triangle. */
export function objText(corners: ArrayLike<number>): string {
  const lines = ['# an OBJ made by a case']
  for (let at = 0; at < corners.length; at += 3) lines.push(`v ${corners[at]} ${corners[at + 1]} ${corners[at + 2]}`)
  for (let at = 0; at < corners.length / 3; at += 3) lines.push(`f ${at + 1} ${at + 2} ${at + 3}`)
  return `${lines.join('\n')}\n`
}

/** A file of materials: each name with its colour, three numbers from 0 to 1. */
export function mtlText(materials: Record<string, readonly number[]>): string {
  return Object.entries(materials)
    .map(([name, colour]) => `newmtl ${name}\nKd ${colour.join(' ')}\n`)
    .join('\n')
}

/** A file that writes down every stretch of its bytes that is asked of it; `size` may say more than it holds. */
export function watched(file: Blob, size = file.size): { file: Blob; asked: Array<[number, number]> } {
  const asked: Array<[number, number]> = []
  const slice = (from: number, to: number): Blob => {
    asked.push([from, to])
    return file.slice(from, to)
  }
  return { file: { size, slice } as unknown as Blob, asked }
}
