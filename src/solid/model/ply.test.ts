import { describe, expect, it } from 'vitest'
import { answerTo } from './jobs'
import { MODEL_LIMITS } from './limits'
import { beginsPly, readPly } from './ply'
import { bodyOfStored } from './stored'
import { ball, binaryStl, watched } from './testing/figures'
import { lengthsMadeIn } from './testing/made'
import { meshOf, PLY_FORMS, plyFile, plyHeader } from './testing/plyFile'
import type { PlyElement, PlyForm, PlyValue } from './testing/plyFile'

const HEADER_BYTES = 65_536
const SLICE = 819_200

/** The stored form that a file gives through the worker's one function. */
async function storedOf(file: Blob): Promise<Uint8Array> {
  const answer = await answerTo({ n: 1, ask: 'read', file })
  if (!('stored' in answer)) throw new Error(`the file was refused: ${'why' in answer ? answer.why : ''}`)
  return answer.stored
}

/** Why the reader refuses a file; `read` where it does not. */
async function refusalOf(file: Blob): Promise<string> {
  const read = await readPly(file)
  return read.ok ? 'read' : read.why
}

const XYZ = ['float x', 'float y', 'float z']
const vertices = (rows: PlyValue[][], properties = XYZ): PlyElement => ({ name: 'vertex', properties, rows })
const faces = (rows: number[][], properties = ['list uchar int vertex_indices']): PlyElement => ({ name: 'face', properties, rows: rows.map((corners) => [corners]) })

/** A square of side 2 on the bed and a point above its middle: Z is up. */
const SQUARE = [
  [0, 0, 0],
  [2, 0, 0],
  [2, 2, 0],
  [0, 2, 0],
]
const TENT = [...SQUARE, [1, 1, 1]]
const TENT_FACES = [
  [0, 1, 4],
  [1, 2, 4],
  [2, 3, 4],
  [3, 0, 4],
]
/** The corners of these faces' fans as one list of triangles: what an STL of the same model holds. */
const fanned = (places: number[][], fans: number[][]): number[] => fans.flatMap((fan) => fan.slice(2).flatMap((third, at) => [fan[0], fan[at + 1], third].flatMap((corner) => places[corner])))

/** A header alone, as text, with whatever follows it. */
const saying = (lines: string[], then = ''): Blob => new Blob([['ply', ...lines, 'end_header'].join('\n') + '\n' + then])

const bytesOf = async (file: Blob): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await file.arrayBuffer())

/** A file read under watch: what the reader answered, every stretch of bytes it asked for and every array it made by a length. */
async function watchedRead(blob: Blob, size = blob.size): Promise<{ read: Awaited<ReturnType<typeof readPly>>; asked: Array<[number, number]>; made: number[] }> {
  const { file, asked } = watched(blob, size)
  let read: Awaited<ReturnType<typeof readPly>> = { ok: false, why: 'failed' }
  const made = await lengthsMadeIn(async () => {
    read = await readPly(file)
  })
  return { read, asked, made }
}

describe('a PLY file is told by its first bytes', () => {
  it.each([
    ['ply\n', true],
    ['ply\r\nformat', true],
    ['ply\r', true],
    ['ply', false],
    ['ply format', false],
    ['plywood\n', false],
    ['PLY\n', false],
    ['solid ply\n', false],
  ])('%j: %s', async (head, told) => {
    expect(await beginsPly(new Blob([head]))).toBe(told)
  })

  it('and goes to the reader of PLY files, where an STL still goes to its own', async () => {
    const corners = fanned(TENT, TENT_FACES)
    expect(await storedOf(plyFile('ascii', [vertices(TENT), faces(TENT_FACES)]))).toEqual(await storedOf(binaryStl(corners)))
  })
})

describe('the three forms of one model', () => {
  const corners = ball(48, 20)

  it.each(PLY_FORMS)('a ball as %s gives the same stored form as its binary STL, to the byte', async (form) => {
    expect(await storedOf(plyFile(form, meshOf(corners)))).toEqual(await storedOf(binaryStl(corners)))
  })

  it('with colours at its corners give the same painted form to the byte, written as bytes or as floats', async () => {
    const colourAt = (x: number, y: number, z: number): number[] => [Math.round(127 + 127 * x), Math.round(127 + 127 * y), Math.round(127 + 127 * z)]
    const first = await storedOf(plyFile('binary_little_endian', meshOf(corners, { colourAt })))
    expect(bodyOfStored(first)).toMatchObject({ plain: false, triangles: 1824, had: 1824 })
    for (const form of PLY_FORMS) {
      expect(await storedOf(plyFile(form, meshOf(corners, { colourAt })))).toEqual(first)
      expect(await storedOf(plyFile(form, meshOf(corners, { colourAt, floats: true })))).toEqual(first)
    }
  })

  it.each(PLY_FORMS)('as %s with every type by its other name, and lines that end as an older program ends them', async (form) => {
    const mesh = [vertices(TENT, ['float64 x', 'float32 y', 'int16 z']), faces(TENT_FACES, ['list uint8 uint32 vertex_index'])]
    const plain = await storedOf(plyFile(form, [vertices(TENT), faces(TENT_FACES)]))
    for (const lineEnd of ['\n', '\r\n', '\r']) expect(await storedOf(plyFile(form, mesh, { lineEnd, remarks: ['comment made by a case', 'obj_info nothing'] }))).toEqual(plain)
  })
})

describe('a face', () => {
  /** Corners around a circle, on the bed. */
  const around = (count: number): number[][] => Array.from({ length: count }, (_, n) => [Math.cos((2 * Math.PI * n) / count), Math.sin((2 * Math.PI * n) / count), 0])
  const ring = (count: number): number[] => Array.from({ length: count }, (_, n) => n)

  it.each(PLY_FORMS)('of five corners is a fan of three triangles, in its own order (%s)', async (form) => {
    const places = [...around(5), [0, 0, 1]]
    const fans = [ring(5), [0, 1, 5]]
    const read = await readPly(plyFile(form, [vertices(places), faces(fans)]))
    expect(read).toMatchObject({ ok: true, model: { had: 4 } })
    expect(await storedOf(plyFile(form, [vertices(places), faces(fans)]))).toEqual(await storedOf(binaryStl(fanned(places, fans))))
  })

  it.each(PLY_FORMS)('of 255 corners is read, and one of 256 is refused (%s)', async (form) => {
    const counted = ['list ushort int vertex_indices']
    const [most, over] = [[ring(255), [0, 1, 255]], [ring(256)]]
    expect(await readPly(plyFile(form, [vertices([...around(255), [0, 0, 1]]), faces(most, counted)]))).toMatchObject({ ok: true, model: { had: 254 } })
    expect(await refusalOf(plyFile(form, [vertices(around(256)), faces(over, counted)]))).toBe('not-ply')
  })

  it.each(PLY_FORMS)('that names a corner past the vertices is refused, and so is one before the first (%s)', async (form) => {
    expect(await refusalOf(plyFile(form, [vertices(TENT), faces([[0, 1, 5]])]))).toBe('not-ply')
    if (form !== 'ascii') expect(await refusalOf(plyFile(form, [vertices(TENT), faces([[0, 1, -1]])]))).toBe('not-ply')
  })

  it('of a text file names a corner by digits alone, ten at the most, and by no number that 32 bits do not hold', async () => {
    const text = (third: string): Blob => saying(['format ascii 1.0', 'element vertex 3', 'property float x', 'property float y', 'property float z', 'element face 1', 'property list uchar int vertex_indices'], `0 0 0\n1 0 0\n0 1 0\n3 0 1 ${third}\n`)
    expect(await refusalOf(text('2'))).toBe('read')
    expect(await refusalOf(text('0000000002'))).toBe('read')
    expect(await refusalOf(text('00000000002'))).toBe('not-ply')
    // 4,294,967,296 is nought again in 32 bits: it must not be read as the first vertex.
    expect(await refusalOf(text('4294967296'))).toBe('not-ply')
    expect(await refusalOf(text('-1'))).toBe('not-ply')
    expect(await refusalOf(text('2.0'))).toBe('not-ply')
  })

  it("has its own colour where the file gives it one, whatever its corners' colours are", async () => {
    const red = [...XYZ, 'uchar red', 'uchar green', 'uchar blue']
    const blue = ['list uchar int vertex_indices', 'uchar red', 'uchar green', 'uchar blue']
    const painted = vertices(
      TENT.map((place) => [...place, 255, 0, 0]),
      red,
    )
    const own: PlyElement = { name: 'face', properties: blue, rows: TENT_FACES.map((corners) => [corners, 0, 0, 255]) }
    for (const form of PLY_FORMS) {
      const body = bodyOfStored(await storedOf(plyFile(form, [painted, own])))!
      expect(Array.from(body.colours.subarray(0, 3))).toEqual([0, 0, 255])
      expect(new Set(body.colours.filter((_, at) => at % 3 === 2))).toEqual(new Set([255]))
    }
  })

  it('a colour wider than a byte is the same share of its type: 65,535 is 255, and 32,768 is 128', async () => {
    const wide = (type: string, rows: number[][]): Promise<Uint8Array> => storedOf(plyFile('binary_little_endian', [vertices(rows, [...XYZ, `${type} red`, `${type} green`, `${type} blue`]), faces(TENT_FACES)]))
    const bytes = await wide(
      'uchar',
      TENT.map((place) => [...place, 255, 128, 0]),
    )
    for (const [type, most] of [
      ['ushort', 65_535],
      ['uint', 4_294_967_295],
      ['short', 32_767],
    ] as const) {
      const shares = TENT.map((place) => [...place, most, Math.round((most * 128) / 255), 0])
      expect(await wide(type, shares)).toEqual(bytes)
    }
  })

  it("else the mean of its corners' colours", async () => {
    const coloured = [...XYZ, 'uchar red', 'uchar green', 'uchar blue']
    const shades = [
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 255],
    ]
    const body = bodyOfStored(
      await storedOf(
        plyFile('binary_big_endian', [
          vertices(
            SQUARE.map((place, n) => [...place, ...shades[n]]),
            coloured,
          ),
          faces([
            [0, 1, 2],
            [0, 2, 3],
          ]),
        ]),
      ),
    )!
    // A third of each for the first triangle; two thirds of red and of blue and a third of green for the second: within the form's bits.
    expect(Array.from(body.colours.subarray(0, 3))).toEqual([82, 85, 82])
    expect(Array.from(body.colours.subarray(9, 12))).toEqual([173, 85, 173])
  })
})

describe('the header is held before a row is read', () => {
  const FORMAT = 'format binary_little_endian 1.0'
  const MODEL = ['element vertex 3', 'property float x', 'property float y', 'property float z', 'element face 1', 'property list uchar int vertex_indices']

  it('an element with no property that says it has 1,000,000,000,000 rows is refused: the header alone is asked for and nothing is made', async () => {
    const { read, asked, made } = await watchedRead(saying([FORMAT, ...MODEL, 'element nothing 1000000000000']))
    expect(read).toEqual({ ok: false, why: 'not-ply' })
    expect(asked).toEqual([[0, HEADER_BYTES]])
    expect(made).toEqual([])
  })

  it('counts that the bytes after the header cannot hold are refused: cut short, and nothing is made', async () => {
    const { read, asked, made } = await watchedRead(saying([FORMAT, 'element vertex 1000', 'property float x', 'property float y', 'property float z'], 'x'.repeat(11_999)))
    expect(read).toEqual({ ok: false, why: 'cut-short' })
    expect(asked).toEqual([[0, HEADER_BYTES]])
    expect(made).toEqual([])
  })

  it('of a text file too: every number takes two bytes but the last', async () => {
    const text = ['format ascii 1.0', 'element vertex 2', 'property float x', 'property float y', 'property float z', 'element face 0', 'property list uchar int vertex_indices']
    expect(await refusalOf(saying(text, '0 0 0\n1 1'))).toBe('cut-short')
    expect(await refusalOf(saying(text, '0 0 0\n1 1 1'))).toBe('no-faces')
  })

  it('a count is digits alone, fifteen at the most', async () => {
    const counting = (count: string): Blob => saying([FORMAT, `element vertex ${count}`, 'property float x', 'property float y', 'property float z'])
    expect(await refusalOf(counting('100000000000000'))).toBe('cut-short')
    expect(await refusalOf(counting('1000000000000000'))).toBe('not-ply')
    expect(await refusalOf(counting('-3'))).toBe('not-ply')
    expect(await refusalOf(counting('3.5'))).toBe('not-ply')
    expect(await refusalOf(counting('1e3'))).toBe('not-ply')
  })

  it('a header of exactly 65,536 bytes is read, and one of a byte more is refused with nothing else asked for', async () => {
    const elements = [vertices(TENT), faces(TENT_FACES)]
    const room = HEADER_BYTES - plyHeader('binary_little_endian', elements, { remarks: ['comment '] }).length
    const filled = (more: number): Blob => plyFile('binary_little_endian', elements, { remarks: [`comment ${'x'.repeat(room + more)}`] })
    expect(await refusalOf(filled(0))).toBe('read')
    const { read, asked } = await watchedRead(filled(1))
    expect(read).toEqual({ ok: false, why: 'not-ply' })
    expect(asked).toEqual([[0, HEADER_BYTES]])
  })

  it('a header that never ends is refused, however long the file is', async () => {
    expect(await refusalOf(new Blob(['ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\n']))).toBe('not-ply')
    const { read, asked } = await watchedRead(new Blob(['ply\nformat ascii 1.0\n', 'comment no end\n'.repeat(20_000)]))
    expect(read).toEqual({ ok: false, why: 'not-ply' })
    expect(asked).toEqual([[0, HEADER_BYTES]])
  })

  it.each([
    ['no form', MODEL],
    ['a form that is none', ['format binary_middle_endian 1.0', ...MODEL]],
    ['a form with no version', ['format ascii', ...MODEL]],
    ['a version that is not the one there is', ['format ascii 2.0', ...MODEL]],
    ['a second form', [FORMAT, FORMAT, ...MODEL]],
    ['a line that is none of a PLY', [FORMAT, ...MODEL, 'texture wood.png']],
    ['a property before any element', [FORMAT, 'property float x', ...MODEL]],
    ['a type that is none', [FORMAT, 'element vertex 3', 'property quad x', 'property float y', 'property float z']],
    ['a property with no name', [FORMAT, 'element vertex 3', 'property float', 'property float y', 'property float z']],
    ['a vertex without one of its coordinates', [FORMAT, 'element vertex 3', 'property float x', 'property float y']],
    ['a coordinate that is a list', [FORMAT, 'element vertex 3', 'property float x', 'property float y', 'property list uchar float z']],
    ['a second element of vertices', [FORMAT, ...MODEL, 'element vertex 3', 'property float x', 'property float y', 'property float z']],
    ['a list counted by a float', [FORMAT, ...MODEL.slice(0, 5), 'property list float int vertex_indices']],
    ['corners that are floats', [FORMAT, ...MODEL.slice(0, 5), 'property list uchar float vertex_indices']],
  ])('%s is refused', async (_, lines) => {
    expect(await refusalOf(saying(lines, 'x'.repeat(100)))).toBe('not-ply')
  })

  it('of two properties of one name the first is read', async () => {
    const twice = vertices(
      TENT.map(([x, y, z]) => [x, y, z, 9 * x]),
      [...XYZ, 'float x'],
    )
    expect(await storedOf(plyFile('ascii', [twice, faces(TENT_FACES)]))).toEqual(await storedOf(plyFile('ascii', [vertices(TENT), faces(TENT_FACES)])))
  })
})

describe('what is not read is passed over by its size', () => {
  const plain = (form: PlyForm): Promise<Uint8Array> => storedOf(plyFile(form, [vertices(TENT), faces(TENT_FACES)]))

  it.each(PLY_FORMS)('normals, a see-through share and a list in the vertices, and whatever else a face holds (%s)', async (form) => {
    const rich = vertices(
      TENT.map(([x, y, z], n) => [0.5, x, -1, y, [7, 8, 9].slice(0, n % 4), z, 200]),
      ['float nx', 'float x', 'double ny', 'float y', 'list uchar short seams', 'float z', 'uchar alpha'],
    )
    const richFaces: PlyElement = { name: 'face', properties: ['uchar flags', 'list uchar int vertex_indices', 'list uchar float texcoord'], rows: TENT_FACES.map((corners) => [1, corners, [0.5, 0.25, 1, 0, 0, 1]]) }
    expect(await storedOf(plyFile(form, [rich, richFaces]))).toEqual(await plain(form))
  })

  it.each(PLY_FORMS)('other elements, before, between and after: rows of one size and rows with lists (%s)', async (form) => {
    const edges: PlyElement = { name: 'edge', properties: ['int vertex1', 'int vertex2', 'uchar crease'], rows: Array.from({ length: 300 }, (_, n) => [n, n + 1, 1]) }
    const strips: PlyElement = { name: 'tristrips', properties: ['list int int vertex_indices'], rows: [[[0, 1, 2, 3, -1, 4]], [[]], [[2, 3]]] }
    expect(await storedOf(plyFile(form, [strips, vertices(TENT), edges, faces(TENT_FACES), edges, strips]))).toEqual(await plain(form))
  })

  it('rows of one size are passed over in one step: none of their bytes is asked for', async () => {
    const edges: PlyElement = { name: 'edge', properties: ['int vertex1', 'int vertex2'], rows: Array.from({ length: 300_000 }, (_, n) => [n, n + 1]) }
    const elements = [vertices(TENT), edges, faces(TENT_FACES)]
    const from = plyHeader('binary_little_endian', elements).length + 12 * TENT.length
    const { read, asked } = await watchedRead(plyFile('binary_little_endian', elements))
    expect(read.ok).toBe(true)
    expect(asked.filter(([begins]) => begins > from && begins < from + 8 * 300_000)).toEqual([])
    expect(asked.reduce((sum, [begins, ends]) => sum + ends - begins, 0)).toBeLessThan(8 * 300_000)
  })

  it.each(PLY_FORMS)('the faces may come before the vertices (%s)', async (form) => {
    expect(await storedOf(plyFile(form, [faces(TENT_FACES), vertices(TENT)]))).toEqual(await plain(form))
  })

  it.each(PLY_FORMS)('a vertex that no triangle names does not count: the model stands on its own lowest corner (%s)', async (form) => {
    const strays = [[-50, -50, -50], ...TENT, [Number.NaN, 0, 0], [9, 9, 9]]
    const named = TENT_FACES.map((fan) => fan.map((corner) => corner + 1))
    // A stray that is no number is written only where the form can write one.
    const written = form === 'ascii' ? strays.filter(([x]) => !Number.isNaN(x)) : strays
    expect(await storedOf(plyFile(form, [vertices(written), faces([...named, [0, 5]])]))).toEqual(await plain(form))
  })
})

describe('a PLY file is read by slices, each element twice', () => {
  const corners = ball(200, 151)
  /** The ball with 36 bytes a vertex and 14 a face, so that both elements are longer than a slice. */
  const wide = (): PlyElement[] => {
    const [vertex, face] = meshOf(corners)
    return [
      { ...vertex, properties: [...XYZ, 'float nx', 'float ny', 'float nz', 'double depth', 'float seam'], rows: vertex.rows.map((row) => [...row, 0, 0, 1, 0.5, 2]) },
      { ...face, properties: ['list ushort int vertex_indices'] },
    ]
  }

  it.each(['binary_little_endian', 'binary_big_endian'] as PlyForm[])("where a slice's edge falls inside a row and inside a list (%s)", async (form) => {
    const elements = wide()
    const blob = plyFile(form, elements)
    const body = plyHeader(form, elements).length
    const facesFrom = body + 36 * elements[0].rows.length
    const { read, asked, made } = await watchedRead(blob)
    expect(read).toMatchObject({ ok: true, model: { had: 60_000 } })
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(SLICE)
    // An edge among the vertices that is not the end of a row, and one among the faces that is inside a list's corners.
    expect(asked.some(([, to]) => to > body && to < facesFrom && (to - body) % 36 !== 0)).toBe(true)
    expect(asked.some(([, to]) => to > facesFrom && to < blob.size && (to - facesFrom) % 14 > 2)).toBe(true)
    // Each element twice: at an edge less than a row is asked for again, or is passed over unasked.
    const twice = HEADER_BYTES + 2 * (blob.size - body)
    expect(Math.abs(asked.reduce((sum, [from, to]) => sum + to - from, 0) - twice)).toBeLessThan(36 * asked.length)
    // What is held: a row's numbers and corners, a bit a vertex, six bytes a vertex, eighteen a triangle.
    const count = elements[0].rows.length
    expect(made).toEqual([6, 255, Math.ceil(count / 8), 3 * count, 9 * 60_000])
    expect(await storedOf(blob)).toEqual(await storedOf(binaryStl(corners)))
  })

  it("where a slice's edge falls inside a number of a text file", async () => {
    const blob = plyFile('ascii', meshOf(corners))
    const bytes = await bytesOf(blob)
    const { read, asked } = await watchedRead(blob)
    expect(read).toMatchObject({ ok: true, model: { had: 60_000 } })
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(SLICE)
    const parts = (byte: number): boolean => byte === 0x20 || byte === 0x0a
    expect(asked.some(([, to]) => to < blob.size && !parts(bytes[to - 1]) && !parts(bytes[to]))).toBe(true)
    expect(await storedOf(blob)).toEqual(await storedOf(binaryStl(corners)))
  })

  it('a painted model holds three bytes more a vertex and two more a triangle', async () => {
    const elements = meshOf(ball(48, 20), { colourAt: () => [10, 20, 30] })
    const { made } = await watchedRead(plyFile('binary_little_endian', elements))
    const count = elements[0].rows.length
    expect(made).toEqual([6, 255, Math.ceil(count / 8), 3 * count, 3 * count, 9 * 1824, 1824])
  })
})

describe('a PLY file that gives no model says why', () => {
  it.each(PLY_FORMS)('a cloud of points has no faces (%s)', async (form) => {
    expect(await refusalOf(plyFile(form, [vertices(TENT)]))).toBe('no-faces')
    expect(await refusalOf(plyFile(form, [vertices(TENT), faces([])]))).toBe('no-faces')
    expect(await refusalOf(plyFile(form, [vertices(TENT), faces([[0, 1], [2], []])]))).toBe('no-faces')
    expect(await refusalOf(plyFile(form, [vertices(TENT), { name: 'face', properties: ['uchar red'], rows: [[1], [2]] }]))).toBe('no-faces')
  })

  it.each(PLY_FORMS)('no vertex, or triangles whose corners are all one point: empty (%s)', async (form) => {
    expect(await refusalOf(plyFile(form, [vertices([]), faces([])]))).toBe('empty')
    expect(await refusalOf(plyFile(form, [faces([])]))).toBe('empty')
    expect(await refusalOf(plyFile(form, [vertices([[1, 1, 1], [1, 1, 1], [1, 1, 1], [5, 5, 5]]), faces([[0, 1, 2]])]))).toBe('empty')
  })

  it('a corner that is not a finite number, as a float, as a double too large for 32 bits and as text', async () => {
    const bad = (value: number, type = 'float'): Blob => plyFile('binary_little_endian', [vertices([[0, 0, 0], [1, 0, 0], [0, value, 0]], ['float x', `${type} y`, 'float z']), faces([[0, 1, 2]])])
    expect(await refusalOf(bad(Number.NaN))).toBe('not-finite')
    expect(await refusalOf(bad(Infinity))).toBe('not-finite')
    expect(await refusalOf(bad(1e300, 'double'))).toBe('not-finite')
    expect(await refusalOf(bad(1e30, 'double'))).toBe('read')
    const text = (y: string): Blob => saying(['format ascii 1.0', 'element vertex 3', ...XYZ.map((property) => `property ${property}`), 'element face 1', 'property list uchar int vertex_indices'], `0 0 0\n1 0 0\n0 ${y} 0\n3 0 1 2\n`)
    expect(await refusalOf(text('nan'))).toBe('not-finite')
    expect(await refusalOf(text('1e'))).toBe('not-finite')
    expect(await refusalOf(text('1.5'))).toBe('read')
  })

  it.each(PLY_FORMS)('rows that end with the file: cut short (%s)', async (form) => {
    const whole = plyFile(form, [vertices(TENT), faces(TENT_FACES)])
    expect(await refusalOf(whole.slice(0, whole.size - 6))).toBe('cut-short')
    const lying = plyFile(form, [vertices(TENT), { ...faces(TENT_FACES), says: 9 }])
    expect(await refusalOf(lying)).toBe('cut-short')
  })

  it('more vertices than are read: too many, with the header alone asked for', async () => {
    const lines = ['format binary_little_endian 1.0', 'property char x', 'property char y', 'property char z']
    const most = 3 * MODEL_LIMITS.trianglesRead
    const over = await watchedRead(saying([lines[0], `element vertex ${most + 1}`, ...lines.slice(1)]), MODEL_LIMITS.bytesRead)
    expect(over.read).toEqual({ ok: false, why: 'too-many' })
    expect(over.asked).toEqual([[0, HEADER_BYTES]])
    expect(over.made).toEqual([])
    // As many as are read are walked: the file says it holds them, and ends before it does.
    expect(await refusalOf(watched(saying([lines[0], `element vertex ${most}`, ...lines.slice(1)]), MODEL_LIMITS.bytesRead).file)).toBe('cut-short')
  })

  it('more triangles than are read: too many, the moment the count passes', async () => {
    const ring = Array.from({ length: 255 }, (_, n) => n)
    const around = ring.map((n) => [Math.cos(n), Math.sin(n), n])
    // A face of 255 corners is 253 triangles: 7,905 of them are 1,999,965, and 35 more triangles are the bound exactly.
    const fans = (last: number): number[][] => [...Array.from({ length: 7905 }, () => ring), ring.slice(0, last)]
    const file = (last: number): Blob => plyFile('binary_little_endian', [vertices(around), faces(fans(last), ['list uchar uchar vertex_indices'])])
    const most = await readPly(file(37))
    expect(most.ok && most.model.had).toBe(MODEL_LIMITS.trianglesRead)
    expect(await refusalOf(file(38))).toBe('too-many')
  })

  it('a row of a text file is one line: a row that lost a number, or two rows on a line, is refused and not read as another model', async () => {
    const text = (rows: string): Blob => saying(['format ascii 1.0', 'element vertex 3', ...XYZ.map((property) => `property ${property}`), 'element face 1', 'property list uchar int vertex_indices'], rows)
    expect(await refusalOf(text('0 0 0\n1 0 0\n0 1 0\n3 0 1 2\n'))).toBe('read')
    expect(await refusalOf(text('  0 0 0 \r\n\r\n1 0 0\t\n0 1 0\n\n3 0 1 2'))).toBe('read')
    expect(await refusalOf(text('0 0\n1 0 0\n0 1 0\n3 0 1 2\n9\n'))).toBe('not-ply')
    expect(await refusalOf(text('0 0 0 1 0 0\n0 1 0\n3 0 1 2\n'))).toBe('not-ply')
    expect(await refusalOf(text('0 0 0\n1 0 0\n0 1 0\n3 0 1\n2\n'))).toBe('not-ply')
    expect(await refusalOf(text('0 0 0\n1 0 0\n0 1 0 3 0 1 2\n'))).toBe('not-ply')
  })

  it('a text file that ends inside a number that is none yet was cut short', async () => {
    const text = (rows: string): Blob => saying(['format ascii 1.0', 'element vertex 3', ...XYZ.map((property) => `property ${property}`), 'element face 1', 'property list uchar int vertex_indices'], rows)
    // Long enough for the header's counts to hold: the file ends in the last coordinate of its last vertex.
    for (const cut of ['-', '1e', '.']) expect(await refusalOf(text(`0.000000 0.000000 0.000000\n1.000000 0.000000 0.000000\n0.000000 1.000000 ${cut}`))).toBe('cut-short')
  })

  it('a list that counts fewer than no entries is refused', async () => {
    const header = plyHeader('binary_little_endian', [{ ...vertices([]), says: 3 }, { name: 'face', properties: ['list char int vertex_indices'], rows: [], says: 1 }])
    const rows = new Uint8Array(3 * 12 + 1 + 12)
    rows[3 * 12] = 0xff
    expect(await refusalOf(new Blob([header, rows]))).toBe('not-ply')
  })

  it('a file that is another at its second walk has failed', async () => {
    // Rows after the faces that reach past the slice in hand, so that the second walk asks for the vertices again.
    const after: PlyElement = { name: 'strip', properties: ['list int int entries'], rows: [[Array.from({ length: 300_000 }, () => 0)], [[]]] }
    const [first, second] = [faces(TENT_FACES), faces(TENT_FACES.map(([a, b]) => [a, b, 9]))].map((fans) => plyFile('binary_little_endian', [vertices(TENT), fans, after]))
    expect(await refusalOf(first)).toBe('read')
    let asks = 0
    // The header and the first walk are three asks of this file: from the fourth on it is the other file.
    const turning = { size: first.size, slice: (from: number, to: number) => (asks++ < 3 ? first : second).slice(from, to) } as unknown as Blob
    expect(await readPly(turning)).toEqual({ ok: false, why: 'failed' })
  })

  it('a file longer than is read: too many, and none of it is asked for', async () => {
    const { read, asked } = await watchedRead(plyFile('ascii', [vertices(TENT), faces(TENT_FACES)]), MODEL_LIMITS.bytesRead + 1)
    expect(read).toEqual({ ok: false, why: 'too-many' })
    expect(asked).toEqual([])
  })
})

describe('a PLY file through the worker', () => {
  it('a painted ball over the bound is made coarser and keeps its colours', async () => {
    const colourAt = (_x: number, _y: number, z: number): number[] => (z > 0 ? [255, 0, 0] : [0, 0, 255])
    const body = bodyOfStored(await storedOf(plyFile('binary_little_endian', meshOf(ball(300, 201), { colourAt }))))!
    expect(body).toMatchObject({ had: 120_000, plain: false })
    expect(body.triangles).toBeLessThanOrEqual(MODEL_LIMITS.trianglesKept)
    expect(body.triangles).toBeGreaterThan(MODEL_LIMITS.trianglesKept / 4)
    const reds = body.colours.filter((_, at) => at % 3 === 0)
    expect(new Set(reds).size).toBeGreaterThan(1)
  })

  it('a refusal is answered with its word and nothing else', async () => {
    expect(await answerTo({ n: 4, ask: 'read', file: plyFile('ascii', [vertices(TENT)]) })).toEqual({ n: 4, ask: 'read', why: 'no-faces' })
    expect(await answerTo({ n: 5, ask: 'read', file: new Blob(['ply\nnothing\n']) })).toEqual({ n: 5, ask: 'read', why: 'not-ply' })
  })
})
