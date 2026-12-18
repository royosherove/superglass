import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MARKS_NAME } from '../src/scene/cornerMarks/named.ts'
import { STATE_ROW } from '../src/ui/inspector/stateWords.ts'
import { callsAtRest } from './glowKit.ts'
import { onPage, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * The mark of a state on the stage: a person gives a shape a state in the row "State" of the side panel and the
 * shape wears a small mark at its bottom left. All marks are one object of the scene: what it draws is asked of
 * the object itself, and a drawing with no state has no such object.
 */

test.use({ viewport: { width: 1280, height: 800 } })

interface Mark {
  x: number
  z: number
  across: number
  strength: number
  solid: number
}

/** The marks as the stage draws them now: none while no shape has a state. */
const marks = (page: Page): Promise<Mark[]> =>
  page.evaluate((name) => {
    const object = window.__app.bridge.root.scene.getObjectByName(name)
    return object ? (object.userData.seen() as Mark[]).map(({ x, z, across, strength, solid }) => ({ x, z, across, strength, solid })) : []
  }, MARKS_NAME)

const field = (page: Page) => page.getByTestId('inspector').getByRole('textbox', { name: STATE_ROW, exact: true })

test('a shape that is given a state in the side panel wears a mark at its bottom left, the stage draws one thing more for it, and Undo takes the mark off', async ({ page }) => {
  const errors = await openApp(page, 'sample=layered-system&app=basic&mode=2d')
  const id = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; kind: string }>).find((node) => node.kind !== 'zone')!.id)

  // The shape is selected by a press and brought near: its corner has room for a mark.
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])).toEqual([id])
  await page.evaluate(() => window.__app.runCommand('view.fitSelection'))
  await viewAtRest(page)
  await field(page).click()
  expect(await marks(page)).toEqual([])
  const without = await callsAtRest(page)

  await page.keyboard.type('planned')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await marks(page)).length).toBe(1)
  const [mark] = await marks(page)
  expect(mark.strength).toBe(1)
  expect(mark.solid).toBe(1)
  // South-west of the middle of its shape, as the page shows it.
  const middle = await shapeOnPage(page, id)
  const seen = await onPage(page, { x: mark.x, z: mark.z })
  expect(seen.x).toBeLessThan(middle.x - mark.across / 2)
  expect(seen.y).toBeGreaterThan(middle.y)
  expect(await callsAtRest(page)).toBe(without + 1)

  // One step of Undo from the stage takes the state and its mark off, and the object of the marks with it.
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => marks(page)).toEqual([])
  expect(await callsAtRest(page)).toBe(without)
  expect(errors).toEqual([])
})
