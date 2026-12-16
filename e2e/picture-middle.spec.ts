import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FIT_MARGIN } from '../src/geometry/fitMargin.ts'
import { openApp, openSettingsHeading, toSettingsTab, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A picture that is fitted to the drawing has the drawing in its middle. The drawing is "Layered system" in the
 * 3D view: three layers whose shapes stand apart, seen at a slant. What is read is the picture itself, made by
 * the page's own export: the box of the px that differ from the px of its corner.
 */

/** The size of the picture that is asked of the page, in px. */
const PICTURE = { width: 1920, height: 1080 }

/** How far the drawing may stand from where the fit lays it, in px: a shape is drawn up to 11 px short of the corners of its own box. */
const SHORT_OF_ITS_CORNERS = 12

/** The switch of Settings that keeps the names of the layers on the stage while the sheets are hidden. */
const NAMES_STAY = 'Layer names when sheets are hidden: shown'

/** What the scene draws of the layers: how many sheets and how many names. */
const layersDrawn = (page: Page) =>
  page.evaluate(() => {
    const drawn = { sheets: 0, names: 0 }
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      if (o.name === 'layer-sheet') drawn.sheets++
      if (o.name === 'sheet-tab') drawn.names++
    })
    return drawn
  }) as Promise<{ sheets: number; names: number }>

/** A PNG of the drawing, fitted to it, by the page's own export: the four sides of the box of what is drawn in it. */
const drawnInFittedPicture = (page: Page) =>
  page.evaluate(async (size) => {
    const { blob } = await window.__app.exportApi.exportDiagram('png', { ...size, scale: 1, framing: 'fit' })
    const image = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const at = (y * image.width + x) * 4
        if (data[at] === data[0] && data[at + 1] === data[1] && data[at + 2] === data[2]) continue
        box.left = Math.min(box.left, x)
        box.top = Math.min(box.top, y)
        box.right = Math.max(box.right, x + 1)
        box.bottom = Math.max(box.bottom, y + 1)
      }
    }
    return box
  }, PICTURE)

/** The drawing stands in the middle of a fitted picture, and the side that it fills leaves the margin of a fit at both ends. */
async function expectInTheMiddle(page: Page, camera: string): Promise<void> {
  await viewAtRest(page)
  await expect(async () => {
    const box = await drawnInFittedPicture(page)
    expect(Math.abs((box.left + box.right) / 2 - PICTURE.width / 2), `${camera}: the middle, across`).toBeLessThanOrEqual(SHORT_OF_ITS_CORNERS)
    expect(Math.abs((box.top + box.bottom) / 2 - PICTURE.height / 2), `${camera}: the middle, down`).toBeLessThanOrEqual(SHORT_OF_ITS_CORNERS)
    const fillsItsHeight = (box.bottom - box.top) / PICTURE.height >= (box.right - box.left) / PICTURE.width
    const [near, far, side] = fillsItsHeight ? [box.top, PICTURE.height - box.bottom, PICTURE.height] : [box.left, PICTURE.width - box.right, PICTURE.width]
    for (const margin of [near, far]) expect(Math.abs(margin - (FIT_MARGIN * side) / 2), `${camera}: a margin of the side that the fit fills`).toBeLessThanOrEqual(SHORT_OF_ITS_CORNERS)
  }).toPass({ timeout: 30_000 })
}

test('a picture fitted to a drawing in 3D with the layer sheets hidden and the layer names off has the drawing in the middle, with perspective and without', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=layered-system&mode=3d')
  await viewAtRest(page)

  // The key of the sheets, then Settings by its key: "Look", Tab to the switch of the names and Space.
  await pressChord(page, 'Alt+U', 'windows')
  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'Look')
  await openSettingsHeading(page, 'In the 3D view')
  const turn = page.locator('.k-dialog.settings').getByRole('switch', { name: NAMES_STAY, exact: true })
  for (let tabs = 0; tabs < 40 && !(await turn.evaluate((el) => el === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(turn).toBeFocused()
  await page.keyboard.press('Space')
  await expect(turn).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog.settings')).toBeHidden()
  await expect.poll(() => layersDrawn(page)).toEqual({ sheets: 0, names: 0 })

  await expectInTheMiddle(page, 'with perspective')

  // The key of the 3D view without perspective.
  await pressChord(page, 'Shift+O', 'windows')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().projection)).toBe('orthographic')
  await expectInTheMiddle(page, 'without perspective')
})
