import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { marksOfShapesThatOpen } from './openMarks.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/**
 * A diagram inside a shape in a tab of its own: asked for by the command “Open the diagram inside in a new tab”,
 * the tab stands on the strip of open diagrams right of the tab of its drawing. It is a place of that drawing:
 * a press goes into the diagram, the lit tab follows the stage, and the drawing stays one drawing. Here a person
 * does it with real keys and a real pointer.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const IN_TAB = 'diagram.openInTab'
const TAB = '.doc-tabs [role="tab"]'
const PLACE = '.doc-tabs__tab[data-place]'
const ROW = '[role="option"]'
/** The most tabs that the strip holds, of drawings and of diagrams inside shapes together (src/docTabs/tabs.ts). */
const MAX_TABS = 100
/** Words of the two reasons that a greyed row gives here (src/docTabs/words.ts has the sentences). */
const NO_DIAGRAM = /no diagram inside/
const CLOSE_ONE = /close one first/

/** The tabs as the strip names them, left to right, the lit one with a star. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

const titleOf = (page: Page, id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

const isInside = (page: Page) => page.evaluate(() => !!window.__app.useDoc.getState().doc.openDiagramId)

/** Asked inside the page: whether the stage rests at the top of the drawing, with no diagram inside a shape open or on its way. */
const restsAtTheTop = () => !window.__app.useDoc.getState().doc.openDiagramId && window.__app.useUI.getState().diagramTransition === null

/** Adds a shape called `label` with a diagram inside that holds two shapes, and selects it. The stage stays where it is. */
const shapeWithDiagram = (page: Page, label: string, at = { x: -600, z: -400 }) =>
  page.evaluate(([name, place]) => {
    const store = () => window.__app.useDoc.getState()
    const id = store().addNode({ layerId: store().doc.layers[0].id as string, label: name, ...place }) as string
    store().createSubDiagram(id)
    store().enterDiagram(id)
    const layerId = store().doc.layers[0].id as string
    store().addNode({ layerId, label: 'Reads', x: 0, z: 0 })
    store().addNode({ layerId, label: 'Writes', x: 420, z: 180 })
    store().exitDiagram()
    window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] })
    return id
  }, [label, at] as const)

/** Opens the list of commands and types into it. */
async function typeInList(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(typed)
}

/** The drawing with a shape “Billing” whose diagram has its tab, asked for through the list of commands; the stage is inside it. */
async function billingInATab(page: Page): Promise<{ drawing: string; shape: string }> {
  await openApp(page)
  const drawing = (await tabs(page))[0].replace(/\*$/, '')
  const shape = await shapeWithDiagram(page, 'Billing')
  await typeInList(page, await titleOf(page, IN_TAB))
  await page.keyboard.press('Enter')
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Billing*'])
  await viewAtRest(page)
  return { drawing, shape }
}

test('the command gives the diagram inside the selected shape a tab right of its drawing’s tab and goes in; Esc moves the light and the tab stays; a press on either tab moves the stage; the cross takes the tab away', async ({ page }) => {
  const { drawing } = await billingInATab(page)
  expect(await isInside(page)).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`, 'Inside Billing'])
  await viewAtRest(page)
  await page.locator(`${PLACE} [role="tab"]`).click()
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Billing*'])
  await viewAtRest(page)
  await page.locator(TAB).first().click()
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`, 'Inside Billing'])
  await viewAtRest(page)
  expect(await isInside(page)).toBe(false)
  await page.locator(PLACE).hover()
  await page.locator(`${PLACE} .doc-tabs__close`).click()
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`])
  expect(await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.diagrams ?? {}).length)).toBe(1)
})

test('the tab goes out of sight when its shape is deleted, and Undo brings the shape and the tab back; nothing is said of the tab', async ({ page }) => {
  const { drawing } = await billingInATab(page)
  await page.keyboard.press('Escape')
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`, 'Inside Billing'])
  await viewAtRest(page)
  // Out of the diagram, the shape that opens it is the selected one.
  await page.keyboard.press('Delete')
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`])
  const said = await page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
  expect(said.filter((message) => /\btab\b/.test(message))).toEqual([])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`, 'Inside Billing'])
})

test('the tab shows the name of its diagram as soon as the diagram is renamed', async ({ page }) => {
  const { drawing } = await billingInATab(page)
  await page.evaluate(() => window.__app.runCommand('diagram.rename'))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Ledger')
  await page.keyboard.press('Enter')
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Ledger*'])
})

test('“explode” finds the command in the list of commands; on a shape with no diagram inside its row is greyed and says why', async ({ page }) => {
  await openApp(page)
  const title = await titleOf(page, IN_TAB)
  const row = page.locator(ROW, { hasText: title })
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const id = store.addNode({ layerId: store.doc.layers[0].id as string, label: 'Plain', x: -600, z: -400 }) as string
    window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] })
  })
  await typeInList(page, 'explode tab')
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row).toContainText(NO_DIAGRAM)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  expect(await tabs(page)).toHaveLength(1)
})

test('eight tabs of drawings and four of diagrams inside shapes stand with “+” in a window 1,024 px wide; with every tab taken one more such tab is refused with its reason', async ({ page }) => {
  const PLACES = 4
  const DRAWINGS = 8
  await page.setViewportSize({ width: 1024, height: 720 })
  await openApp(page)
  for (let part = 1; part <= PLACES; part++) {
    await shapeWithDiagram(page, `Part ${part}`)
    await page.evaluate((id) => window.__app.runCommand(id), IN_TAB)
    await expect.poll(() => tabs(page)).toHaveLength(1 + part)
    await viewAtRest(page)
    await page.evaluate(() => window.__app.runCommand('diagram.root'))
    await expect.poll(() => isInside(page)).toBe(false)
    await viewAtRest(page)
  }
  const one = await shapeWithDiagram(page, 'One too many')
  const newTabs = async (upTo: number): Promise<void> => {
    const open = (await tabs(page)).length
    await page.evaluate((more) => {
      for (let made = 0; made < more; made++) window.__app.runCommand('tabs.new')
    }, upTo - open)
    await expect.poll(() => tabs(page)).toHaveLength(upTo)
  }
  await newTabs(PLACES + DRAWINGS)
  const edges = await page.locator('.doc-tabs__tab, .doc-tabs__new').evaluateAll((all) => all.map((one) => [one.getBoundingClientRect().left, one.getBoundingClientRect().right]))
  expect(edges).toHaveLength(DRAWINGS + PLACES + 1)
  expect(edges.filter(([left, right]) => left < 0 || right > 1024)).toEqual([])
  // A tab of a diagram inside a shape gives way down to its mark and its cross: the mark stays whole.
  const marks = await page.locator(`${PLACE} .doc-tabs__mark`).evaluateAll((all) => all.map((mark) => Math.round(mark.getBoundingClientRect().width)))
  expect(marks).toEqual(Array.from({ length: PLACES }, () => 13))

  await newTabs(MAX_TABS)
  await page.locator(TAB).first().click()
  await expect.poll(async () => (await tabs(page))[0]).toContain('*')
  await viewAtRest(page)
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), one)
  await typeInList(page, await titleOf(page, IN_TAB))
  const row = page.locator(ROW, { hasText: await titleOf(page, IN_TAB) })
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row).toContainText(CLOSE_ONE)
})

test('a paste pressed while the stage rests at the top, on its way from one such tab to another, writes nothing there; once the stage has arrived the same paste lands inside', async ({ page }) => {
  const { drawing } = await billingInATab(page)
  await page.keyboard.press('Escape')
  await expect.poll(() => isInside(page)).toBe(false)
  await viewAtRest(page)
  await shapeWithDiagram(page, 'Ledger')
  await page.evaluate((id) => window.__app.runCommand(id), IN_TAB)
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Billing', 'Inside Ledger*'])
  await viewAtRest(page)
  // Copy one shape inside Ledger, by its keys.
  await page.evaluate(() => {
    const [first] = Object.keys(window.__app.useDoc.getState().doc.nodes)
    window.__app.useUI.getState().select({ nodeIds: [first], edgeIds: [] })
  })
  await page.keyboard.press('ControlOrMeta+c')
  /** The steps that Undo has, the shapes of the diagram on the stage, and where the stage is. */
  const stage = () =>
    page.evaluate(() => {
      const { doc, past } = window.__app.useDoc.getState()
      return { steps: past.length as number, shapes: Object.keys(doc.nodes).length, inside: !!doc.openDiagramId, moving: window.__app.useUI.getState().diagramTransition !== null }
    })
  const before = await stage()
  await page.locator(`${PLACE} [role="tab"]`).first().click()
  // The walk goes out to the top and rests there before it goes in.
  await page.waitForFunction(restsAtTheTop, undefined, { polling: 'raf' })
  const top = await stage()
  await page.keyboard.press('ControlOrMeta+v')
  expect(await stage()).toEqual(top)
  expect([top.inside, top.moving, top.steps]).toEqual([false, false, before.steps])
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Billing*', 'Inside Ledger'])
  await viewAtRest(page)
  const arrived = await stage()
  expect(arrived).toEqual({ steps: before.steps, shapes: 2, inside: true, moving: false })
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(stage).toEqual({ ...arrived, steps: before.steps + 1, shapes: 3 })
})

/**
 * Shapes with a diagram each, called by these names and standing at these depths, every diagram in a tab; the
 * stage stays inside the last. Answers the name of the shape that opens each diagram, by the diagram's id.
 */
async function eachInATab(page: Page, shapes: ReadonlyArray<readonly [label: string, z: number]>): Promise<Record<string, string>> {
  const inside: Record<string, string> = {}
  for (const [label, z] of shapes) {
    if (await isInside(page)) await page.keyboard.press('Escape')
    await expect.poll(() => isInside(page)).toBe(false)
    await viewAtRest(page)
    const shape = await shapeWithDiagram(page, label, { x: -600, z })
    inside[await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].explodesTo as string, shape)] = label
    await page.evaluate((id) => window.__app.runCommand(id), IN_TAB)
    await expect.poll(() => isInside(page)).toBe(true)
  }
  return inside
}

test('of two clicks on such tabs the one made last has the stage: the second made while the stage rests at the top, the diagram of the first never comes onto it', async ({ page }) => {
  await openApp(page)
  const drawing = (await tabs(page))[0].replace(/\*$/, '')
  const inside = await eachInATab(page, [['Sorting', -400], ['Packing', -100], ['Intake', 200]])
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Sorting', 'Inside Packing', 'Inside Intake*'])
  await viewAtRest(page)
  // Kept inside the page: every diagram that comes onto the stage from now on, in its order; null is the top.
  const came = await page.evaluateHandle(() => {
    const seen: Array<string | null> = []
    let open = window.__app.useDoc.getState().doc.openDiagramId as string | undefined
    window.__app.useDoc.subscribe((now: { doc: { openDiagramId?: string } }) => {
      if (now.doc.openDiagramId === open) return
      open = now.doc.openDiagramId
      seen.push(open ?? null)
    })
    return seen
  })
  const place = page.locator(`${PLACE} [role="tab"]`)
  const second = await place.nth(1).boundingBox()
  await place.nth(0).click()
  // The pointer waits over the other tab, so that its click falls within the rest at the top.
  await page.mouse.move(second!.x + second!.width / 2, second!.y + second!.height / 2)
  await page.waitForFunction(restsAtTheTop, undefined, { polling: 'raf' })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Sorting', 'Inside Packing*', 'Inside Intake'])
  await viewAtRest(page)
  expect((await came.jsonValue()).map((diagram) => (diagram === null ? 'the top' : inside[diagram]))).toEqual(['the top', 'Packing'])
  expect(await tabs(page)).toEqual([drawing, 'Inside Sorting', 'Inside Packing*', 'Inside Intake'])
})

test('the cross of such a tab, clicked while the stage is on its way to that tab, takes the tab off, and the stage does not end inside its diagram', async ({ page }) => {
  await openApp(page)
  const drawing = (await tabs(page))[0].replace(/\*$/, '')
  await eachInATab(page, [['Sorting', -400], ['Intake', 200]])
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Sorting', 'Inside Intake*'])
  await viewAtRest(page)
  const sorting = page.locator(PLACE).nth(0)
  const cross = await sorting.locator('.doc-tabs__close').boundingBox()
  await sorting.locator('[role="tab"]').click()
  // The pointer waits over the cross of that tab, so that its click falls while the stage is on its way there.
  await page.mouse.move(cross!.x + cross!.width / 2, cross!.y + cross!.height / 2)
  await page.waitForFunction(restsAtTheTop, undefined, { polling: 'raf' })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => tabs(page)).toEqual([`${drawing}*`, 'Inside Intake'])
  await viewAtRest(page)
  expect([await isInside(page), await tabs(page)]).toEqual([false, [`${drawing}*`, 'Inside Intake']])
})

/** The drawing with two shapes that hold a diagram each, “Kitchen” and “Cellar”, both in sight, nothing selected and the stage at rest. */
async function kitchenAndCellar(page: Page): Promise<{ drawing: string; kitchen: string; cellar: string }> {
  await openApp(page)
  const drawing = (await tabs(page))[0].replace(/\*$/, '')
  const kitchen = await shapeWithDiagram(page, 'Kitchen', { x: -420, z: -260 })
  const cellar = await shapeWithDiagram(page, 'Cellar', { x: -420, z: 260 })
  await page.evaluate(() => {
    window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
    window.__app.runCommand('view.fit')
  })
  await viewAtRest(page)
  return { drawing, kitchen, cellar }
}

/** Where the chip in the corner of the shape with this name stands on the page. */
async function chipOf(page: Page, name: string): Promise<{ x: number; y: number }> {
  const chip = (await marksOfShapesThatOpen(page)).find((mark) => mark.on === name)
  expect(chip, `the shape ${name} wears the mark of a shape that opens`).toBeDefined()
  return chip!
}

/** Out of the diagram that is open, back to the top of the drawing, where the tab of a diagram inside stays unlit. */
async function backToTheTop(page: Page, strip: string[]): Promise<void> {
  await page.keyboard.press('Escape')
  await expect.poll(() => tabs(page)).toEqual(strip)
  await viewAtRest(page)
}

test('Ctrl or Cmd held and a click on the chip of a shape gives its diagram a tab and goes in; a plain click on the chip of another shape goes in and lays no tab', async ({ page }) => {
  const { drawing } = await kitchenAndCellar(page)
  const kitchen = await chipOf(page, 'Kitchen')
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.click(kitchen.x, kitchen.y)
  await page.keyboard.up('ControlOrMeta')
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Kitchen*'])
  await viewAtRest(page)
  expect(await isInside(page)).toBe(true)
  await backToTheTop(page, [`${drawing}*`, 'Inside Kitchen'])
  const cellar = await chipOf(page, 'Cellar')
  await page.mouse.click(cellar.x, cellar.y)
  await expect.poll(() => isInside(page)).toBe(true)
  await viewAtRest(page)
  expect(await tabs(page)).toEqual([`${drawing}*`, 'Inside Kitchen'])
})

test('the row under “More” of a shape’s right-click menu gives its diagram a tab, and so does a click with Ctrl or Cmd held on the row that opens the diagram', async ({ page }) => {
  const { drawing, kitchen, cellar } = await kitchenAndCellar(page)
  const rightClick = async (shape: string): Promise<void> => {
    const on = await shapeOnPage(page, shape)
    await page.mouse.click(on.x, on.y, { button: 'right' })
    await expect(shapeMenu(page)).toBeVisible()
  }
  await rightClick(kitchen)
  await (await openUnder(page, 'More')).getByRole('menuitem', { name: await titleOf(page, IN_TAB) }).click()
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Kitchen*'])
  await viewAtRest(page)
  await backToTheTop(page, [`${drawing}*`, 'Inside Kitchen'])
  await rightClick(cellar)
  // At the first level one row alone goes inside: the row of the tab stands one level down.
  await shapeMenu(page).getByRole('menuitem', { name: /^Open the diagram inside/ }).click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(() => tabs(page)).toEqual([drawing, 'Inside Kitchen', 'Inside Cellar*'])
  await viewAtRest(page)
  expect(await isInside(page)).toBe(true)
})
