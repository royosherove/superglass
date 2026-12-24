import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildModel, GLB_SCALE } from './glb'

const SIZE = { width: 200, depth: 100 }
const RADIUS = 30

/** Two boxes of one size: "Crate" as a box is, "Barrel" with a radius on its style. */
function twoBoxes(): ArchDocument {
  const doc = createDocument('Corners')
  const layerId = doc.layers[0].id
  const crate = createNode({ id: 'n_crate', layerId, kind: 'box', x: 0, z: 0, label: 'Crate', size: SIZE })
  const barrel = createNode({ id: 'n_barrel', layerId, kind: 'box', x: 400, z: 0, label: 'Barrel', size: SIZE, style: { radius: RADIUS } })
  for (const node of [crate, barrel]) doc.nodes[node.id] = node
  return doc
}

/** How far a body reaches into the square of its corners from the centre of the arc of `RADIUS` there, in the units of the drawing. */
function reachIntoCorner(body: THREE.Object3D): number {
  const at = (body as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute
  const middle = new THREE.Box3().setFromBufferAttribute(at).getCenter(new THREE.Vector3())
  const centre = { x: SIZE.width / 2 - RADIUS, z: SIZE.depth / 2 - RADIUS }
  let reach = 0
  for (let i = 0; i < at.count; i++) {
    const x = Math.abs(at.getX(i) - middle.x) / GLB_SCALE
    const z = Math.abs(at.getZ(i) - middle.z) / GLB_SCALE
    if (x > centre.x && z > centre.z) reach = Math.max(reach, Math.hypot(x - centre.x, z - centre.z))
  }
  return reach
}

describe('the body of a zone in a 3D model file', () => {
  it('goes round the radius that the style of the zone says: its floor and its wall', () => {
    const doc = createDocument('Corners')
    doc.nodes.n_yard = createNode({ id: 'n_yard', layerId: doc.layers[0].id, kind: 'zone', label: 'Yard', size: SIZE, style: { radius: RADIUS } })
    doc.nodes.n_lawn = createNode({ id: 'n_lawn', layerId: doc.layers[0].id, kind: 'zone', x: 400, label: 'Lawn', size: SIZE })
    const { root, dispose } = buildModel(doc)
    const reaches = (name: string): number[] => {
      const pieces: number[] = []
      root.traverse((piece) => {
        if (piece.name.startsWith(name) && (piece as THREE.Mesh).isMesh) pieces.push(reachIntoCorner(piece))
      })
      return pieces
    }
    expect(reaches('Yard').length).toBeGreaterThan(0)
    for (const reach of reaches('Yard')) expect(reach).toBeLessThanOrEqual(RADIUS + 1e-2)
    expect(Math.max(...reaches('Yard'))).toBeGreaterThan(RADIUS - 1)
    expect(Math.max(...reaches('Lawn'))).toBeGreaterThan(RADIUS + 5)
    dispose()
  })
})

describe('the body of a box in a 3D model file', () => {
  it('has round corners where the style of the box says a radius, and square ones where it says none', () => {
    const { root, dispose } = buildModel(twoBoxes())
    const body = (name: string): THREE.Object3D => {
      const found = root.getObjectByName(`${name} shape`)
      if (!found) throw new Error(`no body of ${name}`)
      return found
    }
    expect(reachIntoCorner(body('Barrel'))).toBeLessThanOrEqual(RADIUS + 1e-2)
    expect(reachIntoCorner(body('Barrel'))).toBeGreaterThan(RADIUS - 6)
    expect(reachIntoCorner(body('Crate'))).toBeCloseTo(RADIUS * Math.SQRT2, 2)
    dispose()
  })
})
