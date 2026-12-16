import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopPoint, homeLoopReach, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop between two shapes on different layers, in the flat view of the example "Every shape": its layers
 * "Shapes" and "Upper" lie on one another, and "Directly above" of Upper stands at the very place of "Rounded box"
 * of Shapes. What is read is what the stage draws and which loop is picked.
 */

/** How many loops the stage draws, once the count stands still. */
async function drawn(page: Page, loops: number): Promise<void> {
  await expect.poll(() => homeLoopCount(page)).toBe(loops)
  await viewAtRest(page)
  expect(await homeLoopCount(page)).toBe(loops)
}
const picked = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'
/** The eye of the layer Upper in the list of layers: a click hides the layer, the next shows it. */
const eyeOfUpper = (page: Page) => page.getByRole('grid', { name: 'Layers, top layer first' }).getByRole('row', { name: /^Upper/ }).getByRole('button', { name: /^(Hide|Show) layer/ })

async function clickShape(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
}

/** Opens the list of commands with its key, types the word and runs the row that leads. */
async function addALoop(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('loop')
  await expect(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').first()).toHaveAttribute('data-command', 'insert.homeLoop')
  await page.keyboard.press('Enter')
}

interface Spot {
  x: number
  y: number
}

/** How far a connection dot is drawn outside the middle of its side, and how far from its middle a mouse takes hold of it, in pixels. */
const DOT_OUT = 14
const DOT_REACH = 10

/**
 * "Directly above" and "Rounded box" at one place, 160 wide and 80 deep, with the ring that the stage draws round
 * them, on the page: the middle of the two, their north connection dot, and the place on the ring's line 8 px
 * east of its north, which is beside that dot.
 */
async function northDotAndLineBeside(page: Page, loop: string): Promise<{ middle: Spot; dot: Spot; line: Spot }> {
  const [reach, middle, other] = [await homeLoopReach(page, loop), await shapeOnPage(page, 'n_up1'), await shapeOnPage(page, 'n_diamond')]
  // "Diamond" stands 400 to the east of the two in the diagram.
  const unit = (other.x - middle.x) / 400
  return { middle, dot: { x: middle.x, y: middle.y - 40 * unit - DOT_OUT }, line: { x: middle.x + 8, y: middle.y - (reach!.depth / 2) * unit } }
}

async function everyShape(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'sample=kitchen&mode=2d')
  await viewAtRest(page)
  await drawn(page, 0)
}

test('a loop between two shapes of two layers that stand apart is made, drawn and picked as any loop, and it goes while one of its layers is hidden', async ({ page }) => {
  await everyShape(page)

  await test.step('"Diamond" of Shapes, then Shift and "Directly above" of Upper, and "Add a loop": the loop is drawn and picked', async () => {
    await clickShape(page, 'n_diamond')
    await page.keyboard.down('Shift')
    await clickShape(page, 'n_up1')
    await page.keyboard.up('Shift')
    await expect.poll(() => selected(page)).toEqual(['n_diamond', 'n_up1'])
    await addALoop(page)
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    await expect(statusLine(page)).toHaveText(`Loop from "Diamond" to "Directly above". Drag its line to bend it. Press ${deleteKey} to remove it.`)
  })

  await test.step('with the layer Upper hidden no loop is drawn and none is picked; shown again, the loop is back', async () => {
    await eyeOfUpper(page).click()
    await drawn(page, 0)
    expect(await picked(page)).toBeNull()
    await eyeOfUpper(page).click()
    await drawn(page, 1)
  })

  await test.step('Undo takes the loop away', async () => {
    // The eye's two clicks are steps of their own: the third Undo is the loop's.
    for (const loops of [0, 1, 0]) {
      await page.keyboard.press('ControlOrMeta+z')
      await drawn(page, loops)
    }
    expect(await picked(page)).toBeNull()
  })
})

test('a loop between a shape and the shape of another layer that lies over it is made and goes round the two: a click on its line picks it and Backspace removes it', async ({ page }) => {
  await everyShape(page)
  const shapes = await nodeCount(page)
  let loop: string | null = null

  await test.step('"Directly above", "Add a loop", the name of "Rounded box" and Enter: the loop is made and picked, and no sentence refuses it', async () => {
    await clickShape(page, 'n_up1')
    await expect.poll(() => selected(page)).toEqual(['n_up1'])
    await addALoop(page)
    await expect(page.getByRole('combobox', { name: 'Type the name of the shape the loop goes to' })).toBeFocused()
    await page.keyboard.type('Rounded')
    await page.keyboard.press('Enter')
    await drawn(page, 1)
    loop = await picked(page)
    expect(loop).not.toBeNull()
    await expect(statusLine(page)).toHaveText(`Loop from "Directly above" to "Rounded box". Press ${deleteKey} to remove it.`)
    await expect(page.getByText('No room for a loop', { exact: false })).toHaveCount(0)
  })

  await test.step('its line goes round the two shapes: it reaches wider than their 160 and deeper than their 80, and a point of it lies outside their outline on the page', async () => {
    const reach = await homeLoopReach(page, loop!)
    expect(reach).not.toBeNull()
    expect(reach!.width).toBeGreaterThan(160)
    expect(reach!.depth).toBeGreaterThan(80)
    const at = await homeLoopPoint(page, loop!)
    expect(at).not.toBeNull()
    // The two shapes are 160 wide and 80 deep at one place. How far "Diamond" stands from them, on the page and in the diagram, gives the size of a unit on the page.
    const [middle, other] = [await shapeOnPage(page, 'n_up1'), await shapeOnPage(page, 'n_diamond')]
    const apart = await page.evaluate(() => {
      const { n_up1, n_diamond } = window.__app.useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number } }>
      return Math.hypot(n_diamond.position.x - n_up1.position.x, n_diamond.position.z - n_up1.position.z)
    })
    const unit = Math.hypot(other.x - middle.x, other.y - middle.y) / apart
    expect(unit).toBeGreaterThan(0)
    const outside = Math.abs(at!.x - middle.x) > 80 * unit || Math.abs(at!.y - middle.y) > 40 * unit
    expect(outside).toBe(true)
  })

  await test.step('Escape lets the loop go; with the connection dots of the two showing, a click on the loop\'s line beside the north dot picks the loop again and adds no shape', async () => {
    await page.keyboard.press('Escape')
    await expect.poll(() => picked(page)).toBeNull()
    const { middle, dot, line } = await northDotAndLineBeside(page, loop!)
    // The ring runs through the dot: the place on its line is beside what is drawn of the dot and within the dot's reach.
    const beside = Math.hypot(line.x - dot.x, line.y - dot.y)
    expect(beside).toBeGreaterThan(6)
    expect(beside).toBeLessThan(DOT_REACH)
    // The pointer comes from the shape, which shows its dots, and goes up to the line.
    await page.mouse.move(middle.x, middle.y)
    for (const share of [0.25, 0.5, 0.75, 1]) await page.mouse.move(middle.x + (line.x - middle.x) * share, middle.y + (line.y - middle.y) * share)
    await page.mouse.click(line.x, line.y)
    await expect.poll(() => picked(page)).toBe(loop)
    expect(await nodeCount(page)).toBe(shapes)
    expect(await ui<unknown>(page, 'editing')).toBeNull()
  })

  await test.step('"Directly above" dragged 160 to the north by the pointer, clear of "Rounded box": the loop follows, still one, narrower than it was round both; Escape lets the shape go and a click on the loop\'s line picks the loop', async () => {
    const round = await homeLoopReach(page, loop!)
    const [from, other] = [await shapeOnPage(page, 'n_up1'), await shapeOnPage(page, 'n_diamond')]
    // "Diamond" stands 400 to the east of the two in the diagram.
    const unit = (other.x - from.x) / 400
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (const share of [0.25, 0.5, 0.75, 1]) await page.mouse.move(from.x, from.y - 160 * unit * share)
    await page.mouse.up()
    // The two are 80 deep and stood at -150: north of -230 "Directly above" lies on "Rounded box" no longer.
    await expect.poll(() => page.evaluate(() => (window.__app.useDoc.getState().doc.nodes as Record<string, { position: { z: number } }>).n_up1.position.z)).toBeLessThan(-290)
    await drawn(page, 1)
    const parted = await homeLoopReach(page, loop!)
    expect(parted).not.toBeNull()
    expect(parted!.width).toBeLessThan(round!.width)
    // The shape that was dragged is selected, and its bar may stand on the loop's line.
    await page.keyboard.press('Escape')
    await expect.poll(() => selected(page)).toEqual([])
    const at = await homeLoopPoint(page, loop!)
    await page.mouse.click(at!.x, at!.y)
    await expect.poll(() => picked(page)).toBe(loop)
  })

  await test.step('Backspace removes the loop and keeps every shape', async () => {
    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    expect(await picked(page)).toBeNull()
    expect(await nodeCount(page)).toBe(shapes)
  })
})
