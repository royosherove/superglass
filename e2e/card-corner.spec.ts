import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage, toSettingsTab, viewAtRest } from './helpers.ts'

/**
 * A shape's card in the corner of the stage (src/ui/whatIs/corner.ts), in both interfaces, by a real pointer and
 * real keys on the factory example at 1,280 by 800: the card of a shape near a corner stands in that corner and
 * not on the shape, stays while the hand moves within the shape and while it goes to the card, and "Beside the
 * shape" in Settings brings the place beside the pointer back, kept through a reload.
 */

const KEY = 'superglass.cardAppears'
const INTERFACES = { advanced: 'sample=ai-software-factory&mode=2d', simple: 'sample=ai-software-factory&mode=2d&shell=lean' }
/** The shape nearest to the top left corner of the stage. */
const TOP_LEFT = 'n_webhook'
/**
 * The shape nearest to the bottom right corner among those that leave that corner room for a card: a nearer
 * one stands where its card would, and its card takes the next corner (the rows of src/ui/whatIs/corner.test.ts).
 */
const BOTTOM_RIGHT = 'n_aws_context'
/** How far a card keeps from the edges of the stage and from what stands in its corner. */
const FROM_EDGE = 8

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const dialog = (page: Page) => page.locator('.k-dialog.settings')

const stageBox = (page: Page): Promise<Box> =>
  page.evaluate(() => {
    const { x, y, width, height } = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { x, y, width, height }
  })

/** The bars that float on the stage. */
const barBoxes = (page: Page): Promise<Box[]> =>
  page.locator('.app__overlay [role="toolbar"], .app__overlay [data-stage-bar]').evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x, y, width, height })))

/** The card's box, once it has stood still for two frames. */
const cardBox = (page: Page): Promise<Box> =>
  page.evaluate(
    () =>
      new Promise<{ x: number; y: number; width: number; height: number }>((resolve) => {
        let was = ''
        let still = 0
        const look = (): void => {
          const card = document.querySelector('.whatis')?.getBoundingClientRect()
          const now = card ? [card.x, card.y, card.width, card.height].join() : ''
          still = now !== '' && now === was ? still + 1 : 0
          was = now
          if (card && still >= 2) resolve({ x: card.x, y: card.y, width: card.width, height: card.height })
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

/** The hand brings the pointer to rest on a shape, and that shape's card comes (its small map names it); answers where the pointer rests. */
async function restOn(page: Page, id: string): Promise<{ x: number; y: number }> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  const name = await page.evaluate((nodeId) => String(window.__app.useDoc.getState().doc.nodes[nodeId].label), id)
  await page.mouse.move(at.x - 40, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await expect(page.locator('.whatis .neighbours__self-name')).toHaveText(name)
  return at
}

/**
 * The card stands in that corner of the stage: in its quarter, whole on the stage, 8 px from the side edge, 8 px
 * from the top or the foot or from the bar that stands there, on no bar and not on its shape.
 */
async function standsInCorner(page: Page, shape: { x: number; y: number }, right: boolean, foot: boolean): Promise<void> {
  const [stage, card, bars] = [await stageBox(page), await cardBox(page), await barBoxes(page)]
  const middle = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
  expect(right ? card.x >= middle.x : card.x + card.width <= middle.x, 'the card is in its half of the stage across').toBe(true)
  expect(foot ? card.y + card.height / 2 >= middle.y : card.y + card.height / 2 <= middle.y, 'the card is in its half of the stage down').toBe(true)
  expect(right ? stage.x + stage.width - (card.x + card.width) : card.x - stage.x, 'the distance from the side edge').toBeCloseTo(FROM_EDGE, 0)
  const across = bars.filter((bar) => bar.x < card.x + card.width && card.x < bar.x + bar.width)
  const stoodOn = foot ? Math.min(stage.y + stage.height, ...across.filter((bar) => bar.y >= middle.y).map((bar) => bar.y)) : Math.max(stage.y, ...across.filter((bar) => bar.y + bar.height <= middle.y).map((bar) => bar.y + bar.height))
  expect(foot ? stoodOn - (card.y + card.height) : card.y - stoodOn, 'the distance from the edge, or from what stands there').toBeCloseTo(FROM_EDGE, 0)
  expect(bars.filter((bar) => meets(card, bar)), 'the card lies on no bar').toEqual([])
  expect(meets(card, { x: shape.x - 20, y: shape.y - 20, width: 40, height: 40 }), 'the card does not lie on its shape').toBe(false)
}

/** Sets the row "A shape’s card appears" of Settings to "Beside the shape" by keys, behind the heading "Card of a shape", and leaves the dialog. */
async function chooseBesideTheShape(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
  await toSettingsTab(page, 'Mouse')
  const row = dialog(page).locator('.k-field', { hasText: 'A shape’s card appears' }).locator('.k-select')
  const tabTo = async (stop: Locator): Promise<void> => {
    const there = (): Promise<boolean> => stop.evaluate((el) => el === document.activeElement || el.contains(document.activeElement))
    for (let tabs = 0; tabs < 40 && !(await there()); tabs++) await page.keyboard.press('Tab')
  }
  await tabTo(dialog(page).getByRole('button', { name: 'Card of a shape', exact: true }))
  await page.keyboard.press('Enter')
  await expect(row).toBeVisible()
  await tabTo(row)
  await expect(row).toContainText('In the nearest corner')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(row).toContainText('Beside the shape')
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(dialog(page)).toBeHidden()
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('the card of a shape appears in the corner of the stage nearest to the shape and not on the shape; a hand reaches it there and presses it; Beside the shape in Settings brings back the place beside the pointer, and a reload keeps the choice', async ({ page }) => {
      // The example opens twice (the reload), and each opening may take a minute beside other runs.
      test.slow()
      await page.setViewportSize({ width: 1280, height: 800 })
      // A new person's browser keeps nothing: the corner. Laid only where nothing is kept, so that the reload reads what the app kept.
      await page.addInitScript((key) => {
        if (window === window.top && window.localStorage.getItem(key) === null) window.localStorage.setItem(key, '{"appears":"corner"}')
      }, KEY)
      const errors = await openApp(page, query)

      const first = await restOn(page, TOP_LEFT)
      await standsInCorner(page, first, false, false)
      const stood = await cardBox(page)
      await page.mouse.move(first.x + 6, first.y, { steps: 2 })
      expect(await cardBox(page), 'the card stands still while the pointer moves within the shape').toEqual(stood)

      const second = await restOn(page, BOTTOM_RIGHT)
      await standsInCorner(page, second, true, true)

      // The hand goes from the shape to a tile of the small map in the card, 20 px a step: the card stands at every step.
      const tile = page.locator('.whatis button.neighbours__tile').first()
      const neighbour = await tile.locator('.neighbours__name').innerText()
      const to = await tile.boundingBox()
      const goal = { x: to!.x + to!.width / 2, y: to!.y + to!.height / 2 }
      const steps = Math.ceil(Math.hypot(goal.x - second.x, goal.y - second.y) / 20)
      for (let step = 1; step <= steps; step++) {
        await page.mouse.move(second.x + ((goal.x - second.x) * step) / steps, second.y + ((goal.y - second.y) * step) / steps)
        await expect(page.locator('.whatis'), `the card stands at step ${step} of ${steps}`).toBeVisible()
      }
      await page.mouse.down()
      await page.mouse.up()
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.map((id: string) => String(window.__app.useDoc.getState().doc.nodes[id]?.label)))).toEqual([neighbour])
      // The card that the press opened is closed and nothing stays selected: the stage is as a person finds it.
      const selected = (): Promise<number> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length)
      for (let presses = 0; presses < 3 && ((await selected()) > 0 || (await page.locator('.whatis-open__card').count()) > 0); presses++) await page.keyboard.press('Escape')
      expect(await selected()).toBe(0)
      await page.mouse.move(first.x - 40, first.y - 60)

      await chooseBesideTheShape(page)
      const besideIt = async (): Promise<void> => {
        const at = await restOn(page, TOP_LEFT)
        const card = await cardBox(page)
        const away = Math.hypot(Math.max(card.x - at.x, 0, at.x - (card.x + card.width)), Math.max(card.y - at.y, 0, at.y - (card.y + card.height)))
        expect(away, 'the card stands beside the pointer').toBeLessThanOrEqual(40)
      }
      await besideIt()

      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root)
      await besideIt()
      await page.mouse.move(first.x - 40, first.y - 60)
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Mouse')
      await expect(dialog(page).locator('.k-field', { hasText: 'A shape’s card appears' }).locator('.k-select')).toContainText('Beside the shape')
      expect(errors).toEqual([])
    })
  })
}
