import { afterAll, beforeAll, expect } from 'vitest'

/*
 * For rows that write a 3D model file in Node and read it back: what the writer of three needs of a page, and
 * the reader of the file.
 */

/** What a row reads of the JSON of a binary glTF file. */
export interface Gltf {
  asset: { version: string }
  scenes: Array<{ nodes: number[]; name?: string }>
  nodes: Array<{ name?: string; mesh?: number; children?: number[]; translation?: number[]; scale?: number[]; matrix?: number[] }>
  meshes: Array<{ name?: string; primitives: Array<{ material?: number; mode?: number; indices?: number; attributes: Record<string, number> }> }>
  accessors: Array<{ bufferView?: number; byteOffset?: number; componentType?: number; type?: string; count: number; min?: number[]; max?: number[] }>
  bufferViews?: Array<{ byteOffset?: number; byteLength: number }>
  materials: Array<{ name?: string; alphaMode?: string; doubleSided?: boolean; pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number } } }>
  textures?: Array<{ name?: string; source?: number }>
  images?: Array<{ mimeType?: string; bufferView?: number }>
  buffers: Array<{ byteLength: number }>
}

/** The JSON of a binary glTF file and the lengths that it declares, with its frame held as the format writes it. */
export function readGlb(bytes: Uint8Array): { json: Gltf; binaryLength: number; declaredLength: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('glTF')
  expect(view.getUint32(4, true)).toBe(2)
  const declaredLength = view.getUint32(8, true)
  const jsonLength = view.getUint32(12, true)
  expect(String.fromCharCode(...bytes.subarray(16, 20))).toBe('JSON')
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Gltf
  const binaryLength = view.getUint32(20 + jsonLength, true)
  expect(String.fromCharCode(...bytes.subarray(24 + jsonLength, 27 + jsonLength))).toBe('BIN')
  return { json, binaryLength, declaredLength }
}

/** One mesh of a file as a row reads it back: where it stands, its corners, their normals, its triangles and the bounds that the file says of its corners. */
export interface MeshRead {
  translation: number[]
  positions: number[][]
  normals: number[][]
  triangles: number[][]
  attributes: string[]
  min: number[]
  max: number[]
}

/** The numbers of one accessor of a file, in groups of `width`. */
function numbersOf(bytes: Uint8Array, json: Gltf, binaryAt: number, accessorIndex: number, width: number): number[][] {
  const accessor = json.accessors[accessorIndex]
  const at = binaryAt + (json.bufferViews?.[accessor.bufferView ?? -1]?.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  const view = new DataView(bytes.buffer, bytes.byteOffset + at)
  const read: Record<number, [number, (offset: number) => number]> = {
    5123: [2, (offset) => view.getUint16(offset, true)],
    5125: [4, (offset) => view.getUint32(offset, true)],
    5126: [4, (offset) => view.getFloat32(offset, true)],
  }
  const [size, one] = read[accessor.componentType ?? 0]
  // An accessor of single numbers (the corners of triangles) counts numbers; any other counts groups.
  const groups = accessor.type === 'SCALAR' ? accessor.count / width : accessor.count
  return Array.from({ length: groups }, (_, group) => Array.from({ length: width }, (_, i) => one((group * width + i) * size)))
}

/** The mesh of the node of that name in a binary glTF file, read from its bytes. */
export function readMesh(bytes: Uint8Array, name: string): MeshRead {
  const { json } = readGlb(bytes)
  const binaryAt = 28 + new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true)
  const node = json.nodes.find((candidate) => candidate.name === name)
  const primitive = json.meshes[node?.mesh ?? -1].primitives[0]
  const corners = json.accessors[primitive.attributes.POSITION]
  return {
    translation: node?.translation ?? [0, 0, 0],
    positions: numbersOf(bytes, json, binaryAt, primitive.attributes.POSITION, 3),
    normals: numbersOf(bytes, json, binaryAt, primitive.attributes.NORMAL, 3),
    triangles: numbersOf(bytes, json, binaryAt, primitive.indices ?? -1, 3),
    attributes: Object.keys(primitive.attributes).sort(),
    min: corners.min ?? [],
    max: corners.max ?? [],
  }
}

/**
 * The pieces of a mesh that touch nowhere, each the places of its corners in the order of the file: the corners
 * of one triangle are of one piece, and so are corners that stand at one place (a tube and its two caps). The
 * pieces come in the order of their first corners.
 */
export function meshPieces({ positions, triangles }: Pick<MeshRead, 'positions' | 'triangles'>): number[][][] {
  const piece = positions.map((_, at) => at)
  const of = (corner: number): number => {
    let at = corner
    while (piece[at] !== at) at = piece[at] = piece[piece[at]]
    return at
  }
  const join = (a: number, b: number): void => {
    const [one, other] = [of(a), of(b)]
    if (one !== other) piece[Math.max(one, other)] = Math.min(one, other)
  }
  for (const [a, b, c] of triangles) {
    join(a, b)
    join(a, c)
  }
  const first = new Map<string, number>()
  positions.forEach((place, at) => {
    const seen = first.get(place.join(' '))
    if (seen === undefined) first.set(place.join(' '), at)
    else join(seen, at)
  })
  const pieces = new Map<number, number[][]>()
  positions.forEach((place, at) => {
    const corners = pieces.get(of(at))
    if (corners) corners.push(place)
    else pieces.set(of(at), [place])
  })
  return [...pieces.values()]
}

type Realm = { FileReader?: unknown; document?: unknown; HTMLCanvasElement?: unknown }
const realm = globalThis as Realm

/** three's exporter assembles the file with FileReader, which Node does not have: the rows of a file that calls this are given one. */
export function withFileReader(): void {
  const real = realm.FileReader
  beforeAll(() => {
    class NodeFileReader {
      result: ArrayBuffer | null = null
      onloadend: (() => void) | null = null
      readAsArrayBuffer(blob: Blob): void {
        void blob.arrayBuffer().then((buffer) => {
          this.result = buffer
          this.onloadend?.()
        })
      }
    }
    realm.FileReader = NodeFileReader
  })
  afterAll(() => {
    realm.FileReader = real
  })
}

/** A square that stands in for a painted canvas: the writer of three takes it as one, and writes it as these few bytes. */
export class PaintedSquare {
  width: number
  height: number
  constructor(side = 128) {
    this.width = side
    this.height = side
  }
  getContext(): { translate: () => void; scale: () => void; drawImage: () => void } {
    return { translate: () => undefined, scale: () => undefined, drawImage: () => undefined }
  }
  toBlob(done: (blob: Blob) => void, type: string): void {
    done(new Blob([new Uint8Array([137, 80, 78, 71, this.width & 255, this.height & 255])], { type }))
  }
}

/** Runs `write` in a realm that has the canvas the writer of three encodes a picture with, and takes it away again. */
export async function withCanvas<T>(write: () => Promise<T>): Promise<T> {
  const { document: page, HTMLCanvasElement: canvas } = realm
  realm.document = { createElement: () => new PaintedSquare() }
  realm.HTMLCanvasElement = PaintedSquare
  try {
    return await write()
  } finally {
    realm.document = page
    realm.HTMLCanvasElement = canvas
  }
}
