import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'
import { nameAtRest } from './layerNameOnStage.ts'

/**
 * The outline of a layer's sheet in the 3D view, chosen with a real pointer from the menu of the layer's name on
 * "Layered system" (bottom to top Data, Services and Experience) and from the list of commands.
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
const INTERFACES: ReadonlyArray<{ name: string; query: string; platform: Platform }> = [
  { name: 'the classic UI, with the keys of Windows', query: EXAMPLE, platform: 'windows' },
  { name: 'the simple UI, with the keys of a Mac', query: `${EXAMPLE}&shell=lean`, platform: 'mac' },
]
const SHEET_SHAPE = 'Sheet shape'
const OUTLINES = ['Square', 'Rounded', 'Circle', 'Diamond', 'Hexagon']
/** The key under which the app keeps the open drawing by itself, and opens it again (`AUTOSAVE_KEY` of src/persistence/storage.ts). */
const KEPT_UNDER = 'superglass.autosave.v1'
/** The sheet of a layer that keeps no word: the plane and the four sides of its box. */
const SQUARE = { word: null, surface: 'PlaneGeometry', sides: 4 }

/** What Services keeps of the outline of its sheet, and what the stage has drawn of that sheet: its surface and the sides of its border. */
const services = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const layer = useDoc.getState().doc.layers.find((l: { name: string }) => l.name === 'Services')
    let surface: string | null = null
    let sides: number | null = null
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'layer-sheet' || o.userData.layerId !== layer.id) return
      for (const part of o.children) {
        if (part.name === 'sheet-fill') surface = part.geometry.type
        if (part.name === 'sheet-border') sides = part.geometry.attributes.instanceStart.count
      }
    })
    return { word: (layer.sheetShape ?? null) as string | null, surface, sides }
  })

const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** Opens the menu of Services by the other button on its name. */
async function openLayerMenu(page: Page) {
  const name = await nameAtRest(page, 'Services')
  await page.mouse.move(name.x - 4, name.y, { steps: 3 })
  await page.mouse.move(name.x, name.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Layer menu' })
  await expect(menu.getByRole('menuitem').first()).toBeVisible()
  return menu
}

/** Opens the menu of Services and, in it, the outlines of its sheet: the rows that can be chosen. */
async function openOutlines(page: Page) {
  const menu = await openLayerMenu(page)
  await menu.getByRole('menuitem', { name: SHEET_SHAPE, exact: true }).click()
  const outlines = page.getByRole('menuitemcheckbox')
  await expect(outlines).toHaveText(OUTLINES)
  return outlines
}

for (const { name, query, platform } of INTERFACES) {
  test(`the menu of a layer has one row “Sheet shape” with five outlines; the one chosen is drawn, is ticked, and Undo takes it back (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    expect(await services(page)).toEqual(SQUARE)
    const start = await undoSteps(page)

    const outlines = await openOutlines(page)
    await expect(outlines.filter({ hasText: 'Square' })).toHaveAttribute('aria-checked', 'true')
    await outlines.filter({ hasText: 'Circle' }).click()
    await expect.poll(() => services(page), { message: 'the sheet is drawn as a circle' }).toEqual({ word: 'circle', surface: 'ShapeGeometry', sides: 64 })
    expect(await undoSteps(page)).toBe(start + 1)

    // The row says the outline that the sheet has; another one takes its place.
    const again = await openOutlines(page)
    await expect(again.filter({ hasText: 'Circle' })).toHaveAttribute('aria-checked', 'true')
    await expect(again.filter({ hasText: 'Square' })).toHaveAttribute('aria-checked', 'false')
    await again.filter({ hasText: 'Hexagon' }).click()
    await expect.poll(() => services(page), { message: 'the sheet is drawn as a hexagon' }).toEqual({ word: 'hexagon', surface: 'ShapeGeometry', sides: 6 })

    // Undo by its key, step by step, back to the square sheet.
    await page.mouse.move(8, 8)
    await pressChord(page, 'Mod+Z', platform)
    await expect.poll(async () => (await services(page)).word, { message: 'one step of Undo: a circle again' }).toBe('circle')
    await pressChord(page, 'Mod+Z', platform)
    await expect.poll(() => services(page), { message: 'two steps of Undo: the square sheet of before' }).toEqual(SQUARE)
    expect(errors).toEqual([])
  })
}

test('the list of commands gives the sheet of the layer in hand an outline by its name', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const name = await nameAtRest(page, 'Services')
  await page.mouse.click(name.x, name.y)
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.layers.find((l: { id: string }) => l.id === window.__app.useUI.getState().activeLayerId)?.name), { message: 'Services is in hand' }).toBe('Services')
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('sheet shape diamond')
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(`${SHEET_SHAPE}: Diamond`)
  await page.keyboard.press('Enter')
  await expect.poll(() => services(page), { message: 'the sheet is drawn as a diamond' }).toEqual({ word: 'diamond', surface: 'ShapeGeometry', sides: 4 })
  expect(errors).toEqual([])
})

test('the outline of a sheet is kept with the drawing: after a reload the sheet is drawn in it again', async ({ page }) => {
  await openApp(page, EXAMPLE)
  const example = await page.evaluate(() => window.__app.useDoc.getState().doc as unknown)
  const errors = await openApp(page, 'mode=3d')
  await page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), example)
  const outlines = await openOutlines(page)
  await outlines.filter({ hasText: 'Rounded' }).click()
  await expect.poll(async () => (await services(page)).word).toBe('rounded')
  await page.waitForFunction((key) => /"sheetShape":\s*"rounded"/.test(localStorage.getItem(key) ?? ''), KEPT_UNDER)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await expect.poll(() => services(page), { message: 'the rounded sheet is drawn again' }).toEqual({ word: 'rounded', surface: 'ShapeGeometry', sides: 68 })
  expect(errors).toEqual([])
})
