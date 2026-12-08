import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelBody } from './index'
import { answerTo } from './jobs'
import { MODEL_LIMITS } from './limits'
import { bodyOfStored, LATTICE, writeStored } from './stored'
import type { FileRead } from './stored'
import { countingSteps, rowsOfThousandNames } from './testing/counted'
import { ball, cube } from './testing/figures'
import { lengthsMadeIn } from './testing/made'
import { BLUE, colourOf, GREEN, GREY, RED, spread } from './testing/seen'
import { holdingObject, meshObject, MODEL_PART, modelXml, threeMf } from './testing/threeMfFile'
import type { Part, Put } from './testing/threeMfFile'
import { deflated, textBytes, watched, zipOf } from './testing/zipFile'
import { readThreeMf, THREEMF_LIMITS } from './threemf'
import { XmlWalk } from './xml'
import { directoryOf, EntriesByName, ZIP_LIMITS } from './zip'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const read = async (resources: string, items: Put[]): Promise<FileRead> => readThreeMf(await threeMf(modelXml(resources, items)))

/** What the page draws of a file that is read. */
async function bodyOf(resources: string, items: Put[]): Promise<ModelBody> {
  const model = await read(resources, items)
  if (!model.ok) throw new Error(model.why)
  return bodyOfStored(writeStored(model.model))!
}

const moved = (x: number, y: number, z: number): string => `1 0 0 0 1 0 0 0 1 ${x} ${y} ${z}`
/** A quarter turn about the axis that points up: what lay along x lies along y. */
const QUARTER_TURN = '0 1 0 -1 0 0 0 0 1 0 0 0'

/** Four wide, two from the front of the bed to its back, one tall. */
const slab = cube().map((value, at) => value * [4, 2, 1][at % 3])

const RED_AND_BLUE = '<basematerials id="5"><base name="Red" displaycolor="#FF0000"/><base name="Blue" displaycolor="#0000FFFF"/></basematerials>'
const GREEN_AND_RED = '<m:colorgroup id="6"><m:color color="#00FF00"/><m:color color="#ff0000"/></m:colorgroup>'

describe('a 3MF is read: every object of its build, placed as the file says', () => {
  it('with Z up, as an STL is: its top is up, and the front of the bed faces the reader', async () => {
    const model = await read(meshObject(1, [0, 0, 0, 4, 0, 0, 0, 2, 1]), [[1]])
    if (!model.ok) throw new Error(model.why)
    expect(model.model).toMatchObject({ box: [1, 0.5, 0.25], had: 1 })
    const quarter = Math.round(LATTICE / 4)
    expect(Array.from(model.model.corners)).toEqual([0, 0, 2 * quarter, LATTICE, 0, 2 * quarter, 0, quarter, 0])
  })

  it('two objects stand in one model, each where the build puts it', async () => {
    const body = await bodyOf(meshObject(1, cube(10)) + meshObject(2, cube(10)), [[1], [2, moved(30, 0, 0)]])
    expect(body).toMatchObject({ triangles: 24, had: 24, width: 1, depth: 0.25, height: 0.25, plain: true })
    expect(spread(body, 0, 0, 12)).toEqual([-0.5, -0.25])
    expect(spread(body, 0, 12, 24)).toEqual([0.25, 0.5])
  })

  it('an object that holds another twice is that object twice, each copy moved as its component says and then as the build says', async () => {
    // A tower of two cubes, one 20 above the other, put 30 to the right of a cube that stands alone: 40 wide, 10 deep, 30 tall.
    const tower = holdingObject(2, [[1], [1, moved(0, 0, 20)]])
    const body = await bodyOf(meshObject(1, cube(10)) + tower, [[2, moved(30, 0, 0)], [1]])
    expect(body).toMatchObject({ triangles: 36, had: 36, width: 1, depth: 0.25, height: 0.75 })
    expect(spread(body, 0, 0, 24)).toEqual([0.25, 0.5])
    expect(spread(body, 1, 0, 12)).toEqual([0, 0.25])
    expect(spread(body, 1, 12, 24)).toEqual([0.5, 0.75])
    expect(spread(body, 0, 24, 36)).toEqual([-0.5, -0.25])
    expect(spread(body, 1, 24, 36)).toEqual([0, 0.25])
  })

  it('a build item that is turned: what was wide is deep', async () => {
    expect(await bodyOf(meshObject(1, slab), [[1]])).toMatchObject({ width: 1, depth: 0.5, height: 0.25 })
    expect(await bodyOf(meshObject(1, slab), [[1, QUARTER_TURN]])).toMatchObject({ width: 0.5, depth: 1, height: 0.25 })
  })

  it('a turn inside a turn: the held object is turned first, then moved with what holds it', async () => {
    // Turned a quarter the slab is 2 wide and 4 deep; two of them side by side, 2 apart, are 4 wide and 4 deep.
    const pair = holdingObject(2, [[1, QUARTER_TURN], [1, '0 1 0 -1 0 0 0 0 1 2 0 0']])
    expect(await bodyOf(meshObject(1, slab) + pair, [[2, moved(100, 100, 100)]])).toMatchObject({ triangles: 24, width: 1, depth: 1, height: 0.25 })
  })

  it('an object that the build does not place is not in the model', async () => {
    expect(await bodyOf(meshObject(1, cube(10)) + meshObject(2, cube(500)), [[1]])).toMatchObject({ triangles: 12, width: 1, depth: 1, height: 1 })
  })

  it('the model is found by the name the zip says, and by the usual name where the zip says none', async () => {
    const xml = modelXml(meshObject(1, cube()), [[1]])
    expect((await readThreeMf(await threeMf(xml, '3D/another name.model'))).ok).toBe(true)
    expect((await readThreeMf(zipOf([{ name: MODEL_PART, bytes: textBytes(xml) }]))).ok).toBe(true)
  })

  it('relations of more than 1,048,576 bytes are not read to their end: the model is then the one of the usual name', async () => {
    const usual = textBytes(modelXml(meshObject(1, cube()), [[1]]))
    const other = textBytes(modelXml(meshObject(1, [0, 0, 0, 1, 0, 0, 0, 1, 0]), [[1]]))
    const relations = (blank: number): Uint8Array => textBytes(`<Relationships>${' '.repeat(blank)}<Relationship Target="/3D/other.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`)
    const zip = (blank: number): Blob => zipOf([{ name: '_rels/.rels', bytes: relations(blank) }, { name: MODEL_PART, bytes: usual }, { name: '3D/other.model', bytes: other }])
    expect(await readThreeMf(zip(10))).toMatchObject({ ok: true, model: { had: 1 } })
    expect(await readThreeMf(zip(THREEMF_LIMITS.relationsBytes))).toMatchObject({ ok: true, model: { had: 12 } })
  })

  it('what the reader does not know is stepped over: other elements, other attributes, text', async () => {
    const more = '<m:texture2d id="8" path="/3D/Textures/wood.png"/><other><object id="1"><mesh><vertices><vertex x="9" y="9" z="9"/></vertices></mesh></object></other>'
    const body = await bodyOf(more + meshObject(1, cube(), ' name="a cube &amp; no more" partnumber="7"'), [[1]])
    expect(body).toMatchObject({ triangles: 12, plain: true })
  })
})

describe('the triangles of everything the build places are reckoned before one copy is made', () => {
  const HEAVY = `<object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="1"/></vertices><triangles>${'<triangle v1="0" v2="1" v3="2"/>'.repeat(100_000)}</triangles></mesh></object>`
  const ten = (id: number): Put[] => Array.from({ length: 10 }, (_, n): Put => [id, moved(n, 0, 0)])

  it('ten copies of ten copies of 100,000 triangles: too many, with their count, and nothing is made by that count', async () => {
    const file = await threeMf(modelXml(HEAVY + holdingObject(2, ten(1)), ten(2)))
    let model: FileRead | undefined
    const made = await lengthsMadeIn(async () => {
      model = await readThreeMf(file)
    })
    // A model that was made after all is told by its count alone: its corners are too many to print.
    expect(model?.ok ? `a model of ${model.model.had} triangles` : model).toEqual({ ok: false, why: 'too-many', had: 10_000_000 })
    // The largest thing made is one block of placings: 4,096 rows of thirteen numbers.
    expect(Math.max(...made)).toBe(13 * 4096)
  })

  it('one copy of them is read', async () => {
    expect(await read(HEAVY, [[1]])).toMatchObject({ ok: true, model: { had: 100_000 } })
  })

  it('an object with no triangle, held 65,000 times, adds nothing to the model', async () => {
    const empty = '<object id="3"><mesh><vertices/><triangles/></mesh></object>'
    const crowd = holdingObject(2, [[1], ...Array.from({ length: 65_000 }, (): Put => [3])])
    expect(await read(meshObject(1, cube()) + empty + crowd, [[2]])).toMatchObject({ ok: true, model: { had: 12 } })
  })

  it('objects that place no triangle are not walked, however many hold however many: the laying is ten steps', async () => {
    // Fourteen objects that each hold the next 250 times, the last of them empty: 250 to the power of 14 copies of nothing, held beside a cube.
    const hollow = Array.from({ length: 14 }, (_, n) => holdingObject(n + 2, Array.from({ length: 250 }, (): Put => [n + 3]))).join('') + '<object id="16"/>'
    const file = await threeMf(modelXml(meshObject(1, cube()) + hollow + holdingObject(20, [[1], [2]]), [[20]]))
    const steps = countingSteps(1000)
    expect(await readThreeMf(file)).toMatchObject({ ok: true, model: { had: 12 } })
    // Twice over (the box, then the lattice): the item, the object it places, and the cube that object holds.
    expect(steps()).toBe(2 * 5)
  })

  it('sixty thousand copies of nothing beside one triangle, placed 1,600 times: they are dropped once, and the laying takes the steps of 1,600 triangles', async () => {
    const crowded = holdingObject(2, [[1], ...Array.from({ length: 60_000 }, (): Put => [3])])
    const items = Array.from({ length: 1600 }, (_, n): Put => [2, moved(n, 0, 0)])
    const file = await threeMf(modelXml(meshObject(1, [0, 0, 0, 1, 0, 0, 0, 1, 0]) + '<object id="3"/>' + crowded, items))
    const steps = countingSteps(50_000)
    expect(await readThreeMf(file)).toMatchObject({ ok: true, model: { had: 1600 } })
    expect(steps()).toBe(2 * 5 * 1600)
  })

  it('items of an empty object are passed by: 65,535 of them beside a cube add no step', async () => {
    const items: Put[] = [[1], ...Array.from({ length: THREEMF_LIMITS.placings - 1 }, (): Put => [3])]
    const file = await threeMf(modelXml(meshObject(1, cube()) + '<object id="3"/>', items))
    const steps = countingSteps(1000)
    expect(await readThreeMf(file)).toMatchObject({ ok: true, model: { had: 12 } })
    expect(steps()).toBe(2 * 3)
  })

  /** One triangle, and an object that holds so many copies of another, each a step further to the right. */
  const ONE_TRIANGLE = meshObject(1, [0, 0, 0, 1, 0, 0, 0, 1, 0])
  const many = (id: number, of: number, copies = 1414): string => holdingObject(id, Array.from({ length: copies }, (_, n): Put => [of, moved(n, 0, 0)]))

  it('the objects that the laying would enter are reckoned too: thirteen that each hold the next, under 1,414 by 1,414 copies, are refused before a step of it', async () => {
    const chain = Array.from({ length: 13 }, (_, n) => holdingObject(n + 2, [[n + 1]])).join('')
    const steps = countingSteps(1000)
    // 1,999,396 triangles, inside what is read, and each of them sixteen objects deep: twenty-eight million objects to enter.
    expect(await read(ONE_TRIANGLE + chain + many(15, 14) + many(16, 15), [[16]])).toEqual({ ok: false, why: 'too-many' })
    expect(steps()).toBe(0)
  })

  it('the same copies of the triangle itself are read', async () => {
    expect(await read(ONE_TRIANGLE + many(15, 1) + many(16, 15), [[16]])).toMatchObject({ ok: true, model: { had: 1_999_396 } })
  })

  it('copies of more triangles than are read say how many they are, however many objects the laying would enter', async () => {
    expect(await read(ONE_TRIANGLE + many(15, 1, 2001) + many(16, 15, 2001), [[16]])).toEqual({ ok: false, why: 'too-many', had: 2001 * 2001 })
  })

  it('an object that holds itself is refused', async () => {
    expect(await read(holdingObject(1, [[1]]), [[1]])).toEqual({ ok: false, why: 'not-3mf' })
    expect(await read(holdingObject(1, [[2]]) + holdingObject(2, [[1]]), [[1]])).toEqual({ ok: false, why: 'not-3mf' })
  })

  it(`objects ${THREEMF_LIMITS.depth} deep in each other are read, one deeper are not`, async () => {
    const nested = (depth: number): string => meshObject(depth, cube()) + Array.from({ length: depth - 1 }, (_, n) => holdingObject(n + 1, [[n + 2]])).join('')
    expect(await read(nested(THREEMF_LIMITS.depth), [[1]])).toMatchObject({ ok: true, model: { had: 12 } })
    expect(await read(nested(THREEMF_LIMITS.depth + 1), [[1]])).toEqual({ ok: false, why: 'not-3mf' })
    // The deep object alone, and the same depth reached a second time after it was reckoned.
    expect(await read(nested(THREEMF_LIMITS.depth + 1), [[2]])).toMatchObject({ ok: true })
    expect(await read(nested(THREEMF_LIMITS.depth + 1), [[2], [1]])).toEqual({ ok: false, why: 'not-3mf' })
  })
})

describe("a slicer's project file: the model lies in several entries of the zip, and stands as one model", () => {
  const FIRST = '3D/Objects/object_1.model'
  const SECOND = '3D/Objects/object_2.model'
  const TRIANGLE = [0, 0, 0, 1, 0, 0, 0, 1, 0]
  /** A part as a slicer writes one: one object, which is number 1 in every part, and a build that places nothing. */
  const part = (corners: ArrayLike<number>, says = '', before = ''): string => modelXml(before + meshObject(1, corners, says), [])
  /** An object of the root that is object 1 of a part. */
  const fromPart = (id: number, path: string): string => holdingObject(id, [[1, undefined, path]])
  const project = async (root: string, parts: Part[]): Promise<FileRead> => readThreeMf(await threeMf(root, MODEL_PART, parts))

  async function bodyOfProject(root: string, parts: Part[]): Promise<ModelBody> {
    const model = await project(root, parts)
    if (!model.ok) throw new Error(model.why)
    return bodyOfStored(writeStored(model.model))!
  }

  /** How many deflated entries are unpacked from here on. */
  function countingUnpacked(): () => number {
    let unpacked = 0
    const Real = DecompressionStream
    vi.stubGlobal(
      'DecompressionStream',
      class extends Real {
        constructor(format: CompressionFormat) {
          super(format)
          unpacked++
        }
      },
    )
    return () => unpacked
  }

  /** As many parts of one triangle, and a root whose build places object 1 of each, one beside the other. */
  const manyParts = (count: number): { root: string; parts: Part[] } => {
    const names = Array.from({ length: count }, (_, n) => `3D/Objects/object_${n + 1}.model`)
    return { root: modelXml('', names.map((name, n): Put => [1, moved(n, 0, 0), `/${name}`])), parts: names.map((name): Part => [name, part(TRIANGLE)]) }
  }

  it('two objects in two parts stand where the root\'s build puts them: an object is known by its part and its id, so number 1 of the root and of each part are three objects', async () => {
    const root = modelXml(fromPart(1, `/${FIRST}`) + fromPart(2, `/${SECOND}`), [[1], [2, moved(30, 0, 0)]])
    const body = await bodyOfProject(root, [[FIRST, part(cube(10))], [SECOND, part(cube(10).map((value, at) => (at % 3 === 2 ? 2 * value : value)))]])
    expect(body).toMatchObject({ triangles: 24, had: 24, width: 1, depth: 0.25, height: 0.5, plain: true })
    expect(spread(body, 0, 0, 12)).toEqual([-0.5, -0.25])
    expect(spread(body, 0, 12, 24)).toEqual([0.25, 0.5])
    // The first part's cube is half as tall as the second's.
    expect(spread(body, 1, 0, 12)).toEqual([0, 0.25])
    expect(spread(body, 1, 12, 24)).toEqual([0, 0.5])
  })

  it('a part\'s object is moved by its component in the root, then by the build, as an object of the root is', async () => {
    // Two cubes of 10, the second 30 above the first: 10 wide and 40 tall.
    const tower = holdingObject(2, [[1, undefined, `/${FIRST}`], [1, moved(0, 0, 30), `/${FIRST}`]])
    const body = await bodyOfProject(modelXml(tower, [[2, moved(30, 0, 0)]]), [[FIRST, part(cube(10))]])
    expect(body).toMatchObject({ triangles: 24, width: 0.25, height: 1 })
  })

  it('a build item names an object of a part itself, and a path may come without its leading slash', async () => {
    expect(await project(modelXml('', [[1, undefined, `/${FIRST}`], [1, moved(5, 0, 0), SECOND]]), [[FIRST, part(cube())], [SECOND, part(cube())]])).toMatchObject({ ok: true, model: { had: 24 } })
  })

  it('an object of a part holds objects of its own part', async () => {
    const pair = modelXml(meshObject(1, cube()) + holdingObject(2, [[1], [1, moved(3, 0, 0)]]), [])
    expect(await project(modelXml(holdingObject(1, [[2, undefined, `/${FIRST}`]]), [[1]]), [[FIRST, pair]])).toMatchObject({ ok: true, model: { had: 24 } })
  })

  it('200 parts of one triangle each are 200 triangles', async () => {
    const { root, parts } = manyParts(200)
    expect(await project(root, parts)).toMatchObject({ ok: true, model: { had: 200 } })
  })

  it(`${THREEMF_LIMITS.parts} parts are read; one more is too large, before it is unpacked`, async () => {
    const { root, parts } = manyParts(THREEMF_LIMITS.parts)
    expect(await project(root, parts)).toMatchObject({ ok: true, model: { had: THREEMF_LIMITS.parts } })
    // The part past the bound holds no object: were it walked, the file would be no 3MF and not too large.
    const more = root.replace('</build>', '<item objectid="1" p:path="/3D/Objects/more.model"/></build>')
    const unpacked = countingUnpacked()
    expect(await project(more, [...parts, ['3D/Objects/more.model', modelXml('', [])]])).toEqual({ ok: false, why: 'too-large' })
    expect(unpacked()).toBe(1)
  })

  it('a part that is named fifty times is unpacked once, and a path that names the root is the root, which is not unpacked again', async () => {
    const fifty = Array.from({ length: 50 }, (_, n): Put => [1, moved(n, 0, 0), `/${FIRST}`])
    const root = modelXml(meshObject(7, cube()) + holdingObject(2, fifty), [[2], [7, moved(0, 9, 0), `/${MODEL_PART}`]])
    const unpacked = countingUnpacked()
    expect(await project(root, [[FIRST, part(TRIANGLE)]])).toMatchObject({ ok: true, model: { had: 62 } })
    expect(unpacked()).toBe(2)
  })

  it('what a slicer keeps beside the model is never asked for: after the look for the zip\'s end, no byte of its settings, its pictures or its instructions', async () => {
    const beside = new Uint8Array(300_000).fill(0x41)
    const zip = zipOf([
      { name: 'Metadata/project_settings.config', bytes: beside },
      { name: '_rels/.rels', bytes: textBytes('<Relationships><Relationship Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
      { name: MODEL_PART, bytes: textBytes(modelXml(fromPart(1, `/${FIRST}`), [[1]])) },
      { name: 'Metadata/plate_1.png', bytes: beside },
      { name: FIRST, bytes: textBytes(part(cube())) },
      { name: 'Metadata/plate_1.gcode', bytes: beside },
    ])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    /** Where the slicer's three entries lie in the file: each from its head to the next entry's. */
    const slicers = [0, 3, 5].map((n) => [directory.entries[n].at, n === 5 ? directory.at : directory.entries[n + 1].at])
    const { file, asked } = watched(zip)
    expect(await readThreeMf(file)).toMatchObject({ ok: true, model: { had: 12 } })
    // The zip's end is looked for in the file's last 65,557 bytes, whatever lies there. After it: the directory, and the head and the bytes of the three entries that are read.
    expect(asked[0]).toEqual([zip.size - 65_557, zip.size])
    expect(asked.slice(1).filter(([from, to]) => slicers.some(([begins, ends]) => from < ends && to > begins))).toEqual([])
    expect(asked.length).toBe(2 + 2 * 3)
  })

  it.each([
    ['names a part that the zip does not hold', '/3D/Objects/object_9.model'],
    ['climbs out of a folder and back', '/3D/Objects/../Objects/object_1.model'],
    ['begins above the zip', '../3D/Objects/object_1.model'],
    ['has a scheme', 'file:///3D/Objects/object_1.model'],
    ['names another place', 'https://elsewhere.invalid/3D/Objects/object_1.model'],
    ['has backslashes', '\\3D\\Objects\\object_1.model'],
    ['has letters of another case', '/3D/OBJECTS/OBJECT_1.MODEL'],
    ['has two slashes before it', `//${FIRST}`],
    ['is nothing', ''],
    ['is longer than a value that is kept', `/${'3D/'.repeat(200)}object_1.model`],
    ['holds a reference that is not one of XML\'s own', '&#47;3D/Objects/object_1.model'],
  ])('a path that %s is held against the names of the zip\'s own entries, finds none and is refused', async (_, path) => {
    const unpacked = countingUnpacked()
    // The root has an object 1 of its own: a path that finds no entry does not make its component one of the root's.
    expect(await project(modelXml(meshObject(1, cube()) + fromPart(2, path), [[2]]), [[FIRST, part(cube())]])).toEqual({ ok: false, why: 'not-3mf' })
    // The root alone: nothing else is unpacked for such a path.
    expect(unpacked()).toBe(1)
  })

  it('a path is a name and never a place: an entry that bears exactly its bytes is the part, whatever the bytes are', async () => {
    const odd = '../Objects\\file:odd.model'
    expect(await project(modelXml(fromPart(1, odd), [[1]]), [[odd, part(cube())]])).toMatchObject({ ok: true, model: { had: 12 } })
  })

  it('an element says a path once: an item that says two, or the same one twice, is refused, and no part is unpacked for it', async () => {
    for (const second of [SECOND, FIRST]) {
      const twice = modelXml('', [[1, undefined, `/${FIRST}`]]).replace(' p:path=', ` p:path="/${second}" p:path=`)
      const unpacked = countingUnpacked()
      expect(await project(twice, [[FIRST, part(cube())], [SECOND, part(cube())]])).toEqual({ ok: false, why: 'not-3mf' })
      expect(unpacked()).toBe(1)
    }
  })

  it('one item that says a path sixty thousand times is refused at the second: the zip is asked for one name', async () => {
    const often = modelXml('', [[1, undefined, `/${FIRST}`]]).replace(' p:path=', `${` p:path="/${FIRST}"`.repeat(60_000)} p:path=`)
    const asked = vi.spyOn(EntriesByName.prototype, 'named')
    expect(await project(often, [[FIRST, part(cube())]])).toEqual({ ok: false, why: 'not-3mf' })
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('a part names no part: a path in an entry that is not the root is refused', async () => {
    const holder = modelXml(holdingObject(1, [[1, undefined, `/${SECOND}`]]), [])
    expect(await project(modelXml(fromPart(1, `/${FIRST}`), [[1]]), [[FIRST, holder], [SECOND, part(cube())]])).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('only the root\'s build places anything: the items of a part are passed over, whatever they say', async () => {
    const withBuild = modelXml(meshObject(1, cube()), [[1], [1, 'not twelve numbers'], [99, undefined, '/nowhere.model']])
    expect(await project(modelXml(fromPart(1, `/${FIRST}`), [[1]]), [[FIRST, withBuild]])).toMatchObject({ ok: true, model: { had: 12 } })
  })

  it('an attribute of a component whose name is too long to be kept may be its path: the file is refused, not read without it', async () => {
    const long = modelXml(meshObject(1, cube()) + holdingObject(2, [[1]]).replace('objectid=', `${'p'.repeat(60)}:path="/${FIRST}" objectid=`), [[2]])
    expect(await project(long, [[FIRST, part(cube())]])).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('a part that is no XML of a model, or ends early, is refused as the root is', async () => {
    const root = modelXml(fromPart(1, `/${FIRST}`), [[1]])
    expect(await project(root, [[FIRST, part(cube()).slice(0, -12)]])).toEqual({ ok: false, why: 'not-3mf' })
    expect(await project(root, [[FIRST, 'G1 X10 Y10 E0.5 ; what a printer is told']])).toEqual({ ok: false, why: 'not-3mf' })
    expect(await project(root, [[FIRST, modelXml('', [])]])).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('the triangles are reckoned across parts before one copy is made: ten copies in the root of ten copies in a part of 100,000 triangles', async () => {
    const heavy = `<object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="1"/></vertices><triangles>${'<triangle v1="0" v2="1" v3="2"/>'.repeat(100_000)}</triangles></mesh></object>`
    const ten = (id: number, path?: string): Put[] => Array.from({ length: 10 }, (_, n): Put => [id, moved(n, 0, 0), path])
    const file = await threeMf(modelXml(holdingObject(1, ten(2, `/${FIRST}`)), [[1]]), MODEL_PART, [[FIRST, modelXml(heavy + holdingObject(2, ten(1)), [])]])
    let model: FileRead | undefined
    const made = await lengthsMadeIn(async () => {
      model = await readThreeMf(file)
    })
    expect(model?.ok ? `a model of ${model.model.had} triangles` : model).toEqual({ ok: false, why: 'too-many', had: 10_000_000 })
    // The largest thing made is one block of placings: 4,096 rows of thirteen numbers.
    expect(Math.max(...made)).toBe(13 * 4096)
  })

  it('copies of nothing that lie in a part are dropped once: sixty thousand of them beside one triangle, placed 1,600 times, cost the steps of 1,600 triangles', async () => {
    const crowded = holdingObject(2, [[1, undefined, `/${FIRST}`], ...Array.from({ length: 60_000 }, (): Put => [3, undefined, `/${FIRST}`])])
    const items = Array.from({ length: 1600 }, (_, n): Put => [2, moved(n, 0, 0)])
    const file = await threeMf(modelXml(crowded, items), MODEL_PART, [[FIRST, modelXml(meshObject(1, TRIANGLE) + '<object id="3"/>', [])]])
    const steps = countingSteps(50_000)
    expect(await readThreeMf(file)).toMatchObject({ ok: true, model: { had: 1600 } })
    expect(steps()).toBe(2 * 5 * 1600)
  })

  it('a group of colours is its part\'s own: the same number paints each part in its own colour, and names nothing in a part that has no such group', async () => {
    const names = [FIRST, SECOND, '3D/Objects/object_3.model', '3D/Objects/object_4.model']
    const painted = (group: string): string => part(TRIANGLE, ' pid="6" pindex="0"', group)
    // The root has group 6 too, and one of the largest number a group can bear: neither paints an object of a part.
    const root = modelXml(GREEN_AND_RED + GREEN_AND_RED.replace('"6"', '"9999999999"') + names.map((name, n) => fromPart(n + 1, `/${name}`)).join(''), names.map((_, n): Put => [n + 1, moved(2 * n, 0, 0)]))
    const body = await bodyOfProject(root, [
      [names[0], part(TRIANGLE)],
      [names[1], painted(GREEN_AND_RED)],
      [names[2], painted(GREEN_AND_RED.replace('#00FF00', '#0000FF'))],
      [names[3], part(TRIANGLE, ' pid="6" pindex="0"')],
    ])
    expect([0, 1, 2, 3].map((triangle) => colourOf(body, triangle))).toEqual([GREY, GREEN, BLUE, GREY])
  })

  it('the bytes that are unpacked are one count for the whole file: two parts that are each under the bound and together over it are stopped by it', async () => {
    /** The XML of a part and then so many blanks, deflated: text after a model's end is stepped over. */
    const padded = async (name: string, blanks: number): Promise<{ name: string; bytes: Uint8Array; packing: number }> => {
      const xml = textBytes(part(TRIANGLE))
      const bytes = new Uint8Array(xml.length + blanks).fill(0x20)
      bytes.set(xml)
      return { name, bytes: await deflated(bytes), packing: 8 }
    }
    const root = { name: MODEL_PART, bytes: textBytes(modelXml('', [[1, undefined, `/${FIRST}`], [1, moved(2, 0, 0), `/${SECOND}`]])) }
    const first = await padded(FIRST, 100_000_000)
    let walked = 0
    const real = XmlWalk.prototype.take
    vi.spyOn(XmlWalk.prototype, 'take').mockImplementation(function (this: XmlWalk, bytes) {
      walked += bytes.length
      return real.call(this, bytes)
    })
    expect(await readThreeMf(zipOf([root, first, await padded(SECOND, 60_000_000)]))).toMatchObject({ ok: true, model: { had: 2 } })
    walked = 0
    expect(await readThreeMf(zipOf([root, first, await padded(SECOND, 68_000_000)]))).toEqual({ ok: false, why: 'too-large' })
    expect(walked).toBeLessThanOrEqual(ZIP_LIMITS.unpackedBytes)
    expect(walked).toBeGreaterThan(ZIP_LIMITS.unpackedBytes - 1_048_576)
  })
})

describe('a name is held against the elements that are read where it lies, and no others', () => {
  it.each([
    ['in the resources, where an object and two kinds of colours are read', (elements: string): string => elements, 3000],
    ['in a mesh, where its corners and its triangles are read', (elements: string): string => `<object id="1"><mesh>${elements}</mesh></object>`, 2000],
    ['in an element that is not read', (elements: string): string => `<metadatagroup>${elements}</metadatagroup>`, 0],
  ])('a thousand elements that no reader knows cost so many rows %s', async (_, around, rows) => {
    expect(await rowsOfThousandNames((elements) => read(around(elements), []))).toBe(rows)
  })
})

describe('a 3MF in its colours', () => {
  it('a file with no colours is plain', async () => {
    const model = await read(meshObject(1, cube()), [[1]])
    expect(model).toMatchObject({ ok: true })
    expect(model.ok && model.model.colours).toBeUndefined()
  })

  it('base materials: an object in the colour it names', async () => {
    const body = await bodyOf(RED_AND_BLUE + meshObject(1, cube(), ' pid="5" pindex="1"'), [[1]])
    expect(body.plain).toBe(false)
    expect(body.unpainted).toEqual([])
    for (let triangle = 0; triangle < 12; triangle++) expect(colourOf(body, triangle)).toEqual(BLUE)
  })

  it('a colour group: each triangle in the colour it names', async () => {
    const body = await bodyOf(GREEN_AND_RED + meshObject(1, cube(), '', (n) => ` pid="6" p1="${n % 2}"`), [[1]])
    expect([colourOf(body, 0), colourOf(body, 1), colourOf(body, 2)]).toEqual([GREEN, RED, GREEN])
  })

  it("a triangle's own colour stands before its object's", async () => {
    const body = await bodyOf(RED_AND_BLUE + GREEN_AND_RED + meshObject(1, cube(), ' pid="5" pindex="1"', (n) => (n === 0 ? ' pid="6" p1="0"' : n === 1 ? ' p1="0"' : '')), [[1]])
    expect([colourOf(body, 0), colourOf(body, 1), colourOf(body, 2)]).toEqual([GREEN, RED, BLUE])
  })

  it('a triangle whose corners have three colours is their mean', async () => {
    const body = await bodyOf(GREEN_AND_RED + meshObject(1, cube(), '', (n) => (n === 0 ? ' pid="6" p1="0" p2="1" p3="1"' : ' pid="6" p1="0"')), [[1]])
    // Two parts red and one part green, as 5, 6 and 5 bits give it back.
    expect(colourOf(body, 0)).toEqual([173, 85, 0])
    expect(colourOf(body, 1)).toEqual(GREEN)
  })

  it('a painted file is painted whole: its bare triangles are one grey', async () => {
    const body = await bodyOf(GREEN_AND_RED + meshObject(1, cube(), '', (n) => (n === 0 ? ' pid="6" p1="1"' : '')), [[1]])
    expect(body.plain).toBe(false)
    expect(colourOf(body, 0)).toEqual(RED)
    for (let triangle = 1; triangle < 12; triangle++) expect(colourOf(body, triangle)).toEqual(GREY)
  })

  it('each copy of an object keeps the object\'s colours', async () => {
    const body = await bodyOf(RED_AND_BLUE + meshObject(1, cube(), ' pid="5" pindex="0"') + meshObject(2, cube(), ' pid="5" pindex="1"'), [[1], [2, moved(3, 0, 0)], [1, moved(6, 0, 0)]])
    expect([colourOf(body, 0), colourOf(body, 12), colourOf(body, 24)]).toEqual([RED, BLUE, RED])
  })

  it.each([
    ['a group that is no group of colours', '<m:texture2dgroup id="9" texid="8"/>', ' pid="9" p1="0"'],
    ['a place that its group does not have', GREEN_AND_RED, ' pid="6" p1="2"'],
    ['a colour that is no colour', '<m:colorgroup id="6"><m:color color="green"/></m:colorgroup>', ' pid="6" p1="0"'],
    ['a group that nothing defines', '', ' pid="77" p1="0"'],
  ])('%s paints nothing: the file is plain', async (_, resources, says) => {
    expect((await bodyOf(resources + meshObject(1, cube(), '', () => says), [[1]])).plain).toBe(true)
  })
})

describe('a 3MF that gives no model says why', () => {
  const corners = '<vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>'
  const object = (vertices: string, triangles: string, id = 1): string => `<object id="${id}"><mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh></object>`
  const triangle = '<triangle v1="0" v2="1" v3="2"/>'

  it.each([
    ['a triangle that names a corner its object does not have', object(corners, '<triangle v1="0" v2="1" v3="3"/>'), 'not-3mf'],
    ['a triangle that names a corner of the object before it', object(corners, triangle) + object('', triangle, 2), 'not-3mf'],
    ['a triangle that names no third corner', object(corners, '<triangle v1="0" v2="1"/>'), 'not-3mf'],
    ['a corner that is a word', object('<vertex x="0" y="NaN" z="0"/>', ''), 'not-finite'],
    ['a corner too large for 32 bits', object('<vertex x="0" y="1e39" z="0"/>', ''), 'not-finite'],
    ['a corner of two numbers', object('<vertex x="0" y="1"/>', ''), 'not-finite'],
    ['a corner of 33 characters', object(`<vertex x="0" y="0.${'1'.repeat(31)}" z="0"/>`, ''), 'not-finite'],
    ['an id that is no whole number', '<object id="one"/>', 'not-3mf'],
    ['two objects of one id', object(corners, triangle) + object(corners, triangle), 'not-3mf'],
    ['no triangle', object(corners, ''), 'empty'],
    ['every corner in one point', object('<vertex x="1" y="1" z="1"/>', '<triangle v1="0" v2="0" v3="0"/>'), 'empty'],
  ])('%s', async (_, resources, why) => {
    expect(await read(resources, [[1]])).toEqual({ ok: false, why })
  })

  it.each([
    ['a build of no item', [], 'empty'],
    ['an item of an object that is not there', [[2]], 'not-3mf'],
    ['an item put by eleven numbers', [[1, '1 0 0 0 1 0 0 0 1 0 0']], 'not-finite'],
    ['an item put by thirteen numbers', [[1, '1 0 0 0 1 0 0 0 1 0 0 0 0']], 'not-finite'],
    ['an item put by a word', [[1, '1 0 0 0 1 0 0 0 1 0 0 far']], 'not-finite'],
    ['an item put so far that its corners are no numbers of 32 bits', [[1, '3e38 0 0 0 1 0 0 0 1 3e38 0 0']], 'not-finite'],
  ] as Array<[string, Put[], string]>)('%s', async (_, items, why) => {
    expect(await read(object(corners, triangle), items)).toEqual({ ok: false, why })
  })

  it.each([
    [`${THREEMF_LIMITS.objects + 1} objects`, Array.from({ length: THREEMF_LIMITS.objects + 1 }, (_, n) => `<object id="${n + 2}"/>`).join('')],
    [`${THREEMF_LIMITS.colours + 1} colours`, `<m:colorgroup id="6">${'<m:color color="#102030"/>'.repeat(THREEMF_LIMITS.colours + 1)}</m:colorgroup>`],
    [`${THREEMF_LIMITS.colours + 1} groups of colours`, Array.from({ length: THREEMF_LIMITS.colours + 1 }, (_, n) => `<basematerials id="${n + 2}"/>`).join('')],
    [`${THREEMF_LIMITS.placings + 1} places where an object is put`, holdingObject(2, Array.from({ length: THREEMF_LIMITS.placings + 1 }, (): Put => [1]))],
  ])('%s: too large', async (_, resources) => {
    expect(await read(object(corners, triangle) + resources, [[1]])).toEqual({ ok: false, why: 'too-large' })
  })

  it.each([
    [`${THREEMF_LIMITS.objects} objects`, Array.from({ length: THREEMF_LIMITS.objects - 1 }, (_, n) => `<object id="${n + 2}"/>`).join('')],
    [`${THREEMF_LIMITS.colours} colours`, `<m:colorgroup id="6">${'<m:color color="#102030"/>'.repeat(THREEMF_LIMITS.colours)}</m:colorgroup>`],
    [`${THREEMF_LIMITS.placings} places where an object is put`, holdingObject(2, Array.from({ length: THREEMF_LIMITS.placings - 1 }, (): Put => [1]))],
  ])('%s are read', async (_, resources) => {
    expect(await read(object(corners, triangle) + resources, [[1]])).toMatchObject({ ok: true, model: { had: 1 } })
  })

  it('more triangles than are read, before any is placed: too many', async () => {
    const model = await read(object(corners, triangle.repeat(MODEL_LIMITS.trianglesRead + 1)), [[1]])
    expect(model).toEqual({ ok: false, why: 'too-many' })
  })

  it('XML that declares a document type', async () => {
    const declared = modelXml(object(corners, triangle), [[1]]).replace('<model ', '<!DOCTYPE model [<!ENTITY a "b">]><model ')
    expect(await readThreeMf(await threeMf(declared))).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('XML that ends inside an element: its zip is whole, so it is no 3MF that is read and nothing was cut short', async () => {
    expect(await readThreeMf(await threeMf(modelXml(object(corners, triangle), [[1]]).slice(0, -12)))).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('relations that name a picture as the model', async () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
    const relations = textBytes('<Relationships><Relationship Target="/Metadata/thumbnail.png" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    const zip = zipOf([{ name: '_rels/.rels', bytes: relations }, { name: 'Metadata/thumbnail.png', bytes: picture }])
    expect(await readThreeMf(zip)).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('a browser with nothing to unpack deflate with reads no packed 3MF and says that it cannot read models; a 3MF that is not packed is read there', async () => {
    const xml = modelXml(object(corners, triangle), [[1]])
    const packed = await threeMf(xml)
    vi.stubGlobal('DecompressionStream', undefined)
    expect(await readThreeMf(packed)).toEqual({ ok: false, why: 'no-worker' })
    expect(await readThreeMf(zipOf([{ name: MODEL_PART, bytes: textBytes(xml) }]))).toMatchObject({ ok: true })
  })

  it(`${THREEMF_LIMITS.vertices + 1} corners: too large`, async () => {
    expect(await read(object('<vertex x="0" y="0" z="0"/>'.repeat(THREEMF_LIMITS.vertices + 1), ''), [[1]])).toEqual({ ok: false, why: 'too-large' })
  })

  it('a zip with no model in it, and a file that only begins as a zip does', async () => {
    expect(await readThreeMf(zipOf([{ name: 'words.txt', bytes: textBytes('words') }]))).toEqual({ ok: false, why: 'not-3mf' })
    expect(await readThreeMf(new Blob(['PK\u0003\u0004 and then no zip at all, however long it goes on']))).toEqual({ ok: false, why: 'not-3mf' })
  })

  it('a model whose packed bytes are torn: failed', async () => {
    const packed = await deflated(textBytes(modelXml(object(corners, triangle), [[1]])))
    expect(await readThreeMf(zipOf([{ name: MODEL_PART, bytes: packed.subarray(0, packed.length - 9), packing: 8 }]))).toEqual({ ok: false, why: 'failed' })
  })

  it('a model that is encrypted', async () => {
    const xml = textBytes(modelXml(object(corners, triangle), [[1]]))
    expect(await readThreeMf(zipOf([{ name: MODEL_PART, bytes: xml, flags: 1 }]))).toEqual({ ok: false, why: 'not-3mf' })
  })
})

describe('the worker answers a 3MF with its stored form', () => {
  const answer = async (file: Blob): Promise<ModelBody> => {
    const answered = await answerTo({ n: 1, ask: 'read', file })
    if (!('stored' in answered)) throw new Error('the file was refused')
    return bodyOfStored(answered.stored)!
  }

  it('painted where the file has colours, plain where it has none', async () => {
    expect(await answer(await threeMf(modelXml(RED_AND_BLUE + meshObject(1, cube(), ' pid="5" pindex="0"'), [[1]])))).toMatchObject({ triangles: 12, plain: false })
    expect(await answer(await threeMf(modelXml(meshObject(1, cube()), [[1]])))).toMatchObject({ triangles: 12, plain: true })
  })

  it('a refusal says why', async () => {
    expect(await answerTo({ n: 1, ask: 'read', file: zipOf([{ name: 'words.txt', bytes: textBytes('words') }]) })).toEqual({ n: 1, ask: 'read', why: 'not-3mf' })
  })

  it('a painted model that is made coarser keeps its colours: the top of a ball stays red, its bottom blue', async () => {
    const corners = Array.from(ball(300, 201), (value) => Math.round(value * 1000) / 1000)
    const body = await answer(await threeMf(modelXml(RED_AND_BLUE + meshObject(1, corners, '', (n) => ` pid="5" p1="${n < 60_000 ? 0 : 1}"`), [[1]])))
    expect(body).toMatchObject({ had: 120_000, plain: false })
    expect(body.triangles).toBeLessThanOrEqual(MODEL_LIMITS.trianglesKept)
    let [red, blue, wrong] = [0, 0, 0]
    for (let triangle = 0; triangle < body.triangles; triangle++) {
      const height = (body.positions[9 * triangle + 1] + body.positions[9 * triangle + 4] + body.positions[9 * triangle + 7]) / 3
      const colour = colourOf(body, triangle)
      if (colour[0] === 255) red++
      else blue++
      if (Math.abs(height - 0.5) > 0.02 && (colour[0] === 255) !== height > 0.5) wrong++
    }
    expect(wrong).toBe(0)
    expect(Math.min(red, blue)).toBeGreaterThan(body.triangles / 3)
  })
})
