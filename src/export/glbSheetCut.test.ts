import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheetShape } from '../model/layerSheet'
import type { SheetShape } from '../model/layerSheet'
import { sheetOutline } from '../model/sheetPlace'
import type { ArchDocument } from '../model/types'
import { layerSheet, stackSheet } from '../scene/stage/sheets/sheetBox'
import { buildGlb, GLB_SCALE } from './glb'
import { readMesh, withFileReader } from './testing/glbFile'
import type { MeshRead } from './testing/glbFile'

/*
 * The glass of a layer in a 3D model file: cut by the outline of the layer's sheet where the layer says one, the
 * box that it was where it says none. Every row reads the file back from its bytes.
 */

/** A made-up yard of five layers, one above the other, each with two shapes that stand apart; `shapes`: the outline of each sheet. */
function yard(shapes: readonly SheetShape[]): ArchDocument {
  const doc = createDocument('Yard')
  doc.layers[0].name = 'Depot'
  for (const [i, name] of ['Intake', 'Sorting', 'Dispatch', 'Gate'].entries()) doc.layers.push(createLayer(name, i + 1, `l_${i + 1}`))
  doc.layers.forEach((layer, i) => {
    keepSheetShape(layer, shapes[i])
    for (const [n, x] of [-160 - 40 * i, 200].entries()) {
      const node = createNode({ id: `n_${i}_${n}`, layerId: layer.id, x, z: 60 * n - 20 * i, label: `${layer.name} ${n + 1}` })
      doc.nodes[node.id] = node
    }
  })
  return doc
}

const ALL: readonly SheetShape[] = ['square', 'circle', 'diamond', 'hexagon', 'rounded']

async function bytesOf(doc: ArchDocument, options: Parameters<typeof buildGlb>[1] = {}): Promise<Uint8Array> {
  return new Uint8Array(await (await buildGlb(doc, { sheets: true, ...options })).arrayBuffer())
}

type Corner = number[]
const minus = (a: Corner, b: Corner): Corner => a.map((value, i) => value - b[i])
const cross = (a: Corner, b: Corner): Corner => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Corner, b: Corner): number => a.reduce((sum, value, i) => sum + value * b[i], 0)

/** Twice the face of each triangle of a mesh, as the arrow that stands on its front. */
function fronts(mesh: MeshRead): Corner[] {
  return mesh.triangles.map(([a, b, c]) => cross(minus(mesh.positions[b], mesh.positions[a]), minus(mesh.positions[c], mesh.positions[a])))
}

/** The least and the most of the corners of a mesh on each axis. */
function reach(mesh: MeshRead): { min: Corner; max: Corner } {
  const axis = (pick: (...values: number[]) => number) => [0, 1, 2].map((i) => pick(...mesh.positions.map((corner) => corner[i])))
  return { min: axis(Math.min), max: axis(Math.max) }
}

/** How many sides of the triangles of a mesh are not met by the same side of one other triangle, walked the other way: none in a closed skin. */
function openSides(mesh: MeshRead): number {
  const key = (corner: Corner) => corner.map((value) => value.toFixed(6)).join(' ')
  const walked = new Map<string, number>()
  for (const triangle of mesh.triangles) {
    triangle.forEach((from, i) => {
      const side = `${key(mesh.positions[from])} > ${key(mesh.positions[triangle[(i + 1) % 3]])}`
      walked.set(side, (walked.get(side) ?? 0) + 1)
    })
  }
  return [...walked].filter(([side, times]) => times !== 1 || walked.get(side.split(' > ').reverse().join(' > ')) !== 1).length
}

/** What holds of a mesh that a program of a stranger can take: whole triangles, fronts outward, a closed skin, true bounds. */
function expectSound(mesh: MeshRead): void {
  const { min, max } = reach(mesh)
  expect(mesh.min).toEqual(min)
  expect(mesh.max).toEqual(max)
  expect(mesh.triangles.flat().every((index) => Number.isInteger(index) && index < mesh.positions.length)).toBe(true)
  const middle = min.map((least, i) => (least + max[i]) / 2)
  const thin = (max[1] - min[1]) ** 2 * 1e-3
  for (const [i, front] of fronts(mesh).entries()) {
    const [a, b, c] = mesh.triangles[i]
    expect(Math.hypot(...front), `triangle ${i} is empty`).toBeGreaterThan(thin)
    // The front of a triangle is the side its corners say, and it looks away from the middle of the pane.
    for (const corner of [a, b, c]) expect(dot(front, mesh.normals[corner]), `triangle ${i} against its corners`).toBeGreaterThan(0)
    expect(dot(front, minus(mesh.positions[a], middle)), `triangle ${i} looks inward`).toBeGreaterThan(0)
  }
  for (const normal of mesh.normals) expect(Math.hypot(...normal)).toBeCloseTo(1, 5)
  expect(openSides(mesh)).toBe(0)
}

describe('the glass of a layer in a 3D model file', () => {
  withFileReader()

  it('a drawing in which no layer says an outline is the file that it was, to the byte', async () => {
    const bytes = await bytesOf(yard([]))
    expect(`${bytes.length} ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`).toBe('29480 d0d1879d4afd4617')
  })

  it('is the box of its sheet where the layer says no outline: twelve triangles', async () => {
    const doc = yard(ALL)
    const glass = readMesh(await bytesOf(doc), 'Depot sheet')
    expect(glass.triangles).toHaveLength(12)
    expect(glass.attributes).toEqual(['NORMAL', 'POSITION', 'TEXCOORD_0'])
    expectSound(glass)
  })

  it.each(ALL.slice(1))('is cut by the outline of a %s sheet, as the stage draws it', async (shape) => {
    const doc = yard(ALL)
    const layer = doc.layers[ALL.indexOf(shape)]
    const box = layerSheet(doc, layer.id)
    const rim = sheetOutline(shape, box) ?? []
    const glass = readMesh(await bytesOf(doc), `${layer.name} sheet`)
    expectSound(glass)

    // It reaches the four sides of the box of its sheet and is as thick as the box of a square sheet.
    const { min, max } = reach(glass)
    expect((max[0] - min[0]) / GLB_SCALE).toBeCloseTo(box.maxX - box.minX, 3)
    expect((max[2] - min[2]) / GLB_SCALE).toBeCloseTo(box.maxZ - box.minZ, 3)
    const square = reach(readMesh(await bytesOf(doc), 'Depot sheet'))
    expect([min[1], max[1], glass.translation[1]]).toEqual([square.min[1], square.max[1], readMesh(await bytesOf(doc), 'Depot sheet').translation[1]])

    // Its upper face has the corners of the outline, each once, and no other but its middle.
    const place = (corner: Corner) => `${(corner[0] + glass.translation[0]) / GLB_SCALE} ${(corner[2] + glass.translation[2]) / GLB_SCALE}`
    const near = (text: string) => text.split(' ').map((value) => Number(value).toFixed(2)).join(' ')
    const upper = glass.positions.filter((corner, i) => corner[1] === max[1] && glass.normals[i][1] === 1).map(place).map(near)
    const middle = near(`${(box.minX + box.maxX) / 2} ${(box.minZ + box.maxZ) / 2}`)
    expect(upper.filter((text) => text !== middle).sort()).toEqual(rim.map((point) => near(`${point.x} ${point.z}`)).sort())
    expect(glass.triangles).toHaveLength(4 * rim.length)
    expect(glass.attributes).toEqual(['NORMAL', 'POSITION'])
  })

  it('asked for sheets of one size, lays each outline in the box of the whole stack', async () => {
    const doc = yard(ALL)
    const stack = stackSheet(doc)
    const bytes = await bytesOf(doc, { sheetsOfOneSize: true })
    for (const layer of doc.layers) {
      const { min, max } = reach(readMesh(bytes, `${layer.name} sheet`))
      expect((max[0] - min[0]) / GLB_SCALE, layer.name).toBeCloseTo(stack.maxX - stack.minX, 3)
      expect((max[2] - min[2]) / GLB_SCALE, layer.name).toBeCloseTo(stack.maxZ - stack.minZ, 3)
    }
    expect(readMesh(bytes, 'Sorting sheet').triangles).toHaveLength(16)
  })
})
