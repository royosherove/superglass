import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import type { Spot } from './dotPull.ts'
import { edgeCount, homeLoopCount, nodeCount, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * A loop is made by a drag from a connection dot with Ctrl held (Cmd on a Mac) at the press, to another shape or
 * to empty space, in the flat view: real drags with a real pointer on the tiny example (a box "Client", a diamond
 * "Route" and a round "Database" in a row). What is read is what the stage draws, which loop is picked, what is
 * selected and what the status line says.
 */

const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
const picked = (page: Page) => ui<string | null>(page, 'pickedHomeLoopId')
const statusLine = (page: Page) => page.locator('.chrome-status__hint')
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })
const counts = async (page: Page) => [await nodeCount(page), await edgeCount(page)]

/**
 * Presses the north dot of "Client" and drags to `to`, with the key held at the press or without it; `held` runs
 * with the pointer still down there. The key is let go after the release.
 */
async function dragFromTheDot(page: Page, to: Spot | null, withKey: boolean, held: () => Promise<void> = async () => {}): Promise<void> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  if (withKey) await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  if (to) await glide(page, client.dot, to)
  await held()
  await page.mouse.up()
  if (withKey) await page.keyboard.up('ControlOrMeta')
}

/**
 * The world point of the flat view that is seen at a place of the page, and how long a step of the grid is there
 * in pixels: the view looks straight down, so the page is the plane, moved and scaled.
 */
const onThePlane = (page: Page, spot: Spot) =>
  page.evaluate(({ x, y }) => {
    const { useDoc, bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const box = bridge.root!.gl.domElement.getBoundingClientRect()
    const seen = (wx: number, wz: number) => {
      const p = camera.position.clone().set(wx, 0, wz).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    }
    const [origin, east, south] = [seen(0, 0), seen(1, 0), seen(0, 1)]
    return { x: (x - origin.x) / (east.x - origin.x), z: (y - origin.y) / (south.y - origin.y), grid: useDoc.getState().doc.settings.gridSize as number }
  }, spot)

/** The shape that is selected: whether it is selected alone, what it is beside "Client", its name, where it stands, and whether its name is open. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const doc = useDoc.getState().doc
    const { nodeIds, edgeIds } = useUI.getState().selection
    type Shape = { id: string; label: string; kind: string; layerId: string; position: { x: number; z: number } }
    const node = doc.nodes[nodeIds[0]] as Shape | undefined
    const client = (Object.values(doc.nodes) as Shape[]).find((one) => one.label === 'Client')!
    return {
      id: node?.id ?? '',
      alone: nodeIds.length === 1 && edgeIds.length === 0,
      likeClient: node?.kind === client.kind && node.layerId === client.layerId,
      name: node?.label ?? '',
      at: node?.position ?? { x: Number.NaN, z: Number.NaN },
      nameOpen: node !== undefined && useUI.getState().editing?.id === node.id,
    }
  })

const nameOf = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId]?.label as string | undefined, id)

/** A place over empty space above "Client", far enough that a shape like it does not lie on it there. */
async function aboveClient(page: Page): Promise<Spot> {
  const { middle, dot } = await clientAndItsNorthDot(page)
  return { x: middle.x, y: middle.y - 3 * (middle.y - dot.y) }
}

test('a drag from a dot with the key held makes a loop between two shapes; back on its own shape and after Esc it makes nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const deleteKey = process.platform === 'darwin' ? '⌫' : 'Backspace'
  const route = () => shapeOnPage(page, 'n_b')

  await test.step('a drag from a dot with the key held makes a loop, picked; Backspace removes it; undo and redo', async () => {
    await drawn(page, 0)
    await dragFromTheDot(page, await route(), true, async () => {
      // Nothing is made before the release: the ghost is no loop of the stage.
      expect(await homeLoopCount(page)).toBe(0)
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Route". Esc cancels.')
    })
    await drawn(page, 1)
    expect(await picked(page)).not.toBeNull()
    expect(await selected(page)).toBe(0)
    await expect(statusLine(page)).toHaveText(`Loop from "Client" to "Route". Press ${deleteKey} to remove it.`)

    await page.keyboard.press('Backspace')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
  })

  await test.step('the same drag again', async () => {
    await viewAtRest(page)
    await dragFromTheDot(page, await route(), true, async () => {
      await expect(statusLine(page)).toHaveText('There is already a loop from "Client" to "Route". Esc cancels.')
    })
    await drawn(page, 1)
    expect(await picked(page)).toBeNull()
  })

  await test.step('out over empty space and back: let go on the shape it left', async () => {
    const before = await counts(page)
    const { dot, middle } = await clientAndItsNorthDot(page)
    const out = { x: dot.x - 60, y: dot.y - 110 }
    await dragFromTheDot(page, out, true, async () => {
      await glide(page, out, middle)
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop. Esc cancels.')
    })
    await drawn(page, 1)
    expect(await counts(page)).toEqual(before)
    // The release laid no step: one Undo takes the loop of the first drag away.
    await page.keyboard.press('ControlOrMeta+z')
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await drawn(page, 1)
  })

  await test.step('Esc in the drag', async () => {
    const before = await counts(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), true, async () => {
      await expect(statusLine(page)).toHaveText('Release to make the loop to "Database". Esc cancels.')
      await page.keyboard.press('Escape')
    })
    await drawn(page, 1)
    expect(await counts(page)).toEqual(before)
  })

  await test.step('a click on the dot with the key held', async () => {
    const [shapes, connectors] = await counts(page)
    await dragFromTheDot(page, null, true)
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors + 1])
    await drawn(page, 1)
    // The name of the new shape is open: Escape closes it and a second lets the shape go.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  })

  await test.step('the same drag without the key, to Database', async () => {
    await viewAtRest(page)
    const [shapes, connectors] = await counts(page)
    await dragFromTheDot(page, await shapeOnPage(page, 'n_c'), false, async () => {
      await expect(statusLine(page)).toHaveText(/ (Ctrl|Cmd) \+ drag a dot makes a loop\.$/)
    })
    await expect.poll(() => counts(page)).toEqual([shapes, connectors + 1])
    await drawn(page, 1)
  })
})

test('a drag from a dot with the key held, let go on empty space, adds a shape like the first with a loop to it and opens its name; one Undo takes both away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=tiny')
  await viewAtRest(page)
  const [shapes, connectors] = await counts(page)
  await drawn(page, 0)
  const drop = await aboveClient(page)
  const dropped = await onThePlane(page, drop)

  await test.step('held over empty space the line says what a release does there, and nothing is made yet', async () => {
    await dragFromTheDot(page, drop, true, async () => {
      await expect(statusLine(page)).toHaveText('Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.')
      expect(await counts(page)).toEqual([shapes, connectors])
      expect(await homeLoopCount(page)).toBe(0)
    })
  })

  const made = await test.step('after the release: one shape more like "Client" where the pointer let go, with the loop to it; selected alone, its name open, no loop picked', async () => {
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors])
    await drawn(page, 1)
    const shape = await inHand(page)
    expect(shape).toMatchObject({ alone: true, likeClient: true, nameOpen: true })
    expect(shape.name).not.toBe('Client')
    expect(await picked(page)).toBeNull()
    // On the grid, though the key was still held at the release: half a step from the pointer at the most.
    expect(Math.abs(shape.at.x - dropped.x)).toBeLessThanOrEqual(dropped.grid / 2 + 0.5)
    expect(Math.abs(shape.at.z - dropped.z)).toBeLessThanOrEqual(dropped.grid / 2 + 0.5)
    expect([shape.at.x % dropped.grid, shape.at.z % dropped.grid].map(Math.abs)).toEqual([0, 0])
    return shape
  })

  await test.step('a name typed and Enter: the shape wears it', async () => {
    await page.keyboard.type('Cache')
    await page.keyboard.press('Enter')
    await expect.poll(() => nameOf(page, made.id)).toBe('Cache')
  })

  await test.step('one Undo takes the shape and its loop away together; Redo lays both again, the shape with its name', async () => {
    // Here the first name of a new shape is written into the step that made it: one Undo is the whole drop.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => counts(page)).toEqual([shapes, connectors])
    await drawn(page, 0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => counts(page)).toEqual([shapes + 1, connectors])
    await drawn(page, 1)
    expect(await nameOf(page, made.id)).toBe('Cache')
  })

  await test.step('in the simple interface the same drag adds the shape with its loop and opens its name', async () => {
    await openApp(page, 'mode=2d&sample=tiny&shell=lean')
    await viewAtRest(page)
    const [before] = await counts(page)
    await drawn(page, 0)
    await dragFromTheDot(page, await aboveClient(page), true)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    await drawn(page, 1)
    expect(await inHand(page)).toMatchObject({ alone: true, likeClient: true, nameOpen: true })
    expect(await picked(page)).toBeNull()
  })
})
