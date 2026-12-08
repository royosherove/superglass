import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, ui } from './helpers.ts'

/**
 * "Change shape…" on an item opens the list of every shape with the item's own shape chosen (before, the
 * small menu over an item offered the basic shapes alone). The case on the tiny example in the flat view:
 * a "Claude Code" shape named by hand and joined to two others, changed by a real pointer and by keys alone.
 */

interface Shape {
  label: string
  concept: string | null
  kind: string
  x: number
  z: number
  layerId: string
  connectors: string[]
}

/** The command's title, read from the command: the words on every door. */
const titleOf = (page: Page) =>
  page.evaluate(() => (window.__arch3d.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'shape.turnInto')!.title)

/** A "Claude Code" named "Our coder" between the example's first two shapes; nothing selected. Answers its id. */
const ownersShape = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    const store = useDoc.getState()
    const [first, second] = Object.keys(store.doc.nodes)
    const id = store.addNode({ layerId: store.doc.layers[0].id, concept: 'claude-code', x: 40, z: 180 })
    store.updateNodes([id], { label: 'Our coder' })
    store.addEdge({ source: first, target: id })
    store.addEdge({ source: id, target: second })
    useUI.getState().select({ nodeIds: [] })
    return id
  })

const shapeNow = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const doc = window.__arch3d.useDoc.getState().doc
    const node = doc.nodes[nodeId]
    const connectors = (Object.values(doc.edges) as Array<{ id: string; source: { nodeId: string }; target: { nodeId: string } }>)
      .filter((edge) => edge.source.nodeId === nodeId || edge.target.nodeId === nodeId)
      .map((edge) => edge.id)
    return { label: node.label, concept: node.concept ?? null, kind: node.kind, x: node.position.x, z: node.position.z, layerId: node.layerId, connectors }
  }, id) as Promise<Shape>

/** Where the middle of a shape is on the page right now. */
const centreNow = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__arch3d
    const node = useDoc.getState().doc.nodes[nodeId]
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

/** Where the middle of a shape is on the page once the view rests: the view eases to keep a new shape in frame. */
async function centreOf(page: Page, id: string): Promise<{ x: number; y: number }> {
  let at = await centreNow(page, id)
  await expect
    .poll(async () => {
      const before = at
      await page.waitForTimeout(200)
      at = await centreNow(page, id)
      return Math.hypot(at.x - before.x, at.y - before.y)
    })
    .toBeLessThan(0.5)
  return at
}

/** The row the keyboard is on, once the dialog is up: its name, and whether it and its section's heading are inside the list's frame. */
async function litRow(page: Page): Promise<{ name: string | null; inView: boolean; headingInView: boolean; keyboardInSearch: boolean }> {
  await page.waitForSelector('[data-turn-into] [role="option"]')
  return page.evaluate(() => {
    const body = document.querySelector('[data-turn-into]')!
    const frame = body.querySelector('.wrap-kinds__list')!.getBoundingClientRect()
    const row = body.querySelector('[role="option"][aria-selected="true"]')
    const inside = (el: Element | null | undefined) => {
      if (!el) return false
      const box = el.getBoundingClientRect()
      return box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1
    }
    return {
      name: row?.querySelector('.pick__name')?.textContent ?? null,
      inView: inside(row),
      headingInView: inside(row?.closest('[data-section]')?.querySelector('.picks__title')),
      keyboardInSearch: document.activeElement === body.querySelector('[data-wrap-search]'),
    }
  })
}

const dialogGone = (page: Page) => page.waitForFunction(() => window.__arch3d.useUI.getState().dialog === null)
const selected = (page: Page) => ui<{ nodeIds: string[] }>(page, 'selection').then((selection) => selection.nodeIds)

/** The middle of a door (a button of the bar, a row of a menu) once it stands still on the page. */
async function middleOf(page: Page, door: Locator): Promise<{ x: number; y: number }> {
  await door.waitFor()
  let box = (await door.boundingBox())!
  await expect
    .poll(async () => {
      const was = box
      await page.waitForTimeout(100)
      box = (await door.boundingBox())!
      return Math.hypot(box.x - was.x, box.y - was.y)
    })
    .toBe(0)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** A double click as a hand makes it: two presses at one place, the second counted as the second by the browser. */
async function doubleClick(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(120)
  await page.mouse.down({ clickCount: 2 })
  await page.mouse.up({ clickCount: 2 })
}
const toasts = (page: Page) => page.evaluate(() => (window.__arch3d.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))

test.describe('"Change shape…" opens the list of every shape on what the shape is', () => {
  test('by a real pointer: the bar over the shape, then the right-click menu', async ({ page }) => {
    const errors = await openApp(page)
    const title = await titleOf(page)
    const id = await ownersShape(page)
    const before = await shapeNow(page, id)
    const at = await centreOf(page, id)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => selected(page)).toEqual([id])

    // The bar's button opens the list with "Claude Code" lit and in view under its section's heading, before any key.
    await page.getByRole('button', { name: title, exact: true }).click()
    expect(await litRow(page)).toEqual({ name: 'Claude Code', inView: true, headingInView: true, keyboardInSearch: true })
    await expect(page.getByRole('dialog')).toContainText('Change the shape of Our coder')

    // A queue takes its place: the same place and layer, the same connectors, the name that was typed.
    await page.keyboard.type('queue')
    await page.keyboard.press('Enter')
    await dialogGone(page)
    expect(await shapeNow(page, id)).toEqual({ ...before, concept: 'queue', kind: expect.any(String) })
    expect((await toasts(page)).at(-1)).toMatch(/^Our coder changed to Queue\./)
    expect(await selected(page)).toEqual([id])

    // One undo, by the key, turns it back: the keyboard is on the stage again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => shapeNow(page, id)).toEqual(before)

    // The right-click menu has the one row, which opens the same list on the same row.
    const again = await centreOf(page, id)
    await page.mouse.click(again.x, again.y, { button: 'right' })
    await page.getByRole('menuitem', { name: title }).click()
    expect((await litRow(page)).name).toBe('Claude Code')
    await page.keyboard.press('Escape')
    await dialogGone(page)
    expect(await shapeNow(page, id)).toEqual(before)
    expect(errors).toEqual([])
  })

  test('by keys alone: the list of commands, the words, Enter', async ({ page }) => {
    const errors = await openApp(page)
    const title = await titleOf(page)
    const id = await ownersShape(page)
    const before = await shapeNow(page, id)
    // Tab walks the shapes until the one in hand is the shape of this case.
    for (let presses = 0; presses < 12 && (await selected(page))[0] !== id; presses++) await page.keyboard.press('Tab')
    expect(await selected(page)).toEqual([id])

    // The list of commands finds it by everyday words, first.
    await page.keyboard.press('/')
    await page.keyboard.type('change shape')
    await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toContainText(title)
    await page.keyboard.press('Enter')
    expect(await litRow(page)).toEqual({ name: 'Claude Code', inView: true, headingInView: true, keyboardInSearch: true })

    await page.keyboard.type('queue')
    await page.keyboard.press('Enter')
    await dialogGone(page)
    expect(await shapeNow(page, id)).toEqual({ ...before, concept: 'queue', kind: expect.any(String) })

    // Enter on the row that is its own already changes nothing; undo by the key still turns the queue back.
    await page.keyboard.press('Alt+t')
    expect((await litRow(page)).name).toBe('Queue')
    await page.keyboard.press('Enter')
    await dialogGone(page)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => shapeNow(page, id)).toEqual(before)
    expect(errors).toEqual([])
  })

  test('a hand that double-clicks a door gets the list: no row is chosen, the list stays, the shape stays in hand', async ({ page }) => {
    // Wide: most of the stage then lies beside the dialog, where the second press falls on the dialog's backdrop.
    await page.setViewportSize({ width: 1920, height: 1080 })
    const errors = await openApp(page)
    const title = await titleOf(page)
    const id = await ownersShape(page)
    const database = await page.evaluate(() => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Database')!.id)
    const coder = { id, was: await shapeNow(page, id), row: 'Claude Code' }
    const store = { id: database, was: await shapeNow(page, database), row: 'Cylinder' }
    /** The time of a double click later the list is up on the shape's own row, and nothing else has happened. */
    const listStays = async (shape: { id: string; was: Shape; row: string }) => {
      await page.waitForTimeout(700)
      expect((await litRow(page)).name).toBe(shape.row)
      await expect(page.getByRole('dialog')).toContainText(`Change the shape of ${shape.was.label}`)
      expect(await shapeNow(page, shape.id)).toEqual(shape.was)
      expect(await selected(page)).toEqual([shape.id])
      expect(await ui(page, 'editing')).toBeNull()
    }

    // The right-click row, the first time this page is asked for the dialog: its list may still be on its way,
    // and the second press finds the stage where the row was.
    const at = await centreOf(page, id)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => selected(page)).toEqual([id])
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await doubleClick(page, await middleOf(page, page.getByRole('menuitem', { name: title })))
    await listStays(coder)
    // The keyboard is in the search all the same.
    await page.keyboard.type('queue')
    await expect(page.locator('[data-turn-into] [data-wrap-search]')).toHaveValue('queue')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await dialogGone(page)

    // The bar's button of a shape that stands far right: the door lies beside the dialog.
    const there = await centreOf(page, database)
    await page.mouse.click(there.x, there.y)
    await expect.poll(() => selected(page)).toEqual([database])
    const door = await middleOf(page, page.getByRole('button', { name: title, exact: true }))
    await doubleClick(page, door)
    await listStays(store)
    // One more press there, the time of a double click over, is a press beside the dialog like any other: it closes
    // the list. (Should the door come to lie inside the dialog one day, this is where the test says so.)
    await page.mouse.click(door.x, door.y)
    await dialogGone(page)
    expect(await shapeNow(page, database)).toEqual(store.was)
    expect(errors).toEqual([])
  })
})
