import { expect, test } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { choose, colourAt, keptOf, listen, saidSoFar, shapes, trianglesDrawn, view, zipOf } from './modelShapes.ts'

/**
 * An AMF file of a person's own becomes ONE shape that stands, in the file's colours: two cubes that a
 * constellation puts side by side, the first of a red material and the second in a blue of its own, chosen with
 * Insert, From a file, Any file…, are read as one model whose left is seen red and whose right is seen blue, flat
 * and in 3D. The same file stands as the one file of a zip. The files are made here, as a program writes an AMF.
 * One that puts an object it does not have is told why it is no model and is kept as a file.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const AMF_TYPE = 'application/x-amf'
const colour = (red: number, green: number, blue: number): string => `<color><r>${red}</r><g>${green}</g><b>${blue}</b></color>`
const RED = colour(0.88, 0.13, 0.13)
const BLUE = colour(0.13, 0.25, 0.88)

/** A cube of side 10: its eight corners and its twelve triangles in one volume, as an AMF writes them. `says`: what the volume says of itself; `inside`: what stands in it before its triangles. */
function cubeObject(id: number, says: string, inside: string): string {
  const corners = Array.from({ length: 8 }, (_, n) => `<vertex><coordinates><x>${n & 1 ? 10 : 0}</x><y>${n & 2 ? 10 : 0}</y><z>${n & 4 ? 10 : 0}</z></coordinates></vertex>`)
  const faces = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ]
  const triangles = faces.map(([a, b, c, d]) => `<triangle><v1>${a}</v1><v2>${b}</v2><v3>${c}</v3></triangle><triangle><v1>${a}</v1><v2>${c}</v2><v3>${d}</v3></triangle>`)
  return `<object id="${id}"><mesh><vertices>${corners.join('')}</vertices><volume${says}>${inside}${triangles.join('')}</volume></mesh></object>`
}

const amf = (inside: string): string => `<?xml version="1.0" encoding="UTF-8"?>\n<amf unit="millimeter" version="1.1">\n${inside}\n</amf>\n`

/** Two cubes: the first of a red material that is written after it, the second in the blue of its own volume. `second`: the object that the constellation puts ten to the right of the first. */
const twoCubes = (second: number): string =>
  amf(
    `${cubeObject(1, ' materialid="1"', '')}${cubeObject(2, '', BLUE)}<material id="1"><metadata type="name">Red</metadata>${RED}</material>` +
      `<constellation id="3"><instance objectid="1"><deltax>0</deltax></instance><instance objectid="${second}"><deltax>20</deltax><deltay>0</deltay><deltaz>0</deltaz><rz>0</rz></instance></constellation>`,
  )

test('an AMF of two cubes, one red and one blue, becomes one shape that stands in its own colours, flat and in 3D', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)

  // THE DROP'S ROAD, BY THE KEYS: both copies of the constellation are ONE shape, kept in the stored form with its colours.
  await choose(page, 'two cubes.amf', Buffer.from(twoCubes(2)), AMF_TYPE)
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [cubes] = await shapes(page)
  expect(cubes).toMatchObject({ kind: 'art', label: 'Two cubes' })
  const kept = await keptOf(page, cubes.file!)
  expect(kept).toMatchObject({ name: 'two cubes.amf.solid', triangles: 24, bytes: 32 + 20 * 24 })
  expect(kept.plain).toBeUndefined()
  await expect.poll(() => saidSoFar(page)).toEqual(['Reading “two cubes.amf”…', `“two cubes.amf” was added as the 3D model “Two cubes”, and a small form of it ${kept.inside ? 'is kept inside this drawing' : 'was uploaded to the Superglass server'}.`])
  // Thirty wide, ten deep and ten tall: three times as wide as tall.
  expect(cubes.width / cubes.height).toBeCloseTo(3, 1)

  // A third of the width to each side of the middle is the middle of a cube.
  const [left, right] = [-cubes.width / 3, cubes.width / 3]
  const redder = (seen: { red: number; blue: number }): number => seen.red - seen.blue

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
  expect(errors).toEqual([])
})

test('the same AMF as the one file of a zip becomes the same shape', async ({ page }) => {
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate(() => window.__arch3d.runCommand('file.new'))
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await choose(page, 'two cubes.amf', zipOf([['two cubes.amf', twoCubes(2)]]), AMF_TYPE)
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [cubes] = await shapes(page)
  expect(cubes).toMatchObject({ kind: 'art', label: 'Two cubes' })
  expect(await keptOf(page, cubes.file!)).toMatchObject({ name: 'two cubes.amf.solid', triangles: 24 })
  expect(cubes.width / cubes.height).toBeCloseTo(3, 1)
  expect(errors).toEqual([])
})

test('an AMF that puts an object it does not have is told why it is no model and kept as a file', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await listen(page)
  const before = (await shapes(page)).map((shape) => shape.id)
  await choose(page, 'cubes.amf', Buffer.from(twoCubes(7)), AMF_TYPE)
  await expect.poll(async () => (await shapes(page)).length).toBe(before.length + 1)
  const card = (await shapes(page)).find((shape) => !before.includes(shape.id))!
  expect(card).toMatchObject({ kind: 'image', label: 'Cubes' })
  const kept = await keptOf(page, card.file!)
  expect(kept.triangles).toBeUndefined()
  const said = (await saidSoFar(page)).filter((sentence) => sentence.includes('cubes.amf'))
  expect(said).toEqual([
    'Reading “cubes.amf”…',
    `“cubes.amf” was added as the file “Cubes”${kept.inside ? ', kept inside this drawing' : ' and uploaded to the Superglass server'}. It could not be read as a 3D model (it looked like an AMF file and is not one that Superglass can read): it is kept as a file.`,
  ])
  expect(errors).toEqual([])
})
