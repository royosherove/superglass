import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { nodeRotationY } from '../model/geometry'
import { layerElevation } from '../model/layers'
import type { ArchDocument, NodeItem } from '../model/types'
import { PLATE_SHARE } from '../scene/cornerMarks/markPaint'
import { markMiddle, seatOnStage } from '../scene/cornerMarks/markRules'
import { buildGlb, buildModel, GLB_SCALE, inFileTones, writeGlb } from './glb'
import type { LabelPainter, MarkPicture, MarkPictures } from './glb'
import { zoneDrawing } from './testing/accountSign'
import { PaintedSquare, readGlb, withCanvas, withFileReader } from './testing/glbFile'

/* The mark of a state and the sign of a zone in the 3D model file. */

const square = (side?: number) => new PaintedSquare(side) as unknown as MarkPicture
/** Pictures that stand in for the painted ones: one a form and one a sign, each asked for counted. */
function pictures(asked: string[] = []): MarkPictures {
  return {
    form: (form) => (asked.push(form), square()),
    sign: (artwork) => (asked.push(artwork), square(256)),
  }
}

/** A label four letters wide and one high, with nothing round it. */
const paint: LabelPainter = (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })

/** A drawing of shapes in a row, each with the state of its place: undefined is a shape with none. */
function drawingOf(states: readonly (string | undefined)[], shape: Partial<NodeItem> = {}): ArchDocument {
  const doc = createDocument('States')
  states.forEach((state, at) => {
    const node = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, x: at * 220, z: 0, label: '' })
    doc.nodes[node.id] = { ...node, ...shape, ...(state !== undefined && { state }) }
  })
  return doc
}

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) found.push(object as THREE.Mesh)
  })
  return found
}

function materialsOf(root: THREE.Object3D): Set<THREE.Material> {
  return new Set(meshesOf(root).flatMap((mesh) => mesh.material))
}

/** The marks of a model: the meshes of its group "Marks" by name, or nothing where it has no such group. */
function marksOf(root: THREE.Object3D): Map<string, THREE.Mesh> {
  const group = root.getObjectByName('Marks')
  return new Map((group?.children ?? []).map((mesh) => [mesh.name, mesh as THREE.Mesh]))
}

/** The squares of a mesh, four corners each: the middle and the width of each, in units of the drawing. */
function squaresOf(mesh: THREE.Mesh): { x: number; y: number; z: number; across: number }[] {
  const position = mesh.geometry.getAttribute('position')
  const squares = []
  for (let first = 0; first < position.count; first += 4) {
    const corners = [0, 1, 2, 3].map((corner) => new THREE.Vector3().fromBufferAttribute(position, first + corner).divideScalar(GLB_SCALE))
    const middle = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(4)
    squares.push({ x: middle.x, y: middle.y, z: middle.z, across: corners[0].distanceTo(corners[1]) })
  }
  return squares
}

const READY = ['planned', 'built', 'tested', 'open', 'closed']

describe('the marks of states in the 3D model', () => {
  it('writes one painted square a form: the five ready marks and the plain one, each one mesh with one material', () => {
    const asked: string[] = []
    // Two shapes say planned, one of them in capitals with a space, and two say words of their own.
    const doc = drawingOf([...READY, ' Planned', 'blocked', 'on hold', undefined])
    const plain = buildModel(doc)
    const { root, dispose } = buildModel(doc, {}, null, new Map(), new Map(), pictures(asked))
    const marks = marksOf(root)
    expect([...marks.keys()]).toEqual([...READY, 'other'].map((form) => `State marks: ${form}`))
    expect(asked).toEqual([...READY, 'other'])
    expect(meshesOf(root)).toHaveLength(meshesOf(plain.root).length + 6)
    expect(materialsOf(root).size).toBe(materialsOf(plain.root).size + 6)
    expect(squaresOf(marks.get('State marks: planned')!)).toHaveLength(2)
    expect(squaresOf(marks.get('State marks: other')!)).toHaveLength(2)
    expect(squaresOf(marks.get('State marks: built')!)).toHaveLength(1)
    for (const mesh of marks.values()) {
      const material = mesh.material as THREE.MeshBasicMaterial
      expect([material.type, material.transparent, material.name, material.map?.name]).toEqual(['MeshBasicMaterial', true, mesh.name, mesh.name])
      expect(mesh.geometry.getAttribute('normal')).toBeUndefined()
      expect(mesh.geometry.getAttribute('uv').count).toBe(mesh.geometry.getAttribute('position').count)
    }
    dispose()
    plain.dispose()
  })

  it('stands each mark where the stage stands it, turned and lifted with its shape, the plate as wide as the stage draws it', () => {
    const doc = drawingOf(['built'], { rotation: 90, lift: 30 })
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    const kinds = [
      createNode({ id: 'box', layerId: upper.id, x: 400, z: -120, label: '', size: { width: 200, depth: 90 } }),
      createNode({ id: 'can', layerId: upper.id, kind: 'cylinder', x: -300, z: 260, label: '' }),
      createNode({ id: 'gem', layerId: upper.id, kind: 'diamond', x: 0, z: 500, label: '' }),
    ]
    for (const node of kinds) doc.nodes[node.id] = { ...node, state: 'built', rotation: node.id === 'can' ? 0 : 30 }
    const { root, dispose } = buildModel(doc, {}, null, new Map(), new Map(), pictures())
    const squares = squaresOf(marksOf(root).get('State marks: built')!)
    const nodes = Object.values(doc.nodes)
    expect(squares).toHaveLength(nodes.length)
    nodes.forEach((node, at) => {
      const seat = seatOnStage('bottom-left', node.kind, node.size)
      const stands = { x: node.position.x, y: layerElevation(doc, node.layerId) + node.lift, z: node.position.z, turn: -nodeRotationY(node), growth: 1, solid: 1 }
      const middle = markMiddle(seat, stands, seat.across)
      expect(squares[at].x).toBeCloseTo(middle.x, 3)
      expect(squares[at].y).toBeCloseTo(middle.y, 3)
      expect(squares[at].z).toBeCloseTo(middle.z, 3)
      expect(squares[at].across * PLATE_SHARE).toBeCloseTo(seat.across, 3)
    })
    dispose()
  })

  it('leaves the marks out with the text: where labels are switched off, and where nothing paints', () => {
    const doc = drawingOf(['planned', 'built'])
    const plain = buildModel(doc)
    const off = buildModel(doc, { labels: false }, paint, new Map(), new Map(), pictures())
    expect(marksOf(plain.root).size).toBe(0)
    expect(marksOf(off.root).size).toBe(0)
    expect(off.root.getObjectByName('Marks')).toBeUndefined()
    expect(meshesOf(off.root)).toHaveLength(meshesOf(plain.root).length)
    plain.dispose()
    off.dispose()
  })

  it('writes no mark on a shape that a file has no room to mark, and none where a form has no picture', () => {
    const small = buildModel(drawingOf(['built'], { size: { width: 20, depth: 20, height: 10 } }), {}, null, new Map(), new Map(), pictures())
    expect(small.root.getObjectByName('Marks')).toBeUndefined()
    const unpainted = buildModel(drawingOf(['built']), {}, null, new Map(), new Map(), { form: () => null, sign: () => null })
    expect(unpainted.root.getObjectByName('Marks')).toBeUndefined()
    small.dispose()
    unpainted.dispose()
  })

  it('turns the white plate and the black form of the stage’s painter into the two tones of a file, and leaves what is see-through so', () => {
    const pixels = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 0])
    inFileTones(pixels)
    expect([...pixels]).toEqual([0xf5, 0xf7, 0xfb, 255, 0x16, 0x18, 0x1d, 255, 0xf5, 0xf7, 0xfb, 0])
  })
})

describe('the sign of an AWS account zone in the 3D model', () => {
  const titleOf = (root: THREE.Object3D) => root.getObjectByName('Payments label') as THREE.Mesh

  it('writes the sign as one square before the title, and the title begins after it', () => {
    const doc = zoneDrawing('aws-account')
    const zone = doc.nodes.zone
    const plain = buildModel(doc, {}, paint)
    const asked: string[] = []
    const { root, dispose } = buildModel(doc, {}, paint, new Map(), new Map(), pictures(asked))
    expect(asked).toEqual(['aws-res-organizations-account'])
    const marks = marksOf(root)
    expect([...marks.keys()]).toEqual(['Zone signs: AWS account'])
    const [sign] = squaresOf(marks.get('Zone signs: AWS account')!)
    // A line and a half of the title high, its west and north edges where the title's were.
    const west = zone.position.x - zone.size.width / 2 + 12
    const north = zone.position.z - zone.size.depth / 2 + 12
    expect(sign.across).toBeGreaterThan(zone.style.fontSize * 1.5)
    expect(sign.x - sign.across / 2).toBeCloseTo(west, 3)
    expect(sign.z - sign.across / 2).toBeCloseTo(north, 3)
    // The title moves east by the sign and the gap after it, on this zone alone.
    const moved = (titleOf(root).position.x - titleOf(plain.root).position.x) / GLB_SCALE
    expect(moved).toBeCloseTo(sign.across + 6, 3)
    dispose()
    plain.dispose()
  })

  it('writes no square while the picture of the sign has not come: the zone is a plain zone', () => {
    const doc = zoneDrawing('aws-account')
    const plain = buildModel(doc, {}, paint)
    const waiting = buildModel(doc, {}, paint, new Map(), new Map(), { ...pictures(), sign: () => null })
    expect(waiting.root.getObjectByName('Marks')).toBeUndefined()
    expect(titleOf(waiting.root).position.x).toBe(titleOf(plain.root).position.x)
    waiting.dispose()
    plain.dispose()
  })

  it('writes several account zones as one mesh, and a zone of another concept without a sign', () => {
    const doc = zoneDrawing('aws-account')
    doc.nodes.second = { ...doc.nodes.zone, id: 'second', position: { x: 600, z: 0 } }
    const other = zoneDrawing('aws-region')
    const { root, dispose } = buildModel(doc, {}, paint, new Map(), new Map(), pictures())
    expect(squaresOf(marksOf(root).get('Zone signs: AWS account')!)).toHaveLength(2)
    const none = buildModel(other, {}, paint, new Map(), new Map(), pictures())
    expect(none.root.getObjectByName('Marks')).toBeUndefined()
    dispose()
    none.dispose()
  })
})

describe('the marks in the file', () => {
  withFileReader()

  const fileOf = async (doc: ArchDocument, marks: MarkPictures | null) => {
    const blob = await withCanvas(() => writeGlb(buildModel(doc, { base: false, sheets: false }, null, new Map(), new Map(), marks)))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    return { bytes, ...readGlb(bytes) }
  }

  it('is read back with the marks as six named meshes, each of one unlit picture', async () => {
    const { json, declaredLength, bytes } = await fileOf(drawingOf([...READY, 'blocked']), pictures())
    expect(declaredLength).toBe(bytes.byteLength)
    const group = json.nodes.find((node) => node.name === 'Marks')!
    const names = [...READY, 'other'].map((form) => `State marks: ${form}`)
    expect(group.children!.map((child) => json.nodes[child].name)).toEqual(names)
    for (const child of group.children!) {
      const [primitive, ...more] = json.meshes[json.nodes[child].mesh!].primitives
      expect(more).toEqual([])
      expect(Object.keys(primitive.attributes).sort()).toEqual(['POSITION', 'TEXCOORD_0'])
      const material = json.materials[primitive.material!] as (typeof json.materials)[number] & { extensions?: object }
      expect([material.alphaMode, Object.keys(material.extensions ?? {})]).toEqual(['BLEND', ['KHR_materials_unlit']])
      expect(json.textures![material.pbrMetallicRoughness!.baseColorTexture!.index].name).toBe(json.nodes[child].name)
    }
    expect(json.images).toHaveLength(6)
  })

  it('holds 2,000 shapes with states in six meshes more than the file without them, and under 100 bytes a mark', async () => {
    const states = Array.from({ length: 2000 }, (_, at) => [...READY, 'blocked'][at % 6])
    const doc = drawingOf(states)
    const without = await fileOf(doc, null)
    const base = new Uint8Array(await (await buildGlb(doc, { base: false, sheets: false })).arrayBuffer())
    expect(without.bytes).toEqual(base)
    const marked = await fileOf(doc, pictures())
    expect(marked.json.meshes.length - without.json.meshes.length).toBe(6)
    expect(marked.json.materials.length - without.json.materials.length).toBe(6)
    // The group and its six meshes.
    expect(marked.json.nodes.length - without.json.nodes.length).toBe(7)
    const more = marked.bytes.byteLength - without.bytes.byteLength
    expect(more).toBeGreaterThan(2000 * 4 * 20)
    expect(more).toBeLessThan(2000 * 100)
  })

  it('writes no letter of a state that a person typed: a word of hostile letters is the plain form', async () => {
    // "<script>alert(1)</script>" and a name of a mesh that the file has, each made from numbers.
    const hostile = String.fromCodePoint(60, 115, 99, 114, 105, 112, 116, 62, 97, 108, 101, 114, 116, 40, 49, 41, 60, 47, 115, 99, 114, 105, 112, 116, 62)
    const named = String.fromCodePoint(81, 117, 97, 114, 97, 110, 116, 105, 110, 101, 100)
    const { bytes, json } = await fileOf(drawingOf([hostile, named]), pictures())
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text).toContain('State marks: other')
    for (const word of [hostile, named, hostile.slice(1, 7), named.toLowerCase()]) expect(text.toLowerCase()).not.toContain(word.toLowerCase())
    const marks = json.nodes.find((node) => node.name === 'Marks')!
    expect(marks.children!.map((child) => json.nodes[child].name)).toEqual(['State marks: other'])
  })
})
