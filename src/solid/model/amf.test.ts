import { afterEach, describe, expect, it, vi } from 'vitest'
import { AMF_LIMITS, beginsAmf, readAmf } from './amf'
import type { ModelBody } from './index'
import { answerTo } from './jobs'
import { MODEL_LIMITS } from './limits'
import { PLACED_LIMITS } from './placed'
import { bodyOfStored, writeStored } from './stored'
import type { FileRead } from './stored'
import { amfColour, amfObject, amfXml, constellation, instance, plainAmf, zippedAmf } from './testing/amfFile'
import type { Volume } from './testing/amfFile'
import { countingSteps, rowsOfThousandNames } from './testing/counted'
import { binaryStl, cube } from './testing/figures'
import { lengthsMadeIn } from './testing/made'
import { BLUE, colourOf, GREEN, GREY, RED, spread } from './testing/seen'
import { MODEL_PART, modelXml, threeMf } from './testing/threeMfFile'
import { deflated, textBytes, zipOf } from './testing/zipFile'

afterEach(() => {
  vi.restoreAllMocks()
})

const read = (inside: string): Promise<FileRead> => readAmf(plainAmf(amfXml(inside)))

/** What the page draws of a file that is read. */
async function bodyOf(inside: string | Blob): Promise<ModelBody> {
  const model = typeof inside === 'string' ? await read(inside) : await readAmf(inside)
  if (!model.ok) throw new Error(model.why)
  return bodyOfStored(writeStored(model.model))!
}

/** Four wide, two from the front of the bed to its back, one tall. */
const slab = cube().map((value, at) => value * [4, 2, 1][at % 3])
const TRIANGLE = [0, 0, 0, 1, 0, 0, 0, 1, 0]
/** The same triangle, so many to the right. */
const triangleAt = (x: number): number[] => TRIANGLE.map((value, at) => (at % 3 === 0 ? value + x : value))
const solid = (id: number | null, corners: ArrayLike<number>): string => amfObject(id, [{ corners }])
const [RED_SAID, GREEN_SAID, BLUE_SAID] = [amfColour(1, 0, 0), amfColour(0, 1, 0), amfColour(0, 0, 1)]

describe('an AMF is read: every object, where the file puts it', () => {
  it('with Z up, as a 3MF is: what is tall in the file is tall on the drawing', async () => {
    expect(await bodyOf(solid(1, slab))).toMatchObject({ triangles: 12, had: 12, width: 1, depth: 0.5, height: 0.25, plain: true })
  })

  it('as the one entry of a zip: the same model, whatever the case of the letters its name ends in', async () => {
    const xml = amfXml(solid(1, slab))
    const plain = await bodyOf(plainAmf(xml))
    expect(await bodyOf(await zippedAmf(xml))).toEqual(plain)
    expect(await bodyOf(await zippedAmf(xml, 'Folder/A PART.AMF'))).toEqual(plain)
  })

  it('two objects and no constellation: each is placed as it is', async () => {
    const body = await bodyOf(solid(1, cube(10)) + solid(2, cube(10).map((value, at) => (at % 3 === 0 ? value + 30 : value))))
    expect(body).toMatchObject({ triangles: 24, width: 1, depth: 0.25, height: 0.25 })
    expect(spread(body, 0, 0, 12)).toEqual([-0.5, -0.25])
    expect(spread(body, 0, 12, 24)).toEqual([0.25, 0.5])
  })

  it('a constellation places copies of an object, each moved as its instance says, and the object is not placed once more by itself', async () => {
    const body = await bodyOf(solid(1, cube(10)) + constellation(2, [instance(1), instance(1, { deltax: 30, deltay: 0, deltaz: 0 })]))
    expect(body).toMatchObject({ triangles: 24, width: 1, depth: 0.25, height: 0.25 })
    expect(spread(body, 0, 12, 24)).toEqual([0.25, 0.5])
  })

  it.each([
    ['a quarter about z: what was wide is deep', { rz: 90 }, { width: 0.5, depth: 1, height: 0.25 }],
    ['a quarter about x: what was deep is tall', { rx: 90 }, { width: 1, depth: 0.25, height: 0.5 }],
    ['a quarter about y: what was wide is tall', { ry: 90 }, { width: 0.25, depth: 0.5, height: 1 }],
    ['about x first and then about z', { rz: 90, rx: 90 }, { width: 0.25, depth: 1, height: 0.5 }],
  ])('an instance that is turned %s', async (_, put, box) => {
    expect(await bodyOf(solid(1, slab) + constellation(2, [instance(1, put)]))).toMatchObject(box)
  })

  it('a constellation of constellations: copies of copies', async () => {
    const pair = constellation(2, [instance(1), instance(1, { deltax: 30 })])
    const body = await bodyOf(solid(1, cube(10)) + pair + constellation(3, [instance(2), instance(2, { deltaz: 30 })]))
    expect(body).toMatchObject({ triangles: 48, width: 1, depth: 0.25, height: 1 })
  })

  it('an object with no id is placed as any other', async () => {
    expect(await bodyOf(solid(null, cube()) + solid(null, slab))).toMatchObject({ triangles: 24 })
  })

  it('what the reader does not know is stepped over: what the file says of itself, curved corners and edges, textures', async () => {
    const more = '<metadata type="name">A part</metadata>'
    const curved = amfObject(1, [{ corners: cube(), cornerPaint: () => '<normal><nx>0</nx><ny>0</ny><nz>1</nz></normal>', paint: () => '<texmap rtexid="1" gtexid="1" btexid="1"><utex1>0</utex1></texmap>' }], more)
    const withEdge = curved.replace('</vertices>', '<edge><v1>0</v1><dx1>1</dx1><dy1>0</dy1><dz1>0</dz1><v2>1</v2><dx2>1</dx2><dy2>0</dy2><dz2>0</dz2></edge></vertices>')
    expect(await read(more + withEdge + '<texture id="1" width="1" height="1" depth="1" type="grayscale">AA==</texture>')).toMatchObject({ ok: true, model: { had: 12 } })
  })
})

describe('the triangles of everything an AMF places are reckoned before one copy is made', () => {
  const heavy = `<object id="1"><mesh><vertices>${[0, 1, 2].map((n) => `<vertex><coordinates><x>${n % 2}</x><y>${n >> 1}</y><z>${n >> 1}</z></coordinates></vertex>`).join('')}</vertices><volume>${'<triangle><v1>0</v1><v2>1</v2><v3>2</v3></triangle>'.repeat(100_000)}</volume></mesh></object>`
  const ten = (id: number): string[] => Array.from({ length: 10 }, (_, n) => instance(id, { deltax: n }))

  it('ten copies of ten copies of 100,000 triangles: too many, with their count, and nothing is made by that count', async () => {
    const file = plainAmf(amfXml(heavy + constellation(2, ten(1)) + constellation(3, ten(2))))
    let model: FileRead | undefined
    const made = await lengthsMadeIn(async () => {
      model = await readAmf(file)
    })
    expect(model?.ok ? `a model of ${model.model.had} triangles` : model).toEqual({ ok: false, why: 'too-many', had: 10_000_000 })
    // The largest thing made is one block of placings: 4,096 rows of thirteen numbers.
    expect(Math.max(...made)).toBe(13 * 4096)
  })

  it('one copy of them is read', async () => {
    expect(await read(heavy)).toMatchObject({ ok: true, model: { had: 100_000 } })
  })

  it('10,000 volumes of no triangle, each of a material of its own, wait for no material and make nothing: the model is the cube beside them', async () => {
    const empty = Array.from({ length: 10_000 }, (_, n): Volume => ({ corners: [], says: ` materialid="${n + 1}"` }))
    let model: FileRead | undefined
    const made = await lengthsMadeIn(async () => {
      model = await read(amfObject(1, [...empty, { corners: cube() }]))
    })
    expect(model).toMatchObject({ ok: true, model: { had: 12 } })
    // Nothing is made for a volume: the largest thing is the one block of placings in which the object is put as it is.
    expect(Math.max(...made)).toBe(13 * 4096)
  })

  it('a triangle under thirteen constellations that each hold the one before, then 1,414 by 1,414 times: too many objects to enter, and the laying takes no step', async () => {
    const chain = Array.from({ length: 13 }, (_, n) => constellation(n + 2, [instance(n + 1)])).join('')
    const many = (id: number, of: number): string => constellation(id, Array.from({ length: 1414 }, (_, n) => instance(of, { deltax: n })))
    const steps = countingSteps(5000)
    // 1,999,396 triangles, inside what is read, and each of them sixteen objects deep.
    expect(await read(solid(1, TRIANGLE) + chain + many(15, 14) + many(16, 15))).toEqual({ ok: false, why: 'too-many' })
    // One for each instance that the walk read.
    expect(steps()).toBe(13 + 2 * 1414)
  })

  it(`a constellation of ${PLACED_LIMITS.placings - 1} instances is read and one of ${PLACED_LIMITS.placings} is too large: the constellation is itself put once, and all that is put is counted together`, async () => {
    const crowd = (instances: number): string => solid(1, TRIANGLE) + constellation(2, Array.from({ length: instances }, () => instance(1)))
    expect(await read(crowd(PLACED_LIMITS.placings - 1))).toMatchObject({ ok: true, model: { had: PLACED_LIMITS.placings - 1 } })
    expect(await read(crowd(PLACED_LIMITS.placings))).toEqual({ ok: false, why: 'too-large' })
  })

  it('constellations that hold each other are placed by nothing; one that is reached from outside is refused where it lies too deep', async () => {
    const ring = constellation(2, [instance(3)]) + constellation(3, [instance(2)])
    expect(await read(solid(1, cube()) + ring)).toMatchObject({ ok: true, model: { had: 12 } })
    expect(await read(solid(1, cube()) + ring + constellation(4, [instance(2)]))).toEqual({ ok: false, why: 'not-amf' })
  })

  it(`constellations ${PLACED_LIMITS.depth} deep in each other are read, one deeper are not`, async () => {
    const nested = (depth: number): string => solid(depth, cube()) + Array.from({ length: depth - 1 }, (_, n) => constellation(n + 1, [instance(n + 2)])).join('')
    expect(await read(nested(PLACED_LIMITS.depth))).toMatchObject({ ok: true, model: { had: 12 } })
    expect(await read(nested(PLACED_LIMITS.depth + 1))).toEqual({ ok: false, why: 'not-amf' })
  })

  it.each([
    [`${PLACED_LIMITS.objects + 1} objects`, Array.from({ length: PLACED_LIMITS.objects + 1 }, (_, n) => `<object id="${n}"/>`).join('')],
    [`${PLACED_LIMITS.placings + 1} instances`, solid(1, cube()) + constellation(2, Array.from({ length: PLACED_LIMITS.placings + 1 }, () => instance(1)))],
    [`${AMF_LIMITS.materials + 1} materials`, solid(1, cube()) + Array.from({ length: AMF_LIMITS.materials + 1 }, (_, n) => `<material id="${n}"/>`).join('')],
    [`volumes that wait for ${AMF_LIMITS.materials + 1} materials`, amfObject(1, Array.from({ length: AMF_LIMITS.materials + 1 }, (_, n): Volume => ({ corners: TRIANGLE, says: ` materialid="${n}"` })))],
  ])('%s: too large', async (_, inside) => {
    expect(await read(inside)).toEqual({ ok: false, why: 'too-large' })
  })

  it(`${AMF_LIMITS.materials} materials, each wanted by a volume, are read`, async () => {
    const volumes = Array.from({ length: AMF_LIMITS.materials }, (_, n): Volume => ({ corners: TRIANGLE, says: ` materialid="${n}"` }))
    expect(await read(amfObject(1, volumes) + volumes.map((_, n) => `<material id="${n}">${RED_SAID}</material>`).join(''))).toMatchObject({ ok: true, model: { had: AMF_LIMITS.materials } })
  })
})

describe('a name is held against the elements that are read where it lies, and no others', () => {
  it.each([
    ['in the outermost element, where an object, a material and a constellation are read', (elements: string): string => elements, 3000],
    ['in an instance, where its six numbers are read', (elements: string): string => `<constellation id="2"><instance objectid="1">${elements}</instance></constellation>`, 6000],
    ['in a number', (elements: string): string => `<constellation id="2"><instance objectid="1"><deltax>${elements}</deltax></instance></constellation>`, 0],
    ['in an element that is not read', (elements: string): string => `<metadata>${elements}</metadata>`, 0],
  ])('a thousand elements that no reader knows cost so many rows %s', async (_, around, rows) => {
    expect(await rowsOfThousandNames((elements) => read(around(elements)))).toBe(rows)
  })
})

describe('an AMF in its colours', () => {
  it('a file with no colours is plain', async () => {
    const model = await read(solid(1, cube()))
    expect(model.ok && model.model.colours).toBeUndefined()
  })

  it('a material paints the volumes that name it, though it is written after them', async () => {
    const object = amfObject(1, [
      { corners: TRIANGLE, says: ' materialid="2"' },
      { corners: triangleAt(2), says: ' materialid="3"' },
    ])
    const body = await bodyOf(object + `<material id="3">${BLUE_SAID}</material><material id="2"><metadata type="name">Red</metadata>${RED_SAID}</material>`)
    expect(body.plain).toBe(false)
    expect([colourOf(body, 0), colourOf(body, 1)]).toEqual([RED, BLUE])
  })

  it("a triangle's own colour stands before its corners', theirs before its volume's, that before its object's, and that before its material's", async () => {
    const red = (): string => RED_SAID
    const painted = amfObject(
      1,
      [
        { corners: TRIANGLE, says: ' materialid="2"' },
        { corners: [...triangleAt(2), ...triangleAt(4)], before: BLUE_SAID, paint: (n) => (n === 1 ? RED_SAID : '') },
        { corners: [...triangleAt(6), ...triangleAt(8)], before: BLUE_SAID, cornerPaint: red, paint: (n) => (n === 1 ? GREEN_SAID : '') },
      ],
      GREEN_SAID,
    )
    const bare = amfObject(3, [{ corners: triangleAt(10), says: ' materialid="2"' }, { corners: triangleAt(12) }])
    const body = await bodyOf(painted + bare + `<material id="2">${RED_SAID}</material>`)
    // The object's green, not the material's red; the volume's blue; the triangle's red; the corners' red; the triangle's green; the material's red; and a bare one.
    expect(Array.from({ length: 7 }, (_, triangle) => colourOf(body, triangle))).toEqual([GREEN, BLUE, RED, RED, GREEN, RED, GREY])
  })

  it("a colour written at the end of what it paints paints it all the same: an object's after its mesh, a volume's after its triangles", async () => {
    const late = amfObject(1, [{ corners: TRIANGLE }]).replace('</object>', `${GREEN_SAID}</object>`) + amfObject(2, [{ corners: triangleAt(2) }]).replace('</volume>', `${BLUE_SAID}</volume>`)
    const body = await bodyOf(late)
    expect([colourOf(body, 0), colourOf(body, 1)]).toEqual([GREEN, BLUE])
  })

  it("a triangle whose corners have three colours is their mean; where one corner has none, the triangle is its volume's", async () => {
    const three = [RED_SAID, GREEN_SAID, BLUE_SAID]
    const body = await bodyOf(amfObject(1, [{ corners: [...TRIANGLE, ...triangleAt(2)], before: BLUE_SAID, cornerPaint: (corner) => (corner === 5 ? '' : three[corner % 3]) }]))
    // A third of each colour, as 5, 6 and 5 bits give it back.
    expect([colourOf(body, 0), colourOf(body, 1)]).toEqual([[82, 85, 82], BLUE])
  })

  it('a colour is held between 0 and 1; one that is a formula and no number is no colour', async () => {
    const body = await bodyOf(amfObject(1, [{ corners: TRIANGLE }], amfColour(1.5, -0.5, 0.5)))
    expect(colourOf(body, 0)).toEqual([255, 0, 132])
    const formula = await read(amfObject(1, [{ corners: TRIANGLE }], '<color><r>sin(x)</r><g>0</g><b>0</b></color>'))
    expect(formula.ok && formula.model.colours).toBeUndefined()
  })

  it('parts too large to be written as numbers, one above and one below, are held as any others: all the red and no green', async () => {
    const body = await bodyOf(amfObject(1, [{ corners: TRIANGLE }], '<color><r>1e400</r><g>-1e400</g><b>0.5</b></color>'))
    expect(colourOf(body, 0)).toEqual([255, 0, 132])
  })

  it("each copy of an object keeps the object's colours", async () => {
    const body = await bodyOf(amfObject(1, [{ corners: TRIANGLE, before: RED_SAID }]) + constellation(2, [instance(1), instance(1, { deltax: 3 })]))
    expect([colourOf(body, 0), colourOf(body, 1)]).toEqual([RED, RED])
  })
})

describe('an AMF that gives no model says why', () => {
  const corner = (x: string, y: string, z: string): string => `<vertex><coordinates>${x}${y}${z}</coordinates></vertex>`
  const corners = corner('<x>0</x>', '<y>0</y>', '<z>0</z>') + corner('<x>1</x>', '<y>0</y>', '<z>0</z>') + corner('<x>0</x>', '<y>1</y>', '<z>0</z>')
  const object = (vertices: string, triangles: string, id = 1): string => `<object id="${id}"><mesh><vertices>${vertices}</vertices><volume>${triangles}</volume></mesh></object>`
  const triangle = '<triangle><v1>0</v1><v2>1</v2><v3>2</v3></triangle>'

  it.each([
    ['a triangle that names a corner its object does not have', object(corners, '<triangle><v1>0</v1><v2>1</v2><v3>3</v3></triangle>'), 'not-amf'],
    ['a triangle that names a corner of the object before it', object(corners, triangle) + object('', triangle, 2), 'not-amf'],
    ['a triangle with two corners', object(corners, '<triangle><v1>0</v1><v2>1</v2></triangle>'), 'not-amf'],
    ['a corner that is no whole number', object(corners, '<triangle><v1>0</v1><v2>1.0</v2><v3>2</v3></triangle>'), 'not-amf'],
    ['a corner whose place is no number', object(corners + corner('<x>one</x>', '<y>0</y>', '<z>0</z>'), triangle), 'not-finite'],
    ['a corner with no z', object(corners + corner('<x>1</x>', '<y>0</y>', ''), triangle), 'not-finite'],
    ['a number longer than a number is', object(corners + corner(`<x>1.${'0'.repeat(40)}</x>`, '<y>0</y>', '<z>0</z>'), triangle), 'not-finite'],
    ['a number in two words', object(corners + corner('<x>1 5</x>', '<y>0</y>', '<z>0</z>'), triangle), 'not-finite'],
    ['a number with a CDATA section in it', object(corners + corner('<x>1<![CDATA[5]]></x>', '<y>0</y>', '<z>0</z>'), triangle), 'not-finite'],
    ['a number with an element in it', object(corners + corner('<x>1<a/>2</x>', '<y>0</y>', '<z>0</z>'), triangle), 'not-finite'],
    ['an instance that names no object', object(corners, triangle) + '<constellation id="2"><instance><deltax>1</deltax></instance></constellation>', 'not-amf'],
    ['an instance of an object that the file does not have', object(corners, triangle) + constellation(2, [instance(7)]), 'not-amf'],
    ['an instance that is moved by no number', object(corners, triangle) + '<constellation id="2"><instance objectid="1"><deltax>far</deltax></instance></constellation>', 'not-finite'],
    ['an instance that is moved by a number with an element in it', object(corners, triangle) + '<constellation id="2"><instance objectid="1"><deltax>1<a/>2</deltax></instance></constellation>', 'not-finite'],
    ['an instance that is turned by a number with an element after it', object(corners, triangle) + '<constellation id="2"><instance objectid="1"><rz>90<a/></rz></instance></constellation>', 'not-finite'],
    ['two objects of one id', object(corners, triangle) + object(corners, triangle), 'not-amf'],
    ['an object and a constellation of one id', object(corners, triangle) + constellation(1, [instance(1)]), 'not-amf'],
    ['two materials of one id', object(corners, triangle) + '<material id="2"/><material id="2"/>', 'not-amf'],
    ['no object', '<metadata type="name">Nothing</metadata>', 'empty'],
    ['an object with no triangle', object(corners, ''), 'empty'],
    ['a constellation of nothing but an object with no triangle', object(corners, '') + constellation(2, [instance(1)]), 'empty'],
  ])('%s', async (_, inside, why) => {
    expect(await read(inside)).toEqual({ ok: false, why })
  })

  it('XML of another kind, XML that declares a document type, and XML that ends inside an element', async () => {
    const whole = amfXml(object(corners, triangle))
    expect(await readAmf(plainAmf(whole.replace('<amf ', '<svg ').replace('</amf>', '</svg>')))).toEqual({ ok: false, why: 'not-amf' })
    expect(await readAmf(plainAmf(whole.replace('<amf ', '<!DOCTYPE amf [<!ENTITY a "aaaa">]><amf ')))).toEqual({ ok: false, why: 'not-amf' })
    expect(await readAmf(plainAmf(whole.slice(0, -10)))).toEqual({ ok: false, why: 'not-amf' })
    expect(await readAmf(await zippedAmf(whole.slice(0, -10)))).toEqual({ ok: false, why: 'not-amf' })
  })

  it('a zip of more than the one file, a zip whose file is not named as an AMF, and a zip that is torn', async () => {
    const xml = textBytes(amfXml(object(corners, triangle)))
    expect(await readAmf(zipOf([{ name: 'part.amf', bytes: xml }, { name: 'more.amf', bytes: xml }]))).toEqual({ ok: false, why: 'not-amf' })
    expect(await readAmf(zipOf([{ name: 'part.xml', bytes: xml }]))).toEqual({ ok: false, why: 'not-amf' })
    // A zip that begins as a zipped AMF and also holds a 3MF's model is the AMF reader's, and is none: a zipped AMF is one file.
    expect(await readAmf(zipOf([{ name: 'part.amf', bytes: xml }, { name: MODEL_PART, bytes: textBytes(modelXml('', [])) }]))).toEqual({ ok: false, why: 'not-amf' })
    const packed = await deflated(xml)
    expect(await readAmf(zipOf([{ name: 'part.amf', bytes: packed.fill(0xff, 20, 40), packing: 8 }]))).toEqual({ ok: false, why: 'failed' })
  })

  it('a file of more bytes than are read of a model is not walked at all', async () => {
    const begins = plainAmf(amfXml(object(corners, triangle)))
    const asked: number[] = []
    const slice = (from: number, to: number): Blob => {
      asked.push(from)
      return begins.slice(from, to)
    }
    expect(await readAmf({ size: MODEL_LIMITS.bytesRead + 1, slice } as unknown as Blob)).toEqual({ ok: false, why: 'too-large' })
    // Its beginning alone was asked for, to see whether it is a zip.
    expect(asked).toEqual([0])
  })
})

describe('a file is told as an AMF by how it begins', () => {
  const xml = amfXml(solid(1, cube()))

  it.each([
    ['XML whose outermost element is amf', (): Blob => plainAmf(xml)],
    ['the same after a byte-order mark and a comment', (): Blob => new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), xml.replace('<amf ', '<!-- made by a case -->\n<amf ')])],
    ['amf with nothing before it', (): Blob => plainAmf('<amf><object id="1"/></amf>')],
    ['amf after blanks and the ends of lines', (): Blob => plainAmf(' \t\r\n<amf><object id="1"/></amf>')],
    ['a zip whose first file is named as an AMF', (): Promise<Blob> => zippedAmf(xml)],
    ['the same in capital letters', (): Promise<Blob> => zippedAmf(xml, 'PART.AMF')],
    ["a zip whose first file is named as an AMF and whose second is a 3MF's model", (): Blob => zipOf([{ name: 'part.amf', bytes: textBytes(xml) }, { name: MODEL_PART, bytes: textBytes(modelXml('', [])) }])],
  ])('%s', async (_, file) => {
    expect(await beginsAmf(await file())).toBe(true)
  })

  it.each([
    ['XML of another kind', (): Blob => plainAmf(xml.replace('<amf ', '<amfx '))],
    ['a 3MF', (): Promise<Blob> => threeMf(modelXml('', []), MODEL_PART)],
    ['a zip whose second file is named as an AMF', (): Blob => zipOf([{ name: MODEL_PART, bytes: textBytes(modelXml('', [])) }, { name: 'part.amf', bytes: textBytes(xml) }])],
    ['a binary STL', (): Blob => binaryStl(cube())],
    ['a text STL', (): Blob => new Blob(['solid part\nendsolid part\n'])],
    ['a text STL that is named <amf>', (): Blob => new Blob(['solid <amf>\nendsolid <amf>\n'])],
    ['a glTF whose maker is named <amf>', (): Blob => new Blob(['{"asset":{"version":"2.0","generator":"made by <amf> writer"}}'])],
    ['an OBJ whose remark says <amf>', (): Blob => new Blob(['# <amf>\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'])],
    ['an amf that begins after more than is looked at', (): Blob => plainAmf(xml.replace('<amf ', `<!--${' '.repeat(AMF_LIMITS.headBytes)}-->\n<amf `))],
    ['nothing', (): Blob => new Blob([])],
  ])('not %s', async (_, file) => {
    expect(await beginsAmf(await file())).toBe(false)
  })
})

describe('the worker answers an AMF with its stored form', () => {
  const answer = async (file: Blob): Promise<ModelBody | string> => {
    const said = await answerTo({ n: 1, ask: 'read', file })
    if (said.ask !== 'read') throw new Error('another answer')
    return 'stored' in said ? bodyOfStored(said.stored)! : said.why
  }

  it('plain and zipped, painted where the file has colours', async () => {
    const xml = amfXml(amfObject(1, [{ corners: cube(), before: RED_SAID }]))
    expect(await answer(plainAmf(xml))).toMatchObject({ triangles: 12, plain: false })
    expect(await answer(await zippedAmf(xml))).toMatchObject({ triangles: 12, plain: false })
    expect(await answer(plainAmf(amfXml(solid(1, cube()))))).toMatchObject({ triangles: 12, plain: true })
  })

  it('a refusal says why, and a zip that is no AMF still goes to the reader of 3MF', async () => {
    expect(await answer(plainAmf(amfXml('')))).toBe('empty')
    expect(await answer(zipOf([{ name: 'words.txt', bytes: textBytes('words') }]))).toBe('not-3mf')
  })
})
