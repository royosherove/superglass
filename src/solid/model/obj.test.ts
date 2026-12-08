import { describe, expect, it, vi } from 'vitest'
import { Companions } from './beside'
import type { Beside, BesideSaid } from './index'
import { MODEL_LIMITS, SLICE_BYTES } from './limits'
import { LINE_BYTES, Lines } from './lines'
import { GREY } from './mtl'
import { beginsObj, readObj } from './obj'
import { readStl } from './stl'
import { packedColour } from './stored'
import type { FileRead } from './stored'
import { ball, binaryStl, cube, endless, mtlText, objText, standing, textStl, watched } from './testing/figures'
import { lengthsMadeIn } from './testing/made'

const asFile = (text: string): Blob => new Blob([text])
const bytesAsked = (asked: Array<[number, number]>): number => asked.reduce((sum, [from, to]) => sum + to - from, 0)
const besideOf = (files: Record<string, string>): Beside[] => Object.entries(files).map(([name, text]) => ({ name, file: asFile(text) }))

/** What an OBJ gives, and what its read says of the files beside it. */
async function read(file: Blob | string, beside: Beside[] = []): Promise<{ read: FileRead; said: BesideSaid }> {
  const companions = new Companions(beside, MODEL_LIMITS.bytesRead)
  return { read: await readObj(typeof file === 'string' ? asFile(file) : file, companions), said: companions.said() }
}
const modelOf = async (text: string, beside: Beside[] = []): Promise<FileRead> => (await read(text, beside)).read
const refusal = async (file: Blob | string): Promise<FileRead> => (await read(file)).read

/** Four corners of a sheet 4 wide and 2 tall, a fifth above it, and the same sheet's corners as text. */
const SHEET = [
  [0, 0, 0],
  [4, 0, 0],
  [4, 2, 0],
  [0, 2, 0],
  [2, 3, 0],
]
const VERTICES = SHEET.map((vertex) => `v ${vertex.join(' ')}`).join('\n')
/** The model that these faces of the sheet's vertices give, each a fan, as it stands with Y up. */
const fans = (...faces: number[][]): FileRead => ({
  ok: true,
  model: standing(
    faces.flatMap((face) => face.slice(2).flatMap((corner, nth) => [...SHEET[face[0]], ...SHEET[face[nth + 1]], ...SHEET[corner]])),
    'y',
  ),
})

/** The room for one bit a vertex that every read makes, to know the vertices that a face names. */
const MARKS = (3 * MODEL_LIMITS.trianglesRead) / 8

const RED = packedColour(255, 0, 0)
const BLUE = packedColour(0, 0, 255)
const PAINTS = mtlText({ red: [1, 0, 0], blue: [0, 0, 1] })

/** A remark that fills the file so that the edge of its first two slices falls `into` the first `word` after it. */
function withEdgeIn(text: string, word: string, into: number): string {
  const filler = SLICE_BYTES - text.indexOf(word) - into
  const line = `#${'x'.repeat(98)}\n`
  return `${line.repeat(Math.floor(filler / line.length))}${'#'.repeat(filler % line.length ? (filler % line.length) - 1 : 0)}${filler % line.length ? '\n' : ''}${text}`
}

describe('an OBJ is read', () => {
  it('a face of N corners is a fan of N - 2 triangles', async () => {
    expect(await modelOf(`${VERTICES}\nf 1 2 3 4 5\n`)).toEqual(fans([0, 1, 2, 3, 4]))
    expect(await modelOf(`${VERTICES}\nf 1 2 3\nf 3 4 5\n`)).toEqual(fans([0, 1, 2], [2, 3, 4]))
  })

  it('with Y up, as it is written: the sheet stands 1 wide, 0.75 tall and as thin as a model may be', async () => {
    expect(await modelOf(`${VERTICES}\nf 1 2 3 4 5\n`)).toMatchObject({ ok: true, model: { box: [1, 0.001, 0.75], had: 3 } })
  })

  it('a corner counted from the end names a vertex read so far', async () => {
    expect(await modelOf('v 0 0 0\nv 4 0 0\nv 4 2 0\nf -3 -2 -1\nv 0 2 0\nv 2 3 0\nf -5 -3 -2\nf 3 -2 -1\n')).toEqual(fans([0, 1, 2], [0, 2, 3], [2, 3, 4]))
  })

  it.each([
    ['v/vt', 'f 1/9 2/9 3/9 4/9'],
    ['v//vn', 'f 1//7 2//7 3//7 4//7'],
    ['v/vt/vn', 'f 1/5/7 2/6/7 3/900/7 4/-2/-1'],
    ['a slash and words that are no numbers after the first', 'f 1/a 2/b/c 3/ 4//'],
    ['with a remark after it', 'f 1 2 3 4 # the base, 5 6 7'],
    ['with a remark right after its last corner', 'f 1 2 3 4 #5'],
  ])('of a corner written %s the first number alone is used', async (_, face) => {
    expect(await modelOf(`${VERTICES}\n${face}\n`)).toEqual(fans([0, 1, 2, 3]))
  })

  it('as a program writes one: remarks, blank lines, tabs, Windows line ends, a byte-order mark, objects, groups and lines of other kinds, a colour after a vertex, no line end at its end', async () => {
    const lines = ['\uFEFF# Blender v2.93 OBJ File', '', 'mtllib sheet.mtl', 'o Sheet', ...SHEET.map((vertex) => `v\t${vertex.join('  ')} 1.0 0.5 0.25`), 'vt 0.5 0.5', 'vn 0 0 1', 'vp 0.3', 'g front', 's off', 'usemtl none', 'F 1/1/1 2/1/1 3/1/1 4/1/1', 'l 1 2', 'p 5', 'g', 'cstype bezier', 'f 3 4 5  ']
    expect(await modelOf(lines.join('\r\n'))).toEqual(fans([0, 1, 2, 3], [2, 3, 4]))
  })

  it('the same cube as an OBJ and as a binary STL gives the same corners', async () => {
    const corners = cube(40)
    // A printer's file has Z up and is turned as it is read: the OBJ is written as that cube stands.
    const turned = corners.map((_, at) => (at % 3 === 0 ? corners[at] : at % 3 === 1 ? corners[at + 1] : -corners[at - 1]))
    expect(await modelOf(objText(turned))).toEqual(await readStl(binaryStl(corners)))
  })

  it('by slices, twice: never more than 819,200 bytes are asked at once, and its three arrays are made once', async () => {
    const corners = ball(100, 51)
    const { file, asked } = watched(asFile(objText(corners)))
    let model: unknown
    const made = await lengthsMadeIn(async () => {
      model = (await read(file)).read
    })
    expect(model).toEqual({ ok: true, model: standing(corners, 'y') })
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(SLICE_BYTES)
    expect(bytesAsked(asked)).toBe(2 * file.size)
    // The marks and a line's room for the first walk, then the vertices' table, the corners, the colours, and a line's room for the second.
    expect(made.filter((length) => length !== SLICE_BYTES)).toEqual([MARKS, LINE_BYTES, corners.length, corners.length, corners.length / 9, LINE_BYTES])
  })

  it('stands by the vertices that a face names: where one is named by none, a walk more finds the box of those that are', async () => {
    const { file, asked } = watched(asFile(`v 100 -50 7
${VERTICES}
f 2 3 4 5
v -9 -9 -9
`))
    expect((await read(file)).read).toEqual(fans([0, 1, 2, 3]))
    expect(bytesAsked(asked)).toBe(3 * file.size)
  })

  it('a face of one corner or two draws nothing, so the vertices it names are not those the model stands by', async () => {
    const { file, asked } = watched(asFile(`v 100 -50 7\n${VERTICES}\nf 2 3 4 5\nf 1\nf 1 2\nf -6 -1\n`))
    expect((await read(file)).read).toEqual(fans([0, 1, 2, 3]))
    expect(bytesAsked(asked)).toBe(3 * file.size)
  })

  it('a face may name a vertex that comes after it: the file is then walked a third time, for the faces', async () => {
    const { file, asked } = watched(asFile(`f 1 2 3 4\n${VERTICES}\nf 3 4 5\n`))
    expect((await read(file)).read).toEqual(fans([0, 1, 2, 3], [2, 3, 4]))
    expect(bytesAsked(asked)).toBe(3 * file.size)
  })

  it.each([
    ['a number', 'v 4 0 0', 4],
    ['a number', 'v 4 2 0', 3],
    ['the word v', 'v 0 2 0', 0],
    ['a face', 'f 1 2 3 4', 5],
    ['a corner of a face', 'f 3/1/1 4 5', 4],
    ['the word usemtl', 'usemtl red', 3],
    ['the name of a material', 'usemtl red', 9],
    ['the word mtllib', 'mtllib', 2],
    ['a line end of two bytes', '\r\nf 3/1/1', 1],
  ])("the walk goes on over a slice's edge inside %s (%s, %d bytes in)", async (_, word, into) => {
    const text = `mtllib paints.mtl\r\n${VERTICES.split('\n').join('\r\n')}\r\nusemtl red\r\nf 1 2 3 4\r\nusemtl blue\r\nf 3/1/1 4 5\r\n`
    const edged = withEdgeIn(text, word, into)
    expect(edged.indexOf(word) + into).toBe(SLICE_BYTES)
    const painted = fans([0, 1, 2, 3], [2, 3, 4])
    if (!painted.ok) throw new Error(painted.why)
    expect(await modelOf(edged, besideOf({ 'paints.mtl': PAINTS }))).toEqual({ ok: true, model: { ...painted.model, colours: Uint16Array.of(RED, RED, BLUE) } })
  })
})

describe('a line is 16,384 bytes at the most', () => {
  it('an honest face of 255 corners, each written with three numbers of seven digits, is a line of 6,000 bytes and is read', async () => {
    const ring = Array.from({ length: 255 }, (_, n) => `v ${Math.cos((2 * Math.PI * n) / 255)} ${Math.sin((2 * Math.PI * n) / 255)} 0`).join('\n')
    const lid = `f ${Array.from({ length: 255 }, (_, n) => `${n + 1}/${1_000_001 + n}/${2_000_001 + n}`).join(' ')}`
    expect(lid.length).toBeGreaterThan(4096)
    expect(await modelOf(`${ring}\n${lid}\n`)).toMatchObject({ ok: true, model: { had: 253 } })
  })

  it('a lid of 255 corners gives the same model written in 2,335 bytes and in 4,993', async () => {
    const ring = Array.from({ length: 255 }, (_, n) => `v ${Math.cos((2 * Math.PI * n) / 255)} ${Math.sin((2 * Math.PI * n) / 255)} 0`).join('\n')
    const lid = (texture: number, normal: number): string => `f ${Array.from({ length: 255 }, (_, n) => `${n + 1}/${texture + n}/${normal}`).join(' ')}`
    const [short, long] = [lid(1, 1), lid(1_000_001, 2_000_001)]
    expect([short.length, long.length]).toEqual([2335, 4993])
    expect(await modelOf(`${ring}\n${long}\nf 1 2 3\n`)).toEqual(await modelOf(`${ring}\n${short}\nf 1 2 3\n`))
  })

  it('a face of 255 corners, each three numbers of ten digits, is a line of 8,416 bytes and is read', async () => {
    const lid = `f ${Array.from({ length: 5 * 51 }, (_, n) => `000000000${(n % 5) + 1}/1000000001/2000000001`).join(' ')}`
    expect(lid.length).toBe(8416)
    expect(await modelOf(`${VERTICES}\n${lid}\n`)).toMatchObject({ ok: true, model: { had: 253 } })
  })

  it('a vertex or a face in a line of 20,000 bytes is not dropped without a word: the file is no OBJ that can be read', async () => {
    const [vertex, face] = [`v 9 9 9 ${'x'.repeat(20_000)}`, `f 1 2 3${' 1'.repeat(10_000)}`]
    expect(await refusal(`${vertex}\n${VERTICES}\nf 1 2 3 4\n`)).toEqual({ ok: false, why: 'not-obj' })
    expect(await refusal(`${VERTICES}\nf 1 2 3 4\n${face}\n`)).toEqual({ ok: false, why: 'not-obj' })
    expect(await refusal(`${VERTICES}\nf 1 2 3 4${' '.repeat(LINE_BYTES)}\n`)).toEqual({ ok: false, why: 'not-obj' })
    // The same where the line lies across the edge of two slices.
    expect(await refusal(withEdgeIn(`${VERTICES}\nf 1 2 3 4\n${vertex}\n`, 'v 9 9 9', 3000))).toEqual({ ok: false, why: 'not-obj' })
    expect(await refusal(withEdgeIn(`${VERTICES}\nf 1 2 3 4\n${face}\n`, 'f 1 2 3 1', 3000))).toEqual({ ok: false, why: 'not-obj' })
  })

  it('any other line that is longer is passed over: a remark, a line of points, the name of a group', async () => {
    const long = [`# ${'x'.repeat(LINE_BYTES)}`, `l 1 2${' 3'.repeat(LINE_BYTES / 2)}`, `g ${'name '.repeat(LINE_BYTES / 4)}`, `usemtl ${'m'.repeat(LINE_BYTES)}`, `mtllib ${'m'.repeat(LINE_BYTES)}.mtl`]
    expect(await read(`${long.join('\n')}\n${VERTICES}\nf 1 2 3 4\n`)).toEqual({ read: fans([0, 1, 2, 3]), said: {} })
  })

  it("a line that lies across a slice's edge: one of 16,384 bytes is read, a longer face is no face of an OBJ", async () => {
    // The longer one reads as a face of three corners by its first 16,384 bytes: it is refused because it was not seen whole.
    const [whole, long] = [`f 3 4 5${' '.repeat(LINE_BYTES - 7)}`, `f 3 4 5${' '.repeat(LINE_BYTES)} 1`]
    expect(await modelOf(withEdgeIn(`${VERTICES}\nf 1 2 3\n${whole}\n`, 'f 3 4 5', 2000))).toEqual(fans([0, 1, 2], [2, 3, 4]))
    expect(await refusal(withEdgeIn(`${VERTICES}\nf 1 2 3 4 5\n${long}\n`, 'f 3 4 5', 2000))).toEqual({ ok: false, why: 'not-obj' })
  })

  it('1.2 MB of f on one line is walked once, nothing of it is made but a line, and it is no face of an OBJ', async () => {
    const { file, asked } = watched(asFile(`${VERTICES}\nf${' f'.repeat(600_000)}`))
    let model: unknown
    const made = await lengthsMadeIn(async () => {
      model = (await read(file)).read
    })
    expect(model).toEqual({ ok: false, why: 'not-obj' })
    expect(bytesAsked(asked)).toBe(file.size)
    expect(made.filter((length) => length !== SLICE_BYTES)).toEqual([MARKS, LINE_BYTES])
  })
})

describe('a vertex or a face that ends in a backslash goes on in the next line', () => {
  it.each([
    ['once', 'f 1 2 \\\n3 4'],
    ['twice', 'f 1 \\\n2 \\\n3 4'],
    ['with no blank before the backslash', 'f 1 2\\\n3 4'],
    ['with Windows line ends', 'f 1 2 \\\r\n3 4\r'],
    ['with carriage returns alone for line ends', 'f 1 2 \\\r3 4\r'],
    ['into a line of blanks alone', 'f 1 2 3 4 \\\n  '],
    ['into nothing but the end of the file', 'f 1 2 3 4 \\'],
  ])('a face continued %s is one face', async (_, face) => {
    expect(await modelOf(`${VERTICES}\n${face}\n`)).toEqual(fans([0, 1, 2, 3]))
  })

  it('a vertex goes on as a face does, in every walk of the file', async () => {
    expect(await modelOf('v 0 0 \\\n0\nv 4 \\\n0 \\\n0\nv 4 2 0\nv 0 2 0\nv 2 3 0\nf 1 2 3 4\n')).toEqual(fans([0, 1, 2, 3]))
  })

  it.each([0, 1, 2, 3])("across a slice's edge that falls %i bytes into the backslash and its line end", async (into) => {
    expect(await modelOf(withEdgeIn(`${VERTICES}\nf 1 2 3\nf 3 4 \\\r\n5\n`, '\\\r\n5', into))).toEqual(fans([0, 1, 2], [2, 3, 4]))
  })

  it("a line feed that ends the second part is a line end, also where a slice's edge falls before it", async () => {
    // The first part ended in a carriage return alone: the line feed after `5` is not that carriage return's.
    expect(await modelOf(withEdgeIn(`${VERTICES}\nf 1 2 3\nf 3 4 \\\r5\nf 1 2 4\n`, '5\nf 1 2 4', 1))).toEqual(fans([0, 1, 2], [2, 3, 4], [0, 1, 3]))
  })

  it('a face of 255 corners written five to a line is read; a joined line of more than 16,384 bytes is no face of an OBJ', async () => {
    const lid = `f ${Array.from({ length: 51 }, (_, n) => [1, 2, 3, 4, 5].map((corner) => `${corner}/${n}/${n}`).join(' ')).join(' \\\n')}`
    expect(await modelOf(`${VERTICES}\n${lid}\n`)).toMatchObject({ ok: true, model: { had: 253 } })
    // Four corners and blanks: it would be read, were it not longer than a line may be.
    const long = `f 1 2 3${` \\\n${' '.repeat(100)}`.repeat(200)} 4`
    expect(long.length).toBeGreaterThan(LINE_BYTES)
    expect(await refusal(`${VERTICES}\nf 1 2 3 4\n${long}\n`)).toEqual({ ok: false, why: 'not-obj' })
  })

  it("no other line goes on: a group's name, a remark, an object, the name of a material or of a file that ends in a backslash", async () => {
    const text = `${VERTICES}\ng parts\\\nf 1 2 3 4\n# from C:\\models\\\nf 3 4 5\no thing\\\nusemtl red\\\nmtllib C:\\paints\\\nf 1 2 5\n`
    expect(await modelOf(text)).toEqual(fans([0, 1, 2, 3], [2, 3, 4], [0, 1, 4]))
  })

  it('a last line that ends in a backslash, with no line end after it, is not dropped: such a face cannot be read', async () => {
    expect(await refusal(`${VERTICES}\nf 1 2 3 4\nf 3 4 5 \\`)).toEqual({ ok: false, why: 'not-obj' })
  })

  it('whoever takes the lines is asked once whether a line goes on, however many parts it has, and takes it as one line', () => {
    const taken: string[] = []
    let asked = 0
    const lines = new Lines<never>(
      (bytes, from, to) => (taken.push(new TextDecoder().decode(bytes.subarray(from, to))), null),
      () => (asked++, true),
    )
    lines.take(new TextEncoder().encode(`${' '.repeat(100)}f 1${' \\\n2'.repeat(1000)}\nv 1 2 3\n`))
    expect(taken).toEqual([`f 1${'  2'.repeat(1000)}`, 'v 1 2 3'])
    expect(asked).toBe(1)
  })

  it('a line that lies whole in its slice is handed on in one step: of the 2,001 lines of a file as the slowest that was read (a face, vertices, halves of faces), only the one across the edge of two slices and the one that ends in a backslash go the longer way', () => {
    const longer = vi.spyOn(Lines.prototype as unknown as { ends: () => unknown }, 'ends')
    let lines = 0
    const walk = new Lines<never>(() => {
      lines++
      return null
    })
    const text = new TextEncoder().encode(`f 1 2 3\n${'v 0 0 1\n'.repeat(999)}# a folder\\\n${'f 1\n'.repeat(1000)}`)
    // The edge of the two slices lies inside a line.
    walk.take(text.subarray(0, 4003))
    walk.take(text.subarray(4003))
    walk.end()
    const steps = longer.mock.calls.length
    longer.mockRestore()
    expect(lines).toBe(2001)
    expect(steps).toBe(2)
  })
})

describe('the colours of an OBJ are those of the materials that came beside it', () => {
  const PAINTED = `mtllib paints.mtl\n${VERTICES}\nf 1 2 3\nusemtl red\nf 1 3 4\nusemtl blue\nf 3 4 5\nusemtl gone\nf 1 2 5\n`

  it('usemtl chooses the colour of the faces after it, one colour a triangle; a face with no material, or one the file does not have, is grey', async () => {
    const { read: model, said } = await read(PAINTED, besideOf({ 'notes.txt': 'words', 'paints.mtl': PAINTS }))
    expect(model).toMatchObject({ ok: true, model: { colours: Uint16Array.of(GREY, RED, BLUE, GREY) } })
    expect(said).toEqual({ took: [1] })
  })

  it('a fan takes one colour in all its triangles', async () => {
    expect(await modelOf(`${VERTICES}\nusemtl blue\nf 1 2 3 4 5\n`, besideOf({ 'paints.mtl': PAINTS }))).toMatchObject({ ok: true, model: { colours: Uint16Array.of(BLUE, BLUE, BLUE) } })
  })

  it.each(['mtllib ./materials/Paints.MTL', 'mtllib C:\\models\\paints.mtl', 'mtllib   paints.mtl  ', 'MTLLIB paints.mtl'])('the file is found by the last part of its name: %s', async (line) => {
    expect((await read(`${line}\n${VERTICES}\nusemtl red\nf 1 2 3\n`, besideOf({ 'paints.mtl': PAINTS }))).said).toEqual({ took: [0] })
  })

  it('a name with blanks in it is one name', async () => {
    expect((await read(`mtllib my paints.mtl\n${VERTICES}\nusemtl red\nf 1 2 3\n`, besideOf({ 'paints.mtl': '', 'my paints.mtl': PAINTS }))).said).toEqual({ took: [1] })
  })

  it('the first of its names that came beside it is read, and the names before it are said back', async () => {
    const text = `mtllib first.mtl\nmtllib paints.mtl\nmtllib third.mtl\n${VERTICES}\nusemtl red\nf 1 2 3\n`
    const { read: model, said } = await read(text, besideOf({ 'third.mtl': mtlText({ red: [0, 0, 1] }), 'paints.mtl': PAINTS }))
    expect(model).toMatchObject({ ok: true, model: { colours: Uint16Array.of(RED) } })
    expect(said).toEqual({ took: [1], missed: ['first.mtl'] })
  })

  it.each(['notes.txt', 'sheet.png', 'other.obj', 'paints', 'mtl', 'paints.mtl.txt'])('a name that does not end .mtl is not asked for, though a file of that name came: %s', async (name) => {
    const { read: model, said } = await read(`mtllib ${name}\n${VERTICES}\nusemtl red\nf 1 2 3\n`, besideOf({ [name]: PAINTS, 'second.txt': PAINTS }))
    expect(model).toEqual(fans([0, 1, 2]))
    expect(said).toEqual({})
  })

  it('eight of its names are looked for: a ninth is not, though its file came', async () => {
    const names = Array.from({ length: 9 }, (_, n) => `mtllib paints${n}.mtl`).join('\n')
    const { read: model, said } = await read(`${names}\n${VERTICES}\nusemtl red\nf 1 2 3\n`, besideOf({ 'paints8.mtl': PAINTS, 'second.mtl': PAINTS }))
    expect(model).toEqual(fans([0, 1, 2]))
    expect(said).toEqual({ missed: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `paints${n}.mtl`) })
  })

  it('with no file of materials beside it the model is plain, and the answer says which file was looked for', async () => {
    const { read: model, said } = await read(PAINTED, besideOf({ 'notes.txt': 'words' }))
    expect(model).toEqual(fans([0, 1, 2], [0, 2, 3], [2, 3, 4], [0, 1, 4]))
    expect(said).toEqual({ missed: ['paints.mtl'] })
  })

  it('with none of its materials in the file it is plain too, and the file is taken', async () => {
    const { read: model, said } = await read(PAINTED, besideOf({ 'paints.mtl': mtlText({ green: [0, 1, 0] }) }))
    expect(model).toEqual(fans([0, 1, 2], [0, 2, 3], [2, 3, 4], [0, 1, 4]))
    expect(said).toEqual({ took: [0] })
  })

  it('materials that have no colour of their own paint nothing: the model is plain, and the file is taken', async () => {
    const { read: model, said } = await read(PAINTED, besideOf({ 'paints.mtl': 'newmtl red\nKs 1 1 1\nnewmtl blue\nKd spectral file.rfl\n' }))
    expect(model).toEqual(fans([0, 1, 2], [0, 2, 3], [2, 3, 4], [0, 1, 4]))
    expect(said).toEqual({ took: [0] })
  })

  it('in a model that is painted, a face whose material has no colour is grey, as one with no material is', async () => {
    const text = `${VERTICES}\nusemtl red\nf 1 2 3\nusemtl bare\nf 1 3 4\n`
    expect(await modelOf(text, besideOf({ 'paints.mtl': `${PAINTS}newmtl bare\nKs 1 1 1\n` }))).toMatchObject({ ok: true, model: { colours: Uint16Array.of(RED, GREY) } })
  })

  it('a material of that very grey is a colour: its model is painted', async () => {
    expect(await modelOf(`${VERTICES}\nusemtl mid\nf 1 2 3\n`, besideOf({ 'paints.mtl': mtlText({ mid: [0.5, 0.5, 0.5] }) }))).toMatchObject({ ok: true, model: { colours: Uint16Array.of(GREY) } })
  })

  it('where none of its names is found and one file beside it ends .mtl, that one is read; where two do, none', async () => {
    const renamed = besideOf({ 'notes.txt': 'words', 'Renamed.MTL': PAINTS })
    expect(await read(PAINTED, renamed)).toMatchObject({ read: { ok: true, model: { colours: Uint16Array.of(GREY, RED, BLUE, GREY) } }, said: { took: [1], missed: ['paints.mtl'] } })
    expect((await read(`${VERTICES}\nusemtl red\nf 1 2 3\n`, renamed)).said).toEqual({ took: [1] })
    expect((await read(PAINTED, [...renamed, ...besideOf({ 'other.mtl': PAINTS })])).said).toEqual({ missed: ['paints.mtl'] })
  })

  it('two files of the name it asks for are nobody\'s: the model is plain, neither file is taken, and the answer says which file was looked for', async () => {
    const { read: model, said } = await read(PAINTED, [...besideOf({ 'paints.mtl': mtlText({ red: [0, 0, 1] }) }), ...besideOf({ 'paints.mtl': PAINTS })])
    expect(model).toEqual(fans([0, 1, 2], [0, 2, 3], [2, 3, 4], [0, 1, 4]))
    expect(said).toEqual({ twice: ['paints.mtl'] })
  })

  it('two names that differ only in the case of a letter are two names: it is painted by the file that is named as it asks, in either order of the drop', async () => {
    const asks = `mtllib Paints.mtl\n${VERTICES}\nusemtl red\nf 1 2 3\n`
    const [named, other] = [{ 'Paints.mtl': PAINTS }, { 'paints.mtl': mtlText({ red: [0, 0, 1] }) }]
    for (const files of [{ ...named, ...other }, { ...other, ...named }]) {
      const { read: model, said } = await read(asks, besideOf(files))
      expect(model).toMatchObject({ ok: true, model: { colours: Uint16Array.of(RED) } })
      expect(said).toEqual({ took: [Object.keys(files).indexOf('Paints.mtl')] })
    }
  })

  it('a file of materials is read to 1 MB: a material after that is not found, and no byte after it is asked', async () => {
    const filler = `# ${'x'.repeat(1021)}\n`.repeat(1024)
    const { file, asked } = watched(asFile(`${mtlText({ red: [1, 0, 0] })}${filler}${mtlText({ blue: [0, 0, 1] })}`))
    const model = await modelOf(`mtllib paints.mtl\n${VERTICES}\nusemtl red\nf 1 2 3\nusemtl blue\nf 1 3 4\n`, [{ name: 'paints.mtl', file }])
    expect(model).toMatchObject({ ok: true, model: { colours: Uint16Array.of(RED, GREY) } })
    expect(asked).toEqual([[0, 1_048_576]])
    // The same where the file is found as the one file of materials of its drop.
    await modelOf(`${VERTICES}\nusemtl red\nf 1 2 3\n`, [{ name: 'renamed.mtl', file }])
    expect(asked).toEqual([
      [0, 1_048_576],
      [0, 1_048_576],
    ])
  })

  it('a picture that the materials name is never looked for', async () => {
    const pictures = `newmtl red\nKd 1 0 0\nmap_Kd skin.png\nmap_Kd ../skin.png\n`
    expect((await read(`mtllib paints.mtl\n${VERTICES}\nusemtl red\nf 1 2 3\n`, besideOf({ 'paints.mtl': pictures, 'skin.png': 'a picture' }))).said).toEqual({ took: [0] })
  })

  it('200,000 lines that choose a material cost one walk each time, and one colour a triangle', async () => {
    const faces = 'usemtl red\nf 1 2 3\nusemtl blue\nf 1 3 4\n'.repeat(100_000)
    const model = await modelOf(`mtllib paints.mtl\n${VERTICES}\n${faces}`, besideOf({ 'paints.mtl': PAINTS }))
    if (!model.ok) throw new Error(model.why)
    expect(model.model.colours).toHaveLength(200_000)
    expect(new Set(model.model.colours)).toEqual(new Set([RED, BLUE]))
  })
})

describe('a file that begins as an OBJ and gives no model is refused', () => {
  const corners = (count: number): string => Array.from({ length: count }, (_, n) => (n % 5) + 1).join(' ')

  it('a face of 255 corners is the largest; one of 256 is no face of an OBJ', async () => {
    expect(await modelOf(`${VERTICES}\nf ${corners(255)}\n`)).toMatchObject({ ok: true, model: { had: 253 } })
    expect(await refusal(`${VERTICES}\nf ${corners(256)}\n`)).toEqual({ ok: false, why: 'not-obj' })
  })

  it.each([
    ['a corner past the vertices', 'f 1 2 6'],
    ['a corner past the vertices, far past', 'f 1 2 6000001'],
    ['a corner past every vertex a file may have', 'f 1 2 4294967297'],
    ['a corner of more digits than a number has', 'f 1 2 00000000003'],
    ['a corner counted from the end past the first vertex', 'f 1 2 -6'],
    ['the corner nought', 'f 1 2 0'],
    ['the corner nought from the end', 'f 1 2 -0'],
    ['a corner that is no whole number', 'f 1 2 3.5'],
    ['a corner with an exponent', 'f 1 2 1e0'],
    ['a corner that is a word', 'f f f f'],
    ['a corner that begins with a slash', 'f 1 2 /3'],
    ['a corner with a plus', 'f 1 2 +3'],
  ])('%s: no face of an OBJ', async (_, face) => {
    expect(await refusal(`${VERTICES}\n${face}\n`)).toEqual({ ok: false, why: 'not-obj' })
  })

  it('a corner that names more than a file may have of vertices is refused where it stands, by the first slice', async () => {
    const { file, asked } = watched(asFile(`${VERTICES}\nf 1 2 6000001\n${`# ${'x'.repeat(97)}\n`.repeat(12_000)}`))
    expect((await read(file)).read).toEqual({ ok: false, why: 'not-obj' })
    expect(asked).toEqual([[0, SLICE_BYTES]])
  })

  it('a corner from the end that names a vertex which comes after the face', async () => {
    expect(await refusal('v 0 0 0\nv 4 0 0\nf -1 -2 -3\nv 4 2 0\n')).toEqual({ ok: false, why: 'not-obj' })
  })

  it.each(['v 1 2', 'v', 'v 1 2 x', 'v 1 2 NaN', 'v 1 2 Infinity', 'v 1e39 0 0', 'v 1,5 0 0', `v 1.${'0'.repeat(31)} 0 0`])('a vertex written %s is not three numbers', async (vertex) => {
    expect(await refusal(`${VERTICES}\n${vertex}\nf 1 2 3\n`)).toEqual({ ok: false, why: 'not-finite' })
  })

  it.each([
    ['no face', `${VERTICES}\n`],
    ['faces of two corners and of one alone', `${VERTICES}\nf 1 2\nf 3\nf\n`],
    ['every vertex in one point', 'v 2 2 2\nv 2 2 2\nv 2 2 2\nf 1 2 3\n'],
    ['nothing but remarks', '# an OBJ\n# with nothing in it\n'],
  ])('%s: empty', async (_, text) => {
    expect(await refusal(text)).toEqual({ ok: false, why: 'empty' })
  })

  it('a file that is another at the walk for the box of its named vertices, and itself again after it, has failed', async () => {
    const once = `${VERTICES}\nv 7 7 7\nf 1 2 3 4 5\n`
    const then = once.split('v 7 7 7').join('# 7 7 7')
    let asks = 0
    const slice = (from: number, to: number): Blob => asFile(++asks === 2 ? then : once).slice(from, to)
    expect((await read({ size: once.length, slice } as unknown as Blob)).read).toEqual({ ok: false, why: 'failed' })
  })

  it('1.2 MB of lines f f f f: no OBJ by its first slice, and nothing made', async () => {
    const { file, asked } = watched(asFile('f f f f\n'.repeat(150_000)))
    let model: unknown
    const made = await lengthsMadeIn(async () => {
      model = (await read(file)).read
    })
    expect(model).toEqual({ ok: false, why: 'not-obj' })
    expect(asked).toEqual([[0, SLICE_BYTES]])
    expect(made.filter((length) => length !== SLICE_BYTES)).toEqual([MARKS, LINE_BYTES])
  })

  it('1.2 MB of lines v with no number: not a number by its first slice', async () => {
    const { file, asked } = watched(asFile('v\n'.repeat(600_000)))
    expect((await read(file)).read).toEqual({ ok: false, why: 'not-finite' })
    expect(asked).toEqual([[0, SLICE_BYTES]])
  })

  it('more triangles than are read: too many the moment the bound is passed, where the walk stops', async () => {
    const [first, fan] = [`${VERTICES}\n`, `f ${corners(255)}\n`]
    const { file, asked } = endless(first, fan, MODEL_LIMITS.bytesRead)
    let model: unknown
    const made = await lengthsMadeIn(async () => {
      model = (await read(file)).read
    })
    expect(model).toEqual({ ok: false, why: 'too-many' })
    const walked = first.length + fan.length * Math.ceil((MODEL_LIMITS.trianglesRead + 1) / 253)
    expect(asked).toHaveLength(Math.ceil(walked / SLICE_BYTES))
    expect(made.filter((length) => length !== SLICE_BYTES)).toEqual([MARKS, LINE_BYTES])
  })

  it('more vertices than are read: more than is read of one model, at the first vertex past the bound', async () => {
    const line = 'v 1 2 3\n'
    const { file, asked } = endless('', line, MODEL_LIMITS.bytesRead)
    expect((await read(file)).read).toEqual({ ok: false, why: 'too-large' })
    expect(asked).toHaveLength(Math.ceil((line.length * (3 * MODEL_LIMITS.trianglesRead + 1)) / SLICE_BYTES))
  })

  it('more bytes than are read: too many, and no byte of it is asked', async () => {
    const { file, asked } = endless('', 'v 1 2 3\n', MODEL_LIMITS.bytesRead + 1)
    expect((await read(file)).read).toEqual({ ok: false, why: 'too-many' })
    expect(asked).toEqual([])
  })

  it('a file that is another at its second walk has failed', async () => {
    const first = `${VERTICES}\n# 9 9 9\nf 1 2 3 4 5\n# 1 2 3\n`
    const facesFirst = `f 1 2 3\n${VERTICES}\n`
    const others = [
      ['a vertex that is no number', first, first.split('v 4 2 0').join('v 4 x 0')],
      ['a vertex fewer', first, first.split('v 0 2 0').join('# 0 2 0')],
      ['a vertex fewer, which no face names', first, first.split('v 2 3 0').join('# 2 3 0').split('f 1 2 3 4 5').join('f 1 2 3 4 1')],
      ['a vertex more', first, first.split('# 9 9 9').join('v 9 9 9')],
      ['a triangle fewer', first, first.split('f 1 2 3 4 5').join('f 1 2 3 4  ')],
      ['a triangle more', first, first.split('# 1 2 3').join('f 1 2 3')],
      ['its face before its vertices', first, `f 1 2 3 4 5\n# 9 9 9\n${VERTICES}\n# 1 2 3\n`],
      ['a corner past the vertices, in a file whose faces come first', facesFirst, facesFirst.split('f 1 2 3').join('f 1 2 9')],
      ['a vertex fewer at the walk for the box of the named ones', `${first}v 7 7 7\n`, `${first}# 7 7 7\n`],
      ['a corner from the end before the first vertex, in a file whose faces come first', facesFirst, facesFirst.split('f 1 2 3').join('f 1 2-1')],
    ]
    for (const [what, once, then] of others) {
      let asks = 0
      const slice = (from: number, to: number): Blob => asFile(++asks < 2 ? once : then).slice(from, to)
      expect((await read({ size: once.length, slice } as unknown as Blob)).read, what).toEqual({ ok: false, why: 'failed' })
    }
  })
})

describe('which file is an OBJ is told by its first bytes: 1,024 of them, and more while they say nothing', () => {
  /** Remarks of 64 bytes a line. */
  const remarks = (lines: number): string => `# ${'x'.repeat(61)}\n`.repeat(lines)

  it.each([
    ['vertices and faces', `${VERTICES}\nf 1 2 3\n`],
    ['remarks, then its words in capital letters', '# made by hand\n\nMTLLIB a.mtl\nO thing\nV 1 2 3\n'],
    ['a byte-order mark before it', '\uFEFFv 1 2 3\n'],
    ['a first line that is longer than the bytes looked at, after a line that says something', `g one\nv 1 2 3 ${'x'.repeat(2000)}\n`],
    ['one line that is longer than the first bytes looked at', `v 1 2 3 ${'x'.repeat(2000)}\n`],
    ['2,000 bytes of remarks and blank lines before its first word', `${'# a remark of a program\n\n'.repeat(80)}v 1 2 3\n`],
    ['one remark of 1,100 bytes before its first word', `# ${'x'.repeat(1100)}\nv 1 2 3\n`],
    ['1,100 line ends before its first word', `${'\n'.repeat(1100)}v 1 2 3\n`],
    ['65,000 bytes of remarks before its first word', `${remarks(1015)}v 1 2 3\n`],
    ['the words of its curves and of how it is shown', 'cstype bezier\ndeg 3\nusemap none\nmaplib a.map\nshadow_obj s.obj\ncall a.obj\nv 1 2 3\n'],
    ['a face that goes on in the next line after a backslash', `${VERTICES}\nf 1 2 \\\n3 4\n`],
    ['one line with no line end', 'v 1 2 3'],
  ])('%s', async (_, text) => {
    expect(await beginsObj(asFile(text))).toBe(true)
  })

  it.each(['cstype rat bspline', 'usemap none', 'maplib a.map', 'shadow_obj s.obj', 'SHADOW_OBJ s.obj', 'trace_obj t.obj', 'call a.obj', 'mg 1 0.5', 'lod 2', 'bevel on', 'c_interp off', 'd_interp off', 'ctech cparm 0.5', 'stech cspace 1', 'csh -ls'])(
    'a file whose first line is of a rarer word of the form: %s',
    async (line) => {
      expect(await beginsObj(asFile(`${line}\n${VERTICES}\nf 1 2 3\n`))).toBe(true)
    },
  )

  it.each(['l 1 2 \\\n3 4', 'vt 0.5 \\\r\n0.5', 'g a part \\\nof two lines'])('a file whose first line is no vertex and no face and goes on after a backslash is an OBJ, and is read: %j', async (first) => {
    const text = `${first}\n${VERTICES}\nf 1 2 3\n`
    expect(await beginsObj(asFile(text))).toBe(true)
    expect(await modelOf(text)).toEqual(fans([0, 1, 2]))
  })

  it.each([
    ['a backslash', '\\\n'],
    ['a backslash, where CR LF ends a line', '\\\r\n'],
    ['blanks and a backslash', '  \\\n'],
    ['two backslashes', '\\\\\n'],
    ['a letter that is no word of an OBJ and a backslash', 'x\\\n'],
  ])(
    'a line that begins with no word of an OBJ does not go on after its backslash: a face, three vertices and then nothing but %s to its end is no OBJ, told by five lines of its first 1,024 bytes whether it holds 8,192 bytes or 8,000,000',
    async (_, line) => {
      const handedOn = vi.spyOn(Lines.prototype as unknown as { said: () => unknown }, 'said')
      const steps: number[] = []
      for (const bytes of [8192, 8_000_000]) {
        handedOn.mockClear()
        const { file, asked } = watched(asFile(`f 1 2 3\nv 0 0 0\nv 1 0 0\nv 0 1 0\n${line.repeat(bytes / line.length)}`))
        expect(await beginsObj(file)).toBe(false)
        expect(asked).toEqual([[0, 1024]])
        steps.push(handedOn.mock.calls.length)
      }
      handedOn.mockRestore()
      expect(steps).toEqual([5, 5])
    },
  )

  it('one that holds curves and no face is an OBJ with nothing in it to draw', async () => {
    const curve = `cstype bezier\ndeg 3\n${VERTICES}\ncurv 0 1 1 2 3 4\nparm u 0 1\nend\n`
    expect(await beginsObj(asFile(curve))).toBe(true)
    expect(await refusal(curve)).toEqual({ ok: false, why: 'empty' })
  })

  it.each([
    ['remarks alone', remarks(2000)],
    ['one line that never ends', 'x'.repeat(128_000)],
  ])('65,536 bytes are asked at the most, by heads of 1,024, of a file that says nothing: %s', async (_, text) => {
    const { file, asked } = watched(asFile(text))
    expect(await beginsObj(file)).toBe(false)
    expect(asked).toEqual(Array.from({ length: 64 }, (_, nth) => [1024 * nth, 1024 * (nth + 1)]))
  })

  it('a file that hands out no byte, whatever size it says, is no OBJ, and is asked once for each head of its size', async () => {
    let asks = 0
    const slice = (): Blob => (asks++, new Blob([]))
    expect(await beginsObj({ size: 5000, slice } as unknown as Blob)).toBe(false)
    expect(asks).toBe(5)
  })

  it('a file that says in its first 1,024 bytes that it is no OBJ is asked for no more', async () => {
    const { file, asked } = watched(asFile(`${remarks(10)}${textStl(ball(20, 11))}`))
    expect(await beginsObj(file)).toBe(false)
    expect(asked).toEqual([[0, 1024]])
  })

  it.each([
    ['a text STL', textStl(cube())],
    ['a PLY', 'ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nend_header\n'],
    ["a glTF's JSON", '{ "asset": { "version": "2.0" }, "meshes": [] }'],
    ['a binary glTF', 'glTF\x02\x00\x00\x00\x40\x00\x00\x00v 1 2 3\nf 1 2 3\n'],
    ['a zip, as a 3MF is', 'PK\x03\x04\x14\x00\x00\x00\x08\x00v 1 2 3\nf 1 2 3\n'],
    ['an OBJ with a line of no kind of its own in its first bytes', `${VERTICES}\nvertices 5\nf 1 2 3\n`],
    ['a word that only begins as one of an OBJ', 'vertex 1 2 3\n'],
    ['remarks alone', '# nothing\n# is said\n'],
    ['65,536 bytes of remarks before its first word', `${remarks(1024)}v 1 2 3\n`],
    ['2,000 bytes of remarks before a line that holds a byte of nought', `${remarks(32)}v 1 2 3 \x00\nf 1 1 1\n`],
    ['no byte', ''],
  ])('not %s', async (_, text) => {
    expect(await beginsObj(asFile(text))).toBe(false)
  })

  it('not a binary STL, whatever its first bytes say: its triangles are no lines of an OBJ', async () => {
    const stl = new Uint8Array(await binaryStl(ball(20, 11)).arrayBuffer())
    stl.set(new TextEncoder().encode('v 1 2 3\nf 1 2 3\n'))
    const { file, asked } = watched(new Blob([stl]))
    expect(await beginsObj(file)).toBe(false)
    expect(asked).toEqual([[0, 1024]])
  })
})
