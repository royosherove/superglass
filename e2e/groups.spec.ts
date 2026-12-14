import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, handle, nodePosition, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/*
 * Groups. Shapes of one layer that carry the same word in the file are one group: a press on one of them selects
 * them all, so a drag moves them all, and a click again selects that one shape. By a real pointer, in a drawing
 * that is opened from a file as a person opens one, in both views and in both interfaces.
 */

const GROUP = ['one', 'two', 'three']
const LOOSE = 'loose'
const ALL = [...GROUP, LOOSE]

interface Place {
  x: number
  z: number
}
type Point = { x: number; y: number }

const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
const places = (page: Page): Promise<Place[]> => Promise.all(ALL.map(async (id) => ({ ...(await nodePosition(page, id)) })))
/** How far each of the four shapes stands from where it stood, in the drawing's own units. */
const movedSince = async (page: Page, before: Place[]) => (await places(page)).map((now, i) => ({ x: Math.round((now.x - before[i].x) * 1000), z: Math.round((now.z - before[i].z) * 1000) }))
const STILL = { x: 0, z: 0 }

interface Footprint extends Place {
  width: number
  depth: number
}
/** The place and the footprint of each of the four shapes, in the drawing's own units. */
const footprints = (page: Page): Promise<Footprint[]> =>
  page.evaluate((ids) => {
    const { nodes } = window.__app.useDoc.getState().doc as unknown as { nodes: Record<string, { position: Place; size: { width: number; depth: number } }> }
    return ids.map((id) => ({ x: nodes[id].position.x, z: nodes[id].position.z, width: nodes[id].size.width, depth: nodes[id].size.depth }))
  }, ALL)
/** The upright box round the three shapes of the group (none of them is turned). */
const boxOf = (shapes: Footprint[]) => {
  const group = shapes.slice(0, GROUP.length)
  return {
    minX: Math.min(...group.map((s) => s.x - s.width / 2)),
    maxX: Math.max(...group.map((s) => s.x + s.width / 2)),
    minZ: Math.min(...group.map((s) => s.z - s.depth / 2)),
    maxZ: Math.max(...group.map((s) => s.z + s.depth / 2)),
  }
}

/**
 * The drawing as a file: the page's own drawing with its shapes replaced by four boxes in a row on one layer, far
 * enough apart that a press lands on one of them. The first three carry the word of one group; the fourth is loose,
 * and as wide as the others unless `looseWidth` says how wide.
 */
async function fileWithAGroup(page: Page, looseWidth?: number) {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, object> })
  const [box] = Object.values(own.nodes)
  const shape = (id: string, x: number, word?: string, more: object = {}) => [id, { ...box, id, label: id, position: { x, z: 0 }, ...(word ? { groupId: word } : {}), ...more }]
  const wide = looseWidth ? { size: { ...(box as { size: object }).size, width: looseWidth } } : {}
  const nodes = Object.fromEntries([shape('one', 0, 'u_k3x9q2ab'), shape('two', 300, 'u_k3x9q2ab'), shape('three', 600, 'u_k3x9q2ab'), shape(LOOSE, 1000, undefined, wide)])
  const { format, version, settings, layers, groundLayerId } = own
  const drawing = { format, version, id: 'd_groups', name: 'Groups', settings, layers, groundLayerId, nodes, edges: {}, views: [] }
  return { name: 'Groups.superglass.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(drawing)) }
}

/** The key of "Open diagram", answered with the file: the dialog is listened for before the key is pressed. */
async function openByKey(page: Page, file: Awaited<ReturnType<typeof fileWithAGroup>>): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles(file)
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual(ALL)
}

/** From now on every message that the app says is kept on the page, for `saidSince`. */
const listenForMessages = (page: Page) =>
  page.evaluate(() => {
    const said: string[] = []
    ;(window as unknown as { saidSince: string[] }).saidSince = said
    const store = window.__app.useUI as unknown as { subscribe: (heard: (now: { toasts: Array<{ message: string }> }, was: { toasts: unknown[] }) => void) => void }
    store.subscribe((now, was) => {
      for (const toast of now.toasts) if (!was.toasts.includes(toast)) said.push(toast.message)
    })
  })
const saidSince = (page: Page) => page.evaluate(() => (window as unknown as { saidSince: string[] }).saidSince)

/** Where a shape is on the page once the view rests. */
async function at(page: Page, id: string): Promise<Point> {
  await viewAtRest(page)
  return shapeOnPage(page, id)
}

const between = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** A click on the empty ground between the group and the loose shape: nothing is selected after it. */
async function clickEmptyGround(page: Page): Promise<void> {
  const empty = between(await at(page, 'three'), await at(page, LOOSE))
  await page.mouse.click(empty.x, empty.y)
  await expect.poll(() => selected(page)).toEqual([])
}

for (const view of ['2d', '3d'] as const) {
  for (const [name, shell] of [
    ['classic', ''],
    ['simple', '&shell=lean'],
  ] as const) {
    test(`${view} view, ${name} interface: in a drawing whose file has a group a press on one of its shapes selects them all and a drag moves them all by the same amount; a click again selects that one shape and a drag moves it alone`, async ({ page }) => {
      // Many steps by a real pointer, each after the view rests: three times the time of a short case.
      test.slow()
      const errors = await openApp(page, `sample=tiny&mode=${view}${shell}`)
      await openByKey(page, await fileWithAGroup(page))
      expect(await ui<string>(page, 'viewMode')).toBe(view)
      await at(page, 'one')
      await listenForMessages(page)

      // A press on one of the three: the three are selected, the pressed one last, and the fourth is not.
      // (The first of the row is pressed: in the 3D view the handle of several selected shapes stands at their middle, on the second.)
      const one = await at(page, 'one')
      await page.mouse.click(one.x, one.y)
      await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one'])

      // A drag: the three move by the same amount and the fourth by none, and one Undo puts all three back.
      const before = await places(page)
      await drag(page, one, { x: one.x + 90, y: one.y + 70 })
      await expect.poll(async () => (await movedSince(page, before))[0]).not.toEqual(STILL)
      const [first, second, third, fourth] = await movedSince(page, before)
      expect([second, third, fourth]).toEqual([first, first, STILL])
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => places(page)).toEqual(before)

      // A click again on one of them: that one alone is selected, and a drag moves it alone.
      await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one'])
      const again = await at(page, 'one')
      await page.mouse.click(again.x, again.y)
      await expect.poll(() => selected(page)).toEqual(['one'])
      await drag(page, again, { x: again.x + 90, y: again.y + 70 })
      await expect.poll(async () => (await movedSince(page, before))[0]).not.toEqual(STILL)
      const alone = await movedSince(page, before)
      expect(alone.slice(1)).toEqual([STILL, STILL, STILL])
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => places(page)).toEqual(before)

      // A box over two of the three: the three are selected, from the frame in which the box takes the first of them.
      await clickEmptyGround(page)
      const [a, b, c, d] = [await at(page, 'one'), await at(page, 'two'), await at(page, 'three'), await at(page, LOOSE)]
      const reach = 0.4 * Math.hypot(b.x - a.x, b.y - a.y)
      const from = between(a, b)
      const to = between(c, d)
      await page.keyboard.down('ControlOrMeta')
      await page.mouse.move(from.x, from.y - reach)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 6 })
      await expect.poll(async () => (await selected(page)).sort()).toEqual([...GROUP].sort())
      await page.mouse.move(to.x, to.y + reach, { steps: 6 })
      await page.mouse.up()
      await page.keyboard.up('ControlOrMeta')
      await expect.poll(async () => (await selected(page)).sort()).toEqual([...GROUP].sort())

      // A right click on one: the three are selected and the menu is open.
      await clickEmptyGround(page)
      const two = await at(page, 'two')
      await page.mouse.click(two.x, two.y, { button: 'right' })
      await expect.poll(() => selected(page)).toEqual(['one', 'three', 'two'])
      await expect(page.getByRole('menu').first()).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)

      // A double click on one: the options of that one shape are open, and it alone is selected.
      await clickEmptyGround(page)
      const three = await at(page, 'three')
      await page.mouse.dblclick(three.x, three.y)
      await expect(page.getByRole('dialog')).toContainText('three: options')
      await expect.poll(() => selected(page)).toEqual(['three'])

      expect(await saidSince(page), 'no message from the first press to the last').toEqual([])
      expect(errors).toEqual([])
    })
  }
}

/*
 * Group and Ungroup, the two commands, by real keys and a real pointer over the tiny example: Client, Route and
 * Database stand on one layer. What is a group is read as a person meets it: by what "Ungroup" can do and by
 * what a drag moves.
 */
test.describe('Group and Ungroup', () => {
  const CLIENT = 'n_a'
  const ROUTE = 'n_b'
  const DATABASE = 'n_c'
  const TINY = 'sample=tiny&mode=2d'
  const GROUP_COMMAND = 'arrange.group'
  const UNGROUP_COMMAND = 'arrange.ungroup'
  const GROUPED = 'Grouped 2 shapes.'
  const UNGROUPED = 'Ungrouped 2 shapes.'

  const pickedShapes = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
  const undoSteps = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
  /** Whether a command can run now, as its row would say. */
  const canRun = (page: Page, id: string) =>
    page.evaluate((command) => {
      const found = (window.__app.allCommands() as Array<{ id: string; enabled?: () => boolean }>).find((one) => one.id === command)
      return found !== undefined && (found.enabled?.() ?? true)
    }, id)
  /** Whether any shape of the drawing is in a group: with every shape selected, whether Ungroup could run. */
  const someGroup = async (page: Page): Promise<boolean> => {
    const before = await ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
    const select = (selection: { nodeIds: string[]; edgeIds: string[] }) => page.evaluate((to) => window.__app.useUI.getState().select(to), selection)
    await select({ nodeIds: [CLIENT, ROUTE, DATABASE], edgeIds: [] })
    const answer = await canRun(page, UNGROUP_COMMAND)
    await select(before)
    return answer
  }
  /** Every message the app said since the page opened that speaks of a group. */
  const saidOfGroups = (page: Page) => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message).filter((message) => /roup/.test(message)))
  const whereAll = (page: Page) => Promise.all([CLIENT, ROUTE, DATABASE].map((id) => nodePosition(page, id)))
  /** How far Client, Route and Database stand from where they stood, in thousandths of the drawing's units. */
  const movedSince = async (page: Page, before: Array<{ x: number; z: number }>) => (await whereAll(page)).map((now, i) => [Math.round((now.x - before[i].x) * 1000), Math.round((now.z - before[i].z) * 1000)])

  /** Client selected by a click and Route added by Shift with a click. */
  async function pickClientAndRoute(page: Page): Promise<void> {
    await viewAtRest(page)
    const client = await shapeOnPage(page, CLIENT)
    const route = await shapeOnPage(page, ROUTE)
    await page.mouse.click(client.x, client.y)
    await page.keyboard.down('Shift')
    await page.mouse.click(route.x, route.y)
    await page.keyboard.up('Shift')
    await expect.poll(() => pickedShapes(page)).toEqual([CLIENT, ROUTE])
  }

  /** A click on the empty drawing, under the gap between Route and Database: nothing is selected after. */
  async function clickEmptyDrawing(page: Page): Promise<void> {
    const route = await shapeOnPage(page, ROUTE)
    const database = await shapeOnPage(page, DATABASE)
    await page.mouse.click((route.x + database.x) / 2, route.y + 170)
    await expect.poll(() => pickedShapes(page)).toEqual([])
  }

  /** A press on Client and a drag straight down. Returns how far each of the three shapes moved. */
  async function dragClient(page: Page): Promise<number[][]> {
    await viewAtRest(page)
    const before = await whereAll(page)
    const client = await shapeOnPage(page, CLIENT)
    await drag(page, client, { x: client.x, y: client.y + 90 })
    return movedSince(page, before)
  }

  for (const [shell, named] of [
    ['full', 'the advanced interface'],
    ['lean', 'the simple interface'],
  ] as const) {
    test(`Ctrl+G groups two picked shapes and says so, a drag of one then moves both, Ctrl+Shift+G ungroups them and a drag moves one: ${named}`, async ({ page }) => {
      const errors = await openApp(page, `${TINY}&shell=${shell}`)
      await pickClientAndRoute(page)
      const steps = await undoSteps(page)

      await pressChord(page, 'Mod+G', 'windows')
      await expect(page.getByText(GROUPED, { exact: true }).first()).toBeVisible()
      expect(await canRun(page, UNGROUP_COMMAND)).toBe(true)
      expect(await pickedShapes(page), 'the same shapes stay selected').toEqual([CLIENT, ROUTE])
      expect(await undoSteps(page)).toBe(steps + 1)

      // Undo and Redo of the group are one step each, and the same shapes stay selected.
      await pressChord(page, 'Mod+Z', 'windows')
      expect([await undoSteps(page), await canRun(page, UNGROUP_COMMAND), await canRun(page, GROUP_COMMAND)]).toEqual([steps, false, true])
      await pressChord(page, 'Shift+Mod+Z', 'windows')
      expect([await undoSteps(page), await canRun(page, UNGROUP_COMMAND)]).toEqual([steps + 1, true])
      expect(await pickedShapes(page)).toEqual([CLIENT, ROUTE])

      // A press on one shape of the group and a drag: both go, by the same amount, and Database stays.
      await clickEmptyDrawing(page)
      const [client, route, database] = await dragClient(page)
      expect(client[0] !== 0 || client[1] !== 0, `Client moved: ${JSON.stringify(client)}`).toBe(true)
      expect(route, 'Route moved as Client did').toEqual(client)
      expect(database).toEqual([0, 0])
      expect((await pickedShapes(page)).sort(), 'the press selected the whole group').toEqual([CLIENT, ROUTE])

      await pressChord(page, 'Shift+Mod+G', 'windows')
      await expect(page.getByText(UNGROUPED, { exact: true }).first()).toBeVisible()
      expect(await someGroup(page)).toBe(false)

      // Separate shapes again: a drag of Client moves Client alone.
      await clickEmptyDrawing(page)
      const [alone, routeAfter, databaseAfter] = await dragClient(page)
      expect(alone[0] !== 0 || alone[1] !== 0, `Client moved: ${JSON.stringify(alone)}`).toBe(true)
      expect([routeAfter, databaseAfter]).toEqual([
        [0, 0],
        [0, 0],
      ])
      expect(errors).toEqual([])
    })
  }

  test('Group and Ungroup by the right click, and in the simple interface by More', async ({ page }) => {
    const errors = await openApp(page, `${TINY}&shell=full`)
    await pickClientAndRoute(page)
    const client = await shapeOnPage(page, CLIENT)
    const firstLevel = page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]')

    await page.mouse.click(client.x, client.y, { button: 'right' })
    await expect(firstLevel.filter({ hasText: /^Group/ })).toHaveCount(1)
    await expect(firstLevel.filter({ hasText: /^Ungroup/ })).toHaveCount(0)
    expect(await firstLevel.count(), 'the first level stays short').toBeLessThanOrEqual(10)
    await firstLevel.filter({ hasText: /^More/ }).hover()
    await expect(page.locator('.k-menu').nth(1).locator(':scope > [role^="menuitem"]').filter({ hasText: /^Wrap in a new shape/ })).toBeVisible()
    await firstLevel.filter({ hasText: /^Group/ }).click()
    await expect(page.getByText(GROUPED, { exact: true }).first()).toBeVisible()
    expect(await someGroup(page)).toBe(true)

    // The same place holds "Ungroup" for the group.
    await page.mouse.click(client.x, client.y, { button: 'right' })
    await expect(firstLevel.filter({ hasText: /^Ungroup/ })).toHaveCount(1)
    await expect(firstLevel.filter({ hasText: /^Group/ })).toHaveCount(0)
    await firstLevel.filter({ hasText: /^Ungroup/ }).click()
    await expect(page.getByText(UNGROUPED, { exact: true }).first()).toBeVisible()
    expect(await someGroup(page)).toBe(false)
    expect(errors).toEqual([])

    // The simple interface: "More" of what is pressed has each of the two rows only while it can run.
    const errorsInSimple = await openApp(page, `${TINY}&shell=lean`)
    await pickClientAndRoute(page)
    const more = page.locator('[data-testid="lean-pressed"] button', { hasText: /^More/ })
    const rows = page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]')
    await more.click()
    await expect(rows.filter({ hasText: /^Group/ })).toHaveCount(1)
    await expect(rows.filter({ hasText: /^Ungroup/ })).toHaveCount(0)
    await rows.filter({ hasText: /^Group/ }).click()
    await expect(page.getByText(GROUPED, { exact: true }).first()).toBeVisible()
    await expect.poll(() => pickedShapes(page)).toEqual([CLIENT, ROUTE])
    await more.click()
    await expect(rows.filter({ hasText: /^Ungroup/ })).toHaveCount(1)
    await expect(rows.filter({ hasText: /^Group/ })).toHaveCount(0)
    await rows.filter({ hasText: /^Ungroup/ }).click()
    await expect(page.getByText(UNGROUPED, { exact: true }).first()).toBeVisible()
    expect(await someGroup(page)).toBe(false)
    expect(errorsInSimple).toEqual([])
  })

  test('while a name is typed and in the box of the list of commands the two keys group nothing', async ({ page }) => {
    const errors = await openApp(page, `${TINY}&shell=full`)

    // The list of commands, with two shapes selected: its box has the keyboard.
    await pickClientAndRoute(page)
    await pressChord(page, 'Mod+K', 'windows')
    await expect(page.locator('.palette__field input')).toBeFocused()
    await pressChord(page, 'Mod+G', 'windows')
    await pressChord(page, 'Shift+Mod+G', 'windows')
    await page.keyboard.press('Escape')
    expect(await pickedShapes(page)).toEqual([CLIENT, ROUTE])
    expect([await saidOfGroups(page), await someGroup(page), await canRun(page, GROUP_COMMAND)]).toEqual([[], false, true])

    // The name of Client, open on the drawing by the key of “Rename”.
    const client = await shapeOnPage(page, CLIENT)
    await page.mouse.click(client.x, client.y)
    await pressChord(page, 'Shift+Enter', 'windows')
    const name = page.locator('[data-testid="label-editor"] textarea')
    await expect(name).toBeFocused()
    await pressChord(page, 'Mod+G', 'windows')
    await pressChord(page, 'Shift+Mod+G', 'windows')
    await expect(name).toBeFocused()
    await page.keyboard.press('Escape')
    expect([await saidOfGroups(page), await someGroup(page)]).toEqual([[], false])
    expect(errors).toEqual([])
  })
})

test.describe('What the app says of a group', () => {
  const hint = (page: Page) => page.locator('.chrome-status__hint').first()
  const undoSteps = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)

  /** A press on the first shape of the group: its three shapes are selected. */
  async function pressTheGroup(page: Page): Promise<void> {
    const one = await at(page, 'one')
    await page.mouse.click(one.x, one.y)
    await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one'])
  }

  /** Shift with a click on the loose shape: it joins what is selected. */
  async function addTheLooseShape(page: Page): Promise<void> {
    const loose = await at(page, LOOSE)
    await page.keyboard.down('Shift')
    await page.mouse.click(loose.x, loose.y)
    await page.keyboard.up('Shift')
    await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one', LOOSE])
  }

  for (const [name, shell, several] of [
    ['classic', '', 'Drag to move them together. Use the Arrange menu to line them up or space them evenly.'],
    ['simple', '&shell=lean', 'Drag to move them together. Use Menu, Arrange to line them up or space them evenly.'],
  ] as const) {
    test(`${name} interface: the status line says a group when one is selected whole and one shape of a group after a click again; with a loose shape added it says what it always said`, async ({ page }) => {
      test.slow()
      const errors = await openApp(page, `sample=tiny&mode=2d&app=basic${shell}`)
      await openByKey(page, await fileWithAGroup(page))

      await pressTheGroup(page)
      await expect(hint(page)).toHaveText('Group of 3 shapes. Drag to move it. Drag a corner to resize it.', { timeout: 15_000 })
      if (name === 'classic') await expect(page.locator('.insp__title')).toHaveText('Group of 3 shapes')

      // A click again on the same shape: that one shape alone.
      const one = await at(page, 'one')
      await page.mouse.click(one.x, one.y)
      await expect.poll(() => selected(page)).toEqual(['one'])
      await expect(hint(page)).toHaveText('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.', { timeout: 15_000 })

      // The group and a loose shape are several shapes, as they always were.
      await clickEmptyGround(page)
      await pressTheGroup(page)
      await addTheLooseShape(page)
      await expect(hint(page)).toHaveText(several, { timeout: 15_000 })
      expect(errors).toEqual([])
    })
  }

  test('Align rests on a group that is selected whole, and runs again with a loose shape added', async ({ page }) => {
    test.slow()
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    await openByKey(page, await fileWithAGroup(page))
    const alignLeft = page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]').filter({ hasText: /^Align left/ })
    const openArrange = () => page.getByRole('menubar').getByRole('menuitem', { name: 'Arrange', exact: true }).click()

    // The whole group: the key of Align left moves no shape and adds no step of Undo, and the row is greyed.
    await pressTheGroup(page)
    const [before, steps] = [await places(page), await undoSteps(page)]
    await pressChord(page, 'Shift+Mod+ArrowLeft', 'windows')
    await viewAtRest(page)
    expect(await movedSince(page, before)).toEqual([STILL, STILL, STILL, STILL])
    expect(await undoSteps(page)).toBe(steps)
    await openArrange()
    await expect(alignLeft).toHaveAttribute('aria-disabled', 'true')
    await expect(alignLeft).toContainText('Ungroup first to line up the shapes of a group')
    await page.keyboard.press('Escape')
    // "Align and space" on the bar over the shapes says it under its first row too.
    await page.getByRole('button', { name: 'Align and space' }).click()
    await expect(page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]').first()).toContainText('Ungroup first to line up the shapes of a group')
    await page.keyboard.press('Escape')

    // With the loose shape added the key brings it alone to the left edge of the group in one step: no shape
    // of the group moves, and the row can run.
    await addTheLooseShape(page)
    await pressChord(page, 'Shift+Mod+ArrowLeft', 'windows')
    await expect.poll(() => undoSteps(page)).toBe(steps + 1)
    const after = await places(page)
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3))
    expect(after[3].x).toBe(before[0].x)
    await openArrange()
    await expect(alignLeft).not.toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })

  test('with a group and a loose shape selected Space evenly rests and says in the menu Arrange and on the bar that a group counts as one shape and how to go on; Make the same size leaves a group that cannot get that small as it is and says so, and resizes one that can as a whole', async ({ page }) => {
    test.slow()
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    // The same shapes twice: in the second file the loose shape is wide enough for the group to fit within it,
    // at two fifths of its size.
    const WIDE = 304
    const [narrow, wide] = [await fileWithAGroup(page), await fileWithAGroup(page, WIDE)]
    await openByKey(page, narrow)
    const row = (name: RegExp) => page.locator('.k-menu').first().locator(':scope > [role^="menuitem"]').filter({ hasText: name })
    const openArrange = () => page.getByRole('menubar').getByRole('menuitem', { name: 'Arrange', exact: true }).click()
    const onTheBar = () => page.getByRole('button', { name: 'Align and space' }).click()

    // A group and one loose shape are two: Space evenly takes three, and says so with both ways on, on the bar
    // over the shapes and in the menu Arrange.
    await pressTheGroup(page)
    await addTheLooseShape(page)
    for (const open of [onTheBar, openArrange]) {
      await open()
      await expect(row(/^Space evenly left to right/)).toHaveAttribute('aria-disabled', 'true')
      await expect(row(/^Space evenly left to right/)).toContainText('A group counts as one shape. Select three shapes or more first, or ungroup')
      await page.keyboard.press('Escape')
    }

    // The loose shape first, then the group added with Shift: the loose shape is the measure.
    const looseThenGroup = async () => {
      await clickEmptyGround(page)
      const loose = await at(page, LOOSE)
      await page.mouse.click(loose.x, loose.y)
      await expect.poll(() => selected(page)).toEqual([LOOSE])
      const one = await at(page, 'one')
      await page.keyboard.down('Shift')
      await page.mouse.click(one.x, one.y)
      await page.keyboard.up('Shift')
      await expect.poll(async () => (await selected(page)).toSorted()).toEqual(ALL.toSorted())
      expect((await selected(page))[0]).toBe(LOOSE)
    }
    const makeTheSameSize = async () => {
      await openArrange()
      await row(/^Make the same size/).click()
    }

    // These boxes reach their least size before the group is as small as the loose shape: the group stays as it
    // is, whole, no step of Undo is added, and a message says so.
    await looseThenGroup()
    const [stood, stepsStood] = [await footprints(page), await undoSteps(page)]
    await makeTheSameSize()
    await expect(page.getByText('The group stays as it is: its shapes cannot get that small.').first()).toBeVisible()
    expect(await footprints(page)).toEqual(stood)
    expect(await undoSteps(page)).toBe(stepsStood)

    // Within the wide loose shape the group fits: every shape of the group by one factor about the middle of its
    // box, read from the box before and after.
    await openByKey(page, wide)
    await expect.poll(async () => (await footprints(page))[3].width).toBe(WIDE)
    await looseThenGroup()
    const [before, steps] = [await footprints(page), await undoSteps(page)]
    await makeTheSameSize()
    await expect.poll(() => undoSteps(page)).toBe(steps + 1)
    const after = await footprints(page)
    const [was, now] = [boxOf(before), boxOf(after)]
    const factor = (now.maxX - now.minX) / (was.maxX - was.minX)
    const middle = { x: (was.minX + was.maxX) / 2, z: (was.minZ + was.maxZ) / 2 }
    expect(factor).toBeLessThan(0.95)
    GROUP.forEach((id, i) => {
      expect(after[i].x, `${id}: its place across`).toBeCloseTo(middle.x + (before[i].x - middle.x) * factor, 2)
      expect(after[i].z, `${id}: its place down`).toBeCloseTo(middle.z + (before[i].z - middle.z) * factor, 2)
      expect(after[i].width, `${id}: its width`).toBeCloseTo(before[i].width * factor, 2)
      expect(after[i].depth, `${id}: its depth`).toBeCloseTo(before[i].depth * factor, 2)
    })
    expect(after[3], 'the loose shape').toEqual(before[3])

    // One Undo: every place and size as before.
    await pressChord(page, 'Mod+Z', 'windows')
    await expect.poll(() => footprints(page)).toEqual(before)
    expect(errors).toEqual([])
  })
})

test.describe('Resizing a group', () => {
  const hint = (page: Page) => page.locator('.chrome-status__hint').first()
  const undoSteps = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
  const CORNERS = ['frame:nw', 'frame:ne', 'frame:se', 'frame:sw']
  const AT_REST = 'Group of 3 shapes. Drag to move it. Drag a corner to resize it.'
  const CORNER_HELD = 'Group of 3 shapes. Hold Alt to resize it from the centre. Esc cancels.'

  /** Which of these handles are drawn now. */
  const drawn = async (page: Page, ids: string[]) => (await Promise.all(ids.map(async (id) => ((await handle(page, id)) ? id : null)))).filter((id) => id !== null)
  /** Waits until the shapes stand still, then says where they stand. */
  async function settled(page: Page): Promise<Footprint[]> {
    let last = ''
    await expect
      .poll(async () => {
        const now = JSON.stringify(await footprints(page))
        const still = now === last
        last = now
        return still
      })
      .toBe(true)
    return footprints(page)
  }

  /** A press on the first shape of the group: its three shapes are selected and the four corners of the frame are drawn. */
  async function pressTheGroup(page: Page): Promise<void> {
    const one = await at(page, 'one')
    await page.mouse.click(one.x, one.y)
    await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one'])
    await expect.poll(() => drawn(page, CORNERS)).toEqual(CORNERS)
  }

  for (const view of ['2d', '3d'] as const) {
    for (const [name, shell] of [
      ['classic', ''],
      ['simple', '&shell=lean'],
    ] as const) {
      test(`${view} view, ${name} interface: a drag of a corner of the frame of a group makes every shape of it larger or smaller by one factor, the corner across stays, and one Undo takes it back`, async ({ page }) => {
        test.slow()
        const errors = await openApp(page, `sample=tiny&mode=${view}&app=basic${shell}`)
        await openByKey(page, await fileWithAGroup(page))
        expect(await ui<string>(page, 'viewMode')).toBe(view)

        await pressTheGroup(page)
        await expect(hint(page)).toHaveText(AT_REST, { timeout: 15_000 })

        // The south-east corner dragged outward: one factor about the north-west corner of the box, read from the box before and after.
        const [before, steps] = [await footprints(page), await undoSteps(page)]
        await viewAtRest(page)
        const corner = (await handle(page, 'frame:se'))!
        const across = (await handle(page, 'frame:nw'))!
        const out = { x: corner.x - across.x, y: corner.y - across.y }
        await drag(page, corner, { x: corner.x + out.x * 0.2, y: corner.y + out.y * 0.2 })
        await expect.poll(() => undoSteps(page)).toBe(steps + 1)
        const after = await settled(page)
        const [was, now] = [boxOf(before), boxOf(after)]
        const factor = (now.maxX - now.minX) / (was.maxX - was.minX)
        expect(factor).toBeGreaterThan(1.05)
        expect(now.minX).toBeCloseTo(was.minX, 1)
        expect(now.minZ).toBeCloseTo(was.minZ, 1)
        GROUP.forEach((id, i) => {
          expect(after[i].x, `${id}: its place across`).toBeCloseTo(was.minX + (before[i].x - was.minX) * factor, 1)
          expect(after[i].z, `${id}: its place down`).toBeCloseTo(was.minZ + (before[i].z - was.minZ) * factor, 1)
          expect(after[i].width, `${id}: its width`).toBeCloseTo(before[i].width * factor, 1)
          expect(after[i].depth, `${id}: its depth`).toBeCloseTo(before[i].depth * factor, 1)
        })
        expect(after[3], 'the loose shape').toEqual(before[3])
        expect(await selected(page)).toEqual(['two', 'three', 'one'])

        // One Undo: every place and size as before.
        await pressChord(page, 'Mod+Z', 'windows')
        await expect.poll(() => footprints(page)).toEqual(before)

        // A click again on a shape: that one shape, with its own corners and no corner of the frame.
        await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one'])
        const one = await at(page, 'one')
        await page.mouse.click(one.x, one.y)
        await expect.poll(() => selected(page)).toEqual(['one'])
        await expect(hint(page)).toHaveText('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.', { timeout: 15_000 })
        await expect.poll(() => handle(page, 'resize:se')).not.toBeNull()
        expect(await drawn(page, CORNERS)).toEqual([])

        // The whole group again, and the loose shape added by Shift and a click: no corner of the frame.
        await clickEmptyGround(page)
        await pressTheGroup(page)
        const loose = await at(page, LOOSE)
        await page.keyboard.down('Shift')
        await page.mouse.click(loose.x, loose.y)
        await page.keyboard.up('Shift')
        await expect.poll(() => selected(page)).toEqual(['two', 'three', 'one', LOOSE])
        await expect.poll(() => drawn(page, CORNERS)).toEqual([])
        expect(errors).toEqual([])
      })
    }
  }

  test('with Alt held the middle of the frame stays; dragged far inward the shapes stop together at the least size and the line says so; Escape puts all back', async ({ page }) => {
    test.slow()
    const errors = await openApp(page, 'sample=tiny&mode=2d&app=basic')
    await openByKey(page, await fileWithAGroup(page))
    await pressTheGroup(page)
    const [before, steps] = [await footprints(page), await undoSteps(page)]
    const was = boxOf(before)
    await viewAtRest(page)
    const corner = (await handle(page, 'frame:se'))!
    const across = (await handle(page, 'frame:nw'))!
    const middle = between(corner, across)
    const outward = { x: corner.x + (corner.x - middle.x) * 0.2, y: corner.y + (corner.y - middle.y) * 0.2 }

    // The corner held with Alt, dragged outward: the line says how, the box grows and its middle stays.
    await page.mouse.move(corner.x, corner.y)
    await page.mouse.down()
    await page.keyboard.down('Alt')
    await page.mouse.move(outward.x, outward.y, { steps: 6 })
    await expect(hint(page)).toHaveText(CORNER_HELD, { timeout: 15_000 })
    const grown = boxOf(await settled(page))
    expect(grown.maxX - grown.minX).toBeGreaterThan((was.maxX - was.minX) * 1.05)
    expect((grown.minX + grown.maxX) / 2).toBeCloseTo((was.minX + was.maxX) / 2, 1)
    expect((grown.minZ + grown.maxZ) / 2).toBeCloseTo((was.minZ + was.maxZ) / 2, 1)

    // Far inward, to the middle of the frame: the shapes stop together, by one factor, and the line says that they can get no smaller.
    await page.mouse.move(middle.x, middle.y, { steps: 6 })
    await expect(hint(page)).toHaveText('This group cannot get smaller.', { timeout: 15_000 })
    const least = await settled(page)
    const factor = least[0].width / before[0].width
    expect(factor).toBeLessThan(0.9)
    GROUP.forEach((id, i) => {
      expect(least[i].width / before[i].width, `${id}: its width`).toBeCloseTo(factor, 2)
      expect(least[i].depth / before[i].depth, `${id}: its depth`).toBeCloseTo(factor, 2)
    })
    // Further, beyond the middle: nothing moves.
    await page.mouse.move(across.x, across.y, { steps: 6 })
    expect(await settled(page)).toEqual(least)
    await expect(hint(page)).toHaveText('This group cannot get smaller.')

    // Back outward: the sentence of the held corner again. Escape: all as before, and no step of Undo.
    await page.mouse.move(outward.x, outward.y, { steps: 6 })
    await expect(hint(page)).toHaveText(CORNER_HELD, { timeout: 15_000 })
    await page.keyboard.press('Escape')
    await expect.poll(() => footprints(page)).toEqual(before)
    await page.keyboard.up('Alt')
    await page.mouse.up()
    expect(await undoSteps(page)).toBe(steps)
    await expect(hint(page)).toHaveText(AT_REST, { timeout: 15_000 })
    expect(errors).toEqual([])
  })
})
