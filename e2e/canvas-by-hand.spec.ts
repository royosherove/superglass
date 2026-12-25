import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ADD_CANVAS_GRADIENT, CANVAS_GRADIENT_COMMAND, REMOVE_CANVAS_GRADIENT } from '../src/commands/defs/canvasGradientWords.ts'
import { openApp, settled } from './helpers.ts'

/*
 * A person adds a gradient to the canvas and takes it off: by the command of the list, by its row under "Canvas
 * colour" of the right click on the empty canvas, and in the row "Canvas colour" of the Design tab, which shows
 * the two colours, four arrows and "Remove" while the canvas has a gradient. Every case asks the page alone and
 * holds what it holds by counts.
 */

/** What the mesh of the backdrop is called on the stage. */
const BACKDROP = 'canvas-backdrop'
const KEY = 'superglass.textSize'

/** How many meshes of the backdrop the stage holds after one more frame. */
async function backdrops(page: Page): Promise<number> {
  await page.evaluate(() => window.__app.bridge.root!.invalidate())
  await settled(page)
  return page.evaluate((name) => {
    let count = 0
    window.__app.bridge.root!.scene.traverse((object: { name: string }) => {
      if (object.name === name) count += 1
    })
    return count
  }, BACKDROP)
}

/** The open drawing as the store holds it, as one text. */
const drawingText = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const canvasWords = (page: Page) =>
  page.evaluate(() => {
    const { background, backgroundFrom, backgroundTo, backgroundDirection } = window.__app.useDoc.getState().doc.settings as Record<string, string | undefined>
    return { background, backgroundFrom, backgroundTo, backgroundDirection }
  })
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const menuRow = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })

/** Opens the list of commands, types the word and gives the row of the command of the canvas. */
async function rowOfTheList(page: Page): Promise<ReturnType<Page['locator']>> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('gradient')
  const row = page.locator(`.palette__row[data-command="${CANVAS_GRADIENT_COMMAND}"]`)
  await expect(row).toBeVisible()
  return row
}

/** Right-clicks an empty place of the canvas of the small example, near the lower left corner of the stage, and opens "Canvas colour". */
async function canvasColourMenu(page: Page): Promise<void> {
  const box = (await page.getByTestId('stage').boundingBox())!
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8, { button: 'right' })
  await menuRow(page, 'Canvas colour').click()
}

test('“gradient” in the list of commands: the row of the canvas stands under the greyed one of the fill, a press mounts the one backdrop, and a second press leaves none and the drawing of before', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
  const before = await drawingText(page)
  expect(await backdrops(page)).toBe(0)

  const add = await rowOfTheList(page)
  await expect(add).toContainText(ADD_CANVAS_GRADIENT)
  // With nothing selected the first row is the command of the fill, greyed: the one of the canvas is the second row.
  expect(await page.locator('.palette__row').evaluateAll((rows, id) => rows.findIndex((row) => row.getAttribute('data-command') === id), CANVAS_GRADIENT_COMMAND)).toBe(1)
  await add.click()
  await expect.poll(() => backdrops(page)).toBe(1)
  const words = await canvasWords(page)
  expect([typeof words.backgroundFrom, typeof words.backgroundTo, words.backgroundDirection, await steps(page)]).toEqual(['string', 'string', undefined, 1])

  const remove = await rowOfTheList(page)
  await expect(remove).toContainText(REMOVE_CANVAS_GRADIENT)
  await remove.click()
  await expect.poll(() => backdrops(page)).toBe(0)
  expect(await drawingText(page)).toBe(before)
  expect(errors).toEqual([])
})

test('a right click on the empty canvas, Canvas colour: the row adds a gradient to the canvas, then reads that it removes it, and removes it', async ({ page }) => {
  const errors = await openApp(page)
  const before = await drawingText(page)
  await canvasColourMenu(page)
  await menuRow(page, ADD_CANVAS_GRADIENT).click()
  await expect.poll(() => backdrops(page)).toBe(1)
  await canvasColourMenu(page)
  await expect(menuRow(page, ADD_CANVAS_GRADIENT)).toHaveCount(0)
  await menuRow(page, REMOVE_CANVAS_GRADIENT).click()
  await expect.poll(() => backdrops(page)).toBe(0)
  expect(await drawingText(page)).toBe(before)
  expect(errors).toEqual([])
})

for (const theme of ['dark', 'light'] as const) {
  for (const size of ['100', '150'] as const) {
    test(`the row Canvas colour of the Design tab while the canvas has a gradient: seven controls inside the panel, none over another and none cut (the ${theme} theme, text at ${size} per cent)`, async ({ page }) => {
      await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [KEY, size])
      const errors = await openApp(page, `sample=tiny&mode=2d&app=basic&theme=${theme}`)
      await page.evaluate((id) => {
        window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
        void window.__app.runCommand(id)
      }, CANVAS_GRADIENT_COMMAND)
      await page.getByRole('tab', { name: 'Design' }).click()
      const panel = page.getByTestId('inspector')
      const row = panel.locator('.k-field', { has: page.locator('.k-field__label', { hasText: /^Canvas colour$/ }) })
      await row.scrollIntoViewIfNeeded()
      const controls = row.getByRole('button').or(row.getByRole('radio'))
      await expect(controls).toHaveCount(7)
      const laid = await row.evaluate((element) => {
        const within = element.closest('[data-testid="inspector"]')!.getBoundingClientRect()
        const boxes = [...element.querySelectorAll('button')].map((control) => control.getBoundingClientRect())
        const over = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
        return {
          outside: boxes.filter((box) => box.left < within.left || box.right > within.right || box.width === 0 || box.height === 0).length,
          overlapping: boxes.flatMap((box, at) => boxes.slice(at + 1).filter((other) => over(box, other))).length,
          cut: [...element.querySelectorAll('button')].filter((control) => control.scrollWidth > control.clientWidth + 1).length,
          names: [...element.querySelectorAll('button')].filter((control) => (control.getAttribute('aria-label') ?? '').length > 0).length,
        }
      })
      expect(laid).toEqual({ outside: 0, overlapping: 0, cut: 0, names: 7 })
      expect(errors).toEqual([])
    })
  }
}
