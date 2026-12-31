import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * "No text background": the button of the row "Text colours" of a selected connector, pressed on and off by a
 * real pointer, and the command of that name, run from the list of commands by real keys. The drawing is read
 * from the app, and from the stage whether a plate is drawn behind the words of the connector.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The example whose connectors wear texts, seen from above. */
const EXAMPLE = 'sample=ai-software-factory&mode=2d'
/** The text of the connector that loses and gets back its plate. */
const LOADS = 'loads'
/** The command whose title names the button too: the name is read from the app, never typed here. */
const COMMAND = 'style.noTextBackground'
const LIST_FIELD = '.palette input'
const LIT_ROW = '.palette [role="option"][aria-selected="true"]'

interface Line {
  id: string
  label: string
  source: { nodeId: string }
  target: { nodeId: string }
  style: { textPlate?: string }
}

const lines = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.edges as Record<string, Line>)
const word = async (page: Page, id: string) => (await lines(page))[id].style.textPlate ?? null
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)

/** How many plates the stage draws behind the words of a connector, null while it draws no words, once the view rests and the count of what a frame draws stands still. */
async function platesOnStage(page: Page, id: string): Promise<number | null> {
  await viewAtRest(page)
  return page.evaluate(async (line) => {
    const root = window.__app.bridge.root!
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((calls) => calls === counts.at(-1)))) {
      root.invalidate()
      await frame()
      await frame()
      counts.push(root.gl.info.render.calls)
    }
    let words = 0
    let plates = 0
    // However deep the words stand in the connector, its plate is the one flat shape that the connector draws.
    root.scene.getObjectByName(`edge:${line}`)?.traverseVisible((object: Object3D) => {
      const part = object as Object3D & { text?: unknown; textRenderInfo?: unknown; geometry?: { type?: string }; material?: { visible?: boolean } }
      if (typeof part.text === 'string' && part.textRenderInfo) words += 1
      if (part.geometry?.type === 'ShapeGeometry' && part.material?.visible) plates += 1
    })
    return words === 0 ? null : plates
  }, id)
}

/** A press on a connector where the pointer meets it between its two shapes. */
async function press(page: Page, { id, source, target }: Line): Promise<void> {
  const [from, to] = [await shapeOnPage(page, source.nodeId), await shapeOnPage(page, target.nodeId)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  let met = false
  for (let step = 1; step < steps && !met; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    met = (await ui<string | null>(page, 'hoveredEdgeId')) === id
  }
  expect(met, `the pointer meets the connector ${id} between its two shapes`).toBe(true)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')).toEqual({ nodeIds: [], edgeIds: [id] })
}

test('the button No text background takes the plate from under the words of a connector and a second press draws it again; the command of that name does the same from the list', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const loads = Object.values(await lines(page)).find((line) => line.label === LOADS)!
  const name = await page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === id)!.title, COMMAND)
  await expect.poll(() => platesOnStage(page, loads.id)).toBe(1)
  expect(await word(page, loads.id)).toBeNull()

  // A press on the connector: the button stands in the row of its look, not pressed.
  await press(page, loads)
  const bar = page.locator('.insp__scroll')
  const fold = bar.locator('.k-section__toggle:visible', { hasText: /^Look$/ }).last()
  await expect(fold).toBeVisible()
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
  const button = bar.getByRole('button', { name, exact: true })
  await expect(button).toHaveCount(1)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  const steps = await undoSteps(page)

  // A real press: the drawing holds the word, the stage draws no plate, the chip of the background reads none.
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  expect(await word(page, loads.id)).toBe('none')
  expect(await undoSteps(page)).toBe(steps + 1)
  await expect.poll(() => platesOnStage(page, loads.id)).toBe(0)
  await expect(bar.getByRole('button', { name: /^Text background: / })).toHaveAttribute('aria-label', 'Text background: none')

  // A second press draws the plate again and leaves no property behind.
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(await word(page, loads.id)).toBeNull()
  await expect.poll(() => platesOnStage(page, loads.id)).toBe(1)

  // The command, by real keys: the list is opened, its name is typed, Enter runs the row that is lit.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.locator(LIST_FIELD)).toBeFocused()
  await page.keyboard.type(name)
  await expect(page.locator(LIT_ROW)).toContainText(name)
  await page.keyboard.press('Enter')
  await expect.poll(() => word(page, loads.id)).toBe('none')
  await expect.poll(() => platesOnStage(page, loads.id)).toBe(0)
  await expect(button).toHaveAttribute('aria-pressed', 'true')

  expect(errors).toEqual([])
})
