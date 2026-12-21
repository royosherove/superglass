import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnAt, nodePosition, onPage, openApp, viewAtRest } from './helpers.ts'

/**
 * The options of a shape stay open through a press that turns the phase: X and Y of the tab "Place" then show
 * where the phase pressed draws the shape, a number typed and not left is kept for the phase that was shown, and
 * the keyboard stays in its field. On the example "Ticket to pull request in three phases" with classic shapes,
 * in which a file says that "Review" stands south of its row from "Pilot" on; opened by File, Open diagram, in
 * the view "Phases", at 1280 by 720, with a real pointer and real keys.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
/** How far south of its row "Review" stands from "Pilot" on. */
const SOUTH = 132
/** How far a number typed into Y moves the shape. */
const TYPED = 40

type Place = { x: number; z: number }
const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
const phaseShown = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { phaseAt: string | null }).phaseAt)
/** Where the file says that a shape stands from its first later phase on. */
const placeLater = (page: Page, id: string) =>
  page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as unknown as { later: Array<{ position: Place }> }).later[0].position, id)

/** The example in which the file says that "Review" stands south of its row from "Pilot" on, opened by File, Open diagram. */
async function openTheFile(page: Page, query: string): Promise<{ errors: string[]; review: string; home: Place; south: Place; pilot: string }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate((south) => {
    const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
    store.setShapeTheme('classic')
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as {
      phases: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; label: string; position: Place; later?: unknown }>
    }
    const review = Object.values(doc.nodes).find((shape) => shape.label === 'Review')!
    const home = { ...review.position }
    const place = { x: home.x, z: home.z + south }
    const pilot = doc.phases.find((one) => one.name === 'Pilot')!.id
    review.later = [{ from: pilot, position: place }]
    return { text: JSON.stringify({ ...doc, id: 'd_review_stays_open', name: 'Review read phase by phase' }), review: review.id, home, south: place, pilot }
  }, SOUTH)
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'review-phase-by-phase.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('Review read phase by phase')
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
  return { errors, review: file.review, home: file.home, south: file.south, pilot: file.pilot }
}

/** "Pilot" shown, a press on "Review" where it is drawn, Enter for its options, and the tab "Place". */
async function openPlaceInPilot(page: Page, review: string, south: Place): Promise<void> {
  await phase(page, 'Pilot').click()
  await expect(phase(page, 'Pilot')).toBeChecked()
  await viewAtRest(page)
  const body = await onPage(page, south)
  await page.mouse.click(body.x, body.y)
  await expect.poll(() => selected(page)).toEqual([review])
  await page.keyboard.press('Enter')
  // The window may still find its place when it is first pressed: the press is made until the tab is the one shown.
  const tab = page.getByRole('dialog').getByRole('tab', { name: 'Place' })
  await expect(async () => {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 })
  }).toPass()
}

test('in the classic UI the options of a shape stay open at a press on the name of a phase: Y shows the place of the phase pressed, a number typed stays in the phase that was shown, and the keyboard stays in Y', async ({ page }) => {
  const { errors, review, home, south } = await openTheFile(page, EXAMPLE)
  const options = page.getByRole('dialog')
  const y = options.getByLabel('Y position')
  await openPlaceInPilot(page, review, south)
  await expect(y).toHaveValue(String(south.z))

  await phase(page, 'Today').click()
  await expect(phase(page, 'Today')).toBeChecked()
  await expect(options).toHaveCount(1)
  await expect(y).toHaveValue(String(home.z))
  await expect.poll(() => drawnAt(page, review)).toEqual(home)

  await y.fill(String(home.z + TYPED))
  await phase(page, 'Pilot').click()
  await expect(phase(page, 'Pilot')).toBeChecked()
  await expect(options).toHaveCount(1)
  expect(await nodePosition(page, review)).toEqual({ x: home.x, z: home.z + TYPED })
  expect(await placeLater(page, review)).toEqual(south)
  await expect(y).toHaveValue(String(south.z))
  await expect(y).toBeFocused()
  await expect.poll(() => drawnAt(page, review)).toEqual(south)
  expect(await selected(page)).toEqual([review])
  expect(errors).toEqual([])
})

test('in the simple UI, where the options lie over the names of the phases, they stay open at a press on All phases at once beside them: Y shows the place of the file, a number typed stays in the phase that was shown, and the keyboard stays in Y', async ({ page }) => {
  const { errors, review, home, south } = await openTheFile(page, `${EXAMPLE}&shell=lean`)
  const options = page.getByRole('dialog')
  const y = options.getByLabel('Y position')
  await openPlaceInPilot(page, review, south)
  await expect(y).toHaveValue(String(south.z))

  await y.fill(String(south.z + TYPED))
  await page.getByTestId('phase-all').click()
  await expect.poll(() => phaseShown(page)).toBeNull()
  await expect(options).toHaveCount(1)
  expect(await placeLater(page, review)).toEqual({ x: south.x, z: south.z + TYPED })
  expect(await nodePosition(page, review)).toEqual(home)
  await expect(y).toHaveValue(String(home.z))
  await expect(y).toBeFocused()
  expect(await selected(page)).toEqual([review])
  expect(errors).toEqual([])
})
