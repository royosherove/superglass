import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE } from '../src/scene/overlay/shapeMenuWords.ts'
import { markerOn, openApp, ui, viewAtRest } from './helpers.ts'
import { arrowTo, openUnder, openUnderByKeys, shapeMenu } from './shape-menu.ts'

/**
 * The right-click menu of a shape and that shape's toolbar. A right click selects the shape, so its toolbar and
 * its menu come together; where the toolbar stands under the shape, a menu that opened downward from the pointer
 * lay on the toolbar and hid it. The menu is short (ten rows at the most at its first level, the rest one level
 * down) and gives way: it opens upward from the pointer, or just under the toolbar, or wholly over the toolbar,
 * and in a window as low as a laptop's one of the three always has room. Both are whole in the window.
 *
 * Real right clicks and real keys, on every shape of two drawings, in the windows of three laptops.
 */

const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 800 },
  { width: 1512, height: 860 },
]

/** What the first level of a shape's menu is at the most: with it the menu has room over a toolbar or under it in the lowest window. */
const ROWS_MOST = 10
const HEIGHT_MOST = 320

/** "AI software factory", and the example the app opens with. */
const DRAWINGS = ['ai-software-factory', 'agent-platform-2027']

/**
 * Each interface and each UI, flat, and AI factory in 3D. In a flat view the toolbar stands under some shape of
 * these drawings in every window; in 3D it may stand over every one of them.
 */
const PLACES = [
  { where: 'AI factory, the classic UI', query: 'mode=2d', flat: true },
  { where: 'Basic, the classic UI', query: 'mode=2d&app=basic', flat: true },
  { where: 'AI factory, the simple UI', query: 'mode=2d&shell=lean', flat: true },
  { where: 'Basic, the simple UI', query: 'mode=2d&app=basic&shell=lean', flat: true },
  { where: 'AI factory in 3D', query: 'mode=3d', flat: false },
]

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Shape {
  id: string
  name: string
  x: number
  y: number
}

type Side = 'above' | 'below'

/** The toolbar of the selection once a pass has told it its place for what is selected now (src/ui/inspector/useFollowSelection.ts). */
const TOOLBAR_TOLD = '[data-testid="selection-toolbar"][data-waits="false"]'

const meet = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
const lockedShapes = (page: Page) =>
  page.evaluate(() => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as { id: string; locked?: boolean }[]).filter((node) => node.locked).map((node) => node.id))

/** The shapes of the drawing whose middle is on the stage, each where it is on the page. */
const shapesOnStage = (page: Page): Promise<Shape[]> =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__arch3d
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const nodes = Object.values(useDoc.getState().doc.nodes) as { id: string; label: string; position: { x: number; z: number } }[]
    return nodes
      .map((node) => {
        const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
        return { id: node.id, name: node.label, x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
      })
      .filter((at) => at.x > stage.left + 4 && at.x < stage.right - 4 && at.y > stage.top + 4 && at.y < stage.bottom - 4)
  })

/**
 * With the menu of `name` open: it is short, it does not meet the shape's toolbar, and both are whole in the
 * window. Answers the side of the shape the toolbar stands on, or null where the stage has no room for a toolbar
 * at this shape and shows none.
 */
async function menuBesideToolbar(page: Page, name: string): Promise<Side | null> {
  await expect(shapeMenu(page)).toBeVisible()
  await expect(page.locator(TOOLBAR_TOLD)).toHaveCount(1)
  const { menu, rows, bar, side, width, height } = await page.evaluate((told) => {
    const list = document.querySelector<HTMLElement>('[role="menu"]')!
    const tools = document.querySelector<HTMLElement>(told)!
    const box = tools.getBoundingClientRect()
    return {
      // The menu by the place and the size it was given: while it comes in, its box on the page is a touch smaller.
      menu: { x: Number.parseFloat(list.style.left), y: Number.parseFloat(list.style.top), width: list.offsetWidth, height: list.offsetHeight },
      rows: list.querySelectorAll(':scope > [role^="menuitem"]').length,
      bar: tools.dataset.placed === 'true' ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
      side: tools.dataset.side as Side,
      width: window.innerWidth,
      height: window.innerHeight,
    }
  }, TOOLBAR_TOLD)
  expect(rows, `the rows of the menu of "${name}"`).toBeLessThanOrEqual(ROWS_MOST)
  expect(menu.height, `the height of the menu of "${name}"`).toBeLessThanOrEqual(HEIGHT_MOST)
  for (const box of bar ? [menu, bar] : [menu]) {
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, `whole in the window, at "${name}": ${JSON.stringify(box)}`).toBe(true)
  }
  if (!bar) return null
  expect(meet(menu, bar), `the menu of "${name}" lies on its toolbar (the menu ${JSON.stringify(menu)}, the toolbar ${JSON.stringify(bar)})`).toBe(false)
  return side
}

/** Where the camera draws the footprint of each named shape, on the page (a flat view). */
const boxesOf = (page: Page, ids: string[]): Promise<Box[]> =>
  page.evaluate((wanted) => {
    const { useDoc, bridge } = window.__arch3d
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const nodes = useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>
    const drawnAt = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    return wanted.map((id) => {
      const { position, size } = nodes[id]
      const near = drawnAt(position.x - size.width / 2, position.z - size.depth / 2)
      const far = drawnAt(position.x + size.width / 2, position.z + size.depth / 2)
      return { x: Math.min(near.x, far.x), y: Math.min(near.y, far.y), width: Math.abs(far.x - near.x), height: Math.abs(far.y - near.y) }
    })
  }, ids)

/** The toolbar of the selection where it has come to rest: the same box in two looks a moment apart. */
async function toolbarAtRest(page: Page): Promise<Box> {
  const tools = page.locator(`${TOOLBAR_TOLD}[data-placed="true"]`)
  await expect(tools).toBeVisible()
  let before = ''
  await expect
    .poll(async () => {
      const was = before
      before = JSON.stringify(await tools.boundingBox())
      return before === was
    })
    .toBe(true)
  return JSON.parse(before) as Box
}

/** Escape closes the menu and gives the keyboard back to the drawing: pressed once more it lets go of what was selected. */
async function putAway(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => selected(page)).toEqual([])
}

/**
 * The menu's own key for a selected shape that has its toolbar, then a row one level down: by the keys alone
 * from that menu (the arrows to “More”, into it, to “Lock”, Return), and by the pointer from the menu of a right
 * click, where the same row says “Unlock” by then.
 */
async function byItsKeyAndOneLevelDown(page: Page, under: Shape): Promise<void> {
  await page.mouse.click(under.x, under.y)
  await expect(page.locator(`${TOOLBAR_TOLD}[data-placed="true"]`)).toBeVisible()
  await page.keyboard.press('Alt+Shift+Enter')
  expect(await menuBesideToolbar(page, under.name), 'the toolbar stands beside the menu the key opened').not.toBeNull()

  const byKeys = await openUnderByKeys(page, MORE)
  expect((await byKeys.boundingBox())!.height, 'the height of what stands under “More”').toBeLessThanOrEqual(HEIGHT_MOST)
  await arrowTo(page, byKeys, /^Lock/)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(() => lockedShapes(page)).toEqual([under.id])

  await page.mouse.click(under.x, under.y, { button: 'right' })
  await (await openUnder(page, MORE)).getByRole('menuitem', { name: /^Unlock/ }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(() => lockedShapes(page)).toEqual([])
  await putAway(page)
}

/**
 * Two neighbours of “AI software factory” at the top of the stage, 35 px apart in the lowest window: selected in
 * this order, their toolbar lay on the first of them and took every press that was meant for that shape.
 */
const NEIGHBOURS = ['Chat message', 'Product']

test.describe('two selected neighbours', () => {
  test.use({ viewport: WINDOWS[0] })

  for (const { where, query } of PLACES.filter((place) => place.flat && !place.query.includes('app=basic'))) {
    test(`${where}: their toolbar lies on neither of them, a right click on either opens the menu of the two, and so does a right click on the toolbar itself`, async ({ page }) => {
      await markerOn(page)
      const errors = await openApp(page, `sample=ai-software-factory&${query}`)
      await viewAtRest(page)
      const onStage = await shapesOnStage(page)
      const [first, second] = NEIGHBOURS.map((name) => onStage.find((shape) => shape.name === name)!)
      const both = [first.id, second.id]

      await page.mouse.click(first.x, first.y)
      await page.keyboard.down('Shift')
      await page.mouse.click(second.x, second.y)
      await page.keyboard.up('Shift')
      await expect.poll(() => selected(page)).toEqual(both)

      const toolbar = await toolbarAtRest(page)
      const [firstBox, secondBox] = await boxesOf(page, both)
      expect(meet(toolbar, firstBox), `the toolbar ${JSON.stringify(toolbar)} lies on “${first.name}” ${JSON.stringify(firstBox)}`).toBe(false)
      expect(meet(toolbar, secondBox), `the toolbar ${JSON.stringify(toolbar)} lies on “${second.name}” ${JSON.stringify(secondBox)}`).toBe(false)

      // The menu of the two, as its key opens it: what a right click must open as well.
      await page.keyboard.press('Alt+Shift+Enter')
      await menuBesideToolbar(page, 'the two, by the key')
      const rows = await shapeMenu(page).locator(':scope > [role^="menuitem"]').count()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)

      const rightClicks: Array<[string, () => Promise<void>]> = [
        [`“${first.name}”`, () => page.mouse.click(first.x, first.y, { button: 'right' })],
        [`“${second.name}”`, () => page.mouse.click(second.x, second.y, { button: 'right' })],
        ['the toolbar itself', () => page.locator(TOOLBAR_TOLD).click({ button: 'right', position: { x: 3, y: toolbar.height / 2 } })],
      ]
      for (const [on, rightClick] of rightClicks) {
        await rightClick()
        await menuBesideToolbar(page, `the two, by a right click on ${on}`)
        expect(await shapeMenu(page).locator(':scope > [role^="menuitem"]').count(), `the rows of the menu a right click on ${on} opens`).toBe(rows)
        expect(await selected(page), `what is selected after a right click on ${on}`).toEqual(both)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('menu')).toHaveCount(0)
      }
      expect(errors).toEqual([])
    })
  }
})

for (const window of WINDOWS) {
  test.describe(`in a window of ${window.width} x ${window.height}`, () => {
    test.use({ viewport: window })

    // Where one pressed shape has a toolbar: in the simple UI it has none, and its menu is held where its words are (e2e/lean-pressed.spec.ts).
    for (const { where, query, flat } of PLACES.filter((place) => !place.query.includes('shell=lean'))) {
      test(`${where}: the menu of every right-clicked shape is short and never lies on that shape’s toolbar; nor does the menu its key opens; a row one level down is reached by the keys alone and by the pointer`, async ({ page }) => {
        // The marker of a selection as a new person's browser has it: its pin stands over the shape, so the toolbar
        // stands under the shape more often than over it.
        await markerOn(page)
        const stood = { above: 0, below: 0 }
        let oneLevelDown = false

        for (const drawing of DRAWINGS) {
          const errors = await openApp(page, `sample=${drawing}&${query}`)
          await viewAtRest(page)
          const withToolbar: Record<Side, Shape[]> = { above: [], below: [] }
          for (const shape of await shapesOnStage(page)) {
            await page.mouse.move(shape.x, shape.y, { steps: 2 })
            await page.mouse.click(shape.x, shape.y, { button: 'right' })
            await expect(page.getByRole('menu').first()).toBeVisible()
            // A press at a shape's middle may meet what stands in front of it (in 3D, or a shape inside a zone): that menu is not this case's.
            const side = (await selected(page)).join() === shape.id ? await menuBesideToolbar(page, shape.name) : null
            if (side) withToolbar[side].push(shape)
            await putAway(page)
          }
          stood.above += withToolbar.above.length
          stood.below += withToolbar.below.length
          // For a shape with its toolbar under it where there is one: that is where the menu had to give way.
          const [one] = [...withToolbar.below, ...withToolbar.above]
          if (!oneLevelDown && one) {
            await byItsKeyAndOneLevelDown(page, one)
            oneLevelDown = true
          }
          expect(errors).toEqual([])
        }
        expect(stood.above, 'no toolbar stood over a shape here: the case needs another drawing').toBeGreaterThan(0)
        if (flat) expect(stood.below, 'no toolbar stood under a shape here: the case needs another drawing').toBeGreaterThan(0)
      })
    }
  })
}
