import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, shapeOnPage } from './helpers.ts'

/**
 * A block that comes in with a phase, on a connector that an earlier phase has too:
 * "Pilot" in hand, a click on the connector Ticket to Build, "Insert a block…", Review. Today
 * must read what it read before: its count on the bar, no story that cannot happen, its row of the roadmap.
 * The check beside "Check the factory" is of the phase shown: Today's says what it said before; Pilot's, the
 * phase the block came in with, and Scale's say what the block brings to fix, which the insert's message named.
 * At 1280 x 720 with a real pointer and real keys; the drawing is read from the app, the words from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc))
const toasts = (page: Page) => page.evaluate(() => (window.__arch3d.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))
const selectedConnectors = (page: Page) => page.evaluate(() => (window.__arch3d.useUI.getState() as unknown as { selection: { edgeIds: string[] } }).selection.edgeIds)

interface Connector {
  id: string
  source: { nodeId: string }
  target: { nodeId: string }
  phase?: string
  until?: string
}
const connectors = (page: Page): Promise<Connector[]> => page.evaluate(() => Object.values(window.__arch3d.useDoc.getState().doc.edges) as unknown as Connector[])

/** What stands beside "Check the factory": it is of the phase the bar shows. */
const checkSays = (page: Page) => page.locator('.bc-check .bc-note')

/** What "Today" reads: its count on the bar, whether the bar says that a story cannot happen, the check, and its row of the roadmap. */
async function today(page: Page): Promise<{ news: string; cannot: boolean; check: string; row: string }> {
  await phase(page, 'Today').click()
  await expect(checkSays(page)).toBeVisible()
  const news = await page.getByTestId('phase-news').innerText()
  const cannot = (await page.getByTestId('phase-bar').innerText()).includes('cannot happen')
  const check = await checkSays(page).innerText()
  // The roadmap's table stands in the view's dock: Today's row is read where it stands.
  const row = (await page.locator('[data-roadmap="row"][data-phase="p_today"]').innerText()).replace(/\s+/g, ' ')
  return { news, cannot, check, row }
}

test('Review inserted with Pilot in hand on a connector that Today has too leaves Today as it was, and one undo takes it out', async ({ page }) => {
  // In the view Phases: there Pilot is in hand on the stage, and what is inserted comes in with it.
  await openApp(page, 'sample=ticket-in-three-phases&mode=2d&view=phases')
  const before = await today(page)
  expect(before.news).toBe('Today: 5 shapes and 4 connectors')
  expect(before).toMatchObject({ cannot: false, check: 'Nothing to fix, 1 idea' })
  for (const figure of ['16 a day', '1.5 days', '$2.69']) expect(before.row).toContain(figure)
  const asOpened = await drawing(page)

  await phase(page, 'Pilot').click()
  const [ticket, build] = [await shapeOnPage(page, 'n_ticket'), await shapeOnPage(page, 'n_build')]
  await page.mouse.click((ticket.x + build.x) / 2, (ticket.y + build.y) / 2)
  expect(await selectedConnectors(page)).toEqual(['e_ticket_build'])
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('insert a block')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.keyboard.type('review')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(10)

  // The connector is kept and gone from Pilot; one like it leads from Ticket to the block and comes in with Pilot.
  const drawn = await connectors(page)
  expect(drawn.find((one) => one.id === 'e_ticket_build')).toMatchObject({ source: { nodeId: 'n_ticket' }, target: { nodeId: 'n_build' }, until: 'p_pilot' })
  expect(drawn.filter((one) => one.source.nodeId === 'n_ticket' && one.id !== 'e_ticket_build').map((one) => one.phase)).toEqual(['p_pilot'])
  const said = (await toasts(page)).join(' ')
  expect(said).toContain('Before Pilot the work still goes from Ticket straight to Build, and “A ticket, from the board to production” is told as before.')

  // Today is left as it was, its check too: Review is not in Today.
  expect(await today(page)).toEqual(before)
  // Pilot, which the block came in with, and Scale after it have more to fix (Review's way back makes a round with Ticket): the message named it.
  expect(said).toContain('New to fix: ')
  for (const later of ['Pilot', 'Scale']) {
    await phase(page, later).click()
    await expect(checkSays(page)).toHaveText('2 to fix, 1 idea')
  }

  await page.keyboard.press('ControlOrMeta+z')
  expect(await drawing(page)).toBe(asOpened)
})
