import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE } from '../src/scene/overlay/shapeMenuWords.ts'
import { markerOn, onPage, openApp, ui, viewAtRest } from './helpers.ts'
import { arrowTo, openUnder, openUnderByKeys, shapeMenu } from './shape-menu.ts'

/**
 * The right-click menu of a shape and that shape's toolbar. A right click selects the shape, so its toolbar and
 * its menu come together; where the toolbar stands under the shape, a menu that opened downward from the pointer
 * lay on the toolbar and hid it. The menu is short (ten rows at the most at its first level, the rest one level
 * down) and gives way: it opens upward from the pointer, or just under the toolbar, or wholly over the toolbar,
 * and in a window as low as a laptop's one of the three always has room. Both are whole in the window.
 *
 * Real right clicks and real keys, on a few shapes of two drawings, in the windows of three laptops. Every other
 * place of the pointer and of the toolbar is walked by reckoning, in the unit tests:
 *
 * - The rows of the first level, whatever the shape: src/scene/overlay/contextMenu.short.test.ts, “the menu of
 *   $of”, “has ten rows at the most at its first level: what a person reaches for most, then the two rows that
 *   open the rest”.
 * - Where the menu opens: src/ui/kit/placement.test.ts, “place, with a box to keep off”, “always has a place off
 *   a bar 38 px tall for an element of 320 px in a page 720 px tall or taller, wherever the bar and the pointer
 *   are”, and “place”, “opens a context menu at a point and keeps it on screen in the corner”.
 * - That the menu is told where the toolbar stands: src/scene/overlay/StageContextMenu.test.tsx, “a menu of
 *   shapes and the toolbar of the selection”, “opens upward from the pointer where the toolbar stands under it”,
 *   “opens downward, as ever, where the toolbar stands over the pointer”, “is drawn again, off the toolbar, in
 *   the pass that tells the toolbar its place for a shape just selected” and “gives way to no toolbar that is
 *   hidden for want of room”.
 * - That a toolbar no wider than the stage is whole on it: src/stageRoom/bar.test.ts, “the first wish of a thing
 *   that follows the selection”, “is pinned to the top edge, over the selection, where neither side has room” and
 *   “is centred on the part of the selection in sight and kept 8 px inside the stage”, and “the candidates, in
 *   the order tried”, “never leave the stage but for its margin”.
 *
 * What only a page can say stays here: how tall a real menu and a real toolbar are, that a real right click and
 * the real key bring a menu that does not meet the real toolbar, and that both are whole in the real window.
 */

const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 800 },
  { width: 1512, height: 860 },
]

/**
 * What the first level of a shape's menu is at the most, and how tall the toolbar is at the most: with them the
 * menu has room over a toolbar or under it in the lowest window. The two heights are the figures that the test
 * of src/ui/kit/placement.test.ts named above supposes.
 */
const ROWS_MOST = 10
const HEIGHT_MOST = 320
const TOOLBAR_MOST = 38

/**
 * "AI software factory", and the example the app opens with: of each, the few shapes that are right-clicked, by
 * their names. They stand at the top, the foot, the left edge and the right edge of the stage, where the menu
 * and the toolbar have the least room, and between; in a flat view the toolbar stands under some of them and
 * over the others. A press at the middle of a shape meets that shape in a flat view; in 3D it does only where
 * the shape stands on the ground layer, and `metIn3D` says how many of these do: the example has only its two.
 */
const WALKS = [
  {
    drawing: 'ai-software-factory',
    // The last four stand on the ground layer; “Always-on agent” and “CI pipeline” hold a diagram inside.
    press: ['Chat message', 'Webhook', 'Skills', 'Always-on agent', 'Task', 'CI pipeline', 'Dev', 'Staging'],
    metIn3D: 4,
  },
  {
    drawing: 'agent-platform-2027',
    // The last two stand on the ground layer; no shape of this drawing holds a diagram inside.
    press: ['Partner', 'Agent console', 'Month-end', 'Lead agent', 'Checkpoint', 'Budget', 'Ledger system', 'Filing system'],
    metIn3D: 2,
  },
]

/** In a flat view the walk of a drawing is red where fewer of its shapes than this opened their own menu. */
const OWN_LEAST = 4

/**
 * Each interface, flat, and AI factory in 3D, in the classic UI: the simple UI lays no toolbar over what is
 * pressed, and its menu is held where its words are (e2e/lean-pressed.spec.ts). In a flat view the toolbar
 * stands under some shape of these drawings in every window; in 3D it may stand over every one of them.
 */
const PLACES = [
  { where: 'AI factory, the classic UI', query: 'mode=2d', flat: true },
  { where: 'Basic, the classic UI', query: 'mode=2d&app=basic', flat: true },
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
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; locked?: boolean }[]).filter((node) => node.locked).map((node) => node.id))
const shapesWithADiagramInside = (page: Page) =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; explodesTo?: string }[]).filter((node) => node.explodesTo).map((node) => node.id))

/** The shapes of the drawing whose middle is on the stage, each where it is on the page. */
const shapesOnStage = (page: Page): Promise<Shape[]> =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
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
 * With the menu of `name` open: it is short, the shape's toolbar is no taller than a menu can keep off, the two
 * do not meet, and both are whole in the window. Answers the side of the shape the toolbar stands on, or null where the stage has no room for a toolbar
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
  expect(bar.height, `the height of the toolbar at "${name}"`).toBeLessThanOrEqual(TOOLBAR_MOST)
  expect(meet(menu, bar), `the menu of "${name}" lies on its toolbar (the menu ${JSON.stringify(menu)}, the toolbar ${JSON.stringify(bar)})`).toBe(false)
  return side
}

/** Where the camera draws the footprint of each named shape, on the page (a flat view). */
const boxesOf = (page: Page, ids: string[]): Promise<Box[]> =>
  page.evaluate((wanted) => {
    const { useDoc, bridge } = window.__app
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

/** A click selects the shape; once it has its toolbar, the menu's own key opens the menu of what is selected. */
async function menuByItsKey(page: Page, shape: Shape): Promise<void> {
  await page.mouse.click(shape.x, shape.y)
  await expect(page.locator(`${TOOLBAR_TOLD}[data-placed="true"]`)).toBeVisible()
  await page.keyboard.press('Alt+Shift+Enter')
}

/** A drawing of `WALKS`, opened in a place: what the page says is wrong, and the shapes to right-click, each where it is on the page. */
async function openWalk(page: Page, { drawing, press }: (typeof WALKS)[number], query: string): Promise<{ errors: string[]; shapes: Shape[] }> {
  const errors = await openApp(page, `sample=${drawing}&${query}`)
  await viewAtRest(page)
  return { errors, shapes: (await shapesOnStage(page)).filter((shape) => press.includes(shape.name)) }
}

/**
 * A right click on each of these shapes in turn: its menu is read beside its toolbar and put away. Answers how
 * many opened their own menu, and those that had a toolbar by the side of the shape it stood on. With `oneUnder`
 * the shapes after the first whose toolbar stood under it are left alone.
 */
async function rightClickEach(page: Page, shapes: Shape[], oneUnder = false): Promise<{ own: number } & Record<Side, Shape[]>> {
  const stood: { own: number } & Record<Side, Shape[]> = { own: 0, above: [], below: [] }
  for (const shape of shapes) {
    if (oneUnder && stood.below.length > 0) break
    await page.mouse.move(shape.x, shape.y, { steps: 2 })
    await page.mouse.click(shape.x, shape.y, { button: 'right' })
    await expect(page.getByRole('menu').first()).toBeVisible()
    // A press at a shape's middle may meet what stands in front of it (in 3D, or a shape inside a zone): that menu is not this case's.
    if ((await selected(page)).join() === shape.id) {
      stood.own += 1
      const side = await menuBesideToolbar(page, shape.name)
      if (side) stood[side].push(shape)
    }
    await putAway(page)
  }
  return stood
}

const NONE_OVER = 'no toolbar stood over a shape here: the case needs another drawing'
const NONE_UNDER = 'no toolbar stood under a shape here: the case needs another drawing'

/** One of these shapes with its toolbar under it where there is one, as there is in a flat view: that is where the menu has to give way. */
async function oneWithItsToolbar(page: Page, shapes: Shape[], flat: boolean): Promise<Shape> {
  const stood = await rightClickEach(page, shapes, true)
  if (flat) expect(stood.below.length, NONE_UNDER).toBeGreaterThan(0)
  else expect(stood.above.length + stood.below.length, NONE_OVER).toBeGreaterThan(0)
  return [...stood.below, ...stood.above][0]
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

    for (const { where, query, flat } of PLACES) {
      test(`${where}: the right-click menu of a shape is short and stays off the toolbar of that shape, with the toolbar ${flat ? 'under the shape and over it' : 'over the shape'}`, async ({ page }) => {
        // The marker of a selection as a new person's browser has it: its pin stands over the shape, so the toolbar
        // stands under the shape more often than over it.
        await markerOn(page)
        const stood = { above: 0, below: 0 }

        for (const walk of WALKS) {
          const { errors, shapes } = await openWalk(page, walk, query)
          const { own, above, below } = await rightClickEach(page, shapes)
          expect(own, `the shapes of ${walk.drawing} that opened their own menu: the case needs other shapes`).toBeGreaterThanOrEqual(flat ? OWN_LEAST : walk.metIn3D)
          stood.above += above.length
          stood.below += below.length
          expect(errors).toEqual([])
        }
        expect(stood.above, NONE_OVER).toBeGreaterThan(0)
        if (flat) expect(stood.below, NONE_UNDER).toBeGreaterThan(0)
      })

      test(`${where}: the menu that its key opens for a selected shape is short and stays off the toolbar of that shape`, async ({ page }) => {
        await markerOn(page)
        const { errors, shapes } = await openWalk(page, WALKS[0], query)
        const one = await oneWithItsToolbar(page, shapes, flat)
        await menuByItsKey(page, one)
        expect(await menuBesideToolbar(page, one.name), 'the toolbar stands beside the menu the key opened').not.toBeNull()
        await putAway(page)
        expect(errors).toEqual([])
      })

      // By the keys alone from the menu its key opened (the arrows to “More”, into it, to “Lock”, Return), and by the
      // pointer from the menu of a right click, where the same row says “Unlock” by then.
      test(`${where}: a row one level down, under “${MORE}”, is reached by the keys alone and by the pointer`, async ({ page }) => {
        await markerOn(page)
        const { errors, shapes } = await openWalk(page, WALKS[0], query)
        const inside = await shapesWithADiagramInside(page)
        const one = await oneWithItsToolbar(
          page,
          shapes.filter((shape) => !inside.includes(shape.id)),
          flat,
        )
        await menuByItsKey(page, one)

        const byKeys = await openUnderByKeys(page, MORE)
        expect((await byKeys.boundingBox())!.height, 'the height of what stands under “More”').toBeLessThanOrEqual(HEIGHT_MOST)
        await arrowTo(page, byKeys, /^Lock/)
        await page.keyboard.press('Enter')
        await expect(page.getByRole('menu')).toHaveCount(0)
        await expect.poll(() => lockedShapes(page)).toEqual([one.id])

        await page.mouse.click(one.x, one.y, { button: 'right' })
        await (await openUnder(page, MORE)).getByRole('menuitem', { name: /^Unlock/ }).click()
        await expect(page.getByRole('menu')).toHaveCount(0)
        await expect.poll(() => lockedShapes(page)).toEqual([])
        await putAway(page)
        expect(errors).toEqual([])
      })
    }
  })
}

test.describe('a zone moved to another layer by the menu', () => {
  test.use({ viewport: WINDOWS[0] })

  test('a right click on a zone, More, Move to layer, a layer: the zone and the shapes that stand in it are on that layer, each at its place, and the locked one stays', async ({ page }) => {
    const errors = await openApp(page)
    // South of the example's shapes and clear of each: a zone with two shapes and a locked one, and a second layer.
    const made = await page.evaluate(() => {
      const { useDoc, runCommand } = window.__app
      const store = useDoc.getState()
      const drawn = Object.values(store.doc.nodes) as Array<{ position: { x: number; z: number } }>
      const x = drawn.reduce((sum, node) => sum + node.position.x, 0) / drawn.length
      const z = Math.max(...drawn.map((node) => node.position.z)) + 420
      const home = store.doc.layers[0].id as string
      const roof = store.addLayer({ name: 'Roof' }) as string
      store.addNode({ id: 'n_yard', kind: 'zone', layerId: home, x, z, size: { width: 640, depth: 300 }, label: 'Yard' })
      store.addNode({ id: 'n_west', layerId: home, x: x - 200, z: z + 40, label: 'West' })
      store.addNode({ id: 'n_east', layerId: home, x: x + 200, z: z + 40, label: 'East' })
      store.addNode({ id: 'n_kept', layerId: home, x, z: z + 60, label: 'Kept' })
      store.updateNode('n_kept', { locked: true })
      runCommand('view.fit')
      return { roof, frame: { x, z: z - 150 } }
    })
    await viewAtRest(page)
    const stands = () =>
      page.evaluate(() => {
        const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { layerId: string; position: { x: number; z: number } }>
        return Object.fromEntries(['n_yard', 'n_west', 'n_east', 'n_kept'].map((id) => [id, { layer: nodes[id].layerId, x: nodes[id].position.x, z: nodes[id].position.z }]))
      })
    const before = await stands()

    // A zone answers the pointer on its frame: the middle of its north side.
    const spot = await onPage(page, made.frame)
    await page.mouse.click(spot.x, spot.y, { button: 'right' })
    await expect.poll(() => selected(page)).toEqual(['n_yard'])
    await (await openUnder(page, MORE)).getByRole('menuitem', { name: 'Move to layer', exact: true }).click()
    await page.getByRole('menu', { name: 'Move to layer', exact: true }).locator('[role^="menuitem"]', { hasText: 'Roof' }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)

    const went = (id: string) => ({ ...before[id], layer: made.roof })
    await expect.poll(stands).toEqual({ n_yard: went('n_yard'), n_west: went('n_west'), n_east: went('n_east'), n_kept: before.n_kept })
    expect((await ui<Array<{ message: string }>>(page, 'toasts')).map((toast) => toast.message)).toContain('Moved 3 shapes to “Roof”.')

    // One Undo puts the zone and what went with it back.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(stands).toEqual(before)
    expect(errors).toEqual([])
  })
})
