import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre, viewAtRest } from './helpers.ts'
import { openOptionsOfPressed } from './optionsOfPressed.ts'

/*
 * A Diagram shape says what it links to where its name is drawn small. A new diagram of the classic interface
 * opens in 3D at such a zoom: the name is the small readable one (src/scene/names), which said the shape's own
 * name alone, so a linked Diagram shape and one with no link looked the same until a person zoomed in far
 * enough for the name under the shape to be drawn itself.
 *
 * The shape is laid, the view is zoomed and the link is typed with real keys. A readable name is read from the
 * page's own record of it (`userData` of its plate, in src/scene/names/ShapeNames.tsx): the lines it is painted in.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = [
  { where: 'the classic interface', shell: '' },
  { where: 'the simple interface', shell: '&shell=lean' },
]
const VIEWS = [
  { how: 'flat', mode: '2d' },
  { how: 'in 3D', mode: '3d' },
]

/** The readable name of a shape once it is drawn whole: its lines and the height of its block; null until then. */
const readableName = (page: Page, id: string): Promise<{ lines: string[]; height: number } | null> =>
  page.evaluate((shape) => {
    const plate = window.__app.bridge.root!.scene.getObjectByName('shape-names')?.getObjectByName(`name:${shape}`)
    if (!plate?.visible || !plate.userData.box || plate.userData.shown < 1) return null
    return { lines: [...(plate.userData.lines as string[])], height: plate.userData.box.height as number }
  }, id)

const dialog = (page: Page) => page.getByRole('dialog')

/** The times "Zoom out" was pressed until the shape's name was the small readable one: none where it is so as the diagram opens. */
async function zoomedOutUntilSmall(page: Page, id: string): Promise<number> {
  for (let presses = 0; presses <= 6; presses++) {
    await viewAtRest(page)
    // A readable name comes a moment after the view rests.
    const small = await expect
      .poll(() => readableName(page, id), { timeout: 1500 })
      .not.toBeNull()
      .then(
        () => true,
        () => false,
      )
    if (small) return presses
    await page.keyboard.press('-')
  }
  throw new Error('The name of the shape is not drawn small after "Zoom out" was pressed seven times.')
}

for (const { where, shell } of INTERFACES) {
  for (const { how, mode } of VIEWS) {
    test(`${where}, ${how}: the small name of a Diagram shape says the host of its web link on a line under its own, and its name alone with no link`, async ({ page }) => {
      // Nothing is downloaded for a name: the route a download goes by is refused, and counted.
      let downloads = 0
      await page.route('**/api/linked', (route) => {
        downloads += 1
        return route.abort()
      })
      const errors = await openApp(page, `sample=tiny&mode=${mode}&theme=dark${shell}`)
      await page.evaluate(() => window.__app.runCommand('file.new'))
      await expect.poll(() => nodeCount(page)).toBe(0)
      await viewAtRest(page)

      // A Diagram shape from the list, laid by a click, or in the simple interface by the list's Return; Escape leaves its name as it came.
      const centre = await stageCentre(page)
      await page.keyboard.press('/')
      await page.keyboard.type('diagram')
      await page.keyboard.press('Enter')
      if (shell === '') await page.mouse.click(centre.x, centre.y)
      await expect.poll(() => nodeCount(page)).toBe(1)
      await page.keyboard.press('Escape')
      const [id] = await lastNodeIds(page, 1)

      // Where the name under the shape is too small to read, the small name stands for it: with no link, its own name alone.
      const zoomedOut = await zoomedOutUntilSmall(page, id)
      test.info().annotations.push({ type: 'zoomed out', description: `${zoomedOut} times` })
      await expect.poll(() => readableName(page, id).then((name) => name?.lines)).toEqual(['Diagram'])
      const alone = (await readableName(page, id))!

      // The link, typed into the shape's options.
      await openOptionsOfPressed(page, shell !== '')
      await dialog(page).getByRole('tab', { name: 'Linked diagram' }).click()
      await dialog(page).getByPlaceholder('payments.superglass.json').click()
      await page.keyboard.type('https://example.com/team/payments.superglass.json')
      await page.keyboard.press('Enter')
      // The first Escape may only leave the field.
      for (let press = 0; press < 3 && (await dialog(page).count()) > 0; press++) await page.keyboard.press('Escape')
      await expect(dialog(page)).toHaveCount(0)

      // Selected, and with nothing selected: the name's own line, and under it the host.
      await expect.poll(() => readableName(page, id).then((name) => name?.lines)).toEqual(['Diagram', 'example.com'])
      await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length)).toBe(0)
      await viewAtRest(page)
      await expect.poll(() => readableName(page, id).then((name) => name?.lines)).toEqual(['Diagram', 'example.com'])
      expect((await readableName(page, id))!.height).toBeGreaterThan(alone.height)

      expect(downloads).toBe(0)
      expect(errors).toEqual([])
    })
  }
}
