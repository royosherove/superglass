import { expect, test } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { choose, colourAt, keptOf, listen, saidSoFar, shapes, trianglesDrawn, view, zipOf } from './modelShapes.ts'

/**
 * A 3MF file of a person's own becomes ONE shape that stands, in the file's colours: two cubes side by side, one
 * red and one blue, chosen with Insert, From a file, Any file…, are read as one model whose left is seen red and
 * whose right is seen blue, flat and in 3D. The files are made here, byte by byte, as a program writes a 3MF: a
 * zip of three entries, the model deflated. A project file of a slicer, whose model lies in several entries of
 * the zip, stands as one shape too; one that names a part its zip does not hold is told why it is no model and is
 * kept as a file.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const RED = '#E02020'
const BLUE = '#2040E0'

/** A cube of side 10 that begins at `x`: its eight corners and its twelve triangles, as a 3MF writes them. */
function cubeObject(id: number, x: number, colour: number): string {
  const corners = Array.from({ length: 8 }, (_, n) => `<vertex x="${x + (n & 1 ? 10 : 0)}" y="${n & 2 ? 10 : 0}" z="${n & 4 ? 10 : 0}"/>`)
  const faces = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ]
  const triangles = faces.map(([a, b, c, d]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/><triangle v1="${a}" v2="${c}" v3="${d}"/>`)
  return `<object id="${id}" type="model" pid="1" pindex="${colour}"><mesh><vertices>${corners.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`
}

/** The XML of a model: its resources and its build. */
const modelXml = (resources: string, build: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">\n<resources>${resources}</resources>\n<build>${build}</build>\n</model>\n`

const BASE_MATERIALS = `<basematerials id="1"><base name="Red" displaycolor="${RED}"/><base name="Blue" displaycolor="${BLUE}"/></basematerials>`

/** Two cubes, each an object of its own, ten apart: the first red, the second blue. */
const TWO_CUBES = modelXml(`${BASE_MATERIALS}${cubeObject(2, 0, 0)}${cubeObject(3, 0, 1)}`, '<item objectid="2"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 20 0 0"/>')

/** The entries of a slicer's project file that hold its objects: a cube each, which is object 1 of its entry: the first red, the second blue. */
const PARTS: Array<[name: string, model: string]> = [
  ['3D/Objects/object_1.model', modelXml(`${BASE_MATERIALS}${cubeObject(1, 0, 0)}`, '')],
  ['3D/Objects/object_2.model', modelXml(`${BASE_MATERIALS}${cubeObject(1, 0, 1)}`, '')],
]

/** The root of a slicer's project file: each of its two objects is object 1 of another entry of the zip, and its build puts them ten apart. */
const PROJECT = modelXml(
  PARTS.map(([name], n) => `<object id="${n + 1}" type="model"><components><component objectid="1" p:path="/${name}"/></components></object>`).join(''),
  '<item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 20 0 0"/>',
)

/** A 3MF whose model is this XML: a zip of the kinds of its entries, its relations and the model, each deflated. `parts`: more entries that hold objects of the model. */
function threeMf(model: string, parts: Array<[name: string, model: string]> = []): Buffer {
  const entries: Array<[name: string, text: string]> = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model],
    ...parts,
  ]
  return zipOf(entries)
}

test('a 3MF of two cubes, one red and one blue, becomes one shape that stands in its own colours, flat and in 3D, and still after a reload', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)

  // THE DROP'S ROAD, BY THE KEYS: both objects of the build are ONE shape, kept in the stored form with its colours.
  await choose(page, 'two cubes.3mf', threeMf(TWO_CUBES))
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [cubes] = await shapes(page)
  expect(cubes).toMatchObject({ kind: 'art', label: 'Two cubes' })
  const kept = await keptOf(page, cubes.file!)
  expect(kept).toMatchObject({ name: 'two cubes.3mf.solid', triangles: 24, bytes: 32 + 20 * 24 })
  expect(kept.plain).toBeUndefined()
  await expect.poll(() => saidSoFar(page)).toEqual(['Reading “two cubes.3mf”…', `“two cubes.3mf” was added as the 3D model “Two cubes”, and a small form of it ${kept.inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}.`])
  // Thirty wide, ten deep and ten tall: three times as wide as tall.
  expect(cubes.width / cubes.height).toBeCloseTo(3, 1)

  // A third of the width to each side of the middle is the middle of a cube.
  const [left, right] = [-cubes.width / 3, cubes.width / 3]
  const redder = (colour: { red: number; blue: number }): number => colour.red - colour.blue

  // THE FLAT VIEW: its picture lies on its base, the red cube to the left and the blue one to the right.
  await page.keyboard.press('Escape')
  await viewAtRest(page)
  await expect.poll(async () => redder(await colourAt(page, cubes.id, left, 0)), { timeout: 15_000 }).toBeGreaterThan(60)
  expect(redder(await colourAt(page, cubes.id, right, 0))).toBeLessThan(-60)

  // IN 3D IT STANDS: every triangle of both cubes is drawn, the left one red and the right one blue.
  await view(page, '3d')
  await expect.poll(() => trianglesDrawn(page, cubes.id)).toBe(24)
  await viewAtRest(page)
  expect(redder(await colourAt(page, cubes.id, left, cubes.height / 2))).toBeGreaterThan(60)
  expect(redder(await colourAt(page, cubes.id, right, cubes.height / 2))).toBeLessThan(-60)

  // THE PAGE LOADED ANEW: it is still one model, and it still stands in its colours.
  await page.waitForTimeout(1500)
  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root)
  await expect.poll(async () => (await shapes(page)).map((shape) => `${shape.kind} ${shape.label} ${shape.file}`)).toEqual([`art Two cubes ${cubes.file}`])
  await view(page, '3d')
  await expect.poll(() => trianglesDrawn(page, cubes.id), { timeout: 20_000 }).toBe(24)
  await viewAtRest(page)
  expect(redder(await colourAt(page, cubes.id, left, cubes.height / 2))).toBeGreaterThan(60)
  expect(redder(await colourAt(page, cubes.id, right, cubes.height / 2))).toBeLessThan(-60)
  expect(errors).toEqual([])
})

test('a project file of a slicer, whose two cubes lie in two more entries of the zip, becomes one shape that stands: each cube where the build puts it, in its colour', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)

  await choose(page, 'plate.3mf', threeMf(PROJECT, PARTS))
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [plate] = await shapes(page)
  expect(plate).toMatchObject({ kind: 'art', label: 'Plate' })
  const kept = await keptOf(page, plate.file!)
  expect(kept).toMatchObject({ name: 'plate.3mf.solid', triangles: 24, bytes: 32 + 20 * 24 })
  await expect.poll(() => saidSoFar(page)).toEqual(['Reading “plate.3mf”…', `“plate.3mf” was added as the 3D model “Plate”, and a small form of it ${kept.inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}.`])
  // Both entries' cubes, ten apart: thirty wide and ten tall.
  expect(plate.width / plate.height).toBeCloseTo(3, 1)

  // IN 3D IT STANDS: the cube of the first entry to the left, red, and the cube of the second to the right, blue.
  await view(page, '3d')
  await expect.poll(() => trianglesDrawn(page, plate.id)).toBe(24)
  await viewAtRest(page)
  const redder = (colour: { red: number; blue: number }): number => colour.red - colour.blue
  expect(redder(await colourAt(page, plate.id, -plate.width / 3, plate.height / 2))).toBeGreaterThan(60)
  expect(redder(await colourAt(page, plate.id, plate.width / 3, plate.height / 2))).toBeLessThan(-60)
  expect(errors).toEqual([])
})

test('a project file that names a part its zip does not hold is told why it is no model and kept as a file', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await listen(page)
  const before = (await shapes(page)).map((shape) => shape.id)
  await choose(page, 'plate.3mf', threeMf(PROJECT))
  await expect.poll(async () => (await shapes(page)).length).toBe(before.length + 1)
  const card = (await shapes(page)).find((shape) => !before.includes(shape.id))!
  expect(card).toMatchObject({ kind: 'image', label: 'Plate' })
  const kept = await keptOf(page, card.file!)
  expect(kept.triangles).toBeUndefined()
  const said = (await saidSoFar(page)).filter((sentence) => sentence.includes('plate.3mf'))
  expect(said).toEqual([
    'Reading “plate.3mf”…',
    `“plate.3mf” was added as the file “Plate”${kept.inside ? ', kept inside this drawing' : ' and uploaded to the Superglass server'}. It could not be read as a 3D model (it looked like a 3MF file and is not one that Superglass can read): it is kept as a file.`,
  ])
  expect(errors).toEqual([])
})
