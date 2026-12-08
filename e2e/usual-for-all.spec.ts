import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/**
 * "Put the usual numbers back for everything here" in the right bar's "In a run" lies on no other control:
 * it once hung over the last letters of "Set the team…", and a press a person aimed at the
 * team put every number of the shape back. At 1280 x 720, with a real pointer and real keys; the boxes are read
 * from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const USUAL_FOR_ALL = 'Put the usual numbers back for everything here'

const bar = (page: Page): Locator => page.getByTestId('inspector')
const usualForAll = (page: Page): Locator => bar(page).getByRole('button', { name: USUAL_FOR_ALL })

/** The ids of the shape and of the first connector that leaves it, by the shape's name. */
const idsOf = (page: Page, label: string): Promise<{ node: string; edge: string }> =>
  page.evaluate((name) => {
    const { nodes, edges } = window.__arch3d.useDoc.getState().doc
    const node = (Object.values(nodes) as Array<{ id: string; label: string }>).find((each) => each.label === name)!.id
    const edge = (Object.values(edges) as Array<{ id: string; source: { nodeId: string } }>).find((each) => each.source.nodeId === node)!.id
    return { node, edge }
  }, label)

/**
 * The names of the right bar's controls whose boxes meet the button's, the button's own parts and what holds
 * it apart: a control is anything a press or the keyboard can reach.
 */
const liesOn = (page: Page): Promise<string[]> =>
  page.evaluate((label) => {
    const panel = document.querySelector('[data-testid="inspector"]')!
    const button = panel.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!
    const box = button.getBoundingClientRect()
    const controls = [...panel.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [role="button"], [role="combobox"], [role="radio"], [role="switch"], [role="slider"], [tabindex]')]
    return controls
      .filter((each) => each !== button && !each.contains(button) && !button.contains(each) && each.getClientRects().length > 0)
      .filter((each) => {
        const other = each.getBoundingClientRect()
        return Math.min(box.right, other.right) - Math.max(box.left, other.left) > 0 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 0
      })
      .map((each) => (each.getAttribute('aria-label') || each.textContent || each.tagName).trim().slice(0, 60))
  }, USUAL_FOR_ALL)

test('a press on the last letters of "Set the team…" opens the team’s menu and the shape keeps its numbers', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory')
  const { node } = await idsOf(page, 'Developer')
  const at = await shapeOnPage(page, node)
  await page.mouse.click(at.x, at.y)

  const atOnce = bar(page).locator('.bf-row').filter({ has: page.locator('.k-field__label', { hasText: /^At once$/ }) }).locator('input')
  await atOnce.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('4')
  await page.keyboard.press('Tab')
  await expect(atOnce).toHaveValue('4')
  await expect(usualForAll(page)).toBeEnabled()

  // Its last letters, 28 px from its end: the middle of where the button for everything hung.
  const team = await bar(page).getByRole('button', { name: 'Set the team…' }).boundingBox()
  await page.mouse.click(team!.x + team!.width - 28, team!.y + team!.height / 2)

  await expect(page.getByRole('combobox', { name: 'Set the team' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(atOnce).toHaveValue('4')
})

test('the button that puts every number back lies on no other control, for a shape with "More" open and for a connector', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory')
  const { node, edge } = await idsOf(page, 'Developer')

  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), node)
  await expect(usualForAll(page)).toBeVisible()
  expect(await liesOn(page)).toEqual([])
  await bar(page).locator('[data-build-fold="shape-more"] .bf-fold__toggle').click()
  await usualForAll(page).scrollIntoViewIfNeeded()
  expect(await liesOn(page)).toEqual([])

  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), edge)
  await expect(usualForAll(page)).toBeVisible()
  expect(await liesOn(page)).toEqual([])
})
