import { expect, test } from '@playwright/test'

test('the app boots and renders the stage', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?sample=tiny')
  await page.waitForFunction(() => !!(window as unknown as { __arch3d?: { bridge: { root: unknown } } }).__arch3d?.bridge.root)
  await expect(page.getByTestId('stage').locator('canvas')).toBeVisible()
  expect(errors).toEqual([])
})
