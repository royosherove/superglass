import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A hundred diagrams are open at once, each in a tab: the row of tabs rolls, the tab in front is in sight, and
 * one of the others is found by its name. A person does it here with a real pointer and real keys.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'
const ROW = '.doc-tabs__row'
const LIST = '.doc-tabs-list'
const FIND = 'Find an open tab'
/** How many tabs can be open at once (`MAX_TABS` of src/docTabs/tabs.ts). */
const MAX_TABS = 100

const UIS: Array<[ui: string, query: string]> = [
  ['classic UI', 'sample=tiny&mode=2d'],
  ['simple UI', 'sample=tiny&mode=2d&shell=lean'],
]

/** Makes tabs until `upTo` are open, the last in front: each a diagram of its own with one shape, "Plan 2" to "Plan 100". */
async function openTabs(page: Page, upTo: number): Promise<void> {
  const open = await page.locator(TAB).count()
  await page.evaluate(
    ([from, to]) => {
      for (let n = from; n <= to; n++) {
        window.__app.runCommand('tabs.new')
        const store = window.__app.useDoc.getState()
        store.renameDocument(`Plan ${n}`)
        store.addNode({ kind: 'roundedBox', layerId: store.doc.layers[0].id, label: `Step of plan ${n}`, x: 0, z: 0 })
      }
    },
    [open + 1, upTo],
  )
  await expect(page.locator(TAB)).toHaveCount(upTo)
}

/** The name of the tab in front, where the whole of that tab lies inside the row; else where it lies. */
const frontInSight = (page: Page) =>
  page.locator(ROW).evaluate((row) => {
    const tab = row.querySelector('[data-front]')!
    const [inner, outer] = [tab.getBoundingClientRect(), row.getBoundingClientRect()]
    return inner.left >= outer.left && inner.right <= outer.right + 1 ? tab.querySelector('.doc-tabs__label')!.textContent : `${inner.left} to ${inner.right} of ${outer.left} to ${outer.right}`
  })

const nameOnStage = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
const rolledTo = (page: Page) => page.locator(ROW).evaluate((row) => row.scrollLeft)

for (const [ui, query] of UIS) {
  test(`${ui}: with a hundred tabs open the row rolls by the wheel, the tab in front comes into sight by a key, by a press and by a new width of the window, and “+” and the button of the list stay in the window`, async ({ page }) => {
    const errors = await openApp(page, query)
    await openTabs(page, 3)
    await expect(page.getByRole('button', { name: FIND })).toHaveCount(0)
    await openTabs(page, MAX_TABS)
    expect(await frontInSight(page)).toBe(`Plan ${MAX_TABS}`)
    for (const button of [page.locator('.doc-tabs__new'), page.getByRole('button', { name: FIND })]) {
      const box = (await button.boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(1280)
    }

    await page.locator(ROW).hover()
    const end = await rolledTo(page)
    await page.mouse.wheel(0, -600)
    await expect.poll(() => rolledTo(page)).toBe(end - 600)

    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+Alt+2')
    await expect.poll(() => frontInSight(page)).toBe('Plan 2')
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+Alt+PageUp')
    await page.keyboard.press('ControlOrMeta+Alt+PageUp')
    await expect.poll(() => frontInSight(page)).toBe(`Plan ${MAX_TABS}`)
    await page.setViewportSize({ width: 1024, height: 720 })
    await expect.poll(() => frontInSight(page)).toBe(`Plan ${MAX_TABS}`)
    expect(errors).toEqual([])
  })

  test(`${ui}: a tab is found among a hundred by its name, by the keys alone once the list is open, and Esc closes the list and leaves the tab in front`, async ({ page }) => {
    const errors = await openApp(page, query)
    await openTabs(page, MAX_TABS)
    await viewAtRest(page)
    await page.getByRole('button', { name: FIND }).click()
    await expect(page.locator(`${LIST} input`)).toBeFocused()
    await page.keyboard.type('plan 4')
    // "Plan 4" itself leads, then "Plan 40" to "Plan 49", then the eight that only end in a 4.
    await expect(page.locator(`${LIST} [role="option"]`)).toHaveCount(19)
    await expect(page.locator(`${LIST} [role="status"]`)).toHaveText(`19 of ${MAX_TABS} tabs`)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.locator(LIST)).toHaveCount(0)
    await expect.poll(() => nameOnStage(page)).toBe('Plan 41')
    await expect.poll(() => frontInSight(page)).toBe('Plan 41')

    await page.getByRole('button', { name: FIND }).click()
    await page.keyboard.type('no such name')
    await expect(page.locator(`${LIST} [role="status"]`)).toHaveText('No open tab has that name.')
    await page.keyboard.press('Escape')
    await expect(page.locator(LIST)).toHaveCount(0)
    expect(await nameOnStage(page)).toBe('Plan 41')
    expect(errors).toEqual([])
  })
}

test('a hundred tabs with changes stand again after a reload, each with its shape, and nothing is said', async ({ page }) => {
  // No example in the address: a session of an address keeps nothing beyond its page.
  await openApp(page, 'mode=2d')
  await openTabs(page, MAX_TABS)
  const names = () => page.locator(`${TAB} .doc-tabs__label`).allTextContents()
  const before = await names()
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await expect.poll(names).toEqual(before)
  await expect(page.locator('.chrome-toast')).toHaveCount(0)
  for (const n of [9, 57, 99]) {
    await page.getByRole('button', { name: FIND }).click()
    await page.keyboard.type(`plan ${n}`)
    await page.keyboard.press('Enter')
    await expect.poll(() => nameOnStage(page)).toBe(`Plan ${n}`)
    expect(await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes).map((node) => (node as { label: string }).label))).toEqual([`Step of plan ${n}`])
  }
})
