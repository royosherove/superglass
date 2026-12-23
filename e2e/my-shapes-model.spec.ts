import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { choose, listen, saidSoFar, shapes, trianglesDrawn, view } from './modelShapes.ts'

/**
 * My shapes keeps a 3D model: a small text STL is chosen with Insert, From a file, Any file… and stands; Keep in
 * my shapes keeps it in this browser; in another diagram the window lists it under Kept in this browser, and
 * Enter stands it again: the same model, as wide and as deep, with as many triangles drawn in 3D. Its tile shows
 * its front: as the stage holds it where the model stands, and as a small picture kept with it elsewhere. With
 * no server, as this case runs by itself, the model's small form rides inside the kept card. At 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A ball as a text STL, as a slicer writes one: 2 x `around` x (`bands` - 1) triangles, Z up. */
function ballStl(bands: number, around: number, radius = 20): Buffer {
  const corner = (band: number, step: number): string => {
    const down = (Math.PI * band) / bands
    const turn = (2 * Math.PI * step) / around
    return `   vertex ${radius * Math.sin(down) * Math.cos(turn)} ${radius * Math.sin(down) * Math.sin(turn)} ${radius * Math.cos(down)}`
  }
  const lines = ['solid ball']
  const triangle = (...corners: string[]): void => void lines.push(' facet normal 0 0 0', '  outer loop', ...corners, '  endloop', ' endfacet')
  for (let band = 0; band < bands; band++) {
    for (let step = 0; step < around; step++) {
      const [a, b, c, d] = [corner(band, step), corner(band + 1, step), corner(band + 1, step + 1), corner(band, step + 1)]
      if (band > 0) triangle(a, b, d)
      if (band < bands - 1) triangle(b, c, d)
    }
  }
  return Buffer.from(`${lines.join('\n')}\nendsolid ball\n`, 'latin1')
}

const run = (page: Page, id: string): Promise<unknown> => page.evaluate((command) => window.__app.runCommand(command), id)
/** What a tile's picture is: whether it is a PNG held in its own address, the letters of that address, its longest side, and how many of its pixels are not see-through. */
const pictureOf = (tile: Locator): Promise<{ png: boolean; letters: number; side: number; seen: number }> =>
  tile.locator('img').evaluate(async (image: HTMLImageElement) => {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let seen = 0
    for (let at = 3; at < data.length; at += 4) if (data[at] > 0) seen++
    return { png: image.src.startsWith('data:image/png;base64,'), letters: image.src.length, side: Math.max(canvas.width, canvas.height), seen }
  })

const filesKept = (page: Page): Promise<number> => page.evaluate(() => Object.keys((window.__app.useDoc.getState() as { doc: { files?: object } }).doc.files ?? {}).length)

test('a 3D model is kept in my shapes, stands again in another diagram of this browser by Enter, is gone after one Undo, and is taken out', async ({ page }) => {
  const errors = await openApp(page, 'mode=2d')
  await run(page, 'file.new')
  await expect.poll(async () => (await shapes(page)).length).toBe(0)
  await listen(page)
  await choose(page, 'bracket.stl', ballStl(6, 8))
  await expect.poll(async () => (await shapes(page)).length, { timeout: 30_000 }).toBe(1)
  const [first] = await shapes(page)
  expect(first).toMatchObject({ kind: 'art', label: 'Bracket' })
  await view(page, '3d')
  await expect.poll(() => trianglesDrawn(page, first.id)).toBe(2 * 8 * 5)

  // ITS TILE in the window shows its front, as the stage holds it.
  await run(page, 'insert.myShapes')
  const dialog = page.getByRole('dialog', { name: 'My shapes' })
  const here = dialog.getByRole('region', { name: 'In this diagram' }).getByRole('listitem').filter({ hasText: 'Bracket' })
  await expect(here.locator('img')).toBeVisible()
  expect((await pictureOf(here)).seen).toBeGreaterThan(100)
  await expect(dialog.locator('.k-dialog__desc')).toContainText('3D models')
  await expect(here.locator('.my-shapes__add')).toHaveAttribute('title', 'Adds the 3D model “Bracket” to the drawing')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // KEPT: the command is not greyed for a model, and says where the model is kept.
  await run(page, 'insert.keepShape')
  await expect.poll(async () => (await saidSoFar(page)).join(' ')).toContain('“Bracket” is kept in my shapes, in this browser.')

  // ANOTHER DIAGRAM OF THE SAME BROWSER: the window lists it, and Enter stands it again.
  await openApp(page, 'sample=dev-workflow&mode=2d')
  const before = (await shapes(page)).length
  expect(await filesKept(page)).toBe(0)
  await run(page, 'insert.myShapes')
  const kept = dialog.getByRole('region', { name: 'Kept in this browser' })
  await expect(kept.getByRole('button', { name: 'Bracket', exact: true })).toBeFocused()
  // The kept tile bears the small picture that was written at the keeping: this diagram has no such model.
  const small = await pictureOf(kept.getByRole('listitem').filter({ hasText: 'Bracket' }))
  expect(small).toMatchObject({ png: true })
  expect(small.letters).toBeLessThanOrEqual(24_000)
  expect(small.side).toBeLessThanOrEqual(144)
  expect(small.seen).toBeGreaterThan(100)
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect.poll(async () => (await shapes(page)).length).toBe(before + 1)
  const placed = (await shapes(page)).at(-1)!
  expect(placed).toMatchObject({ kind: 'art', label: 'Bracket', width: first.width, depth: first.depth, height: first.height })
  expect(await filesKept(page)).toBe(1)
  await view(page, '3d')
  await expect.poll(() => trianglesDrawn(page, placed.id)).toBe(2 * 8 * 5)

  // ONE UNDO takes the shape and its entry.
  await run(page, 'edit.undo')
  await expect.poll(async () => (await shapes(page)).length).toBe(before)
  expect(await filesKept(page)).toBe(0)

  // TAKEN OUT under its tile: the group says that nothing is kept.
  await run(page, 'insert.myShapes')
  await kept.getByRole('button', { name: 'Take out: Bracket' }).click()
  await expect(kept).toContainText('Nothing is kept yet.')
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})
