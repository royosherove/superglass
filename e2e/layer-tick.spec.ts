import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'
import { nameAtRest } from './layerNameOnStage.ts'

/**
 * Ticking layers on the stage in the 3D view and merging them from the menu of a ticked name or of its tick, with
 * a real pointer on "Layered system": bottom to top Data, Services and Experience. The click that ticks is Cmd-click on a Mac and
 * Ctrl-click on Windows; a Mac's Ctrl-click asks for the menu and ticks nothing.
 */

const EXAMPLE = 'sample=layered-system&mode=3d'
const INTERFACES: ReadonlyArray<{ name: string; query: string; platform: Platform; key: 'Control' | 'Meta'; click: string }> = [
  { name: 'the classic UI, with the keys of Windows', query: EXAMPLE, platform: 'windows', key: 'Control', click: 'Ctrl-click' },
  { name: 'the simple UI, with the keys of a Mac', query: `${EXAMPLE}&shell=lean`, platform: 'mac', key: 'Meta', click: 'Cmd-click' },
]
const MERGE_INTO_THIS = 'Merge the ticked layers into this one'

/** What the drawing and the stage know: the layers bottom to top, each shape's layer, the layer in hand, the ticks that the names wear, Undo and the gesture. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { doc, past } = useDoc.getState()
    const layerNames: Record<string, string> = Object.fromEntries(doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const shapes = Object.values(doc.nodes) as Array<{ id: string; layerId: string }>
    return {
      layers: doc.layers.map((l: { name: string }) => l.name) as string[],
      onLayer: Object.fromEntries(shapes.map((shape) => [shape.id, layerNames[shape.layerId]])),
      inHand: layerNames[useUI.getState().activeLayerId],
      ticked: [...document.querySelectorAll('[data-layer-tick]')].map((tick) => layerNames[tick.getAttribute('data-layer-tick')!]).sort(),
      undo: past.length as number,
      drawing: JSON.stringify(doc),
      gesture: useUI.getState().gesture as string | null,
    }
  })

/** A click on the name of a layer with a key held, by a real pointer. */
async function clickName(page: Page, layer: string, key: 'Control' | 'Meta'): Promise<void> {
  const at = await nameAtRest(page, layer)
  await page.mouse.move(at.x - 4, at.y, { steps: 2 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await page.keyboard.down(key)
  await page.mouse.down()
  await page.mouse.up()
  await page.keyboard.up(key)
}

/** A click of the other button on the name of a layer, held as long as a hand holds it. */
async function rightClickName(page: Page, layer: string): Promise<void> {
  const at = await nameAtRest(page, layer)
  await page.mouse.move(at.x - 4, at.y, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
}

for (const { name, query, platform, key, click } of INTERFACES) {
  test(`a click with the key that ticks on the names of layers ticks them on the stage, the status bar says how many and how they merge, and the menu of a ticked name merges them in one step of Undo (${name})`, async ({ page }) => {
    await tellPlatform(page, platform)
    const errors = await openApp(page, query)
    await nameAtRest(page, 'Services')
    const before = await drawn(page)
    expect([before.layers, before.ticked]).toEqual([['Data', 'Services', 'Experience'], []])

    // One name: it wears a tick; nothing is drawn, no layer comes in hand, no drag and no hold begin.
    await clickName(page, 'Services', key)
    await expect.poll(async () => (await drawn(page)).ticked, { message: 'Services wears a tick' }).toEqual(['Services'])
    const one = await drawn(page)
    expect([one.inHand, one.gesture, one.undo, one.drawing === before.drawing]).toEqual([before.inHand, null, before.undo, true])
    await expect(page.getByText(`${click} a name to tick it too; 1 layer is ticked. Right-click a tick to merge the ticked layers.`).first()).toBeVisible()

    // A second and a third; the same click on a ticked name unticks it, and so does a click on its tick.
    await clickName(page, 'Data', key)
    await clickName(page, 'Experience', key)
    await expect.poll(async () => (await drawn(page)).ticked).toEqual(['Data', 'Experience', 'Services'])
    await expect(page.getByText(/^Right-click a tick to merge them; 3 layers are ticked\./).first()).toBeVisible()
    await clickName(page, 'Experience', key)
    await expect.poll(async () => (await drawn(page)).ticked).toEqual(['Data', 'Services'])
    await clickName(page, 'Experience', key)
    await page.getByRole('button', { name: 'Untick the layer Experience' }).click()
    await expect.poll(async () => (await drawn(page)).ticked).toEqual(['Data', 'Services'])
    // On a Mac Ctrl and a click ask for the menu: no layer is ticked by it.
    if (platform === 'mac') {
      await clickName(page, 'Experience', 'Control')
      await viewAtRest(page)
      expect((await drawn(page)).ticked).toEqual(['Data', 'Services'])
      await page.keyboard.press('Escape')
    }
    await expect(page.getByText(/^Right-click a tick to merge them; 2 layers are ticked\./).first()).toBeVisible()
    const two = await drawn(page)
    expect([two.gesture, two.drawing === before.drawing]).toEqual([null, true])

    // The menu of a ticked name, asked on the name or on its tick, merges the ticked layers into that layer: one step of Undo, and no tick is left.
    if (platform === 'mac') await page.getByRole('button', { name: 'Untick the layer Services' }).click({ button: 'right' })
    else await rightClickName(page, 'Services')
    await page.getByRole('menuitem', { name: MERGE_INTO_THIS }).click()
    await expect.poll(async () => (await drawn(page)).layers, { message: 'Data is merged into Services' }).toEqual(['Services', 'Experience'])
    const merged = await drawn(page)
    const wereOnData = Object.keys(before.onLayer).filter((id) => before.onLayer[id] === 'Data')
    expect([wereOnData.length > 0, wereOnData.every((id) => merged.onLayer[id] === 'Services'), merged.ticked, merged.undo]).toEqual([true, true, [], before.undo + 1])
    await expect(page.getByText(/^Right-click a tick to merge/)).toHaveCount(0)
    await pressChord(page, 'Mod+Z', platform)
    await expect.poll(async () => (await drawn(page)).drawing === before.drawing, { message: 'one Undo brings the layer back' }).toBe(true)
    expect(errors).toEqual([])
  })
}
