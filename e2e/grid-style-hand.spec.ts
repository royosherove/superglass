import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bareCrossings, LINES, rgb, setting, shows, zoomedIn } from './gridKit.ts'
import { openApp } from './helpers.ts'

/*
 * The style of the grid by hand, with no side panel in use: a right click on the empty canvas, Canvas properties,
 * Grid style, and the three commands "Grid: lines", "Grid: dots" and "Grid: scanlines" of the list of commands.
 * What the stage draws is read from the page's pixels at crossings of the grid, as e2e/grid-file.spec.ts reads it:
 * a crossing, half a step along the line that runs west to east, half a step along the one that runs north to
 * south, and the middle of the cell.
 */

/** The window that the rooms of the second lines and of the menus are measured in. */
test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: '', simple: '&shell=lean' }
const COLOUR = '#3d6dff'
const SCANLINES = ['the colour', 'the colour', 'as it was', 'as it was']
const DOTS = ['the colour', 'as it was', 'as it was', 'as it was']

/** What the drawing says of its grid, and how many steps its history holds. */
const grid = (page: Page): Promise<{ shown: boolean; style: string | null; steps: number }> =>
  page.evaluate(() => {
    const state = window.__app.useDoc.getState() as unknown as { doc: { settings: Record<string, unknown> }; past: unknown[] }
    return { shown: state.doc.settings.showGrid === true, style: (state.doc.settings.gridStyle as string | undefined) ?? null, steps: state.past.length }
  })

const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const menuRow = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const styleRow = (page: Page, name: string) => page.getByRole('menuitemcheckbox', { name, exact: true })

/** Right-clicks an empty place of the canvas of the small example and opens Canvas properties, then Grid style: the list of the three styles stands. */
async function gridStyles(page: Page, across = 0.2): Promise<void> {
  const box = (await page.getByTestId('stage').boundingBox())!
  await page.mouse.click(box.x + box.width * across, box.y + box.height * 0.8, { button: 'right' })
  await menuRow(page, 'Canvas properties').click()
  await menuRow(page, 'Grid style').click()
  await expect(styleRow(page, 'Scanlines')).toBeVisible()
}

/** Chooses a style in the menu of the canvas. */
async function chooseStyle(page: Page, name: string): Promise<void> {
  await gridStyles(page)
  await styleRow(page, name).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}

test('a right click on the empty canvas, Canvas properties, Grid style: Dots, Scanlines and Lines are drawn and written, each in one step that one Undo takes back, and a hidden grid is shown by a style', async ({ page }) => {
  test.setTimeout(180_000)
  const errors = await openApp(page)
  await zoomedIn(page)
  const colour = rgb(COLOUR)
  const canvas = rgb(await page.evaluate(() => window.__app.useDoc.getState().doc.settings.background as string))
  const places = await bareCrossings(page, colour, canvas)
  expect(places.length).toBeGreaterThan(0)
  const each = (shown: string[]) => places.map(() => shown)
  await setting(page, { showGrid: true, gridColor: COLOUR })
  const start = await grid(page)
  expect(start.style).toBeNull()

  await test.step('the list stands right under Show grid and ticks Lines; Dots draws a dot at each crossing', async () => {
    await gridStyles(page)
    const rows = await page.getByRole('menu').nth(1).locator('[role^="menuitem"]').allInnerTexts()
    expect(rows.map((row) => row.split('\n')[0]).slice(0, 2)).toEqual(['Show grid', 'Grid style'])
    await expect(styleRow(page, 'Lines')).toHaveAttribute('aria-checked', 'true')
    await expect(styleRow(page, 'Dots')).toHaveAttribute('aria-checked', 'false')
    await styleRow(page, 'Dots').click()
    expect(await grid(page)).toEqual({ shown: true, style: 'dots', steps: start.steps + 1 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(DOTS))
  })

  await test.step('Dots is ticked now; Scanlines draws the lines that run west to east alone', async () => {
    await gridStyles(page)
    await expect(styleRow(page, 'Dots')).toHaveAttribute('aria-checked', 'true')
    await expect(styleRow(page, 'Lines')).toHaveAttribute('aria-checked', 'false')
    await styleRow(page, 'Scanlines').click()
    expect(await grid(page)).toEqual({ shown: true, style: 'scanlines', steps: start.steps + 2 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(SCANLINES))
  })

  await test.step('Lines leaves the drawing with no style, and the usual grid is drawn', async () => {
    await chooseStyle(page, 'Lines')
    expect(await grid(page)).toEqual({ shown: true, style: null, steps: start.steps + 3 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(LINES))
  })

  await test.step('a ticked style writes nothing', async () => {
    await chooseStyle(page, 'Lines')
    expect((await grid(page)).steps).toBe(start.steps + 3)
  })

  await test.step('one Undo for each choice: scanlines, dots, then no style', async () => {
    for (const style of ['scanlines', 'dots', null]) {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => (await grid(page)).style).toBe(style)
    }
    expect((await grid(page)).steps).toBe(start.steps)
    expect(await shows(page, places, canvas, colour)).toEqual(each(LINES))
  })

  await test.step('with the grid hidden a style shows it in one step', async () => {
    await setting(page, { showGrid: false })
    const hidden = await grid(page)
    await chooseStyle(page, 'Dots')
    expect(await grid(page)).toEqual({ shown: true, style: 'dots', steps: hidden.steps + 1 })
    expect(await shows(page, places, canvas, colour)).toEqual(each(DOTS))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await grid(page)).shown).toBe(false)
  })
  expect(errors).toEqual([])
})

test('right-clicked near the right edge of the stage, the menu, Canvas properties and Grid style stand whole inside the window', async ({ page }) => {
  await openApp(page)
  await gridStyles(page, 0.985)
  const window = page.viewportSize()!
  const boxes = await page.getByRole('menu').evaluateAll((menus) => menus.map((menu) => menu.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })))
  expect(boxes).toHaveLength(3)
  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(window.width)
    expect(box.bottom).toBeLessThanOrEqual(window.height)
  }
})

for (const [name, more] of Object.entries(INTERFACES)) {
  test(`the list of commands finds the three styles, each with its second line shown whole, and "Grid: dots" draws dots (${name})`, async ({ page }) => {
    await openApp(page, `sample=tiny&mode=2d${more}`)
    await page.keyboard.press('ControlOrMeta+k')
    await field(page).fill('grid:')
    const rows = page.locator('.palette__row')
    await expect(rows).toHaveCount(3)
    const seen = await rows.evaluateAll((all) =>
      all.map((row) => {
        const hint = row.querySelector('.palette__hint')
        return { title: row.querySelector('.palette__title')?.textContent, hint: hint?.textContent, whole: hint !== null && hint.scrollWidth <= hint.clientWidth }
      }),
    )
    expect(seen).toEqual([
      { title: 'Grid: dots', hint: 'A dot where the lines would cross', whole: true },
      { title: 'Grid: lines', hint: 'The usual grid of crossing lines', whole: true },
      { title: 'Grid: scanlines', hint: 'Only the lines that run from left to right', whole: true },
    ])
    await field(page).fill('grid')
    await expect(rows.first().locator('.palette__title')).toHaveText('Show grid')
    await field(page).fill('grid: dots')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await grid(page)).style).toBe('dots')
  })
}
