import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, layerCount, openApp, stageCentre, ui } from './helpers.ts'

const pose = (page: Page) =>
  page.evaluate(() => window.__app.bridge.camera.getPose() as { position: number[]; target: number[] })

function direction(p: { position: number[]; target: number[] }): number[] {
  const d = p.position.map((v, i) => v - p.target[i])
  const length = Math.hypot(...d)
  return d.map((v) => v / length)
}

test.describe('views and layers', () => {
  test('2 and 3 switch between the flat view and the 3D view', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, 'sample=kitchen&mode=2d')
    await page.keyboard.press('3')
    await page.waitForTimeout(900)
    expect(await ui(page, 'viewMode')).toBe('3d')
    await page.keyboard.press('2')
    await page.waitForTimeout(900)
    expect(await ui(page, 'viewMode')).toBe('2d')
    expect(errors).toEqual([])
  })

  test('in 3D, right-drag orbits, and so does Shift + right-drag', async ({ page }) => {
    await openApp(page, 'sample=kitchen&mode=3d')
    await page.waitForTimeout(900)
    const c = await stageCentre(page)

    // Each drag turns the view about where it looks: the target holds, the direction to the camera changes.
    for (const key of [null, 'Shift'] as const) {
      const before = await pose(page)
      if (key) await page.keyboard.down(key)
      await drag(page, c, { x: c.x + 160, y: c.y + 60 }, 'right')
      if (key) await page.keyboard.up(key)
      await page.waitForTimeout(600)
      const after = await pose(page)
      expect(Math.hypot(...before.target.map((v, i) => v - after.target[i]))).toBeLessThan(1)
      expect(Math.hypot(...direction(before).map((v, i) => v - direction(after)[i]))).toBeGreaterThan(0.05)
    }
  })

  test('L adds a layer above and ] / [ walk the stack', async ({ page }) => {
    await openApp(page, 'sample=kitchen&mode=2d')
    const layers = await layerCount(page)
    await page.keyboard.press('l')
    await page.waitForTimeout(200)
    expect(await layerCount(page)).toBe(layers + 1)
    const top = await ui<string>(page, 'activeLayerId')
    await page.keyboard.press('[')
    await page.waitForTimeout(100)
    expect(await ui<string>(page, 'activeLayerId')).not.toBe(top)
    await page.keyboard.press(']')
    await page.waitForTimeout(100)
    expect(await ui<string>(page, 'activeLayerId')).toBe(top)
  })
})
