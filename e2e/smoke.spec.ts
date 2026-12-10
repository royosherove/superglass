import { expect, test } from '@playwright/test'

test('the app boots and renders the stage', { tag: '@smoke' }, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?sample=tiny')
  await page.waitForFunction(() => !!(window as unknown as { __app?: { bridge: { root: unknown } } }).__app?.bridge.root)
  await expect(page.getByTestId('stage').locator('canvas')).toBeVisible()
  expect(errors).toEqual([])
})
