import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { otherButton, pressMiddle, selectNorthRowOfServices, shapesBefore, stageRead } from './halfNameOnStage.ts'
import { nameAtRest } from './layerNameOnStage.ts'

/**
 * The name of the half that "Split layer" makes, on "Layered system" (bottom to top Data, Services and
 * Experience) in the 3D view, in a window of 1280 x 720: it stands with the name of the layer it was split off,
 * in front of both sheets, where it is read and pressed.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'

/** What the stage shows once the view rests and the names of the layers stand still. */
async function namesAtRest(page: Page) {
  let last = ''
  await expect
    .poll(
      async () => {
        await viewAtRest(page)
        const now = JSON.stringify((await stageRead(page)).names)
        const still = now === last
        last = now
        return still
      },
      { message: 'the names of the layers stand still' },
    )
    .toBe(true)
  return stageRead(page)
}

/** The box of each name on the page, by its layer, to the pixel. */
const boxes = (read: Awaited<ReturnType<typeof stageRead>>) =>
  Object.fromEntries(read.names.map((name) => [name.layer, [name.left, name.top, name.right, name.bottom].map(Math.round)]))

test('the names of the three layers stand where they stood as the example opens', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const opened = boxes(await namesAtRest(page))
  // Where the three stood before sheets that lie beside each other shared a column, on a graphics card.
  const stood: Record<string, number[]> = { Data: [197, 424, 236, 445], Services: [252, 336, 312, 357], Experience: [334, 215, 406, 236] }
  expect(Object.keys(opened).sort()).toEqual(Object.keys(stood).sort())
  for (const [layer, box] of Object.entries(stood)) box.forEach((side, at) => expect(Math.abs(opened[layer][at] - side), `${layer}: ${opened[layer]}`).toBeLessThanOrEqual(1))
  expect(errors).toEqual([])
})

test('after Split layer by the menu of a name no shape stands before the name of the new half; a press on either name takes its layer in hand; Merge down puts every name back', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const opened = boxes(await namesAtRest(page))

  await selectNorthRowOfServices(page)
  await otherButton(page, await nameAtRest(page, 'Services'))
  await page.getByRole('menu', { name: 'Layer menu' }).getByRole('menuitem', { name: /^Split layer/ }).click()
  await expect(page.getByText(/^Moved 3 shapes to the new layer “Services 2”/)).toBeVisible()
  // The pointer leaves the stage, so that nothing stands under it.
  await page.mouse.move(640, 700)

  const split = await namesAtRest(page)
  const nameOf = (read: typeof split, layer: string) => read.names.find((name) => name.layer === layer)!
  expect(split.inHand).toBe('Services 2')
  for (const layer of ['Services 2', 'Services']) expect(shapesBefore(split, nameOf(split, layer)), `shapes before the name of ${layer}`).toEqual([])
  // The two names stand as a column: the half over the layer it was split off, their right ends in one line.
  expect(nameOf(split, 'Services 2').bottom).toBeLessThanOrEqual(nameOf(split, 'Services').top)
  expect(Math.abs(nameOf(split, 'Services 2').right - nameOf(split, 'Services').right)).toBeLessThanOrEqual(1)
  for (const layer of ['Data', 'Experience']) expect(boxes(split)[layer]).toEqual(opened[layer])

  await pressMiddle(page, nameOf(split, 'Services'))
  await expect.poll(async () => (await stageRead(page)).inHand).toBe('Services')
  await pressMiddle(page, nameOf(await namesAtRest(page), 'Services 2'))
  await expect.poll(async () => (await stageRead(page)).inHand).toBe('Services 2')

  await page.locator('.layers__list [data-layer-row]').filter({ has: page.getByText('Services 2', { exact: true }) }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Merge down/ }).click()
  await expect(page.getByText(/^Merged “Services 2” into “Services”\./)).toBeVisible()
  await page.mouse.move(640, 700)
  expect(boxes(await namesAtRest(page))).toEqual(opened)
  expect(errors).toEqual([])
})
