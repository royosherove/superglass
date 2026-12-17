import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pressIsOver } from './helpers.ts'

/**
 * The far left of a layer's see-through slider leaves nothing of its sheet but a striped outer edge and its name
 * tag: the sheet is fully invisible but for its outer edges, which become striped lines, and the names
 * stay visible. A real pointer on the slider under the row of the layer in hand, on "Layered system".
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
/** The slider under the row of the layer in hand, and the words beside it. */
const SLIDER = '[data-layers="row-sheet"].is-active [role="slider"]'
const READ_OUT = '[data-layers="row-sheet"].is-active [data-layers="sheet-value"]'

interface Sheet {
  /** The stage draws a surface (`sheet-fill`), and how much of the layer's colour lies on it. */
  surface: boolean
  wash: number | null
  /** Its border is a striped line, and how wide it is on the screen. */
  striped: boolean
  borderWidth: number
  /** Its name tag is drawn. */
  tag: boolean
}

/** What the stage draws of the sheet of the layer in hand. */
const sheetInHand = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useUI } = window.__app
    const inHand = useUI.getState().activeLayerId
    const found: Sheet[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'layer-sheet' || o.userData.layerId !== inHand) return
      // oxlint-disable-next-line typescript/no-explicit-any
      const part = (name: string) => o.children.find((child: any) => child.name === name)
      const fill = part('sheet-fill')
      const border = part('sheet-border')
      found.push({
        surface: Boolean(fill),
        wash: fill ? Number(fill.material.opacity.toFixed(3)) : null,
        striped: Boolean(border.material.dashed),
        borderWidth: border.material.linewidth,
        tag: Boolean(part('sheet-tab')),
      })
    })
    return found[0]
  })

/** What the layer in hand keeps of its sheet in the document. */
const kept = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const layer = useDoc.getState().doc.layers.find((l: { id: string }) => l.id === useUI.getState().activeLayerId)
    return { solid: 'solid' in layer, outlineOnly: layer.outlineOnly === true }
  })

test.describe('the far left of a layer’s see-through slider', () => {
  test('dragged all the way left, the sheet has no surface and a striped edge; one step right, the glass sheet is back as it was', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const slider = page.locator(SLIDER)
    await expect(slider).toHaveAttribute('aria-valuenow', '0')
    // The glass sheet every layer starts with: a wash of its colour, a full line round it, its name tag.
    await expect.poll(async () => (await sheetInHand(page)).wash).toBeGreaterThan(0.2)
    const glass = await sheetInHand(page)
    expect(glass).toMatchObject({ surface: true, striped: false, tag: true })

    // The thumb, taken with the pointer and carried past the track's left end.
    const track = (await slider.boundingBox())!
    const y = track.y + track.height / 2
    const { min, max } = await slider.evaluate((el) => ({ min: Number(el.getAttribute('aria-valuemin')), max: Number(el.getAttribute('aria-valuemax')) }))
    await page.mouse.move(track.x + 4 + ((track.width - 8) * (0 - min)) / (max - min), y)
    await page.mouse.down()
    await page.mouse.move(track.x + 2, y, { steps: 4 })
    await page.mouse.move(track.x - 40, y, { steps: 4 })
    await page.mouse.up()

    await expect(slider).toHaveAttribute('aria-valuetext', 'outline only')
    await expect(page.locator(READ_OUT)).toHaveText('outline only')
    expect(await kept(page)).toEqual({ solid: false, outlineOnly: true })
    await expect.poll(() => sheetInHand(page)).toMatchObject({ surface: false, wash: null, striped: true, tag: true })

    // One step right, by the Right arrow: the layer keeps nothing again, and its sheet is the glass sheet it was.
    await pressIsOver(page)
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    await expect(slider).toHaveAttribute('aria-valuenow', '0')
    await expect(page.locator(READ_OUT)).toHaveText('0%')
    expect(await kept(page)).toEqual({ solid: false, outlineOnly: false })
    await expect.poll(() => sheetInHand(page)).toEqual(glass)
    expect(errors).toEqual([])
  })
})
