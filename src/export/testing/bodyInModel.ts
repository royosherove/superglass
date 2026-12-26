import { createHash } from 'node:crypto'
import type * as THREE from 'three'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeStyle, ShapeKind } from '../../model/types'
import { buildModel, GLB_SCALE, writeGlb } from '../glb'
import { withCanvas } from './glbFile'

/*
 * For rows that hold the body of a shape in a 3D model file: a drawing of shapes in a row, the body of one of
 * them in the built model, and the file as its bytes.
 */

export type Point = [x: number, y: number, z: number]

/** How wide and how deep a shape is. */
export interface Footprint {
  width: number
  depth: number
}

/** One shape of a row. */
export interface Laid {
  name: string
  kind: ShapeKind
  style?: Partial<NodeStyle>
  size?: Footprint
  rotation?: number
}

/** A drawing of the shapes in a row, n_0, n_1 and so on, each under its own name and `usual` in size where it says none. */
export function shapesInARow(shapes: Laid[], usual: Footprint): ArchDocument {
  const doc = createDocument('Joinery')
  shapes.forEach(({ name, kind, style, size = usual, rotation }, at) => {
    doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, kind, x: at * 700, z: 0, label: name, size, style, rotation })
  })
  return doc
}

/** The body of the shape of that name in a built model. */
export function bodyOf(root: THREE.Object3D, name: string): THREE.Mesh {
  const body = root.getObjectByName(`${name} shape`) as THREE.Mesh | undefined
  if (!body) throw new Error(`no body of ${name}`)
  return body
}

/** The points of each primitive of the body of a shape in a built model (the fill, the border, the details), in the units of the drawing, about the middle of the shape. */
export function bodyPieces(root: THREE.Object3D, name: string): Point[][] {
  const { geometry } = bodyOf(root, name)
  const at = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: index ? index.count : at.count }]
  return groups.map(({ start, count }) => {
    const points: Point[] = []
    for (let corner = start; corner < start + count; corner++) {
      const vertex = index ? index.getX(corner) : corner
      points.push([at.getX(vertex) / GLB_SCALE, at.getY(vertex) / GLB_SCALE, at.getZ(vertex) / GLB_SCALE])
    }
    return points
  })
}

/** The 3D model file of a drawing, as its bytes. */
export async function modelFileOf(doc: ArchDocument): Promise<Uint8Array> {
  const blob = await withCanvas(() => writeGlb(buildModel(doc)))
  return new Uint8Array(await blob.arrayBuffer())
}

/** A file as its length and sixteen letters that change with any byte of it. */
export const lengthAndHash = (bytes: Uint8Array): string => `${bytes.length} ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`
