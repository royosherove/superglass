import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TAB } from '../src/scene/stage/sheets/tabSlide.ts'
import { RESET } from '../src/ui/settings/words.ts'
import { drawnInSoftware, openApp, openSettingsHeading, toSettingsTab, viewAtRest } from './helpers.ts'
import { SHEET_FIT_KEY, sheetsOfOneSize, WHOLE_DRAWING } from './sheetFit.ts'

/**
 * In the 3D view each layer sheet lies around the shapes of its own layer, and "The whole drawing" in Settings, on
 * "Look", makes every sheet the same size again. A person opens "Layered system" in 3D in a window of 1280 x 720,
 * in the advanced and in the simple interface; what is read is what the graphics card draws, once the view rests.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { advanced: 'sample=layered-system&mode=3d', simple: 'sample=layered-system&mode=3d&shell=lean' }
/** The margin a sheet keeps around its shapes, and the grid its edges lie on. */
const MARGIN = 120
const GRID = 20

interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** What the cases read of a shape and of a layer of the drawing in the page. */
interface Shape {
  id: string
  layerId: string
  position: { x: number; z: number }
  size: { width: number; depth: number }
}
interface Named {
  id: string
  name: string
}

interface Drawn {
  /** The sheet as it is drawn, in the ground plane. */
  sheet: Box
  /** The plate of its name as it is drawn: where the name begins and where its upper edge ends, and how wide the plate is before it grows. */
  tab: { x: number; z: number; ends: { x: number; z: number }; wide: number }
  /** The shapes of its layer, as the drawing has them. */
  shapes: Box
}

/** Every layer sheet as the stage draws it, by the name of its layer, with the box of that layer's shapes. */
async function sheetsDrawn(page: Page): Promise<Record<string, Drawn>> {
  await viewAtRest(page)
  return page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera } = bridge.root!
    const { doc } = useDoc.getState()
    const layers = doc.layers as Named[]
    const nodes = Object.values(doc.nodes) as Shape[]
    scene.updateMatrixWorld()
    const around = (points: Array<{ x: number; z: number }>) => ({
      minX: Math.round(Math.min(...points.map((point) => point.x))),
      maxX: Math.round(Math.max(...points.map((point) => point.x))),
      minZ: Math.round(Math.min(...points.map((point) => point.z))),
      maxZ: Math.round(Math.max(...points.map((point) => point.z))),
    })
    const drawn: Record<string, { sheet: Box; tab: { x: number; z: number; ends: { x: number; z: number }; wide: number }; shapes: Box }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((object: any) => {
      if (object.name !== 'layer-sheet') return
      const layer = layers.find((one) => one.id === object.userData.layerId)!
      // oxlint-disable-next-line typescript/no-explicit-any
      let fill: any = null
      // oxlint-disable-next-line typescript/no-explicit-any
      let tab: any = null
      // oxlint-disable-next-line typescript/no-explicit-any
      object.traverse((part: any) => {
        if (part.name === 'sheet-fill') fill = part
        if (part.name === 'sheet-tab') tab = part
      })
      // The fill is a square of one unit, scaled to its sheet: its corners are the sheet's.
      const corners = [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]].map(([x, y]) => fill.localToWorld(camera.position.clone().set(x, y, 0)))
      const hangs = tab.getWorldPosition(camera.position.clone())
      // The plate's own frame: along the name, then up the plate. Its upper edge ends at (width, height).
      const ends = tab.localToWorld(camera.position.clone().set(tab.userData.width, tab.userData.height, 0))
      const shapes = nodes.filter((node) => node.layerId === layer.id)
      drawn[layer.name] = {
        sheet: around(corners),
        tab: { x: Math.round(hangs.x), z: Math.round(hangs.z), ends: { x: Math.round(ends.x), z: Math.round(ends.z) }, wide: tab.userData.width },
        shapes: around(shapes.flatMap((node) => [-1, 1].map((side) => ({ x: node.position.x + (side * node.size.width) / 2, z: node.position.z + (side * node.size.depth) / 2 })))),
      }
    })
    return drawn
  })
}

/** The shapes of the top layer moved far apart through the store of the page: one layer plainly wide over narrower ones. */
const widenTheTopLayer = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const top = (store.doc.layers as Named[])[store.doc.layers.length - 1].id
    const shapes = (Object.values(store.doc.nodes) as Shape[]).filter((node) => node.layerId === top)
    const middle = shapes.reduce((sum, node) => sum + node.position.x, 0) / shapes.length
    for (const node of shapes) store.updateNode(node.id, { position: { ...node.position, x: Math.round(middle + (node.position.x - middle) * 2.2) } })
  })

/** A sheet around its own shapes: the margin on every side, each edge moved outward to the grid and no further. */
function expectAroundItsShapes(name: string, { sheet, shapes }: Drawn): void {
  const outBy = { west: shapes.minX - sheet.minX, east: sheet.maxX - shapes.maxX, north: shapes.minZ - sheet.minZ, south: sheet.maxZ - shapes.maxZ }
  for (const [side, margin] of Object.entries(outBy)) {
    expect(margin, `${name}, ${side}`).toBeGreaterThanOrEqual(MARGIN)
    expect(margin, `${name}, ${side}`).toBeLessThan(MARGIN + GRID)
  }
}

const widthOf = (box: Box): number => box.maxX - box.minX
const kept = (page: Page) => page.evaluate((key) => [window.localStorage.getItem(key), window.localStorage.length] as const, SHEET_FIT_KEY)
const drawing = (page: Page) => page.evaluate(() => [JSON.stringify(window.__app.useDoc.getState().doc), (window.__app.useDoc.getState() as { past: unknown[] }).past.length] as const)

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface each layer sheet lies around the shapes of its own layer, a wide sheet over a narrow one; The whole drawing in Settings makes every sheet the same size and Reset this tab to defaults brings the own sizes back; the choice is kept in the browser, not in the drawing`, async ({ page }) => {
    const errors = await openApp(page, query)
    expect(await drawnInSoftware(page)).toBe(false)
    await widenTheTopLayer(page)

    // As the app opens: every sheet around its own shapes, its name at its own corner.
    const own = await sheetsDrawn(page)
    expect(Object.keys(own).sort()).toEqual(['Data', 'Experience', 'Services'])
    for (const [layer, one] of Object.entries(own)) {
      expectAroundItsShapes(layer, one)
      // The plate of a name hangs from the rim of its own sheet, outside it: as a drawing opens its upper edge ends at the south-west corner.
      expect(Math.abs(one.tab.ends.x - one.sheet.minX), `${layer}: its name ends at the west corner of its own sheet`).toBeLessThanOrEqual(2)
      expect(Math.abs(one.tab.ends.z - one.sheet.maxZ), `${layer}: its name ends at the south edge of its own sheet`).toBeLessThanOrEqual(2)
      // It begins west of its sheet, as far out as the name is long once it has grown to stay readable.
      expect(one.tab.x, `${layer}: its name begins outside its own sheet`).toBeLessThan(one.sheet.minX)
      expect(one.sheet.minX - one.tab.x, layer).toBeLessThanOrEqual(one.tab.wide * TAB.maxGrowth)
    }
    expect(widthOf(own.Experience.sheet)).toBeGreaterThan(widthOf(own.Services.sheet) + 400)
    expect(widthOf(own.Experience.sheet)).toBeGreaterThan(widthOf(own.Data.sheet) + 400)

    // Settings by its key, "Look", Tab to the part, and the other choice by a key.
    const [docWas, stepsWas] = await drawing(page)
    const [, keysWas] = await kept(page)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Look')
    await openSettingsHeading(page, '3D view')
    const part = page.locator('[data-settings-part="sheetFit"]')
    await expect(part.locator('h3')).toHaveText('A layer sheet fits')
    for (let tabs = 0; tabs < 40 && !(await part.evaluate((el) => el.contains(document.activeElement))); tabs++) await page.keyboard.press('Tab')
    await expect(part.getByRole('radio', { name: 'Its own shapes', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(part.getByRole('radio', { name: 'The whole drawing', exact: true })).toHaveAttribute('aria-checked', 'true')

    // At once, on the stage behind the dialog: every sheet the same box, around all the shapes.
    const whole = await sheetsDrawn(page)
    expect(whole.Services.sheet).toEqual(whole.Experience.sheet)
    expect(whole.Data.sheet).toEqual(whole.Experience.sheet)
    for (const [layer, one] of Object.entries(whole)) {
      expect(one.sheet.minX, layer).toBeLessThanOrEqual(one.shapes.minX - MARGIN)
      expect(one.sheet.maxX, layer).toBeGreaterThanOrEqual(one.shapes.maxX + MARGIN)
    }
    // The choice is the person's: no step of Undo, nothing in the drawing, one key more in the browser.
    expect(await drawing(page)).toEqual([docWas, stepsWas])
    expect(await kept(page)).toEqual([WHOLE_DRAWING, keysWas + 1])

    // "Reset this tab to defaults" on "Look": the own sizes again, and the key is gone.
    await page.locator('.k-dialog.settings').getByRole('button', { name: RESET, exact: true }).click()
    await expect(part.getByRole('radio', { name: 'Its own shapes', exact: true })).toHaveAttribute('aria-checked', 'true')
    const back = await sheetsDrawn(page)
    for (const layer of Object.keys(own)) expect(back[layer].sheet, layer).toEqual(own[layer].sheet)
    // The reset of the tab takes back every choice of "Look" that the browser kept, this one among them.
    expect((await kept(page))[0]).toBeNull()
    await page.locator('.k-dialog.settings').getByRole('button', { name: 'Done', exact: true }).click()
    await expect(page.locator('.k-dialog.settings')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('a page that opens with The whole drawing kept in the browser draws every sheet the same size from its first frame', async ({ page }) => {
  await sheetsOfOneSize(page)
  const errors = await openApp(page, INTERFACES.advanced)
  expect(await drawnInSoftware(page)).toBe(false)
  const drawn = await sheetsDrawn(page)
  expect(Object.keys(drawn).sort()).toEqual(['Data', 'Experience', 'Services'])
  expect(drawn.Services.sheet).toEqual(drawn.Experience.sheet)
  expect(drawn.Data.sheet).toEqual(drawn.Experience.sheet)
  expect(errors).toEqual([])
})
