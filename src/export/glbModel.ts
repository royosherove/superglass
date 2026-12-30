/**
 * A shape with a solid of its own in the 3D model: the REAL solid, one object named as the shape, at the scale
 * the stage draws it on its base, in the diagram's units (the file's own scale is the caller's).
 *
 * A SHAPE OF PARTS has a few colours, and parts that are seen through. The stage keeps them in its geometry; programs differ in what they make of
 * that and every one understands a material, so the triangles are sorted by colour into the model's ordinary
 * shared materials, as artwork's relief is (`buildArtwork` in glb.ts).
 *
 * A STORED 3D MODEL may have thousands of colours, and a material for each would be thousands of materials. One
 * that brings its own colours carries them on its corners, under ONE material for all such models; one that has
 * none wears the ordinary material of the shape's fill. Its triangles are the ones the page has in hand: what
 * the stage does not draw is not written.
 */
import * as THREE from 'three'
import type { NodeItem } from '../model/types'
import type { ModelHere } from '../scene/nodes/stageModels'
import { bodyParts } from '../solid/body'
import { solidCorners } from '../solid/build'
import { farToNear, FROM_THE_FRONT } from '../solid/seeThrough'
import { fillKey, fit, paintedColours, solidOf } from '../solid/solid'
import { LIGHT_OF_BYTE } from './light'

/** Gives the model's one material for a colour at a strength (the export's `Kit.solid`). */
type MaterialFor = (colour: string, opacity: number) => THREE.Material

/** What the export's kit gives a stored 3D model. */
export interface ModelKit {
  solid: MaterialFor
  /** The one material of every model that brings its own colours, at a strength: the colours are on the corners. */
  painted: (opacity: number) => THREE.Material
  /** The geometries of the models already built for this file: the shapes of one model share one, and the file holds it once. */
  modelGeometries: Map<string, THREE.BufferGeometry>
  /** Everything created along the way, so it can be freed once the file is written. */
  owned: Array<{ dispose: () => void }>
}

/** The solid of a shape of parts as a mesh, or null where the shape has no parts that can be built. */
export function solidMesh(node: NodeItem, name: string, materialFor: MaterialFor): THREE.Mesh | null {
  const parts = bodyParts(node)
  const built = parts ? solidOf(parts) : null
  if (!built?.ok) return null
  const { solid } = built
  const colours = paintedColours(solid, node.style.fill)

  // Corners by colour and by how solid they are seen, in the order these first come: what is seen through comes last.
  const byLook = new Map<string, { colour: string; opacity: number; corners: number[] }>()
  for (const { from, to, opacity } of [{ from: 0, to: solidCorners(solid), opacity: 1 }, ...farToNear(solid, FROM_THE_FRONT)]) {
    for (let corner = from; corner < to; corner += 3) {
      const colour = `#${[0, 1, 2].map((part) => colours[corner * 3 + part].toString(16).padStart(2, '0')).join('')}`
      const key = `${colour}|${opacity}`
      let look = byLook.get(key)
      if (!look) byLook.set(key, (look = { colour, opacity, corners: [] }))
      look.corners.push(corner, corner + 1, corner + 2)
    }
  }
  const order = [...byLook.values()].flatMap(({ corners }) => corners)
  const sorted = (from: Float32Array): THREE.BufferAttribute => {
    const to = new Float32Array(from.length)
    order.forEach((corner, at) => to.set(from.subarray(corner * 3, corner * 3 + 3), at * 3))
    return new THREE.BufferAttribute(to, 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', sorted(solid.positions))
  geometry.setAttribute('normal', sorted(solid.normals))
  const materials: THREE.Material[] = []
  let start = 0
  for (const { colour, opacity, corners } of byLook.values()) {
    geometry.addGroup(start, corners.length, materials.length)
    materials.push(materialFor(colour, opacity * node.style.opacity))
    start += corners.length
  }

  const mesh = new THREE.Mesh(geometry, materials.length === 1 ? materials[0] : materials)
  mesh.name = `${name} shape`
  mesh.scale.setScalar(fit(solid, node.size))
  return mesh
}

/**
 * The solid of a stored 3D model that the page has in hand, as a mesh: three corners a triangle, as the model's
 * own form has them. The fill is in the material where the model has no colours, so every fill shares the one
 * geometry; a model with colours has them on its corners as light, which is how a 3D model's file says them.
 */
export function modelMesh(node: NodeItem, name: string, { hash, body }: Pick<ModelHere, 'hash' | 'body'>, kit: ModelKit): THREE.Mesh {
  const { fill, opacity } = node.style
  const key = `${hash}|${body.plain ? '' : fillKey(body, fill)}`
  let geometry = kit.modelGeometries.get(key)
  if (!geometry) {
    geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(body.positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(body.normals, 3))
    if (!body.plain) geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(paintedColours(body, fill), (byte) => LIGHT_OF_BYTE[byte]), 3))
    kit.modelGeometries.set(key, geometry)
    kit.owned.push(geometry)
  }
  const mesh = new THREE.Mesh(geometry, body.plain ? kit.solid(fill, opacity) : kit.painted(opacity))
  mesh.name = `${name} shape`
  mesh.scale.setScalar(fit(body, node.size))
  return mesh
}
