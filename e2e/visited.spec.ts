import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodePosition, openApp, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'

/**
 * A person pages back and forward between the places they visited, as in a browser's history, by two arrows
 * on the toolbar. In a new session both arrows are off until a second item has been highlighted; going
 * back to the first item then turns the forward arrow on.
 *
 * Two arrows directly after the tabs of AI factory's views go back and forward between the shapes and
 * connectors a person had highlighted, across the diagrams inside shapes and across drawings; Ctrl+[ and Ctrl+]
 * do the same, and so do the mouse's own back and forward buttons. In Basic the pair stands in a bar at the
 * stage's top left corner. Here a person does it with a real pointer and real keys on the example "AI software
 * factory", in the flat view, in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory&mode=2d'
const ARROWS = '.visited-arrows button'

interface Shape {
  id: string
  label: string
}

/** The shape of the open diagram that goes by a name. */
const shapeNamed = (page: Page, name: string) =>
  page.evaluate((name) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Shape[]).find((node) => node.label.replace(/\s+/g, ' ') === name)!.id, name)

/** A real click in the middle of a shape of the open diagram. */
async function click(page: Page, name: string): Promise<void> {
  const at = await shapeOnPage(page, await shapeNamed(page, name))
  await page.mouse.click(at.x, at.y)
}

/** What the page shows: the names of what is highlighted, and the shapes the open diagram was entered through. */
const stage = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    const { doc } = useDoc.getState()
    const { nodeIds } = useUI.getState().selection as { nodeIds: string[] }
    const names = nodeIds.map((id) => (doc.nodes[id] as Shape).label.replace(/\s+/g, ' '))
    const through = ((doc.trail ?? []) as Array<{ nodes: Record<string, Shape>; viaNodeId: string }>).map((frame) => frame.nodes[frame.viaNodeId].label)
    return { highlighted: names, through }
  })

/** The two arrows as a person meets them: what each says, and whether it is greyed. */
const arrows = (page: Page) =>
  page.locator(ARROWS).evaluateAll((buttons) => buttons.map((button) => ({ says: button.getAttribute('aria-label'), greyed: button.getAttribute('aria-disabled') === 'true' })))

/**
 * Waits until the page shows a place: the stage travels between diagrams, and between drawings, on its own
 * clock, and that clock runs slow on a machine that is busy with other browsers.
 */
async function shows(page: Page, highlighted: string[], through: string[] = []): Promise<void> {
  const message = `${highlighted.join(', ')} highlighted${through.length > 0 ? ` inside ${through.join(', ')}` : ''}`
  await expect.poll(() => stage(page), { message, timeout: 15_000 }).toEqual({ highlighted, through })
}

/**
 * Waits until the stage stands still, as a person's eye does before the next click: two looks at it, a moment
 * apart, show the same picture. A diagram that has just opened bursts open while the camera finds its place, and
 * an item highlighted and replaced before that is over was never looked at: it is no place visited.
 */
async function rests(page: Page): Promise<void> {
  const look = () => page.getByTestId('stage').screenshot()
  let before = await look()
  const stillNow = async (): Promise<boolean> => {
    await page.waitForTimeout(150)
    const now = await look()
    const still = now.equals(before)
    before = now
    return still
  }
  await expect.poll(stillNow, { message: 'the stage stands still', timeout: 15_000 }).toBe(true)
}

/** A real press in the middle of an arrow, lit or greyed: a greyed one is there to be pressed, and says why. */
async function pressArrow(page: Page, which: 0 | 1): Promise<void> {
  const box = (await page.locator(ARROWS).nth(which).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

const goBack = (page: Page) => pressArrow(page, 0)
const goForward = (page: Page) => pressArrow(page, 1)

/** What going somewhere must never touch: the steps of Undo and the mark of work that is not kept. */
const written = (page: Page) => page.evaluate(() => ({ undoSteps: window.__arch3d.useDoc.getState().past.length as number, changed: window.__arch3d.useDoc.getState().dirty as boolean }))

test("a new session: both arrows greyed on a page loaded anew, the second item lights Go back, going back lights Go forward", async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const both = page.locator(ARROWS)
  await expect(both).toHaveCount(2)
  await expect(page.getByRole('group', { name: 'Places you visited' })).toBeVisible()
  expect(await arrows(page)).toEqual([
    { says: 'Go back. Nowhere to go back to yet', greyed: true },
    { says: 'Go forward. Nothing to go forward to until you go back', greyed: true },
  ])
  // Greyed is SEEN: the kit greys a disabled button alone, and these are greyed for a person only.
  const opacity = () => both.evaluateAll((buttons) => buttons.map((button) => Number(getComputedStyle(button).opacity)))
  expect(await opacity()).toEqual([0.45, 0.45])

  await click(page, 'Webhook')
  await shows(page, ['Webhook'])
  await expect.poll(() => arrows(page)).toEqual([
    { says: 'Go back. This is the first place you visited', greyed: true },
    { says: 'Go forward. Nothing to go forward to until you go back', greyed: true },
  ])

  await click(page, 'Staging')
  await expect.poll(() => arrows(page)).toEqual([
    { says: 'Go back to “Webhook”', greyed: false },
    { says: 'Go forward. Nothing to go forward to until you go back', greyed: true },
  ])
  expect(await opacity()).toEqual([1, 0.45])

  await goBack(page)
  await shows(page, ['Webhook'])
  expect(await arrows(page)).toEqual([
    { says: 'Go back. This is the first place you visited', greyed: true },
    { says: 'Go forward to “Staging”', greyed: false },
  ])

  await goForward(page)
  await shows(page, ['Staging'])

  // A press on a greyed arrow says why, once, and goes nowhere.
  await goForward(page)
  await expect(page.getByText('Nothing to go forward to until you go back.')).toHaveCount(1)
  await shows(page, ['Staging'])

  // Beyond the letter: off the place, "Go back" goes to the item highlighted last.
  await page.keyboard.press('Escape')
  await shows(page, [])
  await expect.poll(async () => (await arrows(page))[0]).toEqual({ says: 'Go back to “Staging”', greyed: false })
  await goBack(page)
  await shows(page, ['Staging'])
  expect(await written(page)).toEqual({ undoSteps: 0, changed: false })
  expect(errors).toEqual([])
})

test('the pair stands still: the same box in the five views and across two scenarios, directly after the tabs', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const boxes = () => page.locator(ARROWS).evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().toJSON()))
  const first = await boxes()
  const tabs = await page.locator('.factory-strip [role="tablist"]').boundingBox()
  const word = await page.locator('.factory-picker').boundingBox()
  // 28 px each, 2 px apart; the strip's gap of 12 px before the pair and after it.
  expect(first.map((box) => [box.width, box.height])).toEqual([
    [28, 28],
    [28, 28],
  ])
  expect(first[0].left - (tabs!.x + tabs!.width)).toBe(12)
  expect(first[1].left - first[0].right).toBe(2)
  expect(word!.x - first[1].right).toBe(12)

  for (const [view, key] of [
    ['story', 'Shift+2'],
    ['simulate', 'Shift+3'],
    ['observe', 'Shift+4'],
    ['bottleneck', 'Alt+Shift+5'],
    ['build', 'Shift+1'],
  ]) {
    await page.keyboard.press(key)
    await page.waitForFunction((view) => window.__arch3d.useUI.getState().factoryView === view, view)
    expect(await boxes(), `in ${view}`).toEqual(first)
  }
  const scenario = () => page.evaluate(() => window.__arch3d.useUI.getState().scenarioId as string | null)
  const before = await scenario()
  await page.keyboard.press("Shift+'")
  await expect.poll(scenario).not.toBe(before)
  expect(await boxes(), 'with the next scenario in hand').toEqual(first)
  expect(errors).toEqual([])
})

test('ten places across two diagrams: back to the first and forward to the last, by the arrows, and by quick keys with one travel', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const outside = ['Webhook', 'Staging', 'Product', 'Orchestrator', 'Always-on agent']
  const inside = ['Guardrail', 'Evaluator', 'Trigger', 'Handoff', 'Artifact']
  for (const name of outside) {
    await click(page, name)
    await shows(page, [name])
  }
  await page.keyboard.press('ControlOrMeta+Enter')
  await shows(page, [], ['Always-on agent'])
  // The diagram that has just arrived is looked at before it is clicked in, and so is each item before the next.
  for (const name of inside) {
    await rests(page)
    await click(page, name)
    await shows(page, [name], ['Always-on agent'])
  }
  const places = [...outside.map((name) => ({ name, through: [] as string[] })), ...inside.map((name) => ({ name, through: ['Always-on agent'] }))]

  for (const place of places.slice(0, -1).reverse()) {
    await goBack(page)
    await shows(page, [place.name], place.through)
  }
  expect(await arrows(page)).toEqual([
    { says: 'Go back. This is the first place you visited', greyed: true },
    { says: 'Go forward to “Staging”', greyed: false },
  ])
  for (const place of places.slice(1)) {
    await goForward(page)
    await shows(page, [place.name], place.through)
  }
  // The way in is the way the person took: a way out would come out at that shape.
  expect((await stage(page)).through).toEqual(['Always-on agent'])
  expect((await arrows(page))[1]).toEqual({ says: 'Go forward. Nothing to go forward to until you go back', greyed: true })

  // The keys, as fast as fingers go: nine presses are nine places, with ONE travel out and one in.
  await page.evaluate(() => {
    const seen = window as unknown as { travels: number }
    seen.travels = 0
    window.__arch3d.useUI.subscribe((state: { diagramTransition: unknown }, prev: { diagramTransition: unknown }) => {
      if (state.diagramTransition !== null && prev.diagramTransition === null) seen.travels++
    })
  })
  const travels = () => page.evaluate(() => (window as unknown as { travels: number }).travels)
  for (let press = 0; press < 9; press++) await page.keyboard.press('ControlOrMeta+BracketLeft')
  await shows(page, ['Webhook'])
  expect(await travels()).toBe(1)
  for (let press = 0; press < 9; press++) await page.keyboard.press('ControlOrMeta+BracketRight')
  await shows(page, ['Artifact'], ['Always-on agent'])
  expect(await travels()).toBe(2)

  expect(await written(page)).toEqual({ undoSteps: 0, changed: false })
  expect(errors).toEqual([])
})

test('the keys stay in the app: pressed while a name is typed they move nothing, and the list of commands finds “Go back”', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await click(page, 'Webhook')
  await shows(page, ['Webhook'])
  await click(page, 'Staging')
  await shows(page, ['Staging'])
  const address = page.url()

  await page.keyboard.press('F2')
  await page.waitForFunction(() => window.__arch3d.useUI.getState().editing !== null)
  await page.keyboard.press('ControlOrMeta+BracketLeft')
  expect(page.url()).toBe(address)
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().editing !== null), 'the name is still being typed').toBe(true)
  await page.keyboard.press('Escape')
  await shows(page, ['Staging'])

  const title = await page.evaluate(() => (window.__arch3d.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'visited.back')!.title)
  await page.keyboard.press('/')
  await page.keyboard.type('back')
  await expect(page.getByRole('option').first()).toContainText(title)
  await page.keyboard.press('Enter')
  await shows(page, ['Webhook'])
  expect(errors).toEqual([])
})

/** The drawing on the stage, by its name, and whether it holds work that is in no file. */
const drawing = (page: Page) => page.evaluate(() => ({ name: window.__arch3d.useDoc.getState().doc.name as string, unkept: window.__arch3d.useDoc.getState().dirty as boolean }))

/** What the app has said, oldest first. */
const messages = (page: Page) => page.evaluate(() => (window.__arch3d.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))

/** The boxes of the two arrows, to the pixel. */
/** Where the pair stands in the strip of views: with a second diagram open the strip of open diagrams stands above it, and that strip's row is no move of the pair. */
const pairBoxes = (page: Page) =>
  page.locator(ARROWS).evaluateAll((buttons) => {
    const strip = document.querySelector('.app__strip')!.getBoundingClientRect()
    return buttons.map((button) => {
      const box = button.getBoundingClientRect()
      return { x: box.x - strip.x, y: box.y - strip.y, width: box.width, height: box.height }
    })
  })

/** File, Browse examples, and a click on an example, by the pointer; then the flat view, which this file clicks in. */
async function openExample(page: Page, name: string): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Browse examples/ }).click()
  await page.getByRole('dialog').getByText(name).first().click()
  await expect.poll(async () => (await drawing(page)).name).toBe(name)
  await page.keyboard.press('2')
  await page.waitForFunction(() => window.__arch3d.useUI.getState().viewMode === '2d')
  await viewAtRest(page)
}

/** A click on a shape of a drawing that has just come onto the stage: pressed until it lands. */
async function clickOnceThere(page: Page, name: string, through: string[] = []): Promise<void> {
  await expect(async () => {
    await click(page, name)
    expect(await stage(page)).toEqual({ highlighted: [name], through })
  }).toPass()
}

test('another drawing: “Go back” opens the drawing that was left as File, Recent diagrams does, goes in and lights the place; the one left for it keeps its unkept work in its tab', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const pair = await pairBoxes(page)
  await click(page, 'Always-on agent')
  await shows(page, ['Always-on agent'])
  await page.keyboard.press('ControlOrMeta+Enter')
  await shows(page, [], ['Always-on agent'])
  await clickOnceThere(page, 'Guardrail', ['Always-on agent'])

  await openExample(page, 'Agent platform 2027')
  // Nothing is highlighted in the drawing that came: "Go back" goes to the item highlighted last, in the drawing that was left.
  await expect.poll(async () => (await arrows(page))[0]).toEqual({ says: 'Go back to “Guardrail” in “AI software factory”', greyed: false })
  await clickOnceThere(page, 'Budget')
  expect((await arrows(page))[0]).toEqual({ says: 'Go back to “Guardrail” in “AI software factory”', greyed: false })
  // Work that is in no file: the shape is nudged.
  const budget = await shapeNamed(page, 'Budget')
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await drawing(page)).unkept).toBe(true)
  const nudged = await nodePosition(page, budget)
  expect(await pairBoxes(page), 'the pair in the second drawing').toEqual(pair)

  const said = await messages(page)
  await goBack(page)
  await shows(page, ['Guardrail'], ['Always-on agent'])
  expect((await drawing(page)).name).toBe('AI software factory')
  // One message, the app's own, as after File, Recent diagrams.
  const since = (await messages(page)).filter((message) => !said.includes(message))
  expect(since).toHaveLength(1)
  expect(since[0]).toContain('Reopened "AI software factory"')
  expect(await pairBoxes(page), 'the pair after going back into the first drawing').toEqual(pair)
  expect((await arrows(page))[1]).toEqual({ says: 'Go forward to “Budget” in “Agent platform 2027”', greyed: false })

  // The drawing that was left is in File, Recent diagrams, with its unkept work.
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  await expect(page.getByRole('menu').last().getByRole('menuitem').filter({ hasText: 'Agent platform 2027' })).toContainText('not saved')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await goForward(page)
  await shows(page, ['Budget'])
  expect(await drawing(page)).toEqual({ name: 'Agent platform 2027', unkept: true })
  expect(await nodePosition(page, budget), 'the nudge came back with the drawing').toEqual(nudged)
  expect(await pairBoxes(page), 'the pair after going forward into the second drawing').toEqual(pair)
  expect(errors).toEqual([])
})

/** A side button of the mouse pressed and let go over the stage, as the browser's own input. */
async function sideButton(page: Page, button: 'back' | 'forward'): Promise<void> {
  const at = await stageCentre(page)
  const door = await page.context().newCDPSession(page)
  const press = { x: at.x, y: at.y, button, clickCount: 1 }
  await door.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', buttons: 0 })
  await door.send('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: button === 'back' ? 8 : 16, ...press })
  await door.send('Input.dispatchMouseEvent', { type: 'mouseReleased', buttons: 0, ...press })
  await door.detach()
}

for (const app of ['factory', 'basic'] as const) {
  test(`the mouse’s back and forward buttons run the pair and never leave the app (${app})`, async ({ page }) => {
    // A page before the app, for the browser's own Back to go to.
    await page.goto('about:blank')
    const errors = await openApp(page, `${SAMPLE}&app=${app}`)
    const address = page.url()
    await click(page, 'Webhook')
    await shows(page, ['Webhook'])
    await click(page, 'Staging')
    await shows(page, ['Staging'])

    await sideButton(page, 'back')
    await shows(page, ['Webhook'])
    await sideButton(page, 'forward')
    await shows(page, ['Staging'])
    // With nowhere to go the button is the app's all the same: it says why, and the page stays.
    await sideButton(page, 'forward')
    await expect(page.getByText('Nothing to go forward to until you go back.')).toHaveCount(1)
    await shows(page, ['Staging'])
    expect(page.url()).toBe(address)
    expect(errors).toEqual([])
  })
}

test('Basic: the pair stands in a bar at the top left corner of the stage, the breadcrumb directly after it, and AI factory draws no such bar', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&app=basic`)
  const corner = page.getByRole('toolbar', { name: 'Places you visited' })
  await expect(corner).toBeVisible()
  await expect(page.locator(ARROWS)).toHaveCount(2)
  const stageBox = (await page.getByTestId('stage').boundingBox())!
  const bar = (await corner.boundingBox())!
  expect([bar.x - stageBox.x, bar.y - stageBox.y]).toEqual([12, 12])
  expect(await arrows(page)).toEqual([
    { says: 'Go back. Nowhere to go back to yet', greyed: true },
    { says: 'Go forward. Nothing to go forward to until you go back', greyed: true },
  ])

  await click(page, 'Webhook')
  await shows(page, ['Webhook'])
  await click(page, 'Always-on agent')
  await shows(page, ['Always-on agent'])
  await expect.poll(async () => (await arrows(page))[0]).toEqual({ says: 'Go back to “Webhook”', greyed: false })
  await page.keyboard.press('ControlOrMeta+Enter')
  await shows(page, [], ['Always-on agent'])

  // Inside a diagram the breadcrumb stands directly after the pair, and its way out points up: it means "above".
  const crumbs = page.getByTestId('diagram-breadcrumb')
  await expect(crumbs).toBeVisible()
  await expect.poll(async () => (await crumbs.boundingBox())!.x - (bar.x + bar.width)).toBe(8)
  expect((await corner.boundingBox())!).toEqual(bar)
  await expect(crumbs.locator('.chrome-crumbs__back svg')).toHaveClass(/lucide-arrow-up/)

  await pressArrow(page, 0)
  await shows(page, ['Always-on agent'])
  await pressArrow(page, 0)
  await shows(page, ['Webhook'])
  expect((await corner.boundingBox())!).toEqual(bar)

  // AI factory's pair stands in the strip of views: the corner's bar is not drawn there, and the breadcrumb is where main has it.
  await openApp(page, SAMPLE)
  await expect(corner).toHaveCount(0)
  await expect(page.locator(ARROWS)).toHaveCount(2)
  await click(page, 'Always-on agent')
  await shows(page, ['Always-on agent'])
  await page.keyboard.press('ControlOrMeta+Enter')
  await shows(page, [], ['Always-on agent'])
  const factoryStage = (await page.getByTestId('stage').boundingBox())!
  await expect.poll(async () => (await crumbs.boundingBox())!.x - factoryStage.x).toBe(12)
  expect(errors).toEqual([])
})
