import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE } from '../src/scene/overlay/shapeMenuWords.ts'
import { openApp, shapeOnPage } from './helpers.ts'
import { openUnder, openUnderByKeys, rowInHand, shapeMenu as menuOfShape } from './shape-menu.ts'

/**
 * "Put in…": a selected shape, or several, gets a sandbox, an agent runtime or another zone drawn round it:
 * a click on a shape and "Put in…" offers the kinds of zone that fit that shape, such as a sandbox or an
 * agent runtime. The first case at 1280 x 720 with real keys and a real
 * pointer: the drawing is read from the app, the menu and the message from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Shape {
  id: string
  label: string
  concept: string | null
  kind: string
  layerId: string
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

interface Drawing {
  shapes: Shape[]
  selected: string[]
  steps: number
  whole: string
}

const drawing = (page: Page): Promise<Drawing> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    const store = useDoc.getState() as { doc: { nodes: Record<string, any> }; past: unknown[] }
    const ui = useUI.getState() as { selection: { nodeIds: string[] } }
    const { nodes } = store.doc
    return {
      // To a thousandth of a unit: a box reckoned from a middle and a size carries the noise of the division.
      shapes: Object.values(nodes).map((node) => ({
        id: node.id,
        label: node.label,
        concept: node.concept ?? null,
        kind: node.kind,
        layerId: node.layerId,
        minX: Math.round((node.position.x - node.size.width / 2) * 1000) / 1000,
        maxX: Math.round((node.position.x + node.size.width / 2) * 1000) / 1000,
        minZ: Math.round((node.position.z - node.size.depth / 2) * 1000) / 1000,
        maxZ: Math.round((node.position.z + node.size.depth / 2) * 1000) / 1000,
      })),
      selected: ui.selection.nodeIds.map((id) => nodes[id].label),
      steps: store.past.length,
      whole: JSON.stringify(store.doc),
    }
  })

const labels = async (page: Page): Promise<string[]> => (await drawing(page)).shapes.map((shape) => shape.label)
const named = async (page: Page, label: string): Promise<Shape> => (await drawing(page)).shapes.find((shape) => shape.label === label) as Shape
const zones = async (page: Page): Promise<Shape[]> => (await drawing(page)).shapes.filter((shape) => shape.kind === 'zone')

/** True where the zone's box holds the shape's box whole. */
const holds = (zone: Shape, shape: Shape): boolean => zone.minX < shape.minX && zone.maxX > shape.maxX && zone.minZ < shape.minZ && zone.maxZ > shape.maxZ

/** A command's title as the app has it: a row of a menu is named by it, never by words typed here. */
const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((wanted) => window.__arch3d.allCommands().find((command: { id: string }) => command.id === wanted).title as string, id)
const menu = (page: Page) => page.getByRole('menu', { name: 'Put in a zone' })
/** The names of the menu's rows, in its order. */
const rowNames = (page: Page): Promise<string[]> => menu(page).locator('.k-menu__label').allTextContents()
const row = (page: Page, name: string) => menu(page).getByRole('menuitem').filter({ has: page.locator('.k-menu__label', { hasText: new RegExp(`^${name}$`) }) })
const barButton = (page: Page) => page.locator('.seltool [data-put-in-button]')
/** The app's message that says exactly this. */
const message = (page: Page, text: string) => page.locator('.chrome-toast').filter({ hasText: text })
/** The air between two edges, to a thousandth of a unit. */
const air = (from: number, to: number): number => Math.round((to - from) * 1000) / 1000
/** Where a shape's middle lies from north to south. */
const middleZ = (shape: Shape): number => (shape.minZ + shape.maxZ) / 2

/** AI factory's Build on a new, empty drawing. */
async function newDrawing(page: Page, mode: '2d' | '3d' = '2d'): Promise<void> {
  await openApp(page, `app=factory&view=build&mode=${mode}`)
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => labels(page)).toEqual([])
}

/** Puts a shape from the list of commands by keys alone and keeps the name it came with: it is in hand afterwards. */
async function put(page: Page, what: string): Promise<void> {
  const before = (await labels(page)).length
  await page.keyboard.press('/')
  await page.keyboard.type(what, { delay: 20 })
  await page.keyboard.press('Enter')
  // With one shape selected the list's own Return has landed the shape, joined; else it waits in the hand for a second Return.
  await page.waitForFunction((count) => Object.keys(window.__arch3d.useDoc.getState().doc.nodes).length === count + 1 || window.__arch3d.useUI.getState().tool === 'place', before)
  if ((await labels(page)).length === before) await page.keyboard.press('Enter')
  await expect.poll(async () => (await labels(page)).length).toBe(before + 1)
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().editing !== null)).toBe(true)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().editing !== null)).toBe(false)
}

/** Moves a shape through the app's store, as a test sets a distance to the unit. */
const moveTo = (page: Page, label: string, x: number, z: number) =>
  page.evaluate(
    ([name, toX, toZ]) => {
      const store = window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, any> }; updateNode: (id: string, patch: unknown) => void }
      const node = Object.values(store.doc.nodes).find((one) => one.label === name)
      store.updateNode(node.id, { position: { x: toX, z: toZ } })
    },
    [label, x, z] as const,
  )

/** Selects shapes by their names through the app's store, where a test's set-up is not what it tries. */
const inHand = (page: Page, names: string[]) =>
  page.evaluate((wanted) => {
    const { useDoc, useUI } = window.__arch3d
    const nodes = Object.values(useDoc.getState().doc.nodes as Record<string, any>)
    useUI.getState().select({ nodeIds: wanted.map((name) => nodes.find((node) => node.label === name).id) })
  }, names)

for (const mode of ['2d', '3d'] as const) {
  test(`P1, the first case, by the key (${mode}): the kinds that fit an agent; a pick draws the zone round it; one Undo`, async ({ page }) => {
    await newDrawing(page, mode)
    await put(page, 'ai agent')
    const before = await drawing(page)

    await page.keyboard.press('Alt+i')
    await expect(menu(page)).toBeVisible()
    await expect(menu(page).locator('.k-menu__heading')).toHaveText('Put “Agent” in…')
    expect(await rowNames(page)).toEqual(['Sandbox', 'Agent runtime', 'Stage', 'Boundary', 'More kinds of zone'])
    await expect(row(page, 'Sandbox')).toContainText('An isolated workspace where an agent runs code')

    await row(page, 'Agent runtime').click()
    await expect.poll(() => labels(page)).toEqual(['Agent', 'Agent runtime'])
    const made = await drawing(page)
    const [agent, zone] = made.shapes
    expect([zone.kind, zone.concept, zone.layerId]).toEqual(['zone', 'agent-runtime', agent.layerId])
    // The agent's own sides and 40 of air west and east; its name's room and 40 north and south.
    expect([air(zone.minX, agent.minX), air(agent.maxX, zone.maxX)]).toEqual([40, 40])
    expect(air(zone.minZ, agent.minZ)).toBeGreaterThan(40)
    expect(air(zone.minZ, agent.minZ)).toBe(air(agent.maxZ, zone.maxZ))
    expect(made.selected).toEqual(['Agent'])
    expect(made.steps).toBe(before.steps + 1)
    await expect(message(page, 'Put “Agent” in a new “Agent runtime”. It stays on this drawing.')).toBeVisible()

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await drawing(page)).whole).toBe(before.whole)
    expect((await drawing(page)).selected).toEqual(['Agent'])
    await page.keyboard.press('Shift+ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual(['Agent', 'Agent runtime'])
  })
}

test('P1 by "More actions" on the bar over one shape: its first row opens the same menu', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')

  await page.locator('.seltool').getByRole('button', { name: /^More actions/ }).click()
  const first = page.getByRole('menu').getByRole('menuitem').first()
  await expect(first).toContainText('Put in…')
  await first.click()
  await expect(menu(page)).toBeVisible()
  await row(page, 'Sandbox').click()
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Sandbox'])
})

test('P1 by a right click on the shape: under “More” the row under the one of what goes with it opens the same menu, by the pointer and then by Shift+F10 and keys alone', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  const shapeMenu = menuOfShape(page)
  const putIn = await titleOf(page, 'shape.putIn')

  const at = await shapeOnPage(page, (await named(page, 'Agent')).id)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await expect(shapeMenu).toBeVisible()
  const more = await openUnder(page, MORE)
  const names = await more.locator('.k-menu__label').allTextContents()
  expect(names[names.indexOf(await titleOf(page, 'suggest.open')) + 1]).toBe(putIn)
  await more.locator('.k-menu__item').filter({ has: page.locator('.k-menu__label', { hasText: putIn }) }).click()
  await expect(menu(page)).toBeVisible()
  await row(page, 'Sandbox').click()
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Sandbox'])

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => labels(page)).toEqual(['Agent'])
  await page.keyboard.press('Shift+F10')
  await expect(shapeMenu).toBeVisible()
  const byKeys = await openUnderByKeys(page, MORE)
  await page.keyboard.type('put')
  await expect(rowInHand(byKeys)).toContainText(putIn)
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Sandbox'])
})

test('P2, by keys alone: the first row is lit, Down and Enter take the second; Escape changes nothing', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  const before = await drawing(page)

  await page.keyboard.press('Alt+i')
  await expect(row(page, 'Sandbox')).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  expect((await drawing(page)).whole).toBe(before.whole)

  await page.keyboard.press('Alt+i')
  await expect(row(page, 'Sandbox')).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Agent runtime'])
})

test('P3 and P5: the bar’s button over several shapes draws ONE Stage round them all; a zone the shape stands in is greyed and makes room', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.press('Alt+i')
  await row(page, 'Agent runtime').click()
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Agent runtime'])

  // P5: the very kind it stands in is greyed and names the zone; the Sandbox is drawn round the agent and the runtime grows round it.
  await page.keyboard.press('Alt+i')
  await expect(row(page, 'Agent runtime')).toHaveAttribute('aria-disabled', 'true')
  await expect(row(page, 'Agent runtime')).toContainText('It stands in “Agent runtime” already')
  await row(page, 'Sandbox').click()
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Agent runtime', 'Sandbox'])
  const runtime = await named(page, 'Agent runtime')
  const sandbox = await named(page, 'Sandbox')
  expect([air(runtime.minX, sandbox.minX), air(sandbox.maxX, runtime.maxX), air(sandbox.maxZ, runtime.maxZ)]).toEqual([20, 20, 20])
  // Above, the runtime keeps the room of its own title: more than the 20 of the other sides.
  expect(air(runtime.minZ, sandbox.minZ)).toBeGreaterThan(30)
  await expect(message(page, 'Put “Agent” in a new “Sandbox”. It stays on this drawing. “Agent runtime” grew to hold it.')).toBeVisible()

  // P3: a tool and a database stand outside the two zones; the three shapes in hand get one Stage.
  await put(page, 'mcp server')
  await put(page, 'database')
  await moveTo(page, 'MCP server', runtime.maxX + 200, middleZ(runtime))
  await moveTo(page, 'Database', runtime.maxX + 200, runtime.maxZ + 140)
  await inHand(page, ['Agent', 'MCP server', 'Database'])
  const before = await drawing(page)
  await barButton(page).click()
  await expect(menu(page).locator('.k-menu__heading')).toHaveText('Put 3 shapes in…')
  await row(page, 'Stage').click()
  await expect.poll(async () => (await zones(page)).length).toBe(3)
  const after = await drawing(page)
  const stage = after.shapes.find((shape) => shape.label === 'Stage') as Shape
  expect(after.shapes.filter((shape) => shape.id !== stage.id).map((shape) => holds(stage, shape))).toEqual([true, true, true, true, true])
  // No wall of the Stage lies on the runtime's: 20 of room and 40 of air.
  const grown = after.shapes.find((shape) => shape.label === 'Agent runtime') as Shape
  expect(air(stage.minX, grown.minX)).toBe(60)
  expect(after.steps).toBe(before.steps + 1)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await drawing(page)).whole).toBe(before.whole)
})

test('P6, the zone that is here: a tool beside the Sandbox is offered that Sandbox first, and it grows to take the tool', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.press('Alt+i')
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Agent', 'Sandbox'])
  const was = await named(page, 'Sandbox')
  await put(page, 'mcp server')
  await moveTo(page, 'MCP server', was.maxX + 150, middleZ(was))
  const before = await drawing(page)
  expect(before.selected).toEqual(['MCP server'])

  await page.keyboard.press('Alt+i')
  await expect(menu(page).getByRole('menuitem').first()).toContainText('“Sandbox”, here beside it')
  await expect(menu(page).getByRole('menuitem').first()).toContainText('The zone grows to take it')
  await page.keyboard.press('Enter')
  await expect(message(page, 'Put “MCP server” in “Sandbox”: the zone grew to take it.')).toBeVisible()

  const after = await drawing(page)
  const sandbox = after.shapes.find((shape) => shape.label === 'Sandbox') as Shape
  const tool = after.shapes.find((shape) => shape.label === 'MCP server') as Shape
  expect((await zones(page)).length).toBe(1)
  expect(air(tool.maxX, sandbox.maxX)).toBeGreaterThanOrEqual(40)
  expect([sandbox.minX, sandbox.minZ, sandbox.maxZ]).toEqual([was.minX, was.minZ, was.maxZ])
  // No shape moved: the zone came to the shape.
  expect(after.shapes.filter((shape) => shape.kind !== 'zone')).toEqual(before.shapes.filter((shape) => shape.kind !== 'zone'))
  expect(after.steps).toBe(before.steps + 1)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await drawing(page)).whole).toBe(before.whole)
})

test('P8, shapes of two layers: the bar’s button rests and says why, and a press opens nothing', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await put(page, 'database')
  await page.evaluate(() => {
    const store = window.__arch3d.useDoc.getState() as { doc: { layers: Array<{ id: string }>; nodes: Record<string, any> }; addLayer: (at: unknown) => string; apply: (recipe: (draft: { nodes: Record<string, any> }) => void) => void }
    const above = store.addLayer({ relativeTo: store.doc.layers[0].id, where: 'above' })
    const database = Object.values(store.doc.nodes).find((node) => node.label === 'Database')
    store.apply((draft) => {
      draft.nodes[database.id].layerId = above
    })
  })
  await inHand(page, ['Agent', 'Database'])
  const before = await drawing(page)

  await expect(barButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(barButton(page)).toHaveAttribute('aria-label', 'Put in… These shapes stand on 2 layers: select shapes of one layer.')
  // The pointer goes to the button once the bar stands still, and presses: the harness's own click waits for a button that says it rests.
  await barButton(page).hover()
  await page.mouse.down()
  await page.mouse.up()
  await expect(message(page, 'These shapes stand on 2 layers: select shapes of one layer')).toBeVisible()
  await expect(menu(page)).toHaveCount(0)
  expect((await drawing(page)).whole).toBe(before.whole)
})

test('P9, Basic: no such command, no button on the bar, no row in Insert, and the key opens nothing', async ({ page }) => {
  await openApp(page, 'app=basic&sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+a')
  await expect.poll(async () => (await drawing(page)).selected.length).toBeGreaterThan(1)

  expect(await page.evaluate(() => window.__arch3d.allCommands().some((command: { id: string }) => command.id === 'shape.putIn'))).toBe(false)
  await expect(barButton(page)).toHaveCount(0)
  await page.keyboard.press('Alt+i')
  await expect(menu(page)).toHaveCount(0)
  await page.getByRole('menubar').getByText('Insert', { exact: true }).click()
  await expect(page.getByRole('menu').getByRole('menuitem').first()).toBeVisible()
  await expect(page.getByRole('menu').getByRole('menuitem', { name: /^Put in/ })).toHaveCount(0)
})

/** The steps the bar over the selection has taken (src/ui/inspector/barSteps.ts), and the names of the buttons it shows. */
const barNow = (page: Page): Promise<{ steps: string[]; buttons: string[] }> =>
  page.locator('.seltool').evaluate((bar: HTMLElement) => ({
    steps: ['plain', 'trimmed', 'compact'].filter((step) => bar.dataset[step] === 'true'),
    buttons: [...bar.querySelectorAll('button')].filter((button) => button.getBoundingClientRect().width > 0).map((button) => button.getAttribute('aria-label') ?? button.textContent ?? ''),
  }))

/** The window made so wide, and the bar placed for it: it is placed anew on every frame. */
async function windowWide(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 720 })
  await page.evaluate(() => new Promise((placed) => requestAnimationFrame(() => requestAnimationFrame(placed))))
}

test('the bar over ONE shape gives the button up before anything else where the stage has no room for it, and has it back with the room', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await expect(page.locator('.seltool')).toHaveAttribute('data-placed', 'true')
  const whole = await barNow(page)
  expect(whole.steps).toEqual([])
  expect(whole.buttons).toContain('Put in…')

  // The window narrows by less than the button is wide, until the bar takes a step: its first.
  let width = 1280
  while ((await barNow(page)).steps.length === 0 && width > 900) await windowWide(page, (width -= 20))
  const narrow = await barNow(page)
  expect(narrow.steps).toEqual(['plain'])
  // Everything the bar had but the button: no quick fill, no "Edit label" went for it.
  expect(narrow.buttons).toEqual(whole.buttons.filter((name) => name !== 'Put in…'))
  await expect(barButton(page)).toBeHidden()

  // The door there: the first row of "More actions".
  await page.locator('.seltool').getByRole('button', { name: /^More actions/ }).click()
  const first = page.getByRole('menu').getByRole('menuitem').first()
  await expect(first).toContainText('Put in…')
  await first.click()
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)

  await windowWide(page, 1280)
  await expect.poll(() => barNow(page)).toEqual(whole)
  await expect(barButton(page)).toBeVisible()
})
