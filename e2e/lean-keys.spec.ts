import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MENU } from '../src/factory/words/leanLines.ts'
import { openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/*
 * THE ARROW KEYS WHERE A RUN IS WATCHED, in the simple UI: in Observe, Story, Simulate, Bottleneck and Movie a
 * person selects a shape to read its card and looks about with the arrows. An arrow moves the view and the shape
 * stays; Shift with an arrow does nothing. The rows of Nudge still move the shape and print no arrow there. In
 * Build, and everywhere in the advanced UI, an arrow moves the selected shape. Phases is held by
 * e2e/phases.spec.ts and e2e/phase-place.spec.ts. By real keys and a real pointer, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ai-software-factory&mode=2d'
const simple = (view: string) => `shell=lean&${EXAMPLE}&view=${view}`
const advanced = (view: string) => `shell=full&${EXAMPLE}&view=${view}`
/** A shape of the example with room around it, by its name. */
const SHAPE = 'Review agent'
/** Where a run is watched. */
const WATCHED = ['observe', 'story', 'simulate', 'bottleneck', 'movie']
/** The words of the foot that say where the drawing is kept. */
const KEPT = '[data-testid="lean-foot"] .lean-foot__kept'
const NUDGE_RIGHT = 'edit.nudge.right'

/** What a press can change: where the selected shape stands in the file, where the camera looks, and how many steps Undo has. */
interface Stands {
  shape: [number, number]
  camera: number[]
  undo: number
}
const stands = (page: Page): Promise<Stands> =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { position } = useDoc.getState().doc.nodes[useUI.getState().selection.nodeIds[0]]
    return {
      shape: [position.x, position.z] as [number, number],
      camera: (bridge.camera.getPose().target as number[]).map((n) => Math.round(n)),
      undo: (useDoc.getState() as unknown as { past: unknown[] }).past.length,
    }
  })

/** The document of the page is held, so that a later moment can ask whether it is still the same object. */
const holdDocument = (page: Page) => page.evaluate(() => void ((window as unknown as { heldDocument: unknown }).heldDocument = window.__app.useDoc.getState().doc))
const sameDocument = (page: Page) => page.evaluate(() => (window as unknown as { heldDocument: unknown }).heldDocument === window.__app.useDoc.getState().doc)

/** The page as it starts, once every view has said what it puts in its places and the view is at rest. */
async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await viewAtRest(page)
  return errors
}

/** The shape pressed where it stands, as a person presses it: it is then the one thing selected. */
async function pressShape(page: Page, label: string): Promise<void> {
  await viewAtRest(page)
  const id = await page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([id])
  await viewAtRest(page)
}

async function arrow(page: Page, key: string): Promise<void> {
  await page.keyboard.press(key)
  await viewAtRest(page)
}

/** The row of a nudge in the open menu Arrange, under Nudge: found by the command it runs. */
async function nudgeRow(page: Page, command: string) {
  const isSimple = await page.locator('.app--lean').count()
  if (isSimple) {
    await page.getByTestId('lean-top').getByRole('button', { name: MENU, exact: true }).click()
    await page.getByRole('menuitem', { name: 'Arrange', exact: true }).hover()
  } else await page.getByRole('menubar').getByRole('menuitem', { name: 'Arrange', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Nudge', exact: true }).hover()
  const row = page.locator(`.k-menu [data-menu-command="${command}"]`)
  await expect(row).toBeVisible()
  return row
}

for (const view of WATCHED) {
  test(`in the simple UI, in ${view}, where a run is watched, an arrow moves the view and leaves a selected shape where it stood`, async ({ page }) => {
    const errors = await opened(page, simple(view))
    if (view === 'movie') expect(await page.evaluate(() => (window.__app as unknown as { movie: { playing: () => boolean } }).movie.playing())).toBe(false)
    const kept = await page.locator(KEPT).innerText()
    await pressShape(page, SHAPE)
    const before = await stands(page)
    await holdDocument(page)

    for (let press = 0; press < 3; press++) await arrow(page, 'ArrowRight')
    const after = await stands(page)
    expect(after.shape).toEqual(before.shape)
    expect(after.camera).not.toEqual(before.camera)
    expect(after.undo).toBe(before.undo)
    expect(await sameDocument(page)).toBe(true)
    await expect(page.locator(KEPT)).toHaveText(kept)

    await arrow(page, 'Shift+ArrowRight')
    expect(await stands(page)).toEqual(after)
    expect(await sameDocument(page)).toBe(true)
    expect(errors).toEqual([])
  })
}

test('there the rows of Nudge print no arrow and still move the shape', async ({ page }) => {
  const errors = await opened(page, simple('observe'))
  await pressShape(page, SHAPE)
  const before = await stands(page)
  const row = await nudgeRow(page, NUDGE_RIGHT)
  await expect(row.locator('.k-menu__kbd')).toHaveCount(0)
  await row.click()
  await expect.poll(async () => (await stands(page)).shape[0]).toBeGreaterThan(before.shape[0])
  expect((await stands(page)).undo).toBe(before.undo + 1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await stands(page)).shape).toEqual(before.shape)
  expect(errors).toEqual([])
})

test('in Build of the simple UI an arrow moves the selected shape', async ({ page }) => {
  const errors = await opened(page, simple('build'))
  await pressShape(page, SHAPE)
  const before = await stands(page)
  await arrow(page, 'ArrowRight')
  expect((await stands(page)).shape[0]).toBeGreaterThan(before.shape[0])
  await expect((await nudgeRow(page, NUDGE_RIGHT)).locator('.k-menu__kbd')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('in the advanced UI an arrow moves the selected shape in Observe, as before', async ({ page }) => {
  const errors = await opened(page, advanced('observe'))
  await pressShape(page, SHAPE)
  const before = await stands(page)
  await arrow(page, 'ArrowRight')
  const once = await stands(page)
  const step = once.shape[0] - before.shape[0]
  expect(step).toBeGreaterThan(0)
  expect([once.camera, once.undo]).toEqual([before.camera, before.undo + 1])
  await arrow(page, 'Shift+ArrowRight')
  expect((await stands(page)).shape[0] - once.shape[0]).toBe(5 * step)
  await expect((await nudgeRow(page, NUDGE_RIGHT)).locator('.k-menu__kbd')).toHaveCount(1)
  expect(errors).toEqual([])
})
