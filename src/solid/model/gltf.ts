/**
 * A GLB FILE, AND A glTF WITH ITS BYTES INSIDE IT OR IN A FILE BESIDE IT: the still meshes that its scene places, each under its node's
 * transform, in their base colours. Pictures, textures, skins, animations, morph targets, cameras and lights are
 * never looked at; lines, points, fans and strips are not drawn.
 *
 * A GLB is 12 bytes of head (the mark `glTF`, the version 2, its own length), a chunk of JSON, and a chunk of
 * bytes that the JSON's accessors point into. A glTF is the JSON alone, with its bytes as `data:` text inside it or
 * in a `.bin` file that it names.
 *
 * NOTHING THE FILE SAYS IS USED BEFORE IT IS HELD. The file's own length, each chunk's and the JSON's are held
 * against the bytes there are. The JSON is read by the language's own reader, after a walk has counted its
 * brackets and how deep they nest. Every index is a whole number inside its table; every accessor's count, times the bytes of
 * its elements, is held against its buffer view, and the view against its buffer, before a number is read. The
 * triangles of everything the scene places, and the bytes that reading them asks of the file, are counted before
 * anything is made.
 *
 * NOTHING IS FETCHED. Bytes that lie outside the file are looked for among the files that came in the same drop
 * and nowhere else: by the last part of the name the file gives, and only where that name ends `.bin`, so that a
 * file from somebody else cannot take a person's other files into itself. An address or a path is never followed:
 * this folder has no way to ask. A file whose bytes did not come says so, as one that is packed with Draco or
 * meshopt does.
 *
 * THE FILE IS WALKED BY SLICES, as an STL is: once for the box, once for the corners, which go straight onto the
 * lattice of the stored form. Beside them one primitive's corners are held at a time, where its triangles name
 * them by indices. Y is up, as the file has it, and a transform is applied as it is written.
 */
import { endsIn, NAME_BYTES } from './beside'
import type { Companions } from './beside'
import { BARE, lightOf, shadeOf } from './colour'
import type { ModelRefusal } from './index'
import { MODEL_LIMITS, SLICE_BYTES } from './limits'
import { standOf } from './stand'
import type { Stand, Triple } from './stand'
import { packedColour } from './stored'
import type { FileRead, Reading, StoodModel } from './stored'

/** The bounds of this form. */
export const GLTF_LIMITS = {
  /** Bytes of the JSON: a GLB's first chunk, or a glTF whole. */
  jsonBytes: 4 * 1024 * 1024,
  /** How deep the JSON's brackets may nest, and how many lists and objects it may hold: the language's reader makes far more of each than its two letters. */
  jsonDepth: 64,
  jsonBrackets: 524_288,
  /** Meshes and nodes that a file may define. */
  meshes: 1024,
  nodes: 65_536,
  /** How deep a node may lie under the scene, a root being 1. */
  depth: 32,
  /** Corners that one primitive may name by indices: three for each triangle that is read. */
  cornersNamed: 3 * MODEL_LIMITS.trianglesRead,
  /** Bytes that all the walks of one file may ask of it. */
  bytesAsked: 4 * MODEL_LIMITS.bytesRead,
  /** Files beside it that one file may ask for its bytes. */
  filesBeside: 8,
} as const

/** Bytes that are looked at to tell whose the file is. */
const HEAD_LOOKED_AT = 64
const GLB_HEAD = 12
const CHUNK_HEAD = 8
/** Where the JSON of a GLB begins: after the file's own head and the head of its first chunk. */
const JSON_FROM = GLB_HEAD + CHUNK_HEAD
/** `glTF`, `JSON` and `BIN` with a nought after it, each as four bytes read the least first. */
const GLB_MARK = 0x46546c67
const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942
const GLB_VERSION = 2

/** The bytes that JSON is told and walked by. */
const BRACE = 0x7b
const BRACKET = 0x5b
const BRACE_CLOSED = 0x7d
const BRACKET_CLOSED = 0x5d
const QUOTE = 0x22
const BACKSLASH = 0x5c
const EQUALS = 0x3d
const BLANKS = [0x20, 0x09, 0x0a, 0x0d]
/** The three bytes a text may begin with to say how it is written. */
const ORDER_MARK = [0xef, 0xbb, 0xbf]

/** The only buffers that are read from a `uri`: bytes written into the JSON itself. */
const DATA_HEADS = ['data:application/octet-stream;base64,', 'data:application/gltf-buffer;base64,']
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
/** What the name of a file of bytes beside this one ends with: `.bin`. */
const BIN_ENDING = [0x2e, 0x62, 0x69, 0x6e]
/** The six bits of each letter of base64, by its code; -1 for any other. */
const SIX_BITS = new Int8Array(128).fill(-1)
for (let at = 0; at < LETTERS.length; at++) SIX_BITS[LETTERS.charCodeAt(at)] = at

/** The two ways of packing meshes that are told and not read. */
const PACKINGS = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression']
/** What a file may require that places its meshes otherwise than its nodes say (copies of a mesh that only the extension names). It is not read, so such a file is not drawn as if it were. */
const PLACINGS_NOT_READ = ['EXT_mesh_gpu_instancing']

/** The kinds of number an accessor may hold, as the specification numbers them, and the bytes of each. */
const UBYTE = 5121
const USHORT = 5123
const UINT = 5125
const FLOAT = 5126
const WIDTHS = new Map<unknown, number>([
  [5120, 1],
  [UBYTE, 1],
  [5122, 2],
  [USHORT, 2],
  [UINT, 4],
  [FLOAT, 4],
])
/** The numbers of one element of each type the specification names. */
const NUMBERS = new Map<unknown, number>([
  ['SCALAR', 1],
  ['VEC2', 2],
  ['VEC3', 3],
  ['VEC4', 4],
  ['MAT2', 4],
  ['MAT3', 9],
  ['MAT4', 16],
])
const TRIANGLES = 4
/** No count, offset or length of a file is over this: sums and products of them stay whole numbers. */
const MOST = 0xffffffff
const STRIDE_MOST = 252
const WHITE: Triple = [1, 1, 1]

type Form = 'glb' | 'gltf'
type Json = Record<string, unknown>

/** A file that gives no model: thrown where that is found, and answered by `readGltf`. */
class Refusal extends Error {
  readonly why: ModelRefusal
  readonly had: number | undefined

  constructor(why: ModelRefusal, had?: number) {
    super(why)
    this.why = why
    this.had = had
  }
}

function refuse(why: ModelRefusal, had?: number): never {
  throw new Refusal(why, had)
}

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A table of the JSON: an array of no more than `most` entries; empty where the file has none. */
function tableOf(value: unknown, most = Infinity): unknown[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > most) return refuse('failed')
  return value
}

/** A whole number from `least` to `most`. */
function wholeOf(value: unknown, least: number, most: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < least || value > most) return refuse('failed')
  return value
}

/** An offset: a whole number, or nought where the file leaves it out. */
const offsetOf = (value: unknown): number => (value === undefined ? 0 : wholeOf(value, 0, MOST))

/** The entry of a table that an index of the file names. */
function entryOf(table: unknown[], index: unknown): Json {
  const entry = table[wholeOf(index, 0, table.length - 1)]
  return isObject(entry) ? entry : refuse('failed')
}

/** So many numbers, each finite: JSON can write a number too large to be one. */
function numbersOf(value: unknown, count: number): number[] {
  if (!Array.isArray(value) || value.length !== count || value.some((one) => typeof one !== 'number')) return refuse('failed')
  return value.every((one) => Number.isFinite(one)) ? value : refuse('not-finite')
}

/** A buffer of the file: the bytes it really has, and the way to a stretch of them. */
interface Bytes {
  length: number
  read(from: number, to: number): Promise<DataView>
}

/** Where the chunk of bytes of a GLB lies in the file. */
interface Chunk {
  from: number
  length: number
}

/** An accessor that has been held: its elements lie in bytes that are there. */
interface Stretch {
  bytes: Bytes
  /** The first byte of the first element, counted in its buffer. */
  from: number
  /** From one element to the next, and the bytes of one. */
  stride: number
  element: number
  count: number
  /** The numbers of an element, their kind, and whether whole numbers stand for 0 to 1. */
  numbers: number
  kind: number
  normalized: boolean
  /** From the first byte of the first element to the last of the last. */
  span: number
}

/** One primitive of triangles that the scene places. */
interface Part {
  positions: Stretch
  indices: Stretch | null
  colours: Stretch | null
  /** Its material's base colour as amounts of light; null where it has none. */
  base: Triple | null
  triangles: number
  /** The nodes that place it: its mesh's. */
  nodes: number[]
}

/** A mesh that the scene places. */
interface PlacedMesh {
  parts: Part[]
  triangles: number
  nodes: number[]
}

/** What is read of a file, all of it held: the parts, where each node stands in the scene, and the count. */
interface Plan {
  parts: Part[]
  /** Twelve numbers a node: where its x, y and z point in the scene, and where its origin lies. */
  world: Float64Array
  triangles: number
  painted: boolean
}

/** What the tables of the JSON are asked through. */
interface Tables {
  accessors: unknown[]
  views: unknown[]
  materials: unknown[]
  bytesOf: (buffer: number) => Bytes
  /** The file says that it uses a packing. */
  packs: boolean
}

/** Whose the file is, by its first bytes: a GLB's mark, or the brace a glTF begins with. */
function formOf(head: Uint8Array): Form | null {
  if (head.length >= 4 && new DataView(head.buffer).getUint32(0, true) === GLB_MARK) return 'glb'
  let at = ORDER_MARK.every((byte, n) => head[n] === byte) ? ORDER_MARK.length : 0
  while (at < head.length && BLANKS.includes(head[at])) at++
  return head[at] === BRACE ? 'gltf' : null
}

/** The first bytes of a GLB, to where its JSON begins. Its own twelve are held here: with version 2 and a length that is the file's, the file is a GLB. */
async function headOfGlb(file: Blob): Promise<DataView> {
  if (file.size < JSON_FROM) return refuse('cut-short')
  const head = new DataView(await file.slice(0, JSON_FROM).arrayBuffer())
  const length = head.getUint32(8, true)
  if (length > file.size) return refuse('cut-short')
  if (head.getUint32(4, true) !== GLB_VERSION || length !== file.size) return refuse('failed')
  return head
}

/** The JSON of a GLB and where its chunk of bytes lies, each length held against the file's as it is met. `head`: the file's first bytes, as `headOfGlb` held them. */
async function chunksOf(file: Blob, head: DataView): Promise<{ json: Uint8Array; chunk: Chunk | null }> {
  if (head.getUint32(16, true) !== JSON_CHUNK) return refuse('failed')
  const jsonLength = head.getUint32(12, true)
  if (jsonLength > file.size - JSON_FROM) return refuse('cut-short')
  if (jsonLength > GLTF_LIMITS.jsonBytes) return refuse('failed')
  const json = new Uint8Array(await file.slice(JSON_FROM, JSON_FROM + jsonLength).arrayBuffer())
  return { json, chunk: await chunkAfter(file, JSON_FROM + jsonLength) }
}

/** The chunk of bytes, which is the one after the JSON or is not there. */
async function chunkAfter(file: Blob, at: number): Promise<Chunk | null> {
  if (file.size - at < CHUNK_HEAD) return null
  const head = new DataView(await file.slice(at, at + CHUNK_HEAD).arrayBuffer())
  const length = head.getUint32(0, true)
  if (length > file.size - at - CHUNK_HEAD) return refuse('cut-short')
  return head.getUint32(4, true) === BIN_CHUNK ? { from: at + CHUNK_HEAD, length } : null
}

/** Whether the brackets of a JSON nest deeper, or are more, than is read: one walk of its bytes, strings stepped over. */
function bracketsPastBounds(json: Uint8Array): boolean {
  let depth = 0
  let opened = 0
  let inText = false
  for (let at = 0; at < json.length; at++) {
    const byte = json[at]
    if (inText) {
      if (byte === BACKSLASH) at++
      else if (byte === QUOTE) inText = false
    } else if (byte === QUOTE) inText = true
    else if (byte === BRACE || byte === BRACKET) {
      if (++depth > GLTF_LIMITS.jsonDepth || ++opened > GLTF_LIMITS.jsonBrackets) return true
    } else if (byte === BRACE_CLOSED || byte === BRACKET_CLOSED) depth--
  }
  return false
}

/** The JSON as the language reads it: the one place where a stranger's text meets a reader that is not this folder's. */
function jsonOf(bytes: Uint8Array): Json {
  if (bracketsPastBounds(bytes)) return refuse('failed')
  let root: unknown
  try {
    root = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return refuse('failed')
  }
  if (!isObject(root) || !isObject(root.asset) || typeof root.asset.version !== 'string' || !root.asset.version.startsWith('2.')) return refuse('failed')
  return root
}

/** The bytes that base64 letters stand for, from `from` to the text's end. They are counted from the letters there are, and held against the bytes wanted, before one is made. */
function bytesOfBase64(text: string, from: number, wanted: number): Uint8Array {
  let end = text.length
  while (end > from && text.length - end < 2 && text.charCodeAt(end - 1) === EQUALS) end--
  const there = Math.floor(((end - from) * 3) / 4)
  if (there < wanted) return refuse('cut-short')
  const bytes = new Uint8Array(there)
  let held = 0
  let bits = 0
  let at = 0
  for (let letter = from; letter < end; letter++) {
    const code = text.charCodeAt(letter)
    const six = code < SIX_BITS.length ? SIX_BITS[code] : -1
    if (six < 0) return refuse('failed')
    held = ((held << 6) | six) & 0xfff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[at++] = (held >> bits) & 0xff
    }
  }
  return bytes
}

/** A buffer of `length` bytes that begins at `first` in a file, the read one or one beside it: its bytes are asked a stretch at a time. */
const stretchesOf = (file: Blob, first: number, length: number): Bytes => ({ length, read: async (from, to) => new DataView(await file.slice(first + from, first + to).arrayBuffer()) })

/** The buffer that a `uri` names, of the length the file says. */
type Named = (uri: string, length: number) => Bytes

/**
 * THE BUFFERS THAT A FILE NAMES AMONG THE FILES BESIDE IT. A `uri` is a stranger's words: it is asked of the
 * files of the same drop alone, only where it ends `.bin`, and for eight buffers at the most. A buffer's whole
 * length counts towards the bytes that are read of one model, with the file's own, as the files beside count
 * it: a file that two buffers name counts once. A file that is shorter than its buffer has failed. What is read
 * of it is what the accessors name, no more.
 */
function namedBeside(file: Blob, beside: Companions): Named {
  let asked = 0
  return (uri, length) => {
    if (uri.length > NAME_BYTES) return refuse('elsewhere')
    const name = new TextEncoder().encode(uri)
    if (!endsIn(name, BIN_ENDING)) return refuse('elsewhere')
    // A ninth file is not asked for, though it may well be in the same drop: it is more than is read of one model.
    if (asked === GLTF_LIMITS.filesBeside) return refuse('too-large')
    // Nor is a buffer that is longer than all that may be read beside the file itself.
    if (length > MODEL_LIMITS.bytesRead - file.size) return refuse('too-many')
    asked++
    const found = beside.find(name, length)
    // The first look that hands out nothing ends the read: a name that two files have was said by this look. A buffer
    // that is longer than what is left is too many whether its file came or not: no file is to be dropped with it.
    if (!found) return refuse(beside.said().twice ? 'named-twice' : length > beside.room ? 'too-many' : 'elsewhere')
    // A stretch shorter than its buffer was cut by the bound of reading where nothing is left of it; else the file is
    // shorter than its buffer says. Not `cut-short`: its sentence speaks of a triangle, and nothing is known of this file's.
    if (found.size < length) return refuse(beside.room === 0 ? 'too-many' : 'failed')
    return stretchesOf(found, 0, length)
  }
}

/** The bytes of one buffer: a GLB's own chunk, what the JSON holds as `data:`, or a file beside this one that its `uri` names. */
function bytesOfBuffer(buffer: Json, chunk: Chunk | null, file: Blob, named: Named): Bytes {
  const length = wholeOf(buffer.byteLength, 0, MOST)
  const { uri } = buffer
  if (uri === undefined) {
    if (!chunk) return refuse('failed')
    if (length > chunk.length) return refuse('cut-short')
    return stretchesOf(file, chunk.from, length)
  }
  if (typeof uri !== 'string') return refuse('failed')
  const head = DATA_HEADS.find((one) => uri.startsWith(one))
  if (!head) return uri.startsWith('data:') ? refuse('failed') : named(uri, length)
  const bytes = bytesOfBase64(uri, head.length, length)
  return { length, read: (from, to) => Promise.resolve(new DataView(bytes.buffer, from, to - from)) }
}

/** The way to each buffer's bytes, found the first time an accessor needs them: a buffer that nothing drawn needs is never looked at. */
function buffersOf(root: Json, file: Blob, chunk: Chunk | null, beside: Companions): (buffer: number) => Bytes {
  const buffers = tableOf(root.buffers)
  const named = namedBeside(file, beside)
  const found: Array<Bytes | undefined> = []
  return (buffer) => (found[buffer] ??= bytesOfBuffer(entryOf(buffers, buffer), buffer === 0 ? chunk : null, file, named))
}

/** Holds an accessor: its type and kind are the specification's, and all its elements lie inside its view, and the view inside its buffer. */
function stretchOf(tables: Tables, index: unknown): Stretch {
  const accessor = entryOf(tables.accessors, index)
  if (accessor.sparse !== undefined) return refuse('failed')
  if (accessor.bufferView === undefined) return refuse(tables.packs ? 'packed' : 'failed')
  const view = entryOf(tables.views, accessor.bufferView)
  const numbers = NUMBERS.get(accessor.type)
  const width = WIDTHS.get(accessor.componentType)
  if (numbers === undefined || width === undefined) return refuse('failed')
  const element = numbers * width
  const count = wholeOf(accessor.count, 0, MOST)
  const stride = view.byteStride === undefined ? element : wholeOf(view.byteStride, element, STRIDE_MOST)
  const span = count === 0 ? 0 : (count - 1) * stride + element
  const inView = offsetOf(accessor.byteOffset)
  const viewFrom = offsetOf(view.byteOffset)
  const viewLength = wholeOf(view.byteLength, 0, MOST)
  const bytes = tables.bytesOf(wholeOf(view.buffer, 0, MOST))
  if (inView + span > viewLength || viewFrom + viewLength > bytes.length) return refuse('cut-short')
  return { bytes, from: viewFrom + inView, stride, element, count, numbers, kind: accessor.componentType as number, normalized: accessor.normalized === true, span }
}

/** A colour for each corner: three or four numbers, as floats or as whole numbers that stand for 0 to 1. */
function isColours(stretch: Stretch, corners: number): boolean {
  const kind = stretch.kind === FLOAT || ((stretch.kind === UBYTE || stretch.kind === USHORT) && stretch.normalized)
  return kind && (stretch.numbers === 3 || stretch.numbers === 4) && stretch.count === corners
}

/** A material's base colour, each part held from 0 to 1; null where it says none. */
function baseOf(material: Json): Triple | null {
  const said = material.pbrMetallicRoughness
  if (said === undefined) return null
  if (!isObject(said)) return refuse('failed')
  if (said.baseColorFactor === undefined) return null
  const [red, green, blue] = numbersOf(said.baseColorFactor, 4)
  return [Math.min(Math.max(red, 0), 1), Math.min(Math.max(green, 0), 1), Math.min(Math.max(blue, 0), 1)]
}

/** A primitive of triangles with corners, held; null where it is of another kind (lines, points, fans, strips) or has no triangle. */
function partOf(primitive: unknown, tables: Tables, nodes: number[]): Part | null {
  if (!isObject(primitive)) return refuse('failed')
  if ((primitive.mode ?? TRIANGLES) !== TRIANGLES) return null
  const { attributes } = primitive
  if (!isObject(attributes)) return refuse('failed')
  if (attributes.POSITION === undefined) return null
  const positions = stretchOf(tables, attributes.POSITION)
  if (positions.numbers !== 3 || positions.kind !== FLOAT) return refuse('failed')
  const indices = primitive.indices === undefined ? null : stretchOf(tables, primitive.indices)
  if (indices && (indices.numbers !== 1 || ![UBYTE, USHORT, UINT].includes(indices.kind) || positions.count > GLTF_LIMITS.cornersNamed)) return refuse('failed')
  const colours = attributes.COLOR_0 === undefined ? null : stretchOf(tables, attributes.COLOR_0)
  if (colours && !isColours(colours, positions.count)) return refuse('failed')
  const triangles = Math.floor((indices ?? positions).count / 3)
  if (triangles === 0) return null
  const base = primitive.material === undefined ? null : baseOf(entryOf(tables.materials, primitive.material))
  return { positions, indices, colours, base, triangles, nodes }
}

function meshOf(mesh: Json, tables: Tables): PlacedMesh {
  const nodes: number[] = []
  const parts: Part[] = []
  for (const primitive of tableOf(mesh.primitives)) {
    const part = partOf(primitive, tables, nodes)
    if (part) parts.push(part)
  }
  return { parts, nodes, triangles: parts.reduce((sum, part) => sum + part.triangles, 0) }
}

/** A node's own transform as twelve numbers: its matrix, or its scale, then its turn, then its move. */
function ownTransform(node: Json): number[] {
  if (node.matrix !== undefined) {
    const m = numbersOf(node.matrix, 16)
    return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10], m[12], m[13], m[14]]
  }
  const move = node.translation === undefined ? [0, 0, 0] : numbersOf(node.translation, 3)
  const [x, y, z, w] = node.rotation === undefined ? [0, 0, 0, 1] : numbersOf(node.rotation, 4)
  const [wide, tall, deep] = node.scale === undefined ? [1, 1, 1] : numbersOf(node.scale, 3)
  const alongX = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)]
  const alongY = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]
  const alongZ = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]
  return [...alongX.map((one) => one * wide), ...alongY.map((one) => one * tall), ...alongZ.map((one) => one * deep), ...move]
}

/** Lays where a node stands in the scene: its own transform, under its parent's. */
function layWorld(world: Float64Array, index: number, parent: number, own: number[]): void {
  const [to, from] = [12 * index, 12 * parent]
  if (parent < 0) {
    world.set(own, to)
    return
  }
  for (let column = 0; column < 12; column += 3) {
    for (let row = 0; row < 3; row++) {
      const turned = world[from + row] * own[column] + world[from + 3 + row] * own[column + 1] + world[from + 6 + row] * own[column + 2]
      world[to + column + row] = column === 9 ? turned + world[from + 9 + row] : turned
    }
  }
}

/**
 * ONE WALK OF THE SCENE, on a stack of its own: where every node stands, and which nodes place which mesh (as
 * pairs of a node and its mesh). A node waits once at the most: one that is met a second time is refused, so no
 * file can make the walk go round or go twice down one branch; and a node lies no deeper than the bound.
 */
function placedOf(root: Json, meshes: number): { world: Float64Array; placed: number[] } {
  const nodes = tableOf(root.nodes, GLTF_LIMITS.nodes)
  const scenes = tableOf(root.scenes)
  if (scenes.length === 0) return refuse('empty')
  const scene = entryOf(scenes, root.scene ?? 0)
  const world = new Float64Array(12 * nodes.length)
  /** Three numbers for each node that waits: itself, its parent (-1 for a root) and how deep it lies. */
  const waiting = new Int32Array(3 * nodes.length)
  const met = new Uint8Array(nodes.length)
  let top = 0
  const wait = (index: unknown, parent: number, depth: number): void => {
    const node = wholeOf(index, 0, nodes.length - 1)
    if (met[node] === 1 || depth > GLTF_LIMITS.depth) refuse('failed')
    met[node] = 1
    waiting.set([node, parent, depth], 3 * top++)
  }
  for (const first of tableOf(scene.nodes)) wait(first, -1, 1)
  const placed: number[] = []
  while (top > 0) {
    const [index, parent, depth] = waiting.subarray(3 * --top, 3 * top + 3)
    const node = entryOf(nodes, index)
    layWorld(world, index, parent, ownTransform(node))
    if (node.mesh !== undefined) placed.push(index, wholeOf(node.mesh, 0, meshes - 1))
    for (const child of tableOf(node.children)) wait(child, index, depth + 1)
  }
  return { world, placed }
}

/** Whether a list of the file's extensions names one of these. */
const namesOneOf = (names: unknown, these: readonly string[]): boolean => tableOf(names).some((name) => these.includes(name as string))

/** The bytes of the file that the walks of a part ask for: once, and again for each node that places it. */
const askedOnce = (part: Part): number => part.positions.span + (part.indices?.span ?? 0) + (part.colours ? part.colours.span + (part.indices?.span ?? 0) : 0)
const askedEach = (part: Part): number => part.positions.span + (part.indices?.span ?? 0)

/**
 * EVERYTHING IS HELD AND COUNTED HERE, BEFORE A NUMBER OF A MESH IS READ: the scene's nodes, the meshes they
 * place, each accessor of those, the triangles of all that is placed (a mesh under a thousand nodes counts a
 * thousand times) and the bytes that reading them will ask of the file.
 */
function planOf(root: Json, file: Blob, chunk: Chunk | null, beside: Companions): Plan {
  if (namesOneOf(root.extensionsRequired, PACKINGS)) return refuse('packed')
  if (namesOneOf(root.extensionsRequired, PLACINGS_NOT_READ)) return refuse('failed')
  const tables: Tables = { accessors: tableOf(root.accessors), views: tableOf(root.bufferViews), materials: tableOf(root.materials), bytesOf: buffersOf(root, file, chunk, beside), packs: namesOneOf(root.extensionsUsed, PACKINGS) }
  const meshes = tableOf(root.meshes, GLTF_LIMITS.meshes)
  const { world, placed } = placedOf(root, meshes.length)
  const placedMeshes: Array<PlacedMesh | undefined> = []
  let triangles = 0
  for (let at = 0; at < placed.length; at += 2) {
    const mesh = (placedMeshes[placed[at + 1]] ??= meshOf(entryOf(meshes, placed[at + 1]), tables))
    mesh.nodes.push(placed[at])
    triangles += mesh.triangles
  }
  if (triangles > MODEL_LIMITS.trianglesRead) return refuse('too-many', triangles)
  if (triangles === 0) return refuse('empty')
  const parts = placedMeshes.flatMap((mesh) => mesh?.parts ?? [])
  const asked = parts.reduce((sum, part) => sum + askedOnce(part) + part.nodes.length * askedEach(part), 0)
  if (asked > GLTF_LIMITS.bytesAsked) return refuse('failed')
  return { parts, world, triangles, painted: parts.some((part) => part.colours !== null || part.base !== null) }
}

/**
 * The plan of a file. The JSON it is made from is let go when this ends: only numbers that were held go on.
 * `reading`: it is past the file's head where a GLB's own twelve bytes hold, and where a glTF is JSON that has
 * its `asset`: the word `glTF` or a brace alone may be the free first bytes of a binary STL.
 */
async function planFrom(file: Blob, form: Form, beside: Companions, reading: Reading): Promise<Plan> {
  if (form === 'glb') {
    const head = await headOfGlb(file)
    reading.pastHead = true
    const { json, chunk } = await chunksOf(file, head)
    return planOf(jsonOf(json), file, chunk, beside)
  }
  if (file.size > GLTF_LIMITS.jsonBytes) return refuse('failed')
  const root = jsonOf(new Uint8Array(await file.slice(0, file.size).arrayBuffer()))
  reading.pastHead = true
  return planOf(root, file, null, beside)
}

/** Hands on an accessor's elements a slice at a time: the slice's bytes, how many elements it holds and which is its first. A slice holds whole triangles. */
async function eachSlice(stretch: Stretch, take: (view: DataView, count: number, first: number) => void): Promise<void> {
  const most = Math.max(3, 3 * Math.floor(SLICE_BYTES / stretch.stride / 3))
  for (let first = 0; first < stretch.count; first += most) {
    const count = Math.min(most, stretch.count - first)
    const from = stretch.from + stretch.stride * first
    take(await stretch.bytes.read(from, from + stretch.stride * (count - 1) + stretch.element), count, first)
  }
}

/** The corner that an element of indices names. */
function indexAt(view: DataView, indices: Stretch, at: number): number {
  const from = at * indices.stride
  if (indices.kind === UBYTE) return view.getUint8(from)
  return indices.kind === USHORT ? view.getUint16(from, true) : view.getUint32(from, true)
}

/** One part of a colour, from 0 to 1 where the file keeps its rules. */
function shareAt(view: DataView, colours: Stretch, from: number): number {
  if (colours.kind === FLOAT) return view.getFloat32(from, true)
  return colours.kind === UBYTE ? view.getUint8(from) / 255 : view.getUint16(from, true) / 65_535
}

/** Where a corner lies in the scene along one axis, under the node whose twelve numbers begin at `node`. */
const along = (world: Float64Array, node: number, axis: number, x: number, y: number, z: number): number =>
  world[node + axis] * x + world[node + 3 + axis] * y + world[node + 6 + axis] * z + world[node + 9 + axis]

/** A transform that mirrors turns every triangle inside out. */
function mirrors(world: Float64Array, node: number): boolean {
  const [a, b, c, d, e, f, g, h, i] = world.subarray(node, node + 9)
  return a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) < 0
}

/**
 * The corners that a part's triangles name, one bit each; null where it names none and its corners are its
 * triangles in their order. EVERY INDEX IS HELD AGAINST THE COUNT OF CORNERS HERE, before a corner is read by it.
 */
async function namedBy(part: Part): Promise<Uint8Array | null> {
  const { indices, positions, triangles } = part
  if (!indices) return null
  const named = new Uint8Array(Math.ceil(positions.count / 8))
  await eachSlice(indices, (view, count, first) => {
    for (let at = 0; at < count && first + at < 3 * triangles; at++) {
      const corner = indexAt(view, indices, at)
      if (corner >= positions.count) refuse('failed')
      named[corner >> 3] |= 1 << (corner & 7)
    }
  })
  return named
}

/** The space that the corners fill, and whether each of them is a number. */
interface Spread {
  low: Triple
  high: Triple
  finite: boolean
}

/** THE FIRST WALK of a part: every corner that a triangle uses, under every node that places it, widens the box. */
async function widen(part: Part, world: Float64Array, spread: Spread): Promise<void> {
  const named = await namedBy(part)
  const { positions, nodes, triangles } = part
  const { low, high } = spread
  await eachSlice(positions, (view, count, first) => {
    for (let at = 0; at < count; at++) {
      const corner = first + at
      if (named ? (named[corner >> 3] & (1 << (corner & 7))) === 0 : corner >= 3 * triangles) continue
      const from = at * positions.stride
      const x = view.getFloat32(from, true)
      const y = view.getFloat32(from + 4, true)
      const z = view.getFloat32(from + 8, true)
      for (const node of nodes) {
        for (let axis = 0; axis < 3; axis++) {
          const value = along(world, 12 * node, axis, x, y, z)
          if (value < low[axis]) low[axis] = value
          if (value > high[axis]) high[axis] = value
          if (!Number.isFinite(value)) spread.finite = false
        }
      }
    }
  })
}

/**
 * One colour for each triangle of a part: the mean of the light of its corners' colours, under its material's
 * base colour; the base colour alone where its corners have none; the bare grey where it has neither.
 */
async function tintsOf(part: Part): Promise<Uint16Array> {
  const { colours, indices, triangles } = part
  const tints = new Uint16Array(triangles)
  const base = part.base ?? WHITE
  if (!colours) return tints.fill(part.base ? packedColour(shadeOf(base[0]), shadeOf(base[1]), shadeOf(base[2])) : BARE)
  const shades = new Uint8Array(3 * colours.count)
  const width = colours.element / colours.numbers
  await eachSlice(colours, (view, count, first) => {
    for (let at = 0; at < count; at++) {
      for (let share = 0; share < 3; share++) shades[3 * (first + at) + share] = shadeOf(base[share] * shareAt(view, colours, at * colours.stride + share * width))
    }
  })
  const mean = (a: number, b: number, c: number): number => shadeOf((lightOf(shades[a]) + lightOf(shades[b]) + lightOf(shades[c])) / 3)
  const tint = (triangle: number, a: number, b: number, c: number): void => {
    tints[triangle] = packedColour(mean(3 * a, 3 * b, 3 * c), mean(3 * a + 1, 3 * b + 1, 3 * c + 1), mean(3 * a + 2, 3 * b + 2, 3 * c + 2))
  }
  if (!indices) {
    for (let triangle = 0; triangle < triangles; triangle++) tint(triangle, 3 * triangle, 3 * triangle + 1, 3 * triangle + 2)
    return tints
  }
  await eachSlice(indices, (view, count, first) => {
    for (let at = 0; at + 2 < count && first + at < 3 * triangles; at += 3) tint((first + at) / 3, indexAt(view, indices, at), indexAt(view, indices, at + 1), indexAt(view, indices, at + 2))
  })
  return tints
}

/** Turns so many triangles, from the one numbered `first`, the other way round: two of their corners change places. */
function turnAbout(corners: Uint16Array, first: number, triangles: number): void {
  for (let at = 9 * first + 3; at < 9 * (first + triangles); at += 9) {
    for (let number = at; number < at + 3; number++) [corners[number], corners[number + 3]] = [corners[number + 3], corners[number]]
  }
}

/** The model as it is being laid: its corners on the lattice, a colour for each triangle where it is painted, and the triangles laid so far. */
interface Laying {
  corners: Uint16Array
  colours: Uint16Array | undefined
  done: number
}

/**
 * THE SECOND WALK of a part: its triangles onto the lattice, once for each node that places it. Corners that
 * triangles name by indices are laid in an array of their own first, three numbers a corner, and taken from it.
 */
async function lay(part: Part, world: Float64Array, stand: Stand, laying: Laying): Promise<void> {
  const { positions, indices, triangles } = part
  const { corners, colours } = laying
  const tints = colours ? await tintsOf(part) : null
  const named = indices ? new Uint16Array(3 * positions.count) : null
  for (const placing of part.nodes) {
    const node = 12 * placing
    const first = laying.done
    const [target, shift] = named ? [named, 0] : [corners, 9 * first]
    await eachSlice(positions, (view, count, from) => {
      for (let at = 0; at < count && (named !== null || from + at < 3 * triangles); at++) {
        const x = view.getFloat32(at * positions.stride, true)
        const y = view.getFloat32(at * positions.stride + 4, true)
        const z = view.getFloat32(at * positions.stride + 8, true)
        stand.lay(along(world, node, 0, x, y, z), along(world, node, 1, x, y, z), along(world, node, 2, x, y, z), target, shift + 3 * (from + at))
      }
    })
    if (named && indices) {
      await eachSlice(indices, (view, count, from) => {
        for (let at = 0; at < count && from + at < 3 * triangles; at++) {
          const corner = 3 * indexAt(view, indices, at)
          const to = 9 * first + 3 * (from + at)
          corners[to] = named[corner]
          corners[to + 1] = named[corner + 1]
          corners[to + 2] = named[corner + 2]
        }
      })
    }
    if (mirrors(world, node)) turnAbout(corners, first, triangles)
    if (tints && colours) colours.set(tints, first)
    laying.done += triangles
  }
}

async function modelOf(file: Blob, form: Form, beside: Companions, reading: Reading): Promise<StoodModel> {
  if (file.size > MODEL_LIMITS.bytesRead) return refuse('too-many')
  const { parts, world, triangles, painted } = await planFrom(file, form, beside, reading)
  const spread: Spread = { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity], finite: true }
  for (const part of parts) await widen(part, world, spread)
  if (!spread.finite) return refuse('not-finite')
  const stand = standOf(spread.low, spread.high, 'y')
  if (!stand) return refuse('empty')
  const laying: Laying = { corners: new Uint16Array(9 * triangles), colours: painted ? new Uint16Array(triangles) : undefined, done: 0 }
  for (const part of parts) await lay(part, world, stand, laying)
  const { corners, colours } = laying
  return colours ? { corners, box: stand.box, had: triangles, colours } : { corners, box: stand.box, had: triangles }
}

/**
 * Reads a GLB or a glTF; null where the file's head is neither's, and another reader's. `beside`: the files of its
 * drop, where the bytes that it keeps in a file of their own are looked for. `reading`: where it says that it is
 * past the file's head; a caller that asks this reader alone hands it none.
 */
export async function readGltf(file: Blob, beside: Companions, reading: Reading = { pastHead: false }): Promise<FileRead | null> {
  const form = formOf(new Uint8Array(await file.slice(0, HEAD_LOOKED_AT).arrayBuffer()))
  if (!form) return null
  try {
    return { ok: true, model: await modelOf(file, form, beside, reading) }
  } catch (thrown) {
    if (!(thrown instanceof Refusal)) throw thrown
    return thrown.had === undefined ? { ok: false, why: thrown.why } : { ok: false, why: thrown.why, had: thrown.had }
  }
}
