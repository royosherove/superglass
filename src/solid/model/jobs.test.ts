import { describe, expect, it, vi } from 'vitest'
import { answerTo, handedOver } from './jobs'
import { MODEL_LIMITS } from './limits'
import { beginsPly } from './ply'
import { readStl } from './stl'
import { bodyOfStored, headOfStored, LATTICE } from './stored'
import { ball, binaryStl, cube, heap, mtlText, objText, textStl, watched } from './testing/figures'
import { amfObject, amfXml, plainAmf, zippedAmf } from './testing/amfFile'
import { glbFile, glbOf, gltfBeside, gltfFile, sceneOf } from './testing/gltfFiles'
import { meshOf, plyFile } from './testing/plyFile'
import { meshObject, MODEL_PART, modelXml, threeMf } from './testing/threeMfFile'
import { textBytes, zipOf } from './testing/zipFile'
import { beginsAsZip } from './zip'

const read = (file: Blob): ReturnType<typeof answerTo> => answerTo({ n: 7, ask: 'read', file })

/** The stored form that a file gives. */
async function storedOf(file: Blob): Promise<Uint8Array> {
  const answer = await read(file)
  if (!('stored' in answer)) throw new Error('the file was refused')
  return answer.stored
}

describe('the worker answers a file with its stored form', () => {
  it('under the number it was asked', async () => {
    const answer = await read(binaryStl(cube()))
    expect(answer).toMatchObject({ n: 7, ask: 'read' })
    expect(Object.keys(answer).sort()).toEqual(['ask', 'n', 'stored'])
  })

  it('a glTF with the file of its bytes beside it is one painted model, and the answer says that the file was read as a part of it', async () => {
    const { file, bin } = gltfBeside(sceneOf([{ positions: cube(), base: [1, 0, 0, 1] }]), 'cube.bin')
    const beside = [{ name: 'notes.txt', file: new Blob(['words']) }, { name: 'cube.bin', file: bin }]
    const answer = await answerTo({ n: 7, ask: 'read', file, beside })
    expect(answer).toMatchObject({ n: 7, ask: 'read', took: [1] })
    expect('stored' in answer && headOfStored(answer.stored)).toMatchObject({ triangles: 12, plain: false })
  })

  it('a glTF that came without the file of its bytes is no model, and the answer says which file it asked for', async () => {
    expect(await read(gltfBeside(sceneOf([{ positions: cube() }]), 'cube.bin').file)).toEqual({ n: 7, ask: 'read', why: 'elsewhere', missed: ['cube.bin'] })
  })

  it('an OBJ with the file of its materials beside it is one painted model, and the answer says that the file was read as a part of it', async () => {
    const file = new Blob([`mtllib cube.mtl\nusemtl red\n${objText(cube())}`])
    const beside = [{ name: 'notes.txt', file: new Blob(['words']) }, { name: 'cube.mtl', file: new Blob([mtlText({ red: [1, 0, 0] })]) }]
    const answer = await answerTo({ n: 7, ask: 'read', file, beside })
    expect(answer).toMatchObject({ n: 7, ask: 'read', took: [1] })
    expect('stored' in answer && headOfStored(answer.stored)).toMatchObject({ triangles: 12, plain: false })
  })

  it('an OBJ that came alone is a plain model, and the answer says which file it asked for', async () => {
    const answer = await read(new Blob([`mtllib cube.mtl\nusemtl red\n${objText(cube())}`]))
    expect(answer).toMatchObject({ missed: ['cube.mtl'] })
    expect('stored' in answer && headOfStored(answer.stored)).toMatchObject({ triangles: 12, plain: true })
  })

  it('no earlier form takes an OBJ: one whose first remarks hold the marks of the others is read as the OBJ it is', async () => {
    const file = new Blob([`# ply\n# PK glTF { solid facet\n${objText(cube())}`])
    expect(await beginsAsZip(file)).toBe(false)
    expect(await beginsPly(file)).toBe(false)
    const answer = await read(file)
    expect('stored' in answer && headOfStored(answer.stored)).toMatchObject({ triangles: 12, plain: true })
  })

  it.each<[string, () => Blob]>([
    ['a glTF whose maker is named "made by <amf> writer"', () => gltfFile(sceneOf([{ positions: cube() }], undefined, { generator: 'made by <amf> writer' }))],
    ['a text STL that is named <amf>', () => new Blob([textStl(cube(), { name: '<amf>' })])],
    ['an OBJ whose remark says <amf>', () => new Blob([`# <amf>\n${objText(cube())}`])],
  ])('%s only names an AMF, and is read as the form it is', async (_what, file) => {
    expect(bodyOfStored(await storedOf(file()))).toMatchObject({ triangles: 12, had: 12 })
  })

  it('an OBJ is told before an STL: a face that cannot be read is said so, in no word of an STL', async () => {
    expect(await read(new Blob(['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9\n']))).toEqual({ n: 7, ask: 'read', why: 'not-obj' })
  })

  it('a heavy OBJ is made coarser and keeps its colours', async () => {
    const file = new Blob([`mtllib ball.mtl\nusemtl sea\n${objText(ball(260, 201))}`])
    const answer = await answerTo({ n: 7, ask: 'read', file, beside: [{ name: 'ball.mtl', file: new Blob([mtlText({ sea: [0, 0.5, 1] })]) }] })
    const head = 'stored' in answer ? headOfStored(answer.stored) : null
    expect(head).toMatchObject({ had: 104_000, plain: false })
    expect(head?.triangles).toBeLessThanOrEqual(MODEL_LIMITS.trianglesKept)
  })

  it('an STL asks for none of the files that came beside it: nothing is said of them', async () => {
    const beside = [{ name: 'cube.mtl', file: new Blob(['newmtl red']) }]
    expect(await answerTo({ n: 7, ask: 'read', file: binaryStl(cube()), beside })).toEqual(await read(binaryStl(cube())))
  })

  it('a model under the bound is kept as it is, corner for corner', async () => {
    const corners = ball(48, 20)
    const body = bodyOfStored(await storedOf(binaryStl(corners)))!
    expect(body).toMatchObject({ triangles: 1824, had: 1824, width: 1, height: 1, depth: 1, plain: true })
    let worst = 0
    for (let at = 0; at < corners.length; at += 3) {
      // The ball is 2 across and has Z up: half its size, turned, standing on 0.
      const stood = [corners[at] / 2, (corners[at + 2] + 1) / 2, -corners[at + 1] / 2]
      stood.forEach((wanted, axis) => (worst = Math.max(worst, Math.abs(body.positions[at + axis] - wanted))))
    }
    expect(worst).toBeLessThan(1 / LATTICE)
  })

  it('the same model as a text STL and as a binary one gives the same form, to the byte', async () => {
    const corners = ball(48, 20)
    expect(await storedOf(new Blob([textStl(corners)]))).toEqual(await storedOf(binaryStl(corners)))
  })

  it('a model over the bound is made coarser, and says what the file had', async () => {
    const body = bodyOfStored(await storedOf(binaryStl(ball(300, 201))))!
    expect(body.had).toBe(120_000)
    expect(body.triangles).toBeLessThanOrEqual(MODEL_LIMITS.trianglesKept)
    expect(body.triangles).toBeGreaterThan(MODEL_LIMITS.trianglesKept / 4)
  })
})

/** A cube as a program writes it in each form that is read. */
const CUBE_IN: ReadonlyArray<readonly [form: string, file: () => Blob | Promise<Blob>]> = [
  ['3MF', () => threeMf(modelXml(meshObject(1, cube()), [[1]]))],
  ['AMF', () => plainAmf(amfXml(amfObject(1, [{ corners: cube() }])))],
  ['AMF in a zip', () => zippedAmf(amfXml(amfObject(1, [{ corners: cube() }])))],
  ['PLY', () => plyFile('binary_little_endian', meshOf(cube()))],
  ['GLB', () => glbFile(sceneOf([{ positions: cube() }]))],
  ['glTF', () => gltfFile(sceneOf([{ positions: cube() }]))],
  ['STL', () => binaryStl(cube())],
]

/** A binary STL of a cube whose first bytes, which a program may fill as it likes, are these. */
async function stlThatBegins(mark: string): Promise<Blob> {
  const bytes = new Uint8Array(await binaryStl(cube()).arrayBuffer())
  bytes.set(textBytes(mark))
  return new Blob([bytes])
}

/**
 * These bytes with a binary STL's count of one triangle at byte 80 and that triangle after it. Where a file keeps
 * nothing there that its form reads (a remark, bytes that nothing names), it stays the file it was, and by its
 * count and its length it is a binary STL as well.
 */
function countingAsStl(bytes: Uint8Array): Blob {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  view.setUint32(80, 1, true)
  ;[0, 0, 0, 1, 0, 0, 0, 1, 1].forEach((number, at) => view.setFloat32(96 + 4 * at, number, true))
  return new Blob([bytes as Uint8Array<ArrayBuffer>])
}

/**
 * A PLY of one triangle whose rows are cut short: 30 bytes where its three corners need 36, and blanks after them.
 * The remark of its header holds, at byte 80, the count that a binary STL of the file's length has: seven.
 */
function plyCutShort(): Blob {
  const header = textBytes(
    `ply\nformat binary_little_endian 1.0\ncomment ${'x'.repeat(40)}\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n`,
  )
  const bytes = new Uint8Array(header.length + 30 + 219).fill(0x20)
  bytes.set(header)
  bytes.fill(0, header.length, header.length + 30)
  const view = new DataView(bytes.buffer)
  view.setFloat32(header.length + 12, 1, true)
  view.setFloat32(header.length + 28, 1, true)
  view.setUint32(80, Math.floor((bytes.length - 84) / 50), true)
  return new Blob([bytes])
}

/** A GLB of a cube whose JSON is damaged: the count and the triangle lie over its letters. */
function glbWithJsonDamaged(): Blob {
  const { json, bin } = sceneOf([{ positions: cube() }])
  return countingAsStl(glbOf(json, bin))
}

describe('the worker hands a file to the reader of its form', () => {
  it.each(CUBE_IN)('a cube written as %s is read by that form\'s reader: its twelve triangles stand', async (_form, file) => {
    expect(bodyOfStored(await storedOf(await file()))).toMatchObject({ triangles: 12, had: 12, width: 1, height: 1, depth: 1 })
  })

  /** The mark by which each form says what it is, and the word of its reader for a file that begins so and holds nothing of the form. */
  const MARKS = [
    ['an AMF', '<amf>', 'not-amf'],
    ['a zip (3MF)', 'PK\x03\x04', 'not-3mf'],
    ['a PLY', 'ply\n', 'not-ply'],
    ['a GLB', 'glTF', 'cut-short'],
    ['a glTF', '{', 'failed'],
  ] as const

  /** What the files of other forms begin with, and what only looks like it: a program may write any of it into the free first bytes of a binary STL. */
  const HEADS = ['<amf>', '<?xml version="1.0"?><amf', '\ufeff<amf>', ' \n<amf unit="mm">', 'PK\x03\x04', 'ply\n', 'glTF', '{', '{"asset":{"version":"2.0"}}', 'v 0 0 0\n', 'solid', '# an obj\nv 0 0 0\nf 1 1 1\n', 'ply\nformat ascii 2.0\nend_header\n', '<amf><metadata/></amf>']

  it.each(HEADS)('a binary STL whose free first bytes are %j is read as the STL it is: the cube, to the byte', async (head) => {
    expect(await storedOf(await stlThatBegins(head))).toEqual(await storedOf(binaryStl(cube())))
  })

  it('a binary STL whose free first bytes begin `<amf>` and that holds a `<` before a letter, as its numbers may, is read as the STL it is: no AMF holds such an element', async () => {
    expect(await storedOf(await stlThatBegins('<amf> <a '))).toEqual(await storedOf(binaryStl(cube())))
  })

  /** A file of each form that is told by a mark, damaged after its head, whose bytes count as a binary STL too; and the word of its own reader. */
  const DAMAGED: ReadonlyArray<readonly [what: string, file: () => Blob | Promise<Blob>, why: string]> = [
    ['a PLY whose rows are cut short', plyCutShort, 'not-ply'],
    ['an AMF that ends inside its first object', () => countingAsStl(textBytes(`<amf><!--${'x'.repeat(140)}--><object id="1"><mesh><vertices>`)), 'not-amf'],
    [
      'a 3MF whose model ends early',
      async () => countingAsStl(new Uint8Array(await zipOf([{ name: 'remark.txt', bytes: textBytes('x'.repeat(120)) }, { name: MODEL_PART, bytes: textBytes('<model><resources>') }]).arrayBuffer())),
      'not-3mf',
    ],
    ['a GLB whose JSON is damaged', glbWithJsonDamaged, 'failed'],
  ]

  it.each(DAMAGED)('%s says the word of its own reader and is not drawn, though by its count and its length it is a binary STL too', async (_what, file, why) => {
    const damaged = await file()
    expect((await readStl(damaged)).ok).toBe(true)
    expect(await read(damaged)).toEqual({ n: 7, ask: 'read', why })
  })

  /** The header of a PLY, whole to its `end_header`, with a remark long enough to hold the count and the triangle of a binary STL. */
  const plyHeader = (format: string, lines: string): Uint8Array => textBytes(`ply\nformat ${format}\ncomment ${'x'.repeat(110)}\n${lines}end_header\n`)

  /** A whole file of a form that is told by a mark, which its own reader does not take at its head, and whose bytes count as a binary STL too; and the word of its own reader. */
  const NOT_TAKEN: ReadonlyArray<readonly [what: string, bytes: () => Uint8Array, why: string]> = [
    ['a PLY whose header names no x, y and z', () => plyHeader('binary_little_endian 1.0', 'element vertex 3\nproperty float a\nproperty float b\nproperty float c\n'), 'not-ply'],
    ['a PLY whose header says a version that is not read', () => plyHeader('ascii 2.0', 'element vertex 3\nproperty float x\nproperty float y\nproperty float z\n'), 'not-ply'],
    ['a PLY whose header names a kind of number that there is none of', () => plyHeader('binary_little_endian 1.0', 'element vertex 3\nproperty quad x\nproperty float y\nproperty float z\n'), 'not-ply'],
    ['an AMF that holds a name and no object', () => textBytes(`<amf><!--${'x'.repeat(140)}--><metadata type="name">a part</metadata></amf>`), 'empty'],
  ]

  it.each(NOT_TAKEN)('%s, whole to its end, says the word of its own reader and is not drawn, though by its count and its length it is a binary STL too', async (_what, bytes, why) => {
    const whole = countingAsStl(bytes())
    expect((await readStl(whole)).ok).toBe(true)
    expect(await read(whole)).toEqual({ n: 7, ask: 'read', why })
  })

  it('a glTF that is refused past its head is asked for no byte by another reader: the read of its JSON is the last', async () => {
    const { file, asked } = watched(new Blob(['{"asset":{"version":"2.0"},"scenes":[]}']))
    expect(await read(file)).toEqual({ n: 7, ask: 'read', why: 'empty' })
    expect(asked.at(-1)).toEqual([0, file.size])
  })

  it.each(MARKS)('a file that begins as %s does and is neither that form nor an STL keeps the word of the reader of its mark', async (_form, mark, why) => {
    expect(await read(new Blob([mark, ' and nothing of a model']))).toEqual({ n: 7, ask: 'read', why })
  })
})

describe('two drops of one file are one stored form', () => {
  it('a model that is made coarser gives the same form to the byte, whatever numbers are drawn for its tables', async () => {
    const file = binaryStl(ball(300, 201))
    const draws = vi.spyOn(crypto, 'getRandomValues')
    const drawing = (number: number): typeof crypto.getRandomValues => ((numbers: Uint32Array) => numbers.fill(number)) as unknown as typeof crypto.getRandomValues
    try {
      draws.mockImplementationOnce(drawing(0x85ebca6b))
      const one = await storedOf(file)
      draws.mockImplementationOnce(drawing(0x9e3779b1))
      const other = await storedOf(file)
      expect(draws).toHaveBeenCalledTimes(2)
      expect(other).toEqual(one)
    } finally {
      draws.mockRestore()
    }
  })
})

describe('the worker answers a file that gives no model with the reason', () => {
  it('and nothing else', async () => {
    expect(await read(new Blob(['solid of text']))).toEqual({ n: 7, ask: 'read', why: 'not-binary-stl' })
  })

  it('a made file of a face, three vertices and then nothing but a backslash and a line end is no OBJ and no STL: it is asked for the same stretches of its first 4,096 bytes whether it holds 8,192 bytes or 8,000,000', async () => {
    const stretches: Array<Array<[number, number]>> = []
    for (const bytes of [8192, 8_000_000]) {
      const { file, asked } = watched(new Blob([`f 1 2 3\nv 0 0 0\nv 1 0 0\nv 0 1 0\n${'\\\n'.repeat(bytes / 2)}`]))
      expect(await read(file)).toEqual({ n: 7, ask: 'read', why: 'cut-short' })
      stretches.push(asked)
    }
    expect(stretches[1]).toEqual(stretches[0])
    expect(Math.max(...stretches[0].map(([, to]) => to))).toBeLessThanOrEqual(4096)
  })

  it('triangles that cannot be made coarse enough: too fine, with their count', async () => {
    expect(await read(binaryStl(heap(150_000)))).toEqual({ n: 7, ask: 'read', why: 'too-fine', had: 150_000 })
  })

  it('says of no file that it was taken by a file that gave no model: what was handed out of it made nothing, and it stays what it was in its drop', async () => {
    const triangle = [0, 0, 0, 1, 0, 0, 0, 1, 0]
    const scene = sceneOf([{ positions: triangle }, { positions: triangle }])
    const each = 4 * triangle.length
    // The last mesh is read first: the file that came is handed out before the other is missed.
    const buffers = ['gone.bin', 'came.bin'].map((uri) => ({ byteLength: each, uri }))
    const file = new Blob([JSON.stringify({ ...scene.json, buffers, bufferViews: buffers.map((_, buffer) => ({ buffer, byteOffset: 0, byteLength: each })) })])
    const beside = [{ name: 'came.bin', file: new Blob([scene.bin.subarray(each)]) }]
    expect(await answerTo({ n: 7, ask: 'read', file, beside })).toEqual({ n: 7, ask: 'read', why: 'elsewhere', missed: ['gone.bin'] })
  })

  it('a file that cannot be read to its end has failed', async () => {
    const torn = { size: 84 + 50 * 12, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('the file is gone')) }) } as unknown as Blob
    expect(await read(torn)).toEqual({ n: 7, ask: 'read', why: 'failed' })
  })
})

describe('the worker answers a stored form with its picture', () => {
  it('painted from the form', async () => {
    const stored = await storedOf(binaryStl(cube()))
    const answer = await answerTo({ n: 3, ask: 'picture', stored })
    expect(answer).toMatchObject({ n: 3, ask: 'picture', picture: { width: 256, height: 256, seen: 'front' } })
  })

  it('and bytes that are no form with none', async () => {
    expect(await answerTo({ n: 3, ask: 'picture', stored: new Uint8Array(50) })).toEqual({ n: 3, ask: 'picture', picture: null })
  })
})

describe('what an answer hands over to the page', () => {
  it('is the form of a file, the pixels of a picture, and nothing of a refusal', async () => {
    const stored = await storedOf(binaryStl(cube()))
    expect(handedOver({ n: 1, ask: 'read', stored })).toEqual([stored.buffer])
    const painted = await answerTo({ n: 2, ask: 'picture', stored })
    if (!('picture' in painted) || !painted.picture) throw new Error('no picture')
    expect(handedOver(painted)).toEqual([painted.picture.rgba.buffer])
    expect(handedOver({ n: 3, ask: 'read', why: 'empty' })).toEqual([])
    expect(handedOver({ n: 4, ask: 'picture', picture: null })).toEqual([])
  })
})
