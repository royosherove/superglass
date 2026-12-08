// @vitest-environment jsdom
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import type { ModelHere } from '../scene/nodes/stageModels'
import { binaryStl, cube } from '../solid/model/testing/figures'
import { readModelsHere } from '../solid/model/testing/readHere'
import { buildGlb, buildModel, GLB_SCALE } from './glb'
import { modelsInHand } from './modelsInHand'
import type { ModelsInHand } from './modelsInHand'
import { drawingWithModel, heldFor, MODEL, openOnStage, standsByModel } from './testing/modelDrawing'

/**
 * A 3D model in the 3D model that a page exports: the drawing is open on the stage, which has read the model.
 * The cube of the drawing has no colours of its own; a model with colours is the same form with colours laid on
 * its corners, as the form's reader gives one.
 */

let doc: ArchDocument
let inHand: ModelsInHand
let withColours: ModelsInHand

/** The JSON of a binary glTF file. */
interface Gltf {
  nodes: Array<{ name?: string; mesh?: number; scale?: number[] }>
  meshes: Array<{ primitives: Array<{ attributes: Record<string, number>; material: number }> }>
  materials: Array<{ name?: string; pbrMetallicRoughness: { baseColorFactor?: number[] } }>
  accessors: Array<{ count: number; type: string; componentType: number }>
  buffers: Array<{ byteLength: number }>
}

/** The bytes of a file as the page's own reader of files gives them. */
function bytesOf(file: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as ArrayBuffer)
    reader.readAsArrayBuffer(file)
  })
}

async function gltfOf(file: Blob | ArrayBuffer): Promise<Gltf> {
  const bytes = new Uint8Array(file instanceof ArrayBuffer ? file : await bytesOf(file))
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as Gltf
}

const meshNamed = (root: THREE.Object3D, name: string): THREE.Mesh => root.getObjectByName(name) as THREE.Mesh
const cornersOf = (mesh: THREE.Mesh): number => mesh.geometry.getAttribute('position').count
const materialOf = (mesh: THREE.Mesh): THREE.MeshStandardMaterial => mesh.material as THREE.MeshStandardMaterial

beforeAll(async () => {
  doc = await drawingWithModel(binaryStl(cube(20)), readModelsHere)
  standsByModel(doc, 'Twin')
  standsByModel(doc, 'Red', { position: { x: 600, z: 0 }, style: { ...doc.nodes[MODEL.shape].style, fill: '#ff0000' } })
  await openOnStage(doc, readModelsHere)
  inHand = await modelsInHand(Object.values(doc.nodes), doc.files)
  const plain = heldFor(doc, MODEL.shape) as ModelHere
  const colours = Uint8Array.from({ length: plain.body.colours.length }, (_, at) => [255, 128, 0][at % 3])
  const painted = (hash: string): ModelHere => ({ ...plain, hash, body: { ...plain.body, plain: false, unpainted: [], colours } })
  withColours = new Map([
    [MODEL.shape, painted('c'.repeat(64))],
    ['Twin', painted('c'.repeat(64))],
    ['Red', painted('d'.repeat(64))],
  ])
})

describe('a 3D model in the exported 3D model', () => {
  it('is the solid the page has in hand: one mesh a shape, the triangles of the form, one geometry for the shapes of one model', () => {
    expect([...inHand.keys()]).toEqual([MODEL.shape, 'Twin', 'Red'])
    const { root } = buildModel(doc, {}, null, new Map(), inHand)
    const [cube, twin, red] = ['Cube shape', 'Twin shape', 'Red shape'].map((name) => meshNamed(root, name))
    expect(cube.geometry.getAttribute('position').array).toBe(inHand.get(MODEL.shape)?.body.positions)
    expect(cornersOf(cube)).toBe(3 * 12)
    expect(twin.geometry).toBe(cube.geometry)
    expect(red.geometry).toBe(cube.geometry)
  })

  it('wears the ordinary material of the fill where the model has no colours of its own', () => {
    const { root } = buildModel(doc, {}, null, new Map(), inHand)
    const [cube, twin, red] = ['Cube shape', 'Twin shape', 'Red shape'].map((name) => meshNamed(root, name))
    expect(cube.geometry.getAttribute('color')).toBeUndefined()
    expect(materialOf(cube).name).toBe(doc.nodes[MODEL.shape].style.fill)
    expect(materialOf(twin)).toBe(materialOf(cube))
    expect(materialOf(red).name).toBe('#ff0000')
    expect(materialOf(red).vertexColors).toBe(false)
  })

  it('carries the colours of a model that has its own on its corners, as light, under one material for all such models', () => {
    const { root } = buildModel(doc, {}, null, new Map(), withColours)
    const [cube, twin, red] = ['Cube shape', 'Twin shape', 'Red shape'].map((name) => meshNamed(root, name))
    const colour = cube.geometry.getAttribute('color')
    expect(colour.count).toBe(3 * 12)
    // What three.js itself makes of the screen colour (255, 128, 0): its light.
    const light = new THREE.Color().setRGB(1, 128 / 255, 0, THREE.SRGBColorSpace)
    expect(colour.getX(0)).toBeCloseTo(light.r, 6)
    expect(colour.getY(0)).toBeCloseTo(light.g, 6)
    expect(colour.getZ(0)).toBeCloseTo(light.b, 6)
    expect(twin.geometry).toBe(cube.geometry)
    expect(red.geometry).not.toBe(cube.geometry)
    expect(materialOf(cube)).toMatchObject({ name: 'Model colours', vertexColors: true })
    expect(materialOf(twin)).toBe(materialOf(cube))
    expect(materialOf(red)).toBe(materialOf(cube))
  })

  it('stands on its base at the size the stage stands it, in the model\'s metres', () => {
    const { root } = buildModel(doc, {}, null, new Map(), inHand)
    root.updateMatrixWorld(true)
    const sizeOf = (name: string): number[] => new THREE.Box3().setFromObject(meshNamed(root, name)).getSize(new THREE.Vector3()).toArray().map((side) => Number((side / GLB_SCALE).toFixed(1)))
    expect(sizeOf('Cube shape')).toEqual([120, 120, 120])
    const low = new THREE.Box3().setFromObject(meshNamed(root, 'Cube shape')).min.y
    expect(low).toBeCloseTo(meshNamed(root, 'Cube shape').parent!.getWorldPosition(new THREE.Vector3()).y, 6)
  })

  it('is the block of its base, as before, where the page does not have the model in hand', () => {
    const { root } = buildModel(doc)
    expect(meshNamed(root, 'Cube shape').geometry.getAttribute('position').array).not.toBe(inHand.get(MODEL.shape)?.body.positions)
    expect(meshNamed(root, 'Cube shape').scale.x).toBe(1)
  })

  it('the file of a page holds the model once: one mesh in the fill for its two shapes of one fill', async () => {
    const gltf = await gltfOf(await buildGlb(doc, { labels: false }))
    const [cube, twin, red] = ['Cube shape', 'Twin shape', 'Red shape'].map((name) => gltf.nodes.find((node) => node.name === name)!)
    expect(twin.mesh).toBe(cube.mesh)
    expect(red.mesh).not.toBe(cube.mesh)
    const [primitive] = gltf.meshes[cube.mesh!].primitives
    expect(Object.keys(primitive.attributes).sort()).toEqual(['NORMAL', 'POSITION'])
    expect(gltf.accessors[primitive.attributes.POSITION].count).toBe(3 * 12)
    expect(gltf.meshes[red.mesh!].primitives[0].attributes.POSITION).toBe(primitive.attributes.POSITION)
    expect(gltf.materials[gltf.meshes[red.mesh!].primitives[0].material].pbrMetallicRoughness.baseColorFactor).toEqual([1, 0, 0, 1])
    expect(cube.scale).toEqual([1.2, 1.2, 1.2])
  })

  it('the file names one material for all models with colours, and their colours as COLOR_0', async () => {
    const { root, dispose } = buildModel(doc, {}, null, new Map(), withColours)
    const scene = new THREE.Scene().add(root)
    const gltf = await gltfOf((await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer)
    dispose()
    const primitives = ['Cube shape', 'Twin shape', 'Red shape'].map((name) => gltf.meshes[gltf.nodes.find((node) => node.name === name)!.mesh!].primitives[0])
    for (const primitive of primitives) expect(gltf.accessors[primitive.attributes.COLOR_0]).toMatchObject({ count: 3 * 12, type: 'VEC3', componentType: 5126 })
    expect(new Set(primitives.map((primitive) => primitive.material)).size).toBe(1)
    expect(gltf.materials.filter((material) => material.name === 'Model colours')).toHaveLength(1)
  })
})
