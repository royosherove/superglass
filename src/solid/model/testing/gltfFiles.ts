/**
 * FOR TESTS ALONE: GLB and glTF files that a case makes for itself, byte by byte, so that no case reads a file
 * from anywhere. `sceneOf` lays the JSON and the bytes that a program would write for some meshes; a case may
 * bend either before `glbOf` or `gltfFile` packs them.
 */

/** A mesh as a case says it: one primitive. */
export interface MeshMade {
  /** x, y and z of each corner. */
  positions: ArrayLike<number>
  /** The corners of each triangle, where the mesh names them, and the bytes of one index (four unless said). */
  indices?: number[]
  indexBytes?: 1 | 2 | 4
  /** Red, green and blue of each corner, from 0 to 1. */
  colours?: number[]
  /** The material's base colour: red, green, blue and alpha, from 0 to 1. */
  base?: number[]
  /** What the primitive is made of, as the specification numbers it: triangles unless said. */
  mode?: number
}

type Entry = Record<string, unknown>

/** The JSON of a glTF, as loose as a case needs to bend it. */
export interface GltfJson {
  asset: { version: string }
  scene?: number
  scenes: Array<{ nodes: number[] }>
  nodes: Entry[]
  meshes: Array<{ primitives: Array<Entry & { attributes: Record<string, number> }> }>
  accessors: Entry[]
  bufferViews: Entry[]
  buffers: Entry[]
  materials: Entry[]
  [more: string]: unknown
}

export interface SceneMade {
  json: GltfJson
  bin: Uint8Array<ArrayBuffer>
}

const FLOAT = 5126
const WHOLE_KINDS = { 1: 5121, 2: 5123, 4: 5125 } as const

const floats = (numbers: ArrayLike<number>): Uint8Array => new Uint8Array(Float32Array.from(numbers).buffer)

function wholes(numbers: number[], bytes: 1 | 2 | 4): Uint8Array {
  if (bytes === 1) return Uint8Array.from(numbers)
  return new Uint8Array((bytes === 2 ? Uint16Array : Uint32Array).from(numbers).buffer)
}

/** How many bytes bring a length up to a whole number of fours. */
const toFour = (length: number): number => (4 - (length % 4)) % 4

/** The nodes that are no node's child: what the scene names. */
function rootsOf(nodes: Entry[]): number[] {
  const children = new Set(nodes.flatMap((node) => (node.children as number[] | undefined) ?? []))
  return nodes.map((_, at) => at).filter((at) => !children.has(at))
}

/** The JSON and the bytes of these meshes, one node each unless the case says the nodes. `said`: what the file says of itself beside its version. */
export function sceneOf(meshes: MeshMade[], nodes: Entry[] = meshes.map((_, mesh) => ({ mesh })), said: Entry = {}): SceneMade {
  const json: GltfJson = { asset: { version: '2.0', ...said }, scene: 0, scenes: [{ nodes: rootsOf(nodes) }], nodes, meshes: [], accessors: [], bufferViews: [], buffers: [], materials: [] }
  const written: Uint8Array[] = []
  let length = 0
  const accessorOf = (bytes: Uint8Array, type: string, componentType: number, count: number): number => {
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length })
    written.push(bytes, new Uint8Array(toFour(bytes.length)))
    length += bytes.length + toFour(bytes.length)
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count, type }) - 1
  }
  for (const mesh of meshes) {
    const attributes: Record<string, number> = { POSITION: accessorOf(floats(mesh.positions), 'VEC3', FLOAT, mesh.positions.length / 3) }
    if (mesh.colours) attributes.COLOR_0 = accessorOf(floats(mesh.colours), 'VEC3', FLOAT, mesh.colours.length / 3)
    const primitive: Entry & { attributes: Record<string, number> } = { attributes }
    if (mesh.indices) primitive.indices = accessorOf(wholes(mesh.indices, mesh.indexBytes ?? 4), 'SCALAR', WHOLE_KINDS[mesh.indexBytes ?? 4], mesh.indices.length)
    if (mesh.base) primitive.material = json.materials.push({ pbrMetallicRoughness: { baseColorFactor: mesh.base } }) - 1
    if (mesh.mode !== undefined) primitive.mode = mesh.mode
    json.meshes.push({ primitives: [primitive] })
  }
  const bin = new Uint8Array(length)
  written.reduce((at, bytes) => (bin.set(bytes, at), at + bytes.length), 0)
  json.buffers.push({ byteLength: length })
  return { json, bin }
}

function padded(bytes: Uint8Array, by: number): Uint8Array {
  const whole = new Uint8Array(bytes.length + toFour(bytes.length)).fill(by)
  whole.set(bytes)
  return whole
}

/** The bytes of a GLB: its head, its JSON (an object, or a text as it stands) and, where there are some, its chunk of bytes. */
export function glbOf(json: unknown, bin?: Uint8Array): Uint8Array<ArrayBuffer> {
  const text = padded(new TextEncoder().encode(typeof json === 'string' ? json : JSON.stringify(json)), 0x20)
  const bytes = bin ? padded(bin, 0) : null
  const file = new Uint8Array(20 + text.length + (bytes ? 8 + bytes.length : 0))
  const view = new DataView(file.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, file.length, true)
  view.setUint32(12, text.length, true)
  view.setUint32(16, 0x4e4f534a, true)
  file.set(text, 20)
  if (bytes) {
    view.setUint32(20 + text.length, bytes.length, true)
    view.setUint32(24 + text.length, 0x004e4942, true)
    file.set(bytes, 28 + text.length)
  }
  return file
}

export const glbFile = ({ json, bin }: SceneMade): Blob => new Blob([glbOf(json, bin)])

/** Bytes as the `data:` text that a glTF holds them in. */
export const dataUri = (bytes: Uint8Array, head = 'data:application/octet-stream;base64,'): string => head + btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))

/** A glTF as text, its bytes written into it as `data:`. */
export function gltfFile({ json, bin }: SceneMade, head?: string): Blob {
  return new Blob([JSON.stringify({ ...json, buffers: [{ ...json.buffers[0], uri: dataUri(bin, head) }] })])
}

/** A glTF as text whose bytes are in a file of their own, which it names: the text, and that file. */
export function gltfBeside({ json, bin }: SceneMade, uri: string): { file: Blob; bin: Blob } {
  return { file: new Blob([JSON.stringify({ ...json, buffers: [{ ...json.buffers[0], uri }] })]), bin: new Blob([bin]) }
}

/**
 * A file of `size` bytes that holds `bytes` from `at` on and nought everywhere else, without the room of its size.
 * `read` gathers every stretch whose bytes were asked for: cutting a slice asks for none.
 */
export function fileOfNought(size: number, bytes: Uint8Array, at: number): { file: Blob; read: Array<[number, number]> } {
  const read: Array<[number, number]> = []
  const stretch = (first: number, end: number): Blob =>
    ({
      size: end - first,
      slice: (from = 0, to = end - first) => stretch(Math.min(first + from, end), Math.min(first + to, end)),
      arrayBuffer: () => {
        read.push([first, end])
        const held = new Uint8Array(end - first)
        for (let n = Math.max(first, at); n < Math.min(end, at + bytes.length); n++) held[n - first] = bytes[n - at]
        return Promise.resolve(held.buffer)
      },
    }) as unknown as Blob
  return { file: stretch(0, size), read }
}
