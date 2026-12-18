import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage, toSettingsTab, viewAtRest } from './helpers.ts'
import { dragBy, playToTheStop, watchThisStop, winBox } from './run-watch-road.ts'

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

/**
 * Where the middle of a shape's body stands on the page, as the scene draws it. In 3D a shape stands on its
 * layer, above the ground that `shapeOnPage` reckons its place on.
 */
const bodyOnPage = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((nodeId) => {
    const { bridge, useDoc } = window.__app
    const { camera, scene, gl } = bridge.root
    const { height } = (useDoc.getState().doc as { nodes: Record<string, { size: { height: number } }> }).nodes[nodeId].size
    const stands = scene.getObjectByName(`node:${nodeId}`).position
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    const middle = camera.position.clone().set(stands.x, stands.y + height / 2, stands.z).project(camera)
    return { x: rect.left + ((middle.x + 1) / 2) * rect.width, y: rect.top + ((1 - middle.y) / 2) * rect.height }
  }, id)

/** The hand brings the pointer to rest on a shape, found on the page by `find`, and that shape's card comes (its small map names it); answers where the pointer rests. */
async function restOn(page: Page, id: string, find = shapeOnPage): Promise<{ x: number; y: number }> {
  await viewAtRest(page)
  const at = await find(page, id)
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

/**
 * The hand goes from the shape it rests on to a tile of the small map in the card, 20 px a step, and the card
 * stands at every step; a press on the tile selects that neighbour. Then the card that the press opened is
 * closed, nothing stays selected and the pointer is off the shape: the stage is as a person finds it.
 */
async function pressANeighbour(page: Page, from: { x: number; y: number }, away: { x: number; y: number }): Promise<void> {
  const tile = page.locator('.whatis button.neighbours__tile').first()
  const neighbour = await tile.locator('.neighbours__name').innerText()
  const to = await tile.boundingBox()
  const goal = { x: to!.x + to!.width / 2, y: to!.y + to!.height / 2 }
  const steps = Math.ceil(Math.hypot(goal.x - from.x, goal.y - from.y) / 20)
  for (let step = 1; step <= steps; step++) {
    await page.mouse.move(from.x + ((goal.x - from.x) * step) / steps, from.y + ((goal.y - from.y) * step) / steps)
    await expect(page.locator('.whatis'), `the card stands at step ${step} of ${steps}`).toBeVisible()
  }
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.map((id: string) => String(window.__app.useDoc.getState().doc.nodes[id]?.label)))).toEqual([neighbour])
  const selected = (): Promise<number> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length)
  for (let presses = 0; presses < 3 && ((await selected()) > 0 || (await page.locator('.whatis-open__card').count()) > 0); presses++) await page.keyboard.press('Escape')
  expect(await selected()).toBe(0)
  await page.mouse.move(away.x, away.y)
}

/** A new person's browser keeps nothing: the corner. Laid only where nothing is kept, so that a reload reads what the app kept. */
async function keepsNothing(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    if (window === window.top && window.localStorage.getItem(key) === null) window.localStorage.setItem(key, '{"appears":"corner"}')
  }, KEY)
}

/** The card stands beside the pointer that rests on the shape in the top left. */
async function standsBesideThePointer(page: Page, find = shapeOnPage): Promise<void> {
  const at = await restOn(page, TOP_LEFT, find)
  const card = await cardBox(page)
  const away = Math.hypot(Math.max(card.x - at.x, 0, at.x - (card.x + card.width)), Math.max(card.y - at.y, 0, at.y - (card.y + card.height)))
  expect(away, 'the card stands beside the pointer').toBeLessThanOrEqual(40)
}

/** Sets the row "A shape’s card appears" of Settings to "Beside the shape" by keys, behind the heading "Card of a shape", and leaves the dialog. */
async function chooseBesideTheShape(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
  await toSettingsTab(page, 'General')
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
      await keepsNothing(page)
      const errors = await openApp(page, query)

      const first = await restOn(page, TOP_LEFT)
      await standsInCorner(page, first, false, false)
      const stood = await cardBox(page)
      await page.mouse.move(first.x + 6, first.y, { steps: 2 })
      expect(await cardBox(page), 'the card stands still while the pointer moves within the shape').toEqual(stood)

      const second = await restOn(page, BOTTOM_RIGHT)
      await standsInCorner(page, second, true, true)

      await pressANeighbour(page, second, { x: first.x - 40, y: first.y - 60 })

      await chooseBesideTheShape(page)
      await standsBesideThePointer(page)

      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root)
      await standsBesideThePointer(page)
      await page.mouse.move(first.x - 40, first.y - 60)
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'General')
      await expect(dialog(page).locator('.k-field', { hasText: 'A shape’s card appears' }).locator('.k-select')).toContainText('Beside the shape')
      expect(errors).toEqual([])
    })
  })
}

/**
 * The simple interface on a plain diagram, as a new person meets it: the pointer rests on a regular shape, one
 * that holds no diagram inside. Its card stands in the corner of the stage nearest to it, with its name, the
 * sentence of its kind and the small map; the hand goes to a neighbour in the map and a press goes there. Answers
 * what the page complained of.
 */
async function cardOfARegularShape(page: Page, mode: '2d' | '3d'): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await keepsNothing(page)
  const errors = await openApp(page, `app=basic&sample=ai-software-factory&mode=${mode}&shell=lean`)
  expect(await page.evaluate((id) => [window.__app.useUI.getState().appMode, window.__app.useDoc.getState().doc.nodes[id].explodesTo ?? null], TOP_LEFT)).toEqual(['basic', null])

  const at = await restOn(page, TOP_LEFT, bodyOnPage)
  const stage = await stageBox(page)
  await standsInCorner(page, at, at.x >= stage.x + stage.width / 2, at.y >= stage.y + stage.height / 2)
  await expect(page.locator('.whatis .whatis__name')).not.toBeEmpty()
  await expect(page.locator('.whatis .whatis__sentence')).not.toBeEmpty()
  await pressANeighbour(page, at, { x: at.x - 40, y: at.y - 60 })
  return errors
}

test('on a plain diagram the card of a regular shape comes in the corner nearest to it, with its name, the sentence of its kind and its neighbours; a press on a neighbour goes there; no card comes on a shape that was just pressed; Beside the shape puts it beside the pointer', async ({ page }) => {
  test.slow()
  const errors = await cardOfARegularShape(page, '2d')

  // A press lets the shape go: no card comes while the hand rests where it pressed.
  await viewAtRest(page)
  const at = await bodyOnPage(page, TOP_LEFT)
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(1000)
  await expect(page.locator('.whatis')).toHaveCount(0)
  // The hand leaves and comes back: the card.
  await page.mouse.move(at.x - 40, at.y - 60)
  await restOn(page, TOP_LEFT, bodyOnPage)
  await page.keyboard.press('Escape')
  await page.mouse.move(at.x - 40, at.y - 60)

  await chooseBesideTheShape(page)
  await standsBesideThePointer(page, bodyOnPage)
  expect(errors).toEqual([])
})

test('on a plain diagram no card of a regular shape comes while a person works: with the connector tool in hand, during a drag, while a name is typed, with a menu open and with a dialog open; it comes again once each is over', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1280, height: 800 })
  await keepsNothing(page)
  const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=2d&shell=lean')
  let at = await restOn(page, TOP_LEFT, bodyOnPage)
  const ui = (): Promise<{ tool: string; dragging: boolean; typing: boolean; selected: number }> =>
    page.evaluate(() => {
      const { tool, gesture, editing, selection } = window.__app.useUI.getState()
      return { tool, dragging: gesture !== null, typing: editing !== null, selected: selection.nodeIds.length }
    })
  const leaves = (): Promise<void> => page.mouse.move(at.x - 40, at.y - 60)
  /** Longer than the rest that brings a card. */
  const noCardComes = async (why: string): Promise<void> => {
    await page.waitForTimeout(1000)
    await expect(page.locator('.whatis'), why).toHaveCount(0)
  }
  /** The hand leaves the shape and comes back to rest on it, without a press. */
  const restsAgain = async (): Promise<void> => {
    await leaves()
    await page.mouse.move(at.x, at.y, { steps: 6 })
  }
  /** Nothing is in hand and nothing is selected; the hand leaves, rests on the shape, and its card comes. */
  const cardComesAgain = async (): Promise<void> => {
    for (let presses = 0; presses < 3 && (await ui()).selected > 0; presses++) await page.keyboard.press('Escape')
    await leaves()
    at = await restOn(page, TOP_LEFT, bodyOnPage)
  }

  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect.poll(async () => (await ui()).tool).toBe('connect')
  await restsAgain()
  await noCardComes('no card while the connector tool is in hand')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await ui()).tool).toBe('select')
  await cardComesAgain()

  await leaves()
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.move(at.x + 40, at.y + 30, { steps: 4 })
  await expect.poll(async () => (await ui()).dragging).toBe(true)
  await noCardComes('no card during a drag')
  await page.mouse.up()
  await page.keyboard.press('ControlOrMeta+z')
  await cardComesAgain()

  // A press selects the shape and Shift+Enter opens its name.
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('Shift+Enter')
  await expect.poll(async () => (await ui()).typing).toBe(true)
  await restsAgain()
  await noCardComes('no card while a name is typed')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await ui()).typing).toBe(false)
  await cardComesAgain()

  await page.mouse.click(at.x, at.y, { button: 'right' })
  await expect(page.getByRole('menu').first()).toBeVisible()
  await noCardComes('no card with a menu open')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await cardComesAgain()

  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(dialog(page)).toBeVisible()
  await restsAgain()
  await noCardComes('no card with a dialog open')
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(dialog(page)).toBeHidden()
  await cardComesAgain()
  expect(errors).toEqual([])
})

test('on a plain diagram in the 3D view the card of a regular shape comes in the corner nearest to it, with its name, the sentence of its kind and its neighbours; a press on a neighbour goes there', async ({ page }) => {
  test.slow()
  expect(await cardOfARegularShape(page, '3d')).toEqual([])
})

test('the card of a shape is headed by the name of the shape, with its kind under it in small and the sentence of the kind; a plain outline says its name alone; a shape that still carries the name of its kind says it once', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1280, height: 800 })
  await keepsNothing(page)
  const card = page.locator('.whatis')
  const letters = (part: string): Promise<number> => card.locator(part).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  /** A plain diagram in the simple interface opens on an example and the pointer comes to rest on one of its shapes: its card stands still. */
  const restIn = async (sample: string, id: string): Promise<string[]> => {
    const errors = await openApp(page, `app=basic&sample=${sample}&mode=2d&shell=lean`)
    await restOn(page, id, bodyOnPage)
    await cardBox(page)
    return errors
  }

  // A shape of the Library with a name of its own: "Rentals database", made from Database.
  const errors = await restIn('release-in-steps', 'n_database')
  await expect(card.locator('.whatis__name')).toHaveText('Rentals database')
  await expect(card.locator('.whatis__name + .whatis__kind')).toHaveText('Database')
  await expect(card.locator('.whatis__sentence')).toHaveText('A database.')
  expect(await letters('.whatis__kind')).toBeLessThan(await letters('.whatis__name'))

  // A plain rounded box: its name, and nothing about its outline.
  errors.push(...(await restIn('tiny', 'n_a')))
  await expect(card.locator('.whatis__name')).toHaveText('Client')
  await expect(card.locator('.whatis__kind, .whatis__sentence')).toHaveCount(0)

  // A shape that nobody renamed: the name of its kind once, over the sentence.
  errors.push(...(await restIn('ai-software-factory', TOP_LEFT)))
  await expect(card.locator('.whatis__name')).toHaveText('Webhook')
  await expect(card.locator('.whatis__kind')).toHaveCount(0)
  await expect(card.locator('.whatis__sentence')).not.toBeEmpty()
  expect(errors).toEqual([])
})

/** In each interface, a shape beside the watch window at its first place: the window does not lie on it. */
const BY_THE_WINDOW: Record<string, string> = { advanced: 'n_developer', simple: 'n_schedule' }

/**
 * The hand brings the pointer to rest on a shape and its card comes, headed by the name of the shape. Where a
 * corner leaves a card little room the card folds its small map, by which `restOn` knows a card.
 */
async function restsOnNamed(page: Page, id: string): Promise<{ x: number; y: number }> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  const name = await page.evaluate((nodeId) => String(window.__app.useDoc.getState().doc.nodes[nodeId].label), id)
  await page.mouse.move(at.x - 40, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 6 })
  await expect(page.locator('.whatis .whatis__name')).toHaveText(name)
  return at
}

/** The card that stands for the shape at `shape` meets no part of the watch window, is whole on the stage and does not lie on its shape. */
async function standsClearOfTheWindow(page: Page, shape: { x: number; y: number }, where: string): Promise<void> {
  const [stage, card, watch] = [await stageBox(page), await cardBox(page), await winBox(page)]
  expect(meets(card, watch), `the card does not meet the watch window ${where}`).toBe(false)
  expect([card.x >= stage.x, card.y >= stage.y, card.x + card.width <= stage.x + stage.width, card.y + card.height <= stage.y + stage.height], 'the card is whole on the stage').toEqual([true, true, true, true])
  expect(meets(card, { x: shape.x - 20, y: shape.y - 20, width: 40, height: 40 }), 'the card does not lie on its shape').toBe(false)
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('the card of a shape stands clear of the watch window: at a paused breakpoint with the window at its first place the card of a shape near it does not meet it; with the window dragged away the card stands clear of it there too', async ({ page }) => {
      test.slow()
      await page.setViewportSize({ width: 1280, height: 800 })
      await keepsNothing(page)
      const errors = await openApp(page, `${query}&view=observe`)
      await playToTheStop(page, 2)
      await watchThisStop(page)
      const at = await restsOnNamed(page, BY_THE_WINDOW[name])
      const [stage, watch] = [await stageBox(page), await winBox(page)]
      expect(meets(watch, { x: at.x - 20, y: at.y - 20, width: 40, height: 40 }), 'the watch window does not lie on the shape').toBe(false)
      await standsClearOfTheWindow(page, at, 'at its first place')

      // The window is dragged by its head to the corner of the stage across from the shape: the hand left the shape for it.
      await dragBy(page, at.x < stage.x + stage.width / 2 ? stage.x + stage.width - (watch.x + watch.width) : stage.x - watch.x, at.y < stage.y + stage.height / 2 ? stage.y + stage.height - (watch.y + watch.height) : stage.y - watch.y)
      await expect(page.locator('.whatis')).toHaveCount(0)
      await standsClearOfTheWindow(page, await restsOnNamed(page, BY_THE_WINDOW[name]), 'where it was dragged to')
      expect(errors).toEqual([])
    })
  })
}
