import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RESET } from '../src/ui/settings/words.ts'
import { openApp, openSettingsHeading, toSettingsTab, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * With the layer sheets hidden, the names of the layers stay on the stage of the 3D view, and a switch in Settings
 * takes them away, with the sheets shown or hidden. A person works
 * "Layered system" (bottom to top Data, Services and Experience) with real keys and a real pointer in a window
 * of 1280 x 720, in the classic and in the simple interface.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=layered-system&mode=3d', simple: 'sample=layered-system&mode=3d&shell=lean' }
const NAMES = ['Data', 'Services', 'Experience']
const SWITCH = 'Layer names: shown'

interface Name {
  id: string
  name: string
  /** The group of the scene that holds the name: `layer-sheet` with its sheet, `layer-name` without, `layer-tag` for a hidden layer. */
  group: string
  /** The middle of the name on the page. */
  x: number
  y: number
}

/** The names of the layers that the stage draws, bottom layer first, with where each is on the page. */
const names = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const box = gl.domElement.getBoundingClientRect()
    const layers: { id: string; name: string }[] = useDoc.getState().doc.layers
    const found: Name[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const p = o.position.clone().set(o.userData.width / 2, o.userData.height / 2, 0).applyMatrix4(o.matrixWorld).project(camera)
      found.push({
        id: o.userData.layerId,
        name: layers.find((layer) => layer.id === o.userData.layerId)?.name ?? '',
        group: o.parent.name,
        x: box.left + ((p.x + 1) / 2) * box.width,
        y: box.top + ((1 - p.y) / 2) * box.height,
      })
    })
    return found.sort((a, b) => layers.findIndex((layer) => layer.id === a.id) - layers.findIndex((layer) => layer.id === b.id))
  }) as Promise<Name[]>

/** The names once the view rests and the stage draws as many of them as asked. */
async function namesAtRest(page: Page, count = NAMES.length): Promise<Name[]> {
  await expect.poll(async () => (await names(page)).length, { message: `${count} names of layers are on the stage` }).toBe(count)
  await viewAtRest(page)
  return names(page)
}

/** Each name stands where it stood, to 2 px. */
function expectSamePlaces(now: Name[], was: Name[]): void {
  expect(now.map((one) => one.name)).toEqual(was.map((one) => one.name))
  for (const [i, one] of now.entries()) {
    expect(Math.abs(one.x - was[i].x), `${one.name}, across`).toBeLessThanOrEqual(2)
    expect(Math.abs(one.y - was[i].y), `${one.name}, down`).toBeLessThanOrEqual(2)
  }
}

/** How many groups of the scene hold a layer's sheet. */
const sheets = (page: Page) =>
  page.evaluate(() => {
    let count = 0
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => void (o.name === 'layer-sheet' && count++))
    return count
  }) as Promise<number>

/** The name of the layer in hand. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    return useDoc.getState().doc.layers.find((l: { id: string }) => l.id === useUI.getState().activeLayerId).name
  }) as Promise<string>

/** What a switch must not touch: the drawing as it would be saved, and its steps of Undo. */
const drawing = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { saved: JSON.stringify(doc), undo: past.length }
  }) as Promise<{ saved: string; undo: number }>

/** The keys under which this browser keeps something for the page. */
const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).sort()) as Promise<string[]>

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('with the sheets hidden the names of the layers stay where they stood and take their presses; the switch in Settings takes them away and Reset this tab to defaults brings them back; the choice is kept in the browser, not in the drawing', async ({ page }) => {
      await openApp(page, query)
      const shown = await namesAtRest(page)
      expect(shown.map((one) => [one.name, one.group])).toEqual(NAMES.map((layer) => [layer, 'layer-sheet']))

      // The key of the sheets: every name stays where it stood, with no sheet.
      await pressChord(page, 'Alt+U', 'windows')
      await expect.poll(() => sheets(page)).toBe(0)
      const bare = await namesAtRest(page)
      expect(bare.map((one) => one.group)).toEqual(['layer-name', 'layer-name', 'layer-name'])
      expectSamePlaces(bare, shown)

      // A click on the name of a layer that is not in hand takes it in hand.
      const was = await inHand(page)
      const taken = bare.find((one) => one.name !== was)!
      await page.mouse.click(taken.x, taken.y)
      await expect.poll(() => inHand(page)).toBe(taken.name)

      // The eye at the end of that name hides its layer, which keeps its fainter tag, and shows it again.
      const eye = page.locator(`[data-layer-eye="${taken.id}"]`)
      await eye.click()
      await expect.poll(async () => (await names(page)).find((one) => one.id === taken.id)?.group).toBe('layer-tag')
      await eye.click()
      await expect.poll(async () => (await names(page)).find((one) => one.id === taken.id)?.group).toBe('layer-name')
      expectSamePlaces(await namesAtRest(page), shown)

      // Settings by its key, "Look", Tab to the switch and Space: the names go at once, behind the dialog.
      const before = { drawing: await drawing(page), kept: await kept(page) }
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, '3D view')
      const turn = page.locator('.k-dialog.settings').getByRole('switch', { name: SWITCH, exact: true })
      for (let tabs = 0; tabs < 40 && !(await turn.evaluate((el) => el === document.activeElement)); tabs++) await page.keyboard.press('Tab')
      await expect(turn).toBeFocused()
      await expect(turn).toBeChecked()
      await page.keyboard.press('Space')
      await expect(turn).not.toBeChecked()
      await expect.poll(async () => (await names(page)).length).toBe(0)
      expect(await sheets(page)).toBe(0)
      // The choice is the person's: no step of Undo, nothing in the drawing, one key more in the browser.
      expect(await drawing(page)).toEqual(before.drawing)
      const added = (await kept(page)).filter((key) => !before.kept.includes(key))
      expect(added).toHaveLength(1)

      // "Reset this tab to defaults" brings the names back and keeps nothing of the choice: its key is gone.
      await page.locator('.k-dialog.settings').getByRole('button', { name: RESET, exact: true }).click()
      await expect(turn).toBeChecked()
      expect((await namesAtRest(page)).map((one) => one.group)).toEqual(['layer-name', 'layer-name', 'layer-name'])
      expect(await kept(page)).not.toContain(added[0])
      expect(await drawing(page)).toEqual(before.drawing)

      // "Done", and the key of the sheets again: the stage of the beginning.
      await page.locator('.k-dialog.settings').getByRole('button', { name: 'Done', exact: true }).click()
      await expect(page.locator('.k-dialog.settings')).toBeHidden()
      await pressChord(page, 'Alt+U', 'windows')
      await expect.poll(() => sheets(page)).toBe(NAMES.length)
      const again = await namesAtRest(page)
      expect(again.map((one) => one.group)).toEqual(['layer-sheet', 'layer-sheet', 'layer-sheet'])
      expectSamePlaces(again, shown)
    })

    test('with the sheets shown the switch in Settings takes the names away and leaves every sheet; on again the names are back where they stood', async ({ page }) => {
      await openApp(page, query)
      const shown = await namesAtRest(page)
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, '3D view')
      const turn = page.locator('.k-dialog.settings').getByRole('switch', { name: SWITCH, exact: true })
      await turn.focus()
      await page.keyboard.press('Space')
      await expect(turn).not.toBeChecked()
      await expect.poll(async () => (await names(page)).length).toBe(0)
      expect(await sheets(page)).toBe(NAMES.length)
      await page.keyboard.press('Space')
      await expect(turn).toBeChecked()
      const again = await namesAtRest(page)
      expect(again.map((one) => one.group)).toEqual(['layer-sheet', 'layer-sheet', 'layer-sheet'])
      expectSamePlaces(again, shown)
    })
  })
}
