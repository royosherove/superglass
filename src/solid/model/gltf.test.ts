import { afterEach, describe, expect, it, vi } from 'vitest'
import { BARE, shadeOf } from './colour'
import { Companions, NAME_BYTES } from './beside'
import { GLTF_LIMITS, readGltf as readBeside } from './gltf'
import { answerTo } from './jobs'
import { MODEL_LIMITS, NAME_CUT } from './limits'
import { bodyOfStored, LATTICE, packedColour } from './stored'
import type { FileRead, StoodModel } from './stored'
import { ball, binaryStl, cube, heap, watched } from './testing/figures'
import { dataUri, fileOfNought, glbFile, glbOf, gltfBeside, gltfFile, sceneOf } from './testing/gltfFiles'
import type { GltfJson, MeshMade, SceneMade } from './testing/gltfFiles'
import { lengthsMadeIn } from './testing/made'

type Entry = Record<string, unknown>

/** One triangle that faces the reader: 1 wide, 1 tall, flat. */
const TRIANGLE = [0, 0, 0, 1, 0, 0, 0, 1, 0]
const RED = packedColour(255, 0, 0)
const FLOAT = 5126

afterEach(() => vi.restoreAllMocks())

/** Reads a file that came alone, as every case does that says nothing of the files beside it. */
const readGltf = (file: Blob): Promise<FileRead | null> => readBeside(file, besideOf(file))

/** The files that came in the same drop as the one that is read, with what may be read of them: as the worker makes them. */
const besideOf = (file: Blob, ...files: Array<[name: string, file: Blob]>): Companions =>
  new Companions(
    files.map(([name, one]) => ({ name, file: one })),
    MODEL_LIMITS.bytesRead - file.size,
  )

async function stoodOf(file: Blob): Promise<StoodModel> {
  const read = await readGltf(file)
  if (!read?.ok) throw new Error(read ? read.why : 'the head is not a glTF')
  return read.model
}

/** What a reading says, without its model: a case that fails must not print the millions of numbers of one. */
const saidBy = (read: FileRead | null): unknown => (read?.ok ? { ok: true, had: read.model.had } : read)

/** A GLB of these meshes whose JSON a case has bent. */
function bent(meshes: MeshMade[], bend: (json: GltfJson) => void, nodes?: Entry[]): Blob {
  const scene = sceneOf(meshes, nodes)
  bend(scene.json)
  return glbFile(scene)
}

const oneTriangle = (bend: (json: GltfJson) => void = () => {}, nodes?: Entry[]): Blob => bent([{ positions: TRIANGLE }], bend, nodes)

/** Lays more bytes after a scene's own, under a view and an accessor of their own, whose number it answers. */
function added(scene: SceneMade, bytes: Uint8Array, accessor: Entry, view: Entry = {}): number {
  const at = scene.bin.length
  const bin = new Uint8Array(at + bytes.length)
  bin.set(scene.bin)
  bin.set(bytes, at)
  scene.bin = bin
  scene.json.buffers[0].byteLength = bin.length
  scene.json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length, ...view })
  return scene.json.accessors.push({ bufferView: scene.json.bufferViews.length - 1, ...accessor }) - 1
}

/** Corners that are named once, and the triangles that name them. */
function named(corners: number[]): { positions: number[]; indices: number[] } {
  const places = new Map<string, number>()
  const positions: number[] = []
  const indices = []
  for (let at = 0; at < corners.length; at += 3) {
    const corner = corners.slice(at, at + 3)
    const place = places.get(corner.join()) ?? positions.push(...corner) / 3 - 1
    places.set(corner.join(), place)
    indices.push(place)
  }
  return { positions, indices }
}

/** Holds that a model's corners lie from its first corner as these do, which are in the file's own units. */
function expectShape(model: StoodModel, corners: number[], longest: number): void {
  const off = Array.from(model.corners, (step, at) => Math.abs((step - model.corners[at % 3]) / LATTICE - (corners[at] - corners[at % 3]) / longest))
  expect(model.corners).toHaveLength(corners.length)
  expect(Math.max(...off)).toBeLessThan(2 / LATTICE)
}

/** A chain of nodes, each the one child of the one before; the last places the mesh. */
const chain = (deep: number): Entry[] => Array.from({ length: deep }, (_, at) => (at < deep - 1 ? { children: [at + 1] } : { mesh: 0 }))

describe('a GLB is read', () => {
  it('a cube of twelve triangles stands with its longest side 1, plain where the file has no colours', async () => {
    const read = await readGltf(glbFile(sceneOf([{ positions: cube(40) }])))
    expect(read).toMatchObject({ ok: true, model: { box: [1, 1, 1], had: 12 } })
    if (!read?.ok) return
    expect(read.model.corners).toHaveLength(108)
    expect(new Set(read.model.corners)).toEqual(new Set([0, LATTICE]))
    expect(read.model.colours).toBeUndefined()
  })

  it('with Y up, as the file has it: what is tall in the file is tall', async () => {
    // 4 wide, 2 tall, 1 towards the reader.
    const model = await stoodOf(glbFile(sceneOf([{ positions: [0, 0, 0, 4, 0, 0, 0, 2, 1] }])))
    expect(model.box).toEqual([1, 0.25, 0.5])
    expect(Array.from(model.corners)).toEqual([0, 0, 0, LATTICE, 0, 0, 0, Math.round(LATTICE / 2), Math.round(LATTICE / 4)])
  })

  it.each([1, 2, 4] as const)('triangles that name their corners by indices of %d bytes', async (indexBytes) => {
    const whole = await stoodOf(glbFile(sceneOf([{ positions: cube(40) }])))
    const byIndices = await stoodOf(glbFile(sceneOf([{ ...named(cube(40)), indexBytes }])))
    expect(byIndices).toEqual(whole)
  })

  it.each(['data:application/octet-stream;base64,', 'data:application/gltf-buffer;base64,'])('a glTF with its bytes inside it, after %s, reads as the GLB does', async (head) => {
    const scene = sceneOf([{ ...named(cube(40)), base: [0, 1, 0, 1] }])
    expect(await stoodOf(gltfFile(scene, head))).toEqual(await stoodOf(glbFile(scene)))
  })

  it('a glTF may begin with the mark of its byte order and with blanks', async () => {
    const text = await gltfFile(sceneOf([{ positions: TRIANGLE }])).text()
    expect(await readGltf(new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), ' \r\n\t', text]))).toMatchObject({ ok: true, model: { had: 1 } })
  })

  it('corners that lie apart in their view, by its stride', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }])
    const apart = new Uint8Array(60)
    TRIANGLE.forEach((part, at) => new DataView(apart.buffer).setFloat32(24 * Math.floor(at / 3) + 4 * (at % 3), part, true))
    const plain = await stoodOf(glbFile(scene))
    scene.json.meshes[0].primitives[0].attributes.POSITION = added(scene, apart, { componentType: FLOAT, count: 3, type: 'VEC3' }, { byteStride: 24 })
    expect(await stoodOf(glbFile(scene))).toEqual(plain)
  })

  it('by slices, twice: never more than 819,200 bytes are asked at once, and nothing is made by a count but the corners', async () => {
    const { file, asked } = watched(glbFile(sceneOf([{ positions: ball(100, 201) }])))
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readGltf(file)
    })
    expect(read).toMatchObject({ ok: true, model: { had: 40_000 } })
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBeLessThanOrEqual(819_200)
    expect(asked.slice(4).reduce((sum, [from, to]) => sum + to - from, 0)).toBe(2 * 12 * 120_000)
    // One node: where it stands, its place in the line and its mark; then nine numbers a triangle.
    expect(made).toEqual([12, 3, 1, 9 * 40_000])
  })

  it('a file whose head is neither a GLB nor a glTF is another reader’s, with 64 bytes asked', async () => {
    const { file, asked } = watched(binaryStl(cube()))
    expect(await readGltf(file)).toBeNull()
    expect(asked).toEqual([[0, 64]])
  })
})

describe('a binary STL whose 80 free bytes begin as a glTF does is read as before', () => {
  it.each(['{"made by":"a scanner"}', '  {name}', 'glTF exporter 1.0'])('its head is %s', async (head) => {
    const bytes = new Uint8Array(await binaryStl(cube()).arrayBuffer())
    bytes.set(new TextEncoder().encode(head))
    const answer = await answerTo({ n: 2, ask: 'read', file: new Blob([bytes]) })
    expect('stored' in answer ? bodyOfStored(answer.stored) : answer).toMatchObject({ triangles: 12, plain: true })
  })

  it('a file that is neither keeps the word of the reader its head named', async () => {
    expect(await answerTo({ n: 2, ask: 'read', file: new Blob(['{"asset": {"version": "2.0"}, ']) })).toEqual({ n: 2, ask: 'read', why: 'failed' })
  })
})

describe('what the scene places stands as the nodes say', () => {
  it('a node scales, turns and moves its mesh, in that order', async () => {
    const node = { mesh: 0, scale: [2, 1, 1], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2], translation: [10, 0, 0] }
    expectShape(await stoodOf(oneTriangle(undefined, [node])), [10, 0, 0, 10, 2, 0, 9, 0, 0], 2)
  })

  it('a matrix is applied as it is written', async () => {
    const node = { mesh: 0, matrix: [1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1] }
    expectShape(await stoodOf(oneTriangle(undefined, [node])), [5, 6, 7, 6, 6, 7, 5, 9, 7], 3)
  })

  it('a child stands under its parent', async () => {
    const nodes = [{ children: [1], scale: [2, 2, 2], translation: [0, 10, 0] }, { mesh: 0, translation: [1, 0, 0] }]
    expectShape(await stoodOf(oneTriangle(undefined, nodes)), [2, 10, 0, 4, 10, 0, 2, 12, 0], 2)
  })

  it('a mesh that two nodes place stands twice', async () => {
    const model = await stoodOf(oneTriangle(undefined, [{ mesh: 0 }, { mesh: 0, translation: [5, 0, 0] }]))
    expect(model).toMatchObject({ had: 2, box: [1, 0.001, 1 / 6] })
    const across = Array.from(model.corners).filter((_, at) => at % 3 === 0)
    expect(new Set(across)).toEqual(new Set([0, Math.round(LATTICE / 6), Math.round((5 * LATTICE) / 6), LATTICE]))
  })

  it('a transform that mirrors is applied, and its triangles still face outwards', async () => {
    const { corners } = await stoodOf(oneTriangle(undefined, [{ mesh: 0, scale: [-1, 1, 1] }]))
    const [ax, ay, bx, by] = [corners[3] - corners[0], corners[4] - corners[1], corners[6] - corners[0], corners[7] - corners[1]]
    // The triangle is mirrored: its corner that was to the right is to the left. It faces the reader as before.
    expect(new Set([corners[0], corners[3], corners[6]])).toEqual(new Set([0, LATTICE]))
    expect(ax * by - ay * bx).toBeGreaterThan(0)
  })
})

describe('a model stands in its base colours', () => {
  it('a base colour paints every triangle', async () => {
    const model = await stoodOf(glbFile(sceneOf([{ positions: cube(), base: [1, 0, 0, 1] }])))
    expect(Array.from(model.colours ?? [])).toEqual(new Array(12).fill(RED))
  })

  it('a triangle whose corners have colours is the mean of their light', async () => {
    const corners = [...TRIANGLE, ...TRIANGLE.map((part) => part + 2)]
    const colours = [1, 0.5, 0, 1, 0.5, 0, 1, 0.5, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0]
    const model = await stoodOf(glbFile(sceneOf([{ positions: corners, colours }])))
    expect(Array.from(model.colours ?? [])).toEqual([packedColour(255, shadeOf(0.5), 0), packedColour(shadeOf(2 / 3), shadeOf(2 / 3), shadeOf(2 / 3))])
  })

  it('under its material’s base colour, by the corners that an index names', async () => {
    const white = new Array(12).fill(1)
    const model = await stoodOf(glbFile(sceneOf([{ positions: [...TRIANGLE, 1, 1, 0], indices: [0, 1, 2, 2, 1, 3], colours: white, base: [0, 1, 0, 1] }])))
    expect(Array.from(model.colours ?? [])).toEqual([packedColour(0, 255, 0), packedColour(0, 255, 0)])
  })

  it.each([
    ['bytes', 5121, new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255])],
    ['shorts', 5123, new Uint8Array(new Uint16Array([65535, 0, 0, 65535, 65535, 0, 0, 65535, 65535, 0, 0, 65535]).buffer)],
  ])('colours of four parts as %s that stand for 0 to 1', async (_, componentType, bytes) => {
    const scene = sceneOf([{ positions: TRIANGLE }])
    scene.json.meshes[0].primitives[0].attributes.COLOR_0 = added(scene, bytes, { componentType, normalized: true, count: 3, type: 'VEC4' })
    expect(Array.from((await stoodOf(glbFile(scene))).colours ?? [])).toEqual([RED])
  })

  it('a part that a painted file leaves bare is one grey', async () => {
    const model = await stoodOf(glbFile(sceneOf([{ positions: TRIANGLE, base: [1, 0, 0, 1] }, { positions: TRIANGLE.map((part) => part + 2) }])))
    expect(Array.from(model.colours ?? []).sort()).toEqual([BARE, RED].sort())
  })

  it('the worker answers a painted GLB with a painted form', async () => {
    const answer = await answerTo({ n: 1, ask: 'read', file: glbFile(sceneOf([{ positions: cube(), base: [1, 0, 0, 1] }])) })
    const body = 'stored' in answer ? bodyOfStored(answer.stored) : null
    expect(body).toMatchObject({ triangles: 12, had: 12, plain: false })
    expect(Array.from(body?.colours.subarray(0, 3) ?? [])).toEqual([255, 0, 0])
  })
})

describe('a file that says more than it holds is cut short, before anything is made', () => {
  it('a GLB that says it is longer than the file, with its 20 first bytes read', async () => {
    const bytes = glbOf(sceneOf([{ positions: TRIANGLE }]).json)
    new DataView(bytes.buffer).setUint32(8, bytes.length + 1, true)
    const { file, asked } = watched(new Blob([bytes]))
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readGltf(file)
    })
    expect(read).toEqual({ ok: false, why: 'cut-short' })
    expect(asked).toEqual([
      [0, 64],
      [0, 20],
    ])
    expect(made).toEqual([])
  })

  it.each([
    ['its JSON', 12],
    ['its bytes', 20 + 4 * Math.ceil(JSON.stringify(sceneOf([{ positions: TRIANGLE }]).json).length / 4)],
  ])('a chunk that passes the end of the file: %s', async (_, at) => {
    const scene = sceneOf([{ positions: TRIANGLE }])
    const bytes = glbOf(scene.json, scene.bin)
    new DataView(bytes.buffer).setUint32(at, bytes.length, true)
    expect(await readGltf(new Blob([bytes]))).toEqual({ ok: false, why: 'cut-short' })
  })

  it('a count that passes its view: nothing is made by it', async () => {
    const file = oneTriangle((json) => (json.accessors[0].count = 4_000_000_000))
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readGltf(file)
    })
    expect(read).toEqual({ ok: false, why: 'cut-short' })
    expect(made).toEqual([12, 3, 1])
  })

  it.each<[string, (json: GltfJson) => void]>([
    ['an accessor that begins past its view’s end', (json) => (json.accessors[0].byteOffset = 4)],
    ['a view that passes its buffer', (json) => (json.bufferViews[0].byteLength = 1_000_000)],
    ['a view that begins past its buffer’s end', (json) => (json.bufferViews[0].byteOffset = 4)],
    ['a buffer that says more bytes than the chunk has', (json) => (json.buffers[0].byteLength = 1_000_000)],
    ['a stride that carries the last corner past the view', (json) => (json.bufferViews[0].byteStride = 16)],
  ])('%s', async (_, bend) => {
    expect(await readGltf(oneTriangle(bend))).toEqual({ ok: false, why: 'cut-short' })
  })

  it('fewer letters of base64 than the buffer says: no byte is made of them', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }])
    scene.json.buffers[0].uri = 'data:application/octet-stream;base64,AAAA'
    const file = glbFile(scene)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readGltf(file)
    })
    expect(read).toEqual({ ok: false, why: 'cut-short' })
    expect(made).toEqual([12, 3, 1])
  })
})

describe('a file that breaks its own form is refused', () => {
  const failed = { ok: false, why: 'failed' }

  it('a GLB that says it is shorter than the file', async () => {
    const { json, bin } = sceneOf([{ positions: TRIANGLE }])
    expect(await readGltf(new Blob([glbOf(json, bin), new Uint8Array(4)]))).toEqual(failed)
  })

  it.each<[string, (json: GltfJson) => void]>([
    ['an accessor with no buffer view', (json) => delete json.accessors[0].bufferView],
    ['an accessor that is sparse', (json) => (json.accessors[0].sparse = { count: 1 })],
    ['an accessor of a type the specification does not name', (json) => (json.accessors[0].type = '__proto__')],
    ['an accessor of a kind of number the specification does not name', (json) => (json.accessors[0].componentType = 5124)],
    ['corners that are not three floats each', (json) => (json.accessors[0].componentType = 5123)],
    ['a count that is no whole number', (json) => (json.accessors[0].count = 2.5)],
    ['a count below nought', (json) => (json.accessors[0].count = -3)],
    ['a stride shorter than a corner', (json) => (json.bufferViews[0].byteStride = 8)],
    ['a node that names a mesh outside the table', (json) => (json.nodes[0].mesh = 1)],
    ['a primitive that names an accessor outside the table', (json) => (json.meshes[0].primitives[0].attributes.POSITION = 1)],
    ['an accessor that names a view outside the table', (json) => (json.accessors[0].bufferView = 1)],
    ['a view that names a buffer outside the table', (json) => (json.bufferViews[0].buffer = 1)],
    ['a primitive that names a material outside the table', (json) => (json.meshes[0].primitives[0].material = 0)],
    ['a scene outside the table', (json) => (json.scene = 1)],
    ['a child outside the table', (json) => (json.nodes[0].children = [1])],
    ['an index that is a text', (json) => (json.nodes[0].mesh = '0')],
    ['an accessor named by a text', (json) => (json.meshes[0].primitives[0].attributes.POSITION = '0' as unknown as number)],
    ['colours that are fewer than the corners', (json) => (json.meshes[0].primitives[0].attributes.COLOR_0 = json.accessors.push({ ...json.accessors[0], count: 2 }) - 1)],
    ['colours as whole numbers that do not say they stand for 0 to 1', (json) => (json.meshes[0].primitives[0].attributes.COLOR_0 = json.accessors.push({ ...json.accessors[0], componentType: 5121 }) - 1)],
    ['a table that is no list', (json) => (json.nodes = { 0: { mesh: 0 } } as unknown as Entry[])],
    ['a version that is not 2', (json) => (json.asset.version = '1.0')],
    ['copies of a mesh that the file requires by an extension which is not read', (json) => (json.extensionsRequired = ['EXT_mesh_gpu_instancing'])],
    ['a node that is its own child', (json) => (json.nodes[0].children = [0])],
    ['a node that the scene names twice', (json) => (json.scenes[0].nodes = [0, 0])],
    ['more meshes than a file may define', (json) => (json.meshes = new Array(GLTF_LIMITS.meshes + 1).fill(json.meshes[0]))],
    ['more nodes than a file may define', (json) => (json.nodes = new Array(GLTF_LIMITS.nodes + 1).fill({}))],
    ['a `data:` of another kind', (json) => (json.buffers[0].uri = 'data:text/plain;base64,AAAA')],
    ['letters that are not base64', (json) => (json.buffers[0].uri = `data:application/octet-stream;base64,${'!'.repeat(48)}`)],
  ])('%s', async (_, bend) => {
    expect(await readGltf(oneTriangle(bend))).toEqual(failed)
  })

  it('a node with two parents', async () => {
    expect(await readGltf(oneTriangle(undefined, [{ children: [2] }, { children: [2] }, { mesh: 0 }]))).toEqual(failed)
  })

  it('an index past the corners', async () => {
    expect(await readGltf(glbFile(sceneOf([{ positions: TRIANGLE, indices: [0, 1, 3] }])))).toEqual(failed)
  })

  it('nodes as deep as is read stand; one deeper is refused', async () => {
    expect(await readGltf(oneTriangle(undefined, chain(GLTF_LIMITS.depth)))).toMatchObject({ ok: true, model: { had: 1 } })
    expect(await readGltf(oneTriangle(undefined, chain(GLTF_LIMITS.depth + 1)))).toEqual(failed)
  })

  it('JSON over 4 MB, in a GLB and as a glTF: not one byte of it is asked', async () => {
    const long = `{"asset":{"version":"2.0"}}${' '.repeat(GLTF_LIMITS.jsonBytes)}`
    const glb = watched(new Blob([glbOf(long)]))
    expect(await readGltf(glb.file)).toEqual(failed)
    expect(glb.asked).toEqual([
      [0, 64],
      [0, 20],
    ])
    const text = watched(new Blob([long]))
    expect(await readGltf(text.file)).toEqual(failed)
    expect(text.asked).toEqual([[0, 64]])
  })

  it.each([
    ['a glTF', (text: string) => new Blob([text])],
    ['the JSON of a GLB', (text: string) => new Blob([glbOf(text)])],
  ])('4 MB of brackets as %s: the walk refuses them, and the language’s own reader never meets them', async (_, fileOf) => {
    const parse = vi.spyOn(JSON, 'parse')
    const brackets = `{"deep":${'['.repeat(GLTF_LIMITS.jsonBytes - 8)}`
    expect(await readGltf(fileOf(brackets))).toEqual(failed)
    expect(parse).not.toHaveBeenCalled()
  })

  it('brackets as deep as is read are read; one deeper is refused; a bracket inside a text is no bracket', async () => {
    const nested = (deep: number): unknown => (deep === 0 ? '[[[[ "\\" [[[[' : [nested(deep - 1)])
    const withExtras = (deep: number): Blob => oneTriangle((json) => (json.extras = nested(deep)))
    expect(await readGltf(withExtras(GLTF_LIMITS.jsonDepth - 1))).toMatchObject({ ok: true })
    expect(await readGltf(withExtras(GLTF_LIMITS.jsonDepth))).toEqual(failed)
  })

  it('more lists and objects than are read: the walk refuses them, and as many as are read reach the language’s own reader', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    // Three brackets open before the lists: the JSON's own, its asset's and the list that holds them.
    const holding = (lists: number): Blob => new Blob([`{"asset":{"version":"2.0"},"extras":[${'[],'.repeat(lists)}0]}`])
    expect(await readGltf(holding(GLTF_LIMITS.jsonBrackets - 2))).toEqual(failed)
    expect(parse).not.toHaveBeenCalled()
    expect(await readGltf(holding(GLTF_LIMITS.jsonBrackets - 3))).toEqual({ ok: false, why: 'empty' })
    expect(parse).toHaveBeenCalledTimes(1)
  })

  it('text that is not JSON', async () => {
    expect(await readGltf(new Blob(['{"asset": {"version": "2.0"}, ']))).toEqual(failed)
  })
})

describe('the triangles of all that the scene places are counted before one is made', () => {
  it('a mesh under a thousand nodes: too many, with their count, and no byte of a mesh asked', async () => {
    const nodes = Array.from({ length: 1000 }, () => ({ mesh: 0 }))
    const { file, asked } = watched(glbFile(sceneOf([{ positions: heap(2001) }], nodes)))
    let read: FileRead | null = null
    const made = await lengthsMadeIn(async () => {
      read = await readGltf(file)
    })
    expect(saidBy(read)).toEqual({ ok: false, why: 'too-many', had: 2_001_000 })
    expect(2_001_000).toBeGreaterThan(MODEL_LIMITS.trianglesRead)
    // The head twice, the JSON, and the eight bytes that begin the chunk of bytes.
    expect(asked).toHaveLength(4)
    expect(made).toEqual([12_000, 3_000, 1_000])
  })

  /**
   * A GLB that says it holds so many corners, of which two triangles name a few, under so many nodes. It says it is
   * as long as all that; it holds its head and its JSON, which is all that may be asked of it before it is refused.
   */
  function saying(corners: number, nodes: number): ReturnType<typeof watched> {
    const scene = sceneOf([{ positions: [], indices: [0, 1, 2, 2, 1, 0] }], Array.from({ length: nodes }, () => ({ mesh: 0 })))
    scene.json.accessors[0].count = corners
    scene.json.bufferViews[0].byteLength = 12 * corners
    scene.json.bufferViews[1].byteOffset = 12 * corners
    scene.json.buffers[0].byteLength = 12 * corners + 24
    const bytes = glbOf(scene.json, scene.bin)
    const size = bytes.length + 12 * corners
    new DataView(bytes.buffer).setUint32(8, size, true)
    new DataView(bytes.buffer).setUint32(bytes.length - 32, 12 * corners + 24, true)
    return watched(new Blob([bytes]), size)
  }

  it.each([
    ['walks that would ask more of the file than may be asked: seven of 72 MB', GLTF_LIMITS.cornersNamed, 6],
    ['more corners than one primitive may name', GLTF_LIMITS.cornersNamed + 1, 1],
  ])('%s: refused before the first walk, and nothing is made for it', async (_, corners, nodes) => {
    const { file, asked } = saying(corners, nodes)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readGltf(file)
    })
    expect(7 * 12 * GLTF_LIMITS.cornersNamed).toBeGreaterThan(GLTF_LIMITS.bytesAsked)
    expect(read).toEqual({ ok: false, why: 'failed' })
    expect(asked).toHaveLength(4)
    expect(made).toEqual([12 * nodes, 3 * nodes, nodes])
  })

  it('a file longer than is read: too many, with its head alone asked', async () => {
    const { file, asked } = watched(oneTriangle(), MODEL_LIMITS.bytesRead + 1)
    expect(await readGltf(file)).toEqual({ ok: false, why: 'too-many' })
    expect(asked).toEqual([[0, 64]])
  })

  it('a glTF and the file of its bytes beside it that are longer together than is read: too many, the same word, and the file is not asked for', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }])
    const made = (length: number): Blob => new Blob([JSON.stringify({ ...scene.json, buffers: [{ byteLength: length, uri: 'big.bin' }] })])
    // A length of eight digits, as both lengths below are: the text is as long with either.
    const room = MODEL_LIMITS.bytesRead - made(10_000_000).size
    const find = vi.spyOn(Companions.prototype, 'find')
    const over = made(room + 1)
    expect(over.size + room).toBe(MODEL_LIMITS.bytesRead)
    expect(await readBeside(over, besideOf(over, ['big.bin', fileOfNought(room + 1, scene.bin, 0).file]))).toEqual({ ok: false, why: 'too-many' })
    expect(find).not.toHaveBeenCalled()
    const whole = made(room)
    expect(saidBy(await readBeside(whole, besideOf(whole, ['big.bin', fileOfNought(room, scene.bin, 0).file])))).toEqual({ ok: true, had: 1 })
  })
})

describe('what is not a model is said', () => {
  it.each<[string, (json: GltfJson) => void]>([
    ['no scene', (json) => (json.scenes = [])],
    ['a scene that places nothing', (json) => (json.scenes[0].nodes = [])],
    ['lines alone', (json) => (json.meshes[0].primitives[0].mode = 1)],
    ['points alone', (json) => (json.meshes[0].primitives[0].mode = 0)],
    ['a fan of triangles, which is not drawn', (json) => (json.meshes[0].primitives[0].mode = 6)],
    ['fewer than three corners', (json) => (json.accessors[0].count = 2)],
  ])('%s: empty', async (_, bend) => {
    expect(await readGltf(oneTriangle(bend))).toEqual({ ok: false, why: 'empty' })
  })

  it('every corner in one point: empty', async () => {
    expect(await readGltf(glbFile(sceneOf([{ positions: new Array(9).fill(2.5) }])))).toEqual({ ok: false, why: 'empty' })
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('a corner at %d: not a number', async (corner) => {
    const corners = cube()
    corners[50] = corner
    expect(await readGltf(glbFile(sceneOf([{ positions: corners }])))).toEqual({ ok: false, why: 'not-finite' })
  })

  it('a corner that no triangle names may be anything', async () => {
    expect(await readGltf(glbFile(sceneOf([{ positions: [...TRIANGLE, Number.NaN, 0, 0], indices: [0, 1, 2] }])))).toMatchObject({ ok: true, model: { had: 1, box: [1, 0.001, 1] } })
  })

  it('a transform too large to be a number: not a number', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }], [{ mesh: 0, translation: ['HUGE', 0, 0] }])
    const text = JSON.stringify(scene.json).split('"HUGE"').join('1e999')
    expect(await readGltf(new Blob([glbOf(text, scene.bin)]))).toEqual({ ok: false, why: 'not-finite' })
  })

  it.each<[string, (json: GltfJson) => void]>([
    ['Draco, which the file requires', (json) => (json.extensionsRequired = ['KHR_draco_mesh_compression'])],
    ['meshopt, which the file requires', (json) => (json.extensionsRequired = ['EXT_meshopt_compression'])],
    [
      'Draco, which the file uses for an accessor that has no bytes of its own',
      (json) => {
        json.extensionsUsed = ['KHR_draco_mesh_compression']
        delete json.accessors[0].bufferView
      },
    ],
  ])('packed with %s', async (_, bend) => {
    expect(await readGltf(oneTriangle(bend))).toEqual({ ok: false, why: 'packed' })
  })

  it.each(['/api/files/model.bin', 'https://example.com/model.bin', '//example.com/model.bin', 'model.bin', 'blob:model'])('bytes at %s are elsewhere: nothing is asked for', async (uri) => {
    const asking = vi.spyOn(globalThis, 'fetch')
    const { file, asked } = watched(oneTriangle((json) => (json.buffers[0].uri = uri)))
    expect(await readGltf(file)).toEqual({ ok: false, why: 'elsewhere' })
    expect(asking).not.toHaveBeenCalled()
    expect(asked).toHaveLength(4)
  })

  it('bytes elsewhere that nothing drawn needs are never looked at', async () => {
    expect(await readGltf(oneTriangle((json) => json.buffers.push({ byteLength: 10, uri: '/api/files/moves.bin' })))).toMatchObject({ ok: true })
  })

  it('the worker answers what is not read with the reason alone', async () => {
    const file = oneTriangle((json) => (json.extensionsRequired = ['KHR_draco_mesh_compression']))
    expect(await answerTo({ n: 4, ask: 'read', file })).toEqual({ n: 4, ask: 'read', why: 'packed' })
  })
})

describe('a glTF whose bytes are in a file beside it', () => {
  /** A red cube whose bytes are in a file that the glTF names. */
  const redCube = (uri = 'part.bin'): { file: Blob; bin: Blob } => gltfBeside(sceneOf([{ positions: cube(), base: [1, 0, 0, 1] }]), uri)

  /** One triangle a mesh, the bytes of each mesh in a file of its own: `b0.bin`, `b1.bin` and so on. */
  function eachInItsOwn(meshes: number): { file: Blob; files: Array<[string, Blob]> } {
    const scene = sceneOf(Array.from({ length: meshes }, () => ({ positions: TRIANGLE })))
    const each = 4 * TRIANGLE.length
    scene.json.buffers = scene.json.bufferViews.map((_, n) => ({ byteLength: each, uri: `b${n}.bin` }))
    scene.json.bufferViews = scene.json.bufferViews.map((_, n) => ({ buffer: n, byteOffset: 0, byteLength: each }))
    return { file: new Blob([JSON.stringify(scene.json)]), files: scene.json.buffers.map((_, n) => [`b${n}.bin`, new Blob([scene.bin.subarray(each * n, each * (n + 1))])]) }
  }

  it('stands in the colours of the file, read with the file of its drop that it names, which is then a part of it', async () => {
    const { file, bin } = redCube()
    const beside = besideOf(file, ['notes.txt', new Blob(['words'])], ['part.bin', bin])
    const read = await readBeside(file, beside)
    expect(read?.ok && Array.from(read.model.colours ?? [])).toEqual(new Array(12).fill(RED))
    expect(beside.said()).toEqual({ took: [1] })
  })

  it.each(['./part.bin', 'parts/part.bin', 'PART.BIN', 'C:\\parts\\part.bin', 'p%61rt.bin'])('finds the file by the last part of the name %s, whatever the case of its letters', async (uri) => {
    const { file, bin } = redCube(uri)
    expect(saidBy(await readBeside(file, besideOf(file, ['part.bin', bin])))).toEqual({ ok: true, had: 12 })
  })

  it.each(['notes.txt', 'part.bin.txt', 'part', 'part.bin?v=2', 'part%2Ebin'])('asks for no file whose name does not end .bin: %s is elsewhere, though a file of that name came', async (uri) => {
    const find = vi.spyOn(Companions.prototype, 'find')
    const { file, bin } = redCube(uri)
    const beside = besideOf(file, [uri, bin], ['part.bin', bin])
    expect(await readBeside(file, beside)).toEqual({ ok: false, why: 'elsewhere' })
    expect(find).not.toHaveBeenCalled()
    expect(beside.said()).toEqual({})
  })

  it.each(['https://example.com/part.bin', '//example.com/part.bin', '/part.bin', 'file:///part.bin', '../part.bin', 'blob:part.bin'])(
    'follows no address and no path out of its folder: %s is elsewhere, the file of that name is not taken and no name is said',
    async (uri) => {
      const asking = vi.spyOn(globalThis, 'fetch')
      const { file, bin } = redCube(uri)
      const beside = besideOf(file, ['part.bin', bin])
      expect(await readBeside(file, beside)).toEqual({ ok: false, why: 'elsewhere' })
      expect(asking).not.toHaveBeenCalled()
      expect(beside.said()).toEqual({})
    },
  )

  it.each(['part.bin', '<img src=x onerror=alert(1)>.bin'])('says the name of a file that did not come, as the letters it has: %s', async (uri) => {
    const { file } = redCube(uri)
    const beside = besideOf(file, ['notes.txt', new Blob(['words'])])
    expect(await readBeside(file, beside)).toEqual({ ok: false, why: 'elsewhere' })
    expect(beside.said()).toEqual({ missed: [uri] })
  })

  it('says a name of 254 letters by its last 60, where its ending is, after the sign of a name that had more', async () => {
    const { file } = redCube(`${'n'.repeat(250)}.bin`)
    const beside = besideOf(file)
    expect(await readBeside(file, beside)).toEqual({ ok: false, why: 'elsewhere' })
    expect(beside.said()).toEqual({ missed: [`${NAME_CUT}${'n'.repeat(MODEL_LIMITS.nameLetters - 4)}.bin`] })
  })

  it.each([
    ['that are named as it asks', 'scene.bin', 'scene.bin'],
    ['that each differ from the name it asks for in the case of a letter', 'Scene.bin', 'SCENE.BIN'],
  ])('takes neither of two files %s, its own the second: its refusal and the answer say that two files have the name, and no byte of either is asked', async (_, first, second) => {
    const scene = sceneOf([{ positions: cube(), base: [1, 0, 0, 1] }])
    const { file } = gltfBeside(scene, 'scene.bin')
    const others = fileOfNought(scene.bin.length, new Uint8Array(0), 0)
    const own = fileOfNought(scene.bin.length, scene.bin, 0)
    const beside = besideOf(file, [first, others.file], [second, own.file])
    expect(await readBeside(file, beside)).toEqual({ ok: false, why: 'named-twice' })
    expect(beside.said()).toEqual({ twice: ['scene.bin'] })
    expect([...others.read, ...own.read]).toEqual([])
  })

  it('two names that differ only in the case of a letter are two names: each of two glTFs reads the file that is named as it asks, in either order of the drop', async () => {
    const scene = sceneOf([{ positions: cube(), base: [1, 0, 0, 1] }])
    for (const names of [['Scene.bin', 'scene.bin'], ['scene.bin', 'Scene.bin']]) {
      for (const asked of names) {
        const { file, bin } = gltfBeside(scene, asked)
        const beside = besideOf(file, [names[0], bin], [names[1], bin])
        expect(saidBy(await readBeside(file, beside))).toEqual({ ok: true, had: 12 })
        expect(beside.said()).toEqual({ took: [names.indexOf(asked)] })
      }
    }
  })

  it('a glTF that names `scene.bin` does not take the `Scene.bin` of a drop that holds another glTF, which may name it as written: it says the name as one that did not come; dropped with that file alone, it reads it', async () => {
    const scene = sceneOf([{ positions: cube() }])
    const { file, bin } = gltfBeside(scene, 'scene.bin')
    const two = gltfBeside(scene, 'Scene.bin')
    const together = besideOf(file, ['two.gltf', two.file], ['Scene.bin', bin])
    expect(await readBeside(file, together)).toEqual({ ok: false, why: 'elsewhere' })
    expect(together.said()).toEqual({ missed: ['scene.bin'] })
    const others = besideOf(two.file, ['one.gltf', file], ['Scene.bin', bin])
    expect(saidBy(await readBeside(two.file, others))).toEqual({ ok: true, had: 12 })
    expect(saidBy(await readBeside(file, besideOf(file, ['Scene.bin', bin])))).toEqual({ ok: true, had: 12 })
  })

  it('has failed where the file is shorter than its buffer says it is, before a byte of it is asked: no triangle of it is said to be cut', async () => {
    const scene = sceneOf([{ positions: cube() }])
    const { file } = gltfBeside(scene, 'part.bin')
    const short = fileOfNought(scene.bin.length - 1, scene.bin.subarray(0, scene.bin.length - 1), 0)
    expect(await readBeside(file, besideOf(file, ['part.bin', short.file]))).toEqual({ ok: false, why: 'failed' })
    expect(short.read).toEqual([])
  })

  it('asks for eight files at the most: a ninth is more than is read of one model, and is not asked for', async () => {
    const find = vi.spyOn(Companions.prototype, 'find')
    const eight = eachInItsOwn(8)
    expect(saidBy(await readBeside(eight.file, besideOf(eight.file, ...eight.files)))).toEqual({ ok: true, had: 8 })
    expect(find).toHaveBeenCalledTimes(8)
    const nine = eachInItsOwn(9)
    const beside = besideOf(nine.file, ...nine.files)
    expect(await readBeside(nine.file, beside)).toEqual({ ok: false, why: 'too-large' })
    expect(find).toHaveBeenCalledTimes(16)
    // Eight of the nine were handed out, and none was looked for in vain: the ninth was never asked for.
    expect(beside.said().took).toHaveLength(8)
    expect(beside.said().missed).toBeUndefined()
  })

  it('reads of a file of 50 MB only the twelve bytes that an accessor names', async () => {
    const scene = sceneOf([{ positions: TRIANGLE, indices: [0, 1, 2] }])
    const corners = 4 * TRIANGLE.length
    const size = 50_000_000
    scene.json.buffers = [
      { byteLength: corners, uri: dataUri(scene.bin.subarray(0, corners)) },
      { byteLength: size, uri: 'big.bin' },
    ]
    scene.json.bufferViews[1] = { buffer: 1, byteOffset: size - 12, byteLength: 12 }
    const file = new Blob([JSON.stringify(scene.json)])
    const big = fileOfNought(size, scene.bin.subarray(corners, corners + 12), size - 12)
    expect(saidBy(await readBeside(file, besideOf(file, ['big.bin', big.file])))).toEqual({ ok: true, had: 1 })
    expect(big.read.length).toBeGreaterThan(0)
    expect(big.read.filter(([from, to]) => from !== size - 12 || to !== size)).toEqual([])
  })

  it('counts every file beside it: two that pass what is read of a model together are too many', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }, { positions: TRIANGLE }])
    const each = 4 * TRIANGLE.length
    const made = (first: number): Blob => {
      const buffers = [
        { byteLength: first, uri: 'a.bin' },
        { byteLength: each, uri: 'b.bin' },
      ]
      return new Blob([JSON.stringify({ ...scene.json, buffers, bufferViews: buffers.map((_, buffer) => ({ buffer, byteOffset: 0, byteLength: each })) })])
    }
    const files = (first: number): Array<[string, Blob]> => [
      ['a.bin', fileOfNought(first, scene.bin.subarray(0, each), 0).file],
      ['b.bin', new Blob([scene.bin.subarray(each)])],
    ]
    const room = MODEL_LIMITS.bytesRead - made(10_000_000).size
    const over = made(room - each + 1)
    expect(await readBeside(over, besideOf(over, ...files(room - each + 1)))).toEqual({ ok: false, why: 'too-many' })
    const whole = made(room - each)
    expect(saidBy(await readBeside(whole, besideOf(whole, ...files(room - each))))).toEqual({ ok: true, had: 2 })
  })

  /**
   * A glTF of two triangles whose buffers are `a.bin`, of `first` bytes, and `b.bin`, which leaves `left` bytes of what
   * may be read beside the glTF; of each its first 36 bytes are read. The last mesh is read first, so `b.bin` is looked
   * for before `a.bin`.
   */
  function inTwoFiles(first: number, left: number): { file: Blob; b: Blob; half: Uint8Array<ArrayBuffer> } {
    const scene = sceneOf([{ positions: TRIANGLE }, { positions: TRIANGLE }])
    const each = 4 * TRIANGLE.length
    const made = (second: number): Blob => {
      const buffers = [
        { byteLength: first, uri: 'a.bin' },
        { byteLength: second, uri: 'b.bin' },
      ]
      return new Blob([JSON.stringify({ ...scene.json, buffers, bufferViews: buffers.map((_, buffer) => ({ buffer, byteOffset: 0, byteLength: each })) })])
    }
    // A length of eight digits, as the second buffer's is: the text is as long with either.
    const second = MODEL_LIMITS.bytesRead - made(10_000_000).size - left
    return { file: made(second), b: fileOfNought(second, scene.bin.subarray(each), 0).file, half: scene.bin.subarray(0, each) }
  }

  it('a buffer that is longer than what the others leave is too many also where its own file did not come: no file is named to drop with it', async () => {
    const { file, b } = inTwoFiles(36, 35)
    expect(await readBeside(file, besideOf(file, ['b.bin', b]))).toEqual({ ok: false, why: 'too-many' })
  })

  it('a buffer of 46 bytes with 36 left for it: too many where its file holds those 36, whatever the file\'s own length; failed where the file ends first', async () => {
    const { file, b, half } = inTwoFiles(46, 36)
    const withA = (bytes: number): Companions => besideOf(file, ['a.bin', new Blob([half.subarray(0, bytes)])], ['b.bin', b])
    expect(half.length).toBe(36)
    expect(await readBeside(file, withA(36))).toEqual({ ok: false, why: 'too-many' })
    expect(await readBeside(file, withA(35))).toEqual({ ok: false, why: 'failed' })
  })

  it('counts a file once, however many buffers name it: one file of 60,000,000 bytes that two buffers name, each in its own spelling, is read', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }, { positions: TRIANGLE }])
    const each = 4 * TRIANGLE.length
    const size = 60_000_000
    const buffers = [
      { byteLength: size, uri: 'big.bin' },
      { byteLength: size, uri: './BIG.bin' },
    ]
    const file = new Blob([JSON.stringify({ ...scene.json, buffers, bufferViews: buffers.map((_, buffer) => ({ buffer, byteOffset: 0, byteLength: each })) })])
    const beside = besideOf(file, ['big.bin', fileOfNought(size, scene.bin.subarray(0, each), 0).file])
    expect(saidBy(await readBeside(file, beside))).toEqual({ ok: true, had: 2 })
    expect(beside.said()).toEqual({ took: [0] })
  })

  it('a buffer that is longer than all that may be read beside the file is too many, and its file is not asked for: no name is said', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }])
    const file = new Blob([JSON.stringify({ ...scene.json, buffers: [{ byteLength: MODEL_LIMITS.bytesRead, uri: 'gone.bin' }] })])
    const beside = besideOf(file)
    expect(await readBeside(file, beside)).toEqual({ ok: false, why: 'too-many' })
    expect(beside.said()).toEqual({})
  })

  it('reads a GLB whose second buffer is a file beside it', async () => {
    const scene = sceneOf([{ positions: TRIANGLE }, { positions: cube() }])
    const own = 4 * TRIANGLE.length
    scene.json.buffers = [{ byteLength: own }, { byteLength: scene.bin.length - own, uri: 'more.bin' }]
    scene.json.bufferViews[1] = { buffer: 1, byteOffset: 0, byteLength: scene.bin.length - own }
    const file = new Blob([glbOf(scene.json, scene.bin.subarray(0, own))])
    const beside = besideOf(file, ['more.bin', new Blob([scene.bin.subarray(own)])])
    expect(saidBy(await readBeside(file, beside))).toEqual({ ok: true, had: 13 })
    expect(beside.said()).toEqual({ took: [0] })
  })

  it('asks twice for a file that two buffers name, and says it once', async () => {
    const find = vi.spyOn(Companions.prototype, 'find')
    const scene = sceneOf([{ positions: TRIANGLE }, { positions: cube() }])
    scene.json.buffers = [0, 1].map(() => ({ byteLength: scene.bin.length, uri: 'part.bin' }))
    scene.json.bufferViews[1] = { ...scene.json.bufferViews[1], buffer: 1 }
    const file = new Blob([JSON.stringify(scene.json)])
    const beside = besideOf(file, ['part.bin', new Blob([scene.bin])])
    expect(saidBy(await readBeside(file, beside))).toEqual({ ok: true, had: 13 })
    expect(find).toHaveBeenCalledTimes(2)
    expect(beside.said()).toEqual({ took: [0] })
  })

  it('asks for no file whose name is longer than a name may be', async () => {
    const find = vi.spyOn(Companions.prototype, 'find')
    const longest = `${'a'.repeat(NAME_BYTES - 4)}.bin`
    const fits = redCube(longest)
    expect(saidBy(await readBeside(fits.file, besideOf(fits.file, [longest, fits.bin])))).toEqual({ ok: true, had: 12 })
    const longer = redCube(`a${longest}`)
    expect(await readBeside(longer.file, besideOf(longer.file, [`a${longest}`, longer.bin]))).toEqual({ ok: false, why: 'elsewhere' })
    expect(find).toHaveBeenCalledTimes(1)
  })
})
